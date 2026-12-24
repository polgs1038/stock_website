import type { Day } from './types';

const MS = 86_400_000;

function fromParts(y: number, m: number, d: number): Day | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  const valid = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return valid ? date.getTime() / MS : null;
}

/** Reads 2024-06-30 and the Australian 30/06/2024. */
export function parseDay(text: string): Day | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text.trim());
  if (iso) return fromParts(+iso[1]!, +iso[2]!, +iso[3]!);
  const au = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (au) return fromParts(+au[3]!, +au[2]!, +au[1]!);
  return null;
}

export const isoDay = (day: Day): string => new Date(day * MS).toISOString().slice(0, 10);

const FORMAT = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const formatDay = (day: Day): string => FORMAT.format(new Date(day * MS));

/** Counts months, so two days share a month when their numbers match. */
export function monthOf(day: Day): number {
  const d = new Date(day * MS);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

export const yearOf = (day: Day): number => new Date(day * MS).getUTCFullYear();

export const yearsBetween = (from: Day, to: Day): number => (to - from) / 365.25;
