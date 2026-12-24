import { describe, expect, it } from 'vitest';
import { project, type Plan } from './projection';

const plan: Plan = { annualReturn: 0.07, contribution: 0, frequency: 'month', years: 10, inflation: 0, growContribution: false, todaysDollars: false };

describe('projection', () => {
  it('compounds a starting amount yearly', () => {
    const points = project(1000, plan);
    expect(points).toHaveLength(11);
    expect(points[0]).toEqual({ year: 0, value: 1000, low: 1000, high: 1000, putIn: 1000 });
    expect(points[10]!.value).toBeCloseTo(1000 * 1.07 ** 10);
    expect(points[10]!.low).toBeCloseTo(1000 * 1.05 ** 10);
    expect(points[10]!.high).toBeCloseTo(1000 * 1.09 ** 10);
  });
  it('matches the annuity formula for regular contributions', () => {
    const end = project(0, { ...plan, contribution: 500 }).at(-1)!;
    const monthly = 1.07 ** (1 / 12) - 1;
    expect(end.value).toBeCloseTo((500 * ((1 + monthly) ** 120 - 1)) / monthly, 4);
    expect(end.putIn).toBeCloseTo(60_000);
  });
  it('handles a zero return and weekly or fortnightly amounts', () => {
    const flat = { ...plan, annualReturn: 0, years: 1 };
    expect(project(0, { ...flat, contribution: 100, frequency: 'week' })[1]!.value).toBeCloseTo(5200);
    expect(project(0, { ...flat, contribution: 100, frequency: 'fortnight' })[1]!.value).toBeCloseTo(2600);
  });
  it('raises contributions once a year', () => {
    const points = project(0, { ...plan, annualReturn: 0, contribution: 100, inflation: 0.1, growContribution: true, years: 2 });
    expect(points[1]!.value).toBeCloseTo(1200);
    expect(points[2]!.value).toBeCloseTo(1200 + 1320);
  });
  it('takes inflation out for today’s dollars', () => {
    const real = { ...plan, annualReturn: 0.05, inflation: 0.05, todaysDollars: true };
    expect(project(1000, real).at(-1)!.value).toBeCloseTo(1000);
    // Earning exactly inflation gives no growth on top of what was put in.
    const end = project(1000, { ...real, contribution: 200 }).at(-1)!;
    expect(end.value).toBeCloseTo(end.putIn);
  });
});
