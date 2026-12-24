/** Days since 1 Jan 1970, so dates compare and subtract as plain numbers. */
export type Day = number;

export type TradeType = 'Buy' | 'Sell' | 'Reinvestment' | 'Split' | 'Consolidation' | 'Merge (Cancel)' | 'Merge buy';

export interface Trade {
  id: number;
  code: string;
  name: string;
  day: Day;
  type: TradeType;
  /** Change in units held. Negative for sells, consolidations and cancelled units. */
  qty: number;
  /** AUD per unit as traded, before brokerage. Null when the file gives none. */
  price: number | null;
  /** AUD including brokerage. Positive for money in, negative for money out. */
  value: number;
  group: string;
}

/** Total return index levels on the dates given. Only the ratio between two dates matters. */
export interface Market {
  days: Day[];
  levels: Record<string, number[]>;
  /** The same indexes without franking credits, where they are given separately. */
  cashLevels: Record<string, number[]>;
}

/** Portfolio value on each date, with dividends and franking credits received so far. */
export interface Valuation {
  day: Day;
  portfolio: number;
  dividends: number;
  franking: number;
}

export interface PricePoint {
  code: string;
  day: Day;
  price: number;
}

/** A cash dividend in AUD for each unit held, by ex-dividend date. An amount of 0 records that a share pays none. */
export interface Dividend {
  code: string;
  day: Day;
  amount: number;
}

export interface Dataset {
  trades: Trade[];
  market: Market;
  valuations: Valuation[];
  prices: PricePoint[];
  dividends: Dividend[];
}

/** Share of each index in the blend. Weights are scaled to add to 1. */
export type Weights = Record<string, number>;
