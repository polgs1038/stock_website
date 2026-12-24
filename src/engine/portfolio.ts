import { yearsBetween } from './dates';
import type { IndexLine } from './blend';
import type { Day, Trade, Valuation } from './types';

export interface Flow {
  day: Day;
  amount: number;
}

export interface ComparisonPoint {
  day: Day;
  portfolio: number;
  index: number;
  ownMoney: number;
}

export interface Comparison {
  points: ComparisonPoint[];
  /** Yearly return on the money actually invested, or null under a year. */
  portfolioRate: number | null;
  indexRate: number | null;
}

/**
 * The investor's own money going in (+) or out (-). Dividends and franking credits count as
 * money out, because they left the holdings. Buying more shares with them is money back in.
 * Mergers, splits and consolidations move no cash.
 */
export function ownMoneyFlows(trades: Trade[], valuations: Valuation[]): Flow[] {
  const flows: Flow[] = trades
    .filter((t) => (t.type === 'Buy' || t.type === 'Sell' || t.type === 'Reinvestment') && t.value !== 0)
    .map((t) => ({ day: t.day, amount: t.value }));
  let paid = 0;
  for (const v of valuations) {
    const income = v.dividends + v.franking;
    if (income !== paid) flows.push({ day: v.day, amount: paid - income });
    paid = income;
  }
  return flows.sort((a, b) => a.day - b.day);
}

/** The yearly rate that grows the flows into the closing value. */
export function moneyWeightedRate(flows: Flow[], endDay: Day, endValue: number): number | null {
  const first = flows[0];
  if (!first || yearsBetween(first.day, endDay) < 1) return null;
  const gap = (rate: number) =>
    flows.reduce((sum, f) => sum + f.amount * (1 + rate) ** yearsBetween(f.day, endDay), 0) - endValue;
  let lo = -0.95;
  let hi = 5;
  if (gap(lo) > 0 || gap(hi) < 0) return null;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (gap(mid) > 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Puts the same money into the index on the same days. Null if the index doesn't cover the period. */
export function compareWithIndex(trades: Trade[], valuations: Valuation[], index: IndexLine): Comparison | null {
  const last = valuations.at(-1);
  if (!last) return null;
  const flows = ownMoneyFlows(trades, valuations).filter((f) => f.day <= last.day);
  const points: ComparisonPoint[] = [];
  let next = 0;
  let units = 0;
  let ownMoney = 0;
  for (const v of valuations) {
    for (; next < flows.length && flows[next]!.day <= v.day; next++) {
      const f = flows[next]!;
      const level = index.at(f.day);
      if (level == null) return null;
      units += f.amount / level;
      ownMoney += f.amount;
    }
    const level = index.at(v.day);
    if (level == null) return null;
    points.push({ day: v.day, portfolio: v.portfolio, index: units * level, ownMoney });
  }
  return {
    points,
    portfolioRate: moneyWeightedRate(flows, last.day, last.portfolio),
    indexRate: moneyWeightedRate(flows, last.day, points.at(-1)!.index),
  };
}
