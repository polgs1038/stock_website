import { formatDay, yearsBetween } from './dates';
import type { IndexLine } from './blend';
import type { Day, Dividend, PricePoint, Trade } from './types';

/** Under this many years a result is mostly noise, so no verdict is given. */
const MIN_YEARS = 0.25;
/** When a share's dividends aren't known, a gap that a yearly yield up to this could close is left open. */
const PLAUSIBLE_YIELD = 0.08;
const UNITS_EPSILON = 1e-6;

/**
 * win: the trade did better than the index.
 * loss: it did worse.
 * dividends: the answer depends on the share's dividends, which aren't known.
 * early: too little time has passed to say.
 * unknown: something needed for the comparison is missing. See reason.
 */
export type Verdict = 'win' | 'loss' | 'dividends' | 'early' | 'unknown';

export interface TradeResult {
  trade: Trade;
  verdict: Verdict;
  /** Dollars the result covers. Less than the trade when part of a buy can't be priced. */
  measured: number;
  /** What the shares became, in AUD, with known dividends moved into the index when paid. */
  shares: number;
  /** The part of shares that came from dividends. */
  dividends: number;
  /** What the same dollars in the index became over the same days. */
  index: number;
  /** Dollars better (+) or worse (-) than the index, from the investor's side of the trade. */
  difference: number;
  years: number;
  /** Date of the last price used. */
  measuredTo: Day | null;
  /**
   * Set only when dividends are missing for the share. The yearly dividend yield that would
   * bring the shares level with the index, or null when they are already ahead without it.
   */
  flipYield: number | null;
  reason: string | null;
}

interface Span {
  code: string;
  from: Day;
  units: number;
}

interface Lot {
  trade: Trade;
  code: string;
  qty: number;
  /** Units if nothing had been sold, in the same units as qty. */
  fullQty: number;
  sales: { day: Day; value: number; share: number }[];
  /** The share held from each day, with the units the whole buy would come to at that point. */
  spans: Span[];
}

export interface Holding {
  code: string;
  name: string;
  qty: number;
  lastPrice: { day: Day; price: number } | null;
  /** Splits and consolidations while held. A ratio of 10 means one unit became ten. */
  splits: { day: Day; ratio: number }[];
}

export interface TradeCheck {
  buys: TradeResult[];
  sells: TradeResult[];
  holdings: Holding[];
  /** Problems in the trade list, such as selling more than was held. */
  warnings: string[];
  /** Shares in a result whose dividends aren't known. */
  noDividends: string[];
}

