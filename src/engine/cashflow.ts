import { yearOf } from './dates';
import type { ProjectionPoint } from './projection';
import type { Holding } from './tradeCheck';
import type { Day, Dividend, Valuation } from './types';

const YEAR = 365.25;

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
 * Older dividends are restated in today's units, so a split doesn't distort them.
 */
export function expectedIncome(holdings: Holding[], dividends: Dividend[], asOf: Day, years: number): HoldingIncome[] {
  return holdings
    .filter((h) => h.qty > 0)
    .map((h) => {
      const value = h.qty * (h.lastPrice?.price ?? 0);
      const known = dividends.filter((d) => d.code === h.code && d.day <= asOf);
      if (!known.length) return { code: h.code, name: h.name, qty: h.qty, value, income: null };
      // A share with a shorter record is averaged over the whole years it covers.
      const record = Math.max(1, Math.ceil((asOf - Math.min(...known.map((d) => d.day))) / YEAR));
      const span = Math.min(years, record);
      const perUnit = known
        .filter((d) => d.day > asOf - span * YEAR)
        .reduce((sum, d) => sum + d.amount / h.splits.filter((s) => s.day > d.day).reduce((r, s) => r * s.ratio, 1), 0) / span;
      return { code: h.code, name: h.name, qty: h.qty, value, income: perUnit * h.qty };
    })
    .sort((a, b) => (b.income ?? -1) - (a.income ?? -1));
}

export interface YearIncome {
  /** The year it ends in: 2026 is July 2025 to June 2026. */
  year: number;
  dividends: number;
  partial: boolean;
}

/** Dividends received in each Australian financial year, from the running totals. */
export function incomeByFinancialYear(valuations: Valuation[]): YearIncome[] {
  const financialYear = (day: Day) => yearOf(day + 184); // 1 July is 184 days before 1 January.
  const totals = new Map<number, number>();
  for (const v of valuations) totals.set(financialYear(v.day), v.dividends);
  let before = 0;
  const last = valuations.at(-1);
  return [...totals].map(([year, total]) => {
    const dividends = total - before;
    before = total;
    return { year, dividends, partial: last != null && year === financialYear(last.day) };
  });
}

type Case = 'value' | 'low' | 'high';

/** The first projected year when `rate` of the portfolio covers the yearly need, or null if none does. */
export function firstYearCovered(points: ProjectionPoint[], rate: number, need: number, which: Case = 'value'): number | null {
  return points.find((p) => p[which] * rate >= need)?.year ?? null;
}
