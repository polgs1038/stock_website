import type { ProjectionPoint } from './projection';
import type { Holding } from './tradeCheck';
import type { Day, Dividend, Valuation } from './types';

const YEAR = 365.25;

/** The dividends a share has paid, restated in today's units so a split doesn't distort them. */
const paidPerUnit = (h: Holding, dividends: Dividend[], asOf: Day): { day: Day; amount: number }[] =>
  dividends
    .filter((d) => d.code === h.code && d.day <= asOf)
    .map((d) => ({ day: d.day, amount: d.amount / h.splits.filter((s) => s.day > d.day).reduce((r, s) => r * s.ratio, 1) }));

export interface HoldingIncome {
  code: string;
  name: string;
  qty: number;
  value: number;
  /** AUD a year on the units held now, or null when the share's dividends aren't known. */
  income: number | null;
}

/**
 * What the shares held now would pay in a year, if each pays its average over the last few years.
 */
export function expectedIncome(holdings: Holding[], dividends: Dividend[], asOf: Day, years: number): HoldingIncome[] {
  return holdings
    .filter((h) => h.qty > 0)
    .map((h) => {
      const value = h.qty * (h.lastPrice?.price ?? 0);
      const known = paidPerUnit(h, dividends, asOf);
      if (!known.length) return { code: h.code, name: h.name, qty: h.qty, value, income: null };
      // A share with a shorter record is averaged over the whole years it covers.
      const record = Math.max(1, Math.ceil((asOf - Math.min(...known.map((d) => d.day))) / YEAR));
      const span = Math.min(years, record);
      const perUnit = known
        .filter((d) => d.day > asOf - span * YEAR)
        .reduce((sum, d) => sum + d.amount, 0) / span;
      return { code: h.code, name: h.name, qty: h.qty, value, income: perUnit * h.qty };
    })
    .sort((a, b) => (b.income ?? -1) - (a.income ?? -1));
}

/** Years of dividends used to measure growth, and how many years ahead that growth is used. */
export const GROWTH_HISTORY = 5;
export const GROWTH_YEARS = 3;
/** One unusually large payout can look like huge growth, so faster growth than this isn't carried forward. */
export const GROWTH_CAP = 0.25;
/** Days a payment can move from one year to the next and still count as on schedule. */
const DRIFT = 15;
const LATE = 45;

/** Why a share gets no estimate: no dividend data, under two years of it, a changed schedule, or a missed payment. */
export type NoEstimate = 'unknown' | 'new' | 'changed' | 'late';

export interface GrowthIncome {
  code: string;
  name: string;
  value: number;
  /** AUD paid in the latest year on the units held now, or null when there is no estimate. */
  latest: number | null;
  /** Yearly dividend growth used, after the cap. */
  growth: number;
  capped: boolean;
  /** AUD in each of the next GROWTH_YEARS years on the units held now. Empty when there is no estimate. */
  ahead: number[];
  problem: NoEstimate | null;
}

/**
 * Grows each share's latest year of dividends at its own compound rate over up to five years.
 * A share is left out when the payments in its latest year don't match its usual number.
 */
