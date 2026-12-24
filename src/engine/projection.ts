export type Frequency = 'week' | 'fortnight' | 'month';

export interface Plan {
  /** Yearly return before inflation, such as 0.07. Assumes dividends are reinvested. */
  annualReturn: number;
  contribution: number;
  frequency: Frequency;
  years: number;
  inflation: number;
  /** Raise the contribution with inflation once a year. */
  growContribution: boolean;
  /** Show amounts at today's prices. */
  todaysDollars: boolean;
}

export interface ProjectionPoint {
  year: number;
  value: number;
  /** The same plan with a lower and a higher return. */
  low: number;
  high: number;
  /** Starting value plus contributions so far. */
  putIn: number;
}

const PER_YEAR: Record<Frequency, number> = { week: 52, fortnight: 26, month: 12 };

/** How far the low and high cases sit from the chosen return. */
export const RETURN_SPREAD = 0.02;

/** One point a year, starting from today. Contributions are spread evenly and added at each month's end. */
export function project(start: number, plan: Plan): ProjectionPoint[] {
  const rates = [plan.annualReturn, plan.annualReturn - RETURN_SPREAD, plan.annualReturn + RETURN_SPREAD];
  const monthly = rates.map((r) => (1 + r) ** (1 / 12));
  const values = rates.map(() => start);
  let putIn = start;
  const points: ProjectionPoint[] = [{ year: 0, value: start, low: start, high: start, putIn: start }];
  for (let year = 1; year <= plan.years; year++) {
    const raise = plan.growContribution ? (1 + plan.inflation) ** (year - 1) : 1;
    const add = ((plan.contribution * PER_YEAR[plan.frequency]) / 12) * raise;
    for (let month = 1; month <= 12; month++) {
      monthly.forEach((growth, i) => { values[i] = values[i]! * growth + add; });
      // In today's dollars, each contribution counts at what it was worth when it was made.
      putIn += plan.todaysDollars ? add / (1 + plan.inflation) ** (year - 1 + month / 12) : add;
    }
    const deflate = plan.todaysDollars ? (1 + plan.inflation) ** year : 1;
    points.push({ year, value: values[0]! / deflate, low: values[1]! / deflate, high: values[2]! / deflate, putIn });
  }
  return points;
}