export function checkTrades(trades: Trade[], prices: PricePoint[], index: IndexLine, dividends: Dividend[] = []): TradeCheck {
  const warnings: string[] = [];
  const open = new Map<string, Lot[]>();
  const lots: Lot[] = [];
  const names = new Map<string, string>();
  const splits = new Map<string, { day: Day; ratio: number }[]>();
  const latest = new Map<string, { day: Day; price: number }>();
  const notePrice = (code: string, day: Day, price: number | null) => {
    if (price == null || price <= 0) return;
    const known = latest.get(code);
    if (!known || day >= known.day) latest.set(code, { day, price });
  };
  const held = (code: string) => (open.get(code) ?? []).reduce((sum, l) => sum + l.qty, 0);
  let cancelled: { day: Day; lots: Lot[]; qty: number; value: number } | null = null;

  for (const t of trades) {
    names.set(t.code, t.name);
    notePrice(t.code, t.day, t.price);
    const queue = open.get(t.code) ?? [];
    open.set(t.code, queue);

    if (t.type === 'Buy' || t.type === 'Reinvestment') {
      const lot: Lot = { trade: t, code: t.code, qty: t.qty, fullQty: t.qty, sales: [], spans: [{ code: t.code, from: t.day, units: t.qty }] };
      queue.push(lot);
      lots.push(lot);
    } else if (t.type === 'Sell') {
      // First in, first out: the oldest units are sold first.
      let left = -t.qty;
      const perUnit = -t.value / left;
      while (left > UNITS_EPSILON && queue.length) {
        const lot = queue[0]!;
        const used = Math.min(left, lot.qty);
        lot.sales.push({ day: t.day, value: used * perUnit, share: used / lot.fullQty });
        lot.qty -= used;
        left -= used;
        if (lot.qty <= UNITS_EPSILON) { lot.qty = 0; queue.shift(); }
      }
      if (left > UNITS_EPSILON) warnings.push(`${t.code}: sold more units than the file shows as held. An earlier trade may be missing.`);
    } else if (t.type === 'Split' || t.type === 'Consolidation') {
      const before = held(t.code);
      const ratio = (before + t.qty) / before;
      if (!(ratio > 0) || !Number.isFinite(ratio)) {
        warnings.push(`${t.code}: the ${t.type.toLowerCase()} doesn't match the units held.`);
        continue;
      }
      for (const lot of queue) { lot.qty *= ratio; lot.fullQty *= ratio; }
      splits.set(t.code, [...(splits.get(t.code) ?? []), { day: t.day, ratio }]);
    } else if (t.type === 'Merge (Cancel)') {
      if (Math.abs(held(t.code) + t.qty) > UNITS_EPSILON) warnings.push(`${t.code}: the merger doesn't match the units held.`);
      cancelled = { day: t.day, lots: queue, qty: -t.qty, value: -t.value };
      open.set(t.code, []);
    } else {
      if (!cancelled || cancelled.day !== t.day) {
        warnings.push(`${t.code}: the merger has no matching "Merge (Cancel)" row.`);
        continue;
      }
      // The old buys carry on under the new code.
      const ratio = t.qty / cancelled.qty;
      for (const lot of cancelled.lots) { lot.code = t.code; lot.qty *= ratio; lot.fullQty *= ratio; lot.spans.push({ code: t.code, from: t.day, units: lot.fullQty }); queue.push(lot); }
      if (cancelled.value > 0) notePrice(t.code, t.day, cancelled.value / t.qty);
      cancelled = null;
    }
  }
  // A price past the end of the index data has nothing to compare with, so keep the earlier one.
  const usable = prices.filter((p) => index.end != null && p.day <= index.end);
  for (const p of usable) notePrice(p.code, p.day, p.price);
  if (index.end != null && usable.length < prices.length) warnings.push(`Some share prices are dated after ${formatDay(index.end)}, when the index levels run out, so they aren’t used yet.`);

  /** Units one unit on `from` had become by `to`, through splits and consolidations. */
  const unitGrowth = (code: string, from: Day, to: Day) =>
    (splits.get(code) ?? []).filter((s) => s.day > from && s.day <= to).reduce((r, s) => r * s.ratio, 1);

  const byCode = new Map<string, Dividend[]>();
  for (const d of dividends) byCode.set(d.code, [...(byCode.get(d.code) ?? []), d]);
  const noDividends = new Set<string>();

  /** Dividends on some of the units up to `end`, each moved into the index on its ex-dividend date. */
  const income = (spans: Span[], share: number, end: Day) =>
    spans.reduce((sum, span, i) => {
      const until = Math.min(end, spans[i + 1]?.from ?? end);
      return (byCode.get(span.code) ?? [])
        // Units bought on the ex-dividend date miss that dividend. Units sold on it still get it.
        .filter((d) => d.amount > 0 && d.day > span.from && d.day <= until)
        .reduce((s, d) => s + d.amount * span.units * unitGrowth(span.code, span.from, d.day) * share * (index.growth(d.day, end) ?? 1), sum);
    }, 0);
  const known = (spans: Span[]) => {
    const missing = spans.filter((s) => !byCode.has(s.code));
    for (const s of missing) noDividends.add(s.code);
    return missing.length === 0;
  };

  const buys = lots.map((lot): TradeResult => {
    const { trade } = lot;
    if (trade.value <= 0) return unknown(trade, 'No cost recorded, such as a spin-off or bonus issue.');
    const parts = lot.sales.map((s) => ({ day: s.day, cost: trade.value * s.share, shares: s.value, dividends: income(lot.spans, s.share, s.day) }));
    let reason: string | null = null;
    if (lot.qty > 0) {
      const last = latest.get(lot.code);
      if (last && last.day > trade.day) {
        const today = Infinity;
        const shares = (lot.qty / unitGrowth(lot.code, last.day, today)) * last.price;
        parts.push({ day: last.day, cost: trade.value * (lot.qty / lot.fullQty), shares, dividends: income(lot.spans, lot.qty / lot.fullQty, last.day) });
      } else reason = `Needs a price for ${lot.code} after this buy.`;
    }
    return score(trade, parts, index, reason, 'buy', parts.length > 0 && known(lot.spans));
  });

  const sells = trades.filter((t) => t.type === 'Sell').map((trade): TradeResult => {
    const last = latest.get(trade.code);
    if (!last || last.day <= trade.day) return unknown(trade, `Needs a price for ${trade.code} after this sale.`);
    const shares = -trade.qty * unitGrowth(trade.code, trade.day, last.day) * last.price;
    const spans = [{ code: trade.code, from: trade.day, units: -trade.qty }];
    return score(trade, [{ day: last.day, cost: -trade.value, shares, dividends: income(spans, 1, last.day) }], index, null, 'sell', known(spans));
  });

  const holdings = [...names].map(([code, name]) => ({ code, name, qty: held(code), lastPrice: latest.get(code) ?? null, splits: splits.get(code) ?? [] }));
  return { buys, sells, holdings, warnings, noDividends: [...noDividends].sort() };
}

function unknown(trade: Trade, reason: string): TradeResult {
  return { trade, verdict: 'unknown', measured: 0, shares: 0, dividends: 0, index: 0, difference: 0, years: 0, measuredTo: null, flipYield: null, reason };
}

function score(
  trade: Trade,
  parts: { day: Day; cost: number; shares: number; dividends: number }[],
  line: IndexLine,
  reason: string | null,
  side: 'buy' | 'sell',
  dividendsKnown: boolean,
): TradeResult {
  let measured = 0;
  let shares = 0;
  let dividends = 0;
  let index = 0;
  let weightedYears = 0;
  let measuredTo: Day | null = null;
  for (const p of parts) {
    const growth = line.growth(trade.day, p.day);
    if (growth == null) { reason = 'The index data doesn’t cover these dates.'; continue; }
    measured += p.cost;
    shares += p.shares + p.dividends;
    dividends += p.dividends;
    index += p.cost * growth;
    weightedYears += p.cost * yearsBetween(trade.day, p.day);
    measuredTo = Math.max(measuredTo ?? p.day, p.day);
  }
  if (measured <= 0) return unknown(trade, reason ?? 'Nothing to measure.');
  const years = weightedYears / measured;
  // A buy is good when the shares beat the index. A sale is good when they went on to lag it.
  const difference = side === 'buy' ? shares - index : index - shares;
  const early = years < MIN_YEARS;
  // Missing dividends would add to the shares, so they only matter where the shares are behind.
  const flipYield = !dividendsKnown && !early && shares > 0 && shares < index ? (index / shares) ** (1 / years) - 1 : null;
  const open = flipYield != null && flipYield <= PLAUSIBLE_YIELD;
  const verdict: Verdict = early ? 'early' : open ? 'dividends' : difference >= 0 ? 'win' : 'loss';
  return { trade, verdict, measured, shares, dividends, index, difference, years, measuredTo, flipYield, reason };
}
