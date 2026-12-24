import { parseDividends, parseMarket, parsePrices, parseTrades, parseValuations } from '../engine/csv';
import type { Dataset } from '../engine/types';

export const FILE_KINDS = ['trades', 'market', 'valuation', 'prices', 'dividends'] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/** The raw CSV text of each file. Empty when not supplied. */
export type Files = Record<FileKind, string>;

export const NO_FILES: Files = { trades: '', market: '', valuation: '', prices: '', dividends: '' };

const PARSERS = { trades: parseTrades, market: parseMarket, valuation: parseValuations, prices: parsePrices, dividends: parseDividends };

export const checkFile = (kind: FileKind, text: string): string[] => PARSERS[kind](text).errors;

export function readFiles(files: Files): Dataset {
  return {
    trades: files.trades ? parseTrades(files.trades).data : [],
    market: files.market ? parseMarket(files.market).data : { days: [], levels: {}, cashLevels: {} },
    valuations: files.valuation ? parseValuations(files.valuation).data : [],
    prices: files.prices ? parsePrices(files.prices).data : [],
    dividends: files.dividends ? parseDividends(files.dividends).data : [],
  };
}
