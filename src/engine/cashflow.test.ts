import { describe, expect, it } from 'vitest';
import { expectedIncome, firstYearCovered, incomeByFinancialYear } from './cashflow';
import { parseDay } from './dates';
import { project } from './projection';
import type { Holding } from './tradeCheck';

const day = (s: string) => parseDay(s)!;
const holding = (code: string, qty: number, price: number, splits: Holding['splits'] = []): Holding =>
  ({ code, name: code, qty, lastPrice: { day: day('2024-01-01'), price }, splits });
const paid = (code: string, date: string, amount: number) => ({ code, day: day(date), amount });

describe('expected income', () => {
  const asOf = day('2024-01-01');
  it('averages the chosen years for the units held now', () => {
    const pays = [paid('A', '2019-06-01', 9), paid('A', '2022-06-01', 1), paid('A', '2023-03-01', 2), paid('A', '2023-09-01', 3)];
    expect(expectedIncome([holding('A', 10, 50)], pays, asOf, 1)[0]).toMatchObject({ value: 500, income: 50 });
    expect(expectedIncome([holding('A', 10, 50)], pays, asOf, 2)[0]!.income).toBeCloseTo(30);
  });
  it('restates dividends paid before a split', () => {
    const h = holding('A', 100, 5, [{ day: day('2023-06-01'), ratio: 10 }]);
    expect(expectedIncome([h], [paid('A', '2023-03-01', 10), paid('A', '2023-09-01', 1)], asOf, 1)[0]!.income).toBeCloseTo(200);
  });
  it('averages a short record over the years it covers', () => {
    expect(expectedIncome([holding('A', 1, 5)], [paid('A', '2022-06-01', 4), paid('A', '2023-06-01', 4)], asOf, 5)[0]!.income).toBeCloseTo(4);
  });
  it('tells unknown from none, and ignores sold shares', () => {
    const list = expectedIncome([holding('A', 1, 5), holding('B', 1, 5), holding('C', 0, 5)], [paid('A', '2020-01-01', 0)], asOf, 3);
    expect(list.map((h) => [h.code, h.income])).toEqual([['A', 0], ['B', null]]);
  });
});

describe('income by financial year', () => {
  it('splits running totals at 30 June and marks the current year', () => {
    const v = (date: string, dividends: number) => ({ day: day(date), portfolio: 0, dividends, franking: 0 });
    expect(incomeByFinancialYear([v('2023-06-30', 100), v('2023-07-01', 100), v('2024-06-30', 350), v('2024-07-01', 360)])).toEqual([
      { year: 2023, dividends: 100, partial: false },
      { year: 2024, dividends: 250, partial: false },
      { year: 2025, dividends: 10, partial: true },
    ]);
  });
});

describe('covering living costs', () => {
  const points = project(1000, { annualReturn: 0.1, contribution: 0, frequency: 'month', years: 10, inflation: 0, growContribution: false, todaysDollars: true });
  it('finds the first year the income is enough', () => {
    expect(firstYearCovered(points, 0.05, 50)).toBe(0);
    expect(firstYearCovered(points, 0.05, 60)).toBe(2);
    expect(firstYearCovered(points, 0.05, 60, 'low')).toBe(3);
    expect(firstYearCovered(points, 0.05, 1000)).toBeNull();
  });
});
