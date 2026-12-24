import { isSample, startingFiles } from '@dataset';
import type { PricePoint, Weights } from '../engine/types';
import type { Files } from './files';

/** Everything one person's portfolio needs. A database per login can replace this file later. */
export interface Saved {
  files: Files;
  /** Prices typed in on the Data page. */
  typedPrices: PricePoint[];
  weights: Weights;
  sample: boolean;
}

const KEY = isSample ? 'portfolio-check:v1' : 'portfolio-check:private:v1';

export const startingState = (): Saved => ({
  files: startingFiles,
  typedPrices: [],
  weights: { us: 60, asx: 40 },
  sample: isSample,
});

export function load(): Saved {
  try {
    const text = localStorage.getItem(KEY);
    if (text) return { ...startingState(), ...(JSON.parse(text) as Partial<Saved>) };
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
  } catch {
    // Nothing was saved.
  }
}
