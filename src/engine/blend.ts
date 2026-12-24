import { monthOf } from './dates';
import type { Day, Market, Weights } from './types';

/** How far past the last index date a level is still used, to cover weekends and holidays. */
const GRACE_DAYS = 7;

export class IndexLine {
  readonly days: Day[];
  readonly levels: number[];

  constructor(days: Day[], levels: number[]) {
    this.days = days;
    this.levels = levels;
  }

  /** The last day a level can be used for, or null with no data. */
  get end(): Day | null {
    const last = this.days.at(-1);
    return last == null ? null : last + GRACE_DAYS;
  }

  /** Level on a day. Between two known dates it is interpolated; outside the data it is null. */
  at(day: Day): number | null {
    const { days, levels } = this;
    const last = days.length - 1;
    if (last < 0 || day < days[0]! || day > days[last]! + GRACE_DAYS) return null;
    if (day >= days[last]!) return levels[last]!;
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (days[mid]! <= day) lo = mid;
      else hi = mid;
    }
    const share = (day - days[lo]!) / (days[hi]! - days[lo]!);
    return levels[lo]! * (levels[hi]! / levels[lo]!) ** share;
  }

  /** Growth factor between two days, or null if either is outside the data. */
  growth(from: Day, to: Day): number | null {
    const a = this.at(from);
    const b = this.at(to);
    return a == null || b == null ? null : b / a;
  }
}

/**
 * One index made from several, reset to the chosen weights at the first date of each month.
 * Pass franking = false to leave franking credits out where the data allows it.
 * Between resets each part drifts with its own market, as it would in a real portfolio.
 */
export function blend(market: Market, weights: Weights, franking = true): IndexLine {
  const parts = Object.entries(weights).filter(([, w]) => w > 0);
  const total = parts.reduce((sum, [, w]) => sum + w, 0);
  if (!total) throw new Error('At least one index needs a weight above zero.');
  const series = parts.map(([key, w]) => {
    const levels = (franking ? undefined : market.cashLevels[key]) ?? market.levels[key];
    if (!levels) throw new Error(`No data for the index "${key}".`);
    return { levels, weight: w / total };
  });

  const out: number[] = [];
  let resetIndex = 0;
  let resetLevel = 1;
  market.days.forEach((day, i) => {
    const level = resetLevel * series.reduce((sum, s) => sum + s.weight * (s.levels[i]! / s.levels[resetIndex]!), 0);
    out.push(level);
    if (i > 0 && monthOf(day) !== monthOf(market.days[i - 1]!)) {
      resetIndex = i;
      resetLevel = level;
    }
  });
  return new IndexLine(market.days, out);
}