export function growthIncome(holdings: Holding[], dividends: Dividend[], asOf: Day): GrowthIncome[] {
  return holdings
    .filter((h) => h.qty > 0)
    .map((h) => {
      const share = { code: h.code, name: h.name, value: h.qty * (h.lastPrice?.price ?? 0) };
      const none = (problem: NoEstimate): GrowthIncome => ({ ...share, latest: null, growth: 0, capped: false, ahead: [], problem });
      const known = paidPerUnit(h, dividends, asOf);
      if (!known.length) return none('unknown');
      const paid = known.filter((d) => d.amount > 0);
      if (!paid.length) return { ...share, latest: 0, growth: 0, capped: false, ahead: Array<number>(GROWTH_YEARS).fill(0), problem: null };

      // Years count back from the latest payment, so a payment a few days early or late stays in its own year.
      const last = Math.max(...paid.map((d) => d.day));
      const yearsBack = (day: Day) => Math.floor((last + DRIFT - day) / YEAR);
      const span = Math.min(GROWTH_HISTORY, yearsBack(Math.min(...paid.map((d) => d.day))) + 1);
      if (span < 2) return none('new');
      const years = Array.from({ length: span }, (_, k) => {
        const inYear = paid.filter((d) => yearsBack(d.day) === k);
        return { count: new Set(inYear.map((d) => d.day)).size, total: inYear.reduce((sum, d) => sum + d.amount, 0) };
      });
      const latest = years[0]!;
      const counts = years.slice(1).map((y) => y.count).sort((a, b) => a - b);
      const usual = (counts[Math.floor((counts.length - 1) / 2)]! + counts[Math.ceil((counts.length - 1) / 2)]!) / 2;
      if (latest.count !== usual) return none('changed');
      if (asOf - last > YEAR / usual + LATE) return none('late');

      // The oldest year can be cut short by where the records start, so begin from a full one.
      const start = years.findLastIndex((y) => y.count === usual);
      const rate = start > 0 ? (latest.total / years[start]!.total) ** (1 / start) - 1 : 0;
      const growth = Math.min(rate, GROWTH_CAP);
      const now = latest.total * h.qty;
      return { ...share, latest: now, growth, capped: rate > GROWTH_CAP, ahead: Array.from({ length: GROWTH_YEARS }, (_, i) => now * (1 + growth) ** (i + 1)), problem: null };
    })
    .sort((a, b) => (b.latest ?? -1) - (a.latest ?? -1) || b.value - a.value);
}

export interface PastIncome {
  day: Day;
  /** Dividends received in the 12 months up to this day. */
  dividends: number;
}

/** Yearly dividends month by month, counting back from the latest value. Oldest first. */
export function pastIncome(valuations: Valuation[]): PastIncome[] {
  const first = valuations[0];
  const last = valuations.at(-1);
  if (!first || !last) return [];
  const paidBy = (day: Day) => valuations.findLast((v) => v.day <= day)?.dividends ?? 0;
  const points: PastIncome[] = [];
  for (let month = 0; ; month++) {
    const day = Math.round(last.day - (month * YEAR) / 12);
    if (day < first.day) return points.reverse();
    points.push({ day, dividends: paidBy(day) - paidBy(Math.round(day - YEAR)) });
  }
}

type Case = 'value' | 'low' | 'high';

/** Yearly income in today's dollars, for the chosen return and the lower and higher ones. */
export type IncomePoint = Pick<ProjectionPoint, 'year' | Case>;

/** Income that stays the same share of the portfolio. */
export const shareOfPortfolio = (points: ProjectionPoint[], rate: number): IncomePoint[] =>
  points.map((p) => ({ year: p.year, value: p.value * rate, low: p.low * rate, high: p.high * rate }));

/**
 * The yearly totals in `ahead` first, then growth in line with the portfolio.
 * `points` must be in today's dollars. `latest` and `ahead` are in the dollars of their own year.
 */
export function growthThenPortfolio(points: ProjectionPoint[], latest: number, ahead: number[], inflation: number): IncomePoint[] {
  const known = [latest, ...ahead].map((v, year) => v / (1 + inflation) ** year);
  const join = known.length - 1;
  return points.map((p) => {
    const at = (which: Case) => known[p.year] ?? known[join]! * (points[join]![which] > 0 ? p[which] / points[join]![which] : 1);
    return { year: p.year, value: at('value'), low: at('low'), high: at('high') };
  });
}

/** The first year when income covers the yearly need, or null if none does. */
export function firstYearCovered(points: IncomePoint[], need: number, which: Case = 'value'): number | null {
  return points.find((p) => p[which] >= need)?.year ?? null;
}
