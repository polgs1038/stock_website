import { describe, expect, it } from 'vitest';
import { expectedIncome, firstYearCovered, growthIncome, growthThenPortfolio, pastIncome, shareOfPortfolio } from './cashflow';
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

describe('growth of each share', () => {
  const asOf = day('2024-01-01');
  const twice = (code: string, totals: Record<number, number>) =>
    Object.entries(totals).flatMap(([y, total]) => [paid(code, `${y}-03-01`, total / 2), paid(code, `${y}-09-01`, total / 2)]);
  const one = (pays: ReturnType<typeof paid>[], splits: Holding['splits'] = [], at = asOf) => growthIncome([holding('A', 10, 50, splits)], pays, at)[0]!;

  it('grows the latest year at the compound rate over five years', () => {
    const r = one(twice('A', { 2018: 50, 2019: 1, 2020: 1.1, 2021: 1.5, 2022: 1.2, 2023: 1.1 ** 4 }));
    expect(r.growth).toBeCloseTo(0.1);
    expect(r.latest).toBeCloseTo(14.641);
    expect(r.ahead.map((v) => +v.toFixed(3))).toEqual([16.105, 17.716, 19.487]);
  });
  it('uses fewer years when the record is short, starting from a full one', () => {
    expect(one([paid('A', '2020-09-01', 9), ...twice('A', { 2021: 1, 2022: 1.3, 2023: 1.21 })]).growth).toBeCloseTo(0.1);
    expect(one(twice('A', { 2023: 1 })).problem).toBe('new');
  });
  it('lets payment dates move by a few days', () => {
    expect(one([paid('A', '2021-12-29', 1), paid('A', '2023-01-04', 1), paid('A', '2023-12-28', 1)])).toMatchObject({ growth: 0, problem: null });
  });
  it('gives no estimate when the schedule changed, a payment is late or nothing is known', () => {
    const regular = twice('A', { 2020: 1, 2021: 1, 2022: 1, 2023: 1 });
    expect(one(regular).problem).toBeNull();
    expect(one([...regular, paid('A', '2023-12-01', 1)])).toMatchObject({ problem: 'changed', latest: null, ahead: [] });
    expect(one(regular, [], day('2024-06-01')).problem).toBe('late');
    expect(one([]).problem).toBe('unknown');
  });
  it('counts a share known to pay nothing as zero', () => {
    expect(one([paid('A', '2020-01-01', 0)])).toMatchObject({ latest: 0, ahead: [0, 0, 0], problem: null });
  });
  it('limits very fast growth, and restates payments from before a split', () => {
    expect(one(twice('A', { 2022: 1, 2023: 3 }))).toMatchObject({ growth: 0.25, capped: true });
    expect(one(twice('A', { 2022: 10, 2023: 1 }), [{ day: day('2023-01-01'), ratio: 10 }]).growth).toBeCloseTo(0);
  });
});

describe('past income', () => {
  it('adds up the 12 months before each point', () => {
    const v = (date: string, dividends: number) => ({ day: day(date), portfolio: 0, dividends, franking: 0 });
    const points = pastIncome([v('2022-01-01', 0), v('2022-07-01', 100), v('2023-02-01', 160), v('2023-09-01', 200), v('2024-01-01', 200)]);
    expect(points).toHaveLength(25);
    expect(points.at(-1)).toEqual({ day: day('2024-01-01'), dividends: 100 });
    expect(points.at(-13)!.dividends).toBe(100);
    expect(points[0]!.dividends).toBe(0);
    expect(pastIncome([])).toEqual([]);
  });
});

describe('covering living costs', () => {
  const points = project(1000, { annualReturn: 0.1, contribution: 0, frequency: 'month', years: 10, inflation: 0, growContribution: false, todaysDollars: true });
  it('finds the first year the income is enough', () => {
    const income = shareOfPortfolio(points, 0.05);
    expect(firstYearCovered(income, 50)).toBe(0);
    expect(firstYearCovered(income, 60)).toBe(2);
    expect(firstYearCovered(income, 60, 'low')).toBe(3);
    expect(firstYearCovered(income, 1000)).toBeNull();
  });
  it('uses the yearly estimates first, less inflation, then grows with the portfolio', () => {
    const income = growthThenPortfolio(points, 100, [110, 121], 0.1);
    expect(income.slice(0, 3).map((p) => p.value)).toEqual([100, 100, 100].map((v) => expect.closeTo(v)));
    expect(income[3]!.value).toBeCloseTo(110);
    expect(income[3]!.low).toBeCloseTo(108);
    expect(income[4]!.high).toBeCloseTo(100 * 1.12 ** 2);
  });
});
