import market from '../../sample/market.csv?raw';
import prices from '../../sample/prices.csv?raw';
import trades from '../../sample/trades.csv?raw';
import valuation from '../../sample/valuation.csv?raw';
import type { Files } from './files';

export const startingFiles: Files = { trades, market, valuation, prices };
export const isSample = true;
