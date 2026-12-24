import { isSample, startingFiles } from '@dataset';
import type { Plan } from '../engine/projection';
import type { PricePoint, Weights } from '../engine/types';
import { NO_FILES, type FileKind, type Files } from './files';

export interface CashPlan {
  /** Yearly living costs in today's dollars. Null until the person enters their own. */
  living: number | null;
  /** Share of the portfolio taken out each year in the drawing case. */
  drawRate: number;
  /** Estimate dividends from each share's own growth, or from an average of past years. */
  basis: 'growth' | 'average';
  /** Years of past dividends to average. */
  averageYears: number;
}

/** What one person has changed. A database per login can replace this file later. */
export interface Saved {
  /** Files the person imported. Anything else comes from the starting data, so updates to that still show. */
  imported: Partial<Files>;
  /** Prices typed in on the Data page. */
  typedPrices: PricePoint[];
  weights: Weights;
  plan: Plan;
  cash: CashPlan;
}

const PREFIX = isSample ? 'portfolio-check' : 'portfolio-check:private';
const KEY = `${PREFIX}:v2`;
const OLD_KEY = `${PREFIX}:v1`;

export const startingState = (): Saved => ({
  imported: {},
  typedPrices: [],
  weights: { us: 60, asx: 40 },
  plan: { annualReturn: 0.07, contribution: 1000, frequency: 'month', years: 20, inflation: 0.025, growContribution: true, todaysDollars: true },
  cash: { living: null, drawRate: 0.04, basis: 'growth', averageYears: 3 },
});

/** Real files are never mixed with the made-up ones, so the first import clears the sample. */
export const showsSample = (state: Saved): boolean => isSample && Object.keys(state.imported).length === 0;
export function currentFiles(state: Saved): Files {
  return { ...(isSample && !showsSample(state) ? NO_FILES : startingFiles), ...state.imported };
}

/** Version 1 saved every file, imported or not. Index levels are dropped, because they came with the page. */
function fromVersion1(text: string): Saved {
  const old = JSON.parse(text) as { files?: Partial<Files>; typedPrices?: PricePoint[]; weights?: Weights; sample?: boolean };
  const state = { ...startingState(), typedPrices: old.typedPrices ?? [], weights: old.weights ?? startingState().weights };
  if (old.sample) return state;
  for (const [kind, file] of Object.entries(old.files ?? {}) as [FileKind, string][]) {
    if (file && file !== startingFiles[kind] && (isSample || kind !== 'market')) state.imported[kind] = file;
  }
  return state;
}

export function load(): Saved {
  try {
    const text = localStorage.getItem(KEY);
    if (text) {
      const start = startingState();
      const saved = JSON.parse(text) as Partial<Saved>;
      return { ...start, ...saved, cash: { ...start.cash, ...saved.cash } };
    }
    const old = localStorage.getItem(OLD_KEY);
    if (old) return fromVersion1(old);
  } catch {
    // Storage can be blocked or damaged. Start fresh instead.
  }
  return startingState();
}

/** Returns false when the browser wouldn't save. */
export function save(state: Saved): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clear(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(OLD_KEY);
  } catch {
    // Nothing was saved.
  }
}
