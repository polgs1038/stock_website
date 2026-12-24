import dividends from '../../sample/dividends.csv?raw';
import market from '../../sample/market.csv?raw';
import prices from '../../sample/prices.csv?raw';
import trades from '../../sample/trades.csv?raw';
import valuation from '../../sample/valuation.csv?raw';
import type { Files } from './files';

export const startingFiles: Files = { trades, market, valuation, prices, dividends };
export const isSample = true;
