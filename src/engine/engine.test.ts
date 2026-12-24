import { describe, expect, it } from 'vitest';
import { NO_FILES, readFiles } from '../data/files';
import { startingFiles } from '../data/sample';
import { blend, IndexLine } from './blend';
import { parseMarket, parseTrades } from './csv';
import { isoDay, parseDay } from './dates';
import { compareWithIndex } from './portfolio';
import { checkTrades } from './tradeCheck';

const day = (s: string) => parseDay(s)!;
const HEAD = 'code,date,type,qty,price,brokerage,currency,fx\n';
const trades = (body: string) => {
  const parsed = parseTrades(HEAD + body);
  expect(parsed.errors).toEqual([]);
  return parsed.data;
};
/** An index that doubles over 2020, from 100 to 200, and then stays flat. */
const doubling = new IndexLine([day('2020-01-01'), day('2021-01-01'), day('2024-01-01')], [100, 200, 200]);

describe('dates', () => {
  it('reads ISO and Australian dates, and rejects impossible ones', () => {
    expect(isoDay(day('2024-06-30'))).toBe('2024-06-30');
    expect(day('30/06/2024')).toBe(day('2024-06-30'));
    expect(parseDay('2024-02-30')).toBeNull();
    expect(parseDay('06/30/2024')).toBeNull();
  });
});

describe('importing trades', () => {
  it('works out the AUD value with brokerage on the right side', () => {
    const [buy, sell] = trades('abc,2020-01-01,Buy,100,2,10,AUD,\nABC,2020-02-01,Sell,-50,3,10,AUD,\n');
    expect(buy).toMatchObject({ code: 'ABC', value: 210 });
    expect(sell).toMatchObject({ qty: -50, value: -140 });
  });
  it('converts foreign trades, with fx as foreign currency per AUD', () => {
    const [t] = trades('X,2020-01-01,Buy,10,5,10,USD,0.5\n');
    expect(t).toMatchObject({ price: 10, value: 120 });
  });
  it('handles a byte order mark, quoted commas and Windows line ends', () => {
    const { data, errors } = parseTrades('\uFEFFcode,name,date,type,qty,price\r\nA,"Big, Co",1/7/2020,buy,"1,000",$2\r\n');
    expect(errors).toEqual([]);
    expect(data[0]).toMatchObject({ name: 'Big, Co', qty: 1000, value: 2000 });
  });
  it('reports bad rows by line instead of dropping them quietly', () => {
    const { errors } = parseTrades(HEAD + 'A,2020-13-01,Buy,1,1,0,AUD,\nA,2020-01-01,Gift,1,1,0,AUD,\nA,2020-01-01,Buy,1,1,0,USD,\n');
    expect(errors).toHaveLength(3);
    expect(errors[0]).toContain('Line 2');
  });
  it('names missing columns', () => {
    expect(parseTrades('code,date\nA,2020-01-01').errors[0]).toContain('type, qty, price');
  });
});

describe('blended index', () => {
  const market = parseMarket('date,us,asx\n2020-01-01,100,100\n2020-01-15,200,100\n2020-02-03,200,100\n2020-02-20,400,100\n').data;
  it('matches one index when it has all the weight', () => {
    expect(blend(market, { us: 1, asx: 0 }).growth(day('2020-01-01'), day('2020-02-20'))).toBeCloseTo(4);
  });
  it('drifts within a month and resets at the first date of the next', () => {
    const line = blend(market, { us: 60, asx: 40 });
    expect(line.at(day('2020-01-15'))).toBeCloseTo(1.6);
    expect(line.at(day('2020-02-20'))).toBeCloseTo(1.6 * 1.6);
  });
  it('gives no answer outside its dates', () => {
    const line = blend(market, { us: 1 });
    expect(line.at(day('2019-12-31'))).toBeNull();
    expect(line.at(day('2020-02-22'))).toBeCloseTo(4);
    expect(line.at(day('2020-03-20'))).toBeNull();
  });
});

describe('checking buys', () => {
  it('compares a held buy with the index to the latest price', () => {
    const t = trades('A,2020-01-01,Buy,100,10,0,AUD,\n');
    const { buys } = checkTrades(t, [{ code: 'A', day: day('2021-01-01'), price: 25 }], doubling);
    expect(buys[0]).toMatchObject({ verdict: 'win', shares: 2500, flipYield: null });
    expect(buys[0]!.index).toBeCloseTo(2000);
    expect(buys[0]!.difference).toBeCloseTo(500);
  });
  it('gives the dividend yield that would close the gap', () => {
    const t = trades('A,2020-01-01,Buy,100,10,0,AUD,\n');
    const { buys } = checkTrades(t, [{ code: 'A', day: day('2021-01-01'), price: 16 }], doubling);
    expect(buys[0]!.verdict).toBe('loss');
    expect(buys[0]!.flipYield).toBeCloseTo(0.25, 2);
  });
  it('leaves the verdict open when ordinary dividends could change it', () => {
    const t = trades('A,2020-01-01,Buy,100,10,0,AUD,\n');
    const { buys } = checkTrades(t, [{ code: 'A', day: day('2021-01-01'), price: 19 }], doubling);
    expect(buys[0]!.verdict).toBe('dividends');
    expect(buys[0]!.flipYield).toBeCloseTo(0.053, 2);
  });
  it('sells the oldest units first and measures each part to its own date', () => {
    const t = trades('A,2020-01-01,Buy,100,10,0,AUD,\nA,2021-01-01,Buy,100,20,0,AUD,\nA,2022-01-01,Sell,-150,30,0,AUD,\n');
    const { buys, holdings } = checkTrades(t, [{ code: 'A', day: day('2023-01-01'), price: 40 }], doubling);
    expect(buys[0]!.shares).toBeCloseTo(3000);
    expect(buys[1]!.shares).toBeCloseTo(50 * 30 + 50 * 40);
    expect(holdings[0]!.qty).toBeCloseTo(50);
  });
  it('handles splits before and after the price used', () => {
    const t = trades('A,2020-01-01,Buy,10,100,0,AUD,\nA,2020-06-01,Buy,10,120,0,AUD,\nA,2021-06-01,Split,180,,,AUD,\n');
    // Latest price is from before the 10-for-1 split.
    expect(checkTrades(t, [], doubling).buys[0]!.shares).toBeCloseTo(1200);
    // Latest price is from after it.
    expect(checkTrades(t, [{ code: 'A', day: day('2022-01-01'), price: 13 }], doubling).buys[0]!.shares).toBeCloseTo(1300);
  });
  it('carries a buy through a merger', () => {
    const t = parseTrades('code,date,type,qty,price,value_aud\nOLD,2020-01-01,Buy,100,10,1000\nOLD,2021-01-01,Merge (Cancel),-100,15,-1500\nNEW,2021-01-01,Merge buy,50,,1000\n').data;
    const { buys, holdings } = checkTrades(t, [{ code: 'NEW', day: day('2022-01-01'), price: 40 }], doubling);
    expect(buys).toHaveLength(1);
    expect(buys[0]!.shares).toBeCloseTo(2000);
    expect(holdings.find((h) => h.code === 'NEW')!.qty).toBe(50);
  });
  it('says what is missing instead of guessing', () => {
    const t = trades('A,2020-01-01,Buy,1,10,0,AUD,\nB,2020-01-01,Buy,1,0,0,AUD,\nC,2019-01-01,Buy,1,1,0,AUD,\n');
    const { buys } = checkTrades(t, [{ code: 'C', day: day('2021-01-01'), price: 2 }], doubling);
    expect(buys.map((b) => b.verdict)).toEqual(['unknown', 'unknown', 'unknown']);
    expect(buys.map((b) => b.reason)).toEqual([expect.stringContaining('index data'), expect.stringContaining('price for A'), expect.stringContaining('No cost')]);
  });
  it('keeps the earlier price when a newer one is past the index data', () => {
    const t = trades('A,2020-01-01,Buy,1,10,0,AUD,\n');
    const { buys, warnings } = checkTrades(t, [{ code: 'A', day: day('2021-01-01'), price: 25 }, { code: 'A', day: day('2025-01-01'), price: 1 }], doubling);
    expect(buys[0]).toMatchObject({ verdict: 'win', shares: 25 });
    expect(warnings).toHaveLength(1);
  });
  it('gives no verdict on very recent trades', () => {
    const t = trades('A,2020-01-01,Buy,1,10,0,AUD,\n');
    expect(checkTrades(t, [{ code: 'A', day: day('2020-02-01'), price: 20 }], doubling).buys[0]!.verdict).toBe('early');
  });
});

describe('dividends', () => {
  const flat = new IndexLine([day('2020-01-01'), day('2024-01-01')], [100, 100]);
  const paid = (code: string, date: string, amount: number) => ({ code, day: day(date), amount });
  const price = (code: string, date: string, p: number) => ({ code, day: day(date), price: p });

  it('counts dividends between the buy and the end, and grows them with the index', () => {
    const t = trades('A,2020-01-01,Buy,100,10,0,AUD,\n');
    const pays = [paid('A', '2020-01-01', 5), paid('A', '2021-01-01', 1), paid('A', '2023-01-01', 5)];
    const { buys, noDividends } = checkTrades(t, [price('A', '2022-01-01', 10)], doubling, pays);
    expect(buys[0]!.dividends).toBeCloseTo(100);
    expect(buys[0]).toMatchObject({ verdict: 'loss', flipYield: null });
    expect(noDividends).toEqual([]);
    const early = checkTrades(t, [price('A', '2021-01-01', 10)], doubling, [paid('A', '2020-07-02', 1)]).buys[0]!;
    expect(early.dividends).toBeCloseTo(100 * Math.SQRT2, 0);
  });
  it('pays sold units up to the sale only', () => {
    const t = trades('A,2020-01-01,Buy,100,10,0,AUD,\nA,2021-01-01,Sell,-40,10,0,AUD,\n');
    const { buys, sells } = checkTrades(t, [price('A', '2022-01-01', 10)], flat, [paid('A', '2021-01-01', 1), paid('A', '2021-06-01', 1)]);
    expect(buys[0]!.dividends).toBeCloseTo(100 + 60);
    expect(sells[0]!.dividends).toBeCloseTo(40);
  });
  it('follows units through splits and mergers', () => {
    const t = trades('A,2020-01-01,Buy,10,100,0,AUD,\nA,2021-01-01,Split,90,,,AUD,\nA,2022-01-01,Merge (Cancel),-100,10,,AUD,\nB,2022-01-01,Merge buy,50,,,AUD,\n');
    const pays = [paid('A', '2020-06-01', 2), paid('A', '2021-06-01', 0.1), paid('A', '2022-06-01', 9), paid('B', '2022-06-01', 1)];
    expect(checkTrades(t, [price('B', '2023-01-01', 20)], flat, pays).buys[0]!.dividends).toBeCloseTo(20 + 10 + 50);
  });
  it('takes a zero to mean the share pays none', () => {
    const t = trades('A,2020-01-01,Buy,100,10,0,AUD,\n');
    const p = [price('A', '2021-01-01', 19)];
    expect(checkTrades(t, p, doubling, [paid('A', '2020-01-01', 0)]).buys[0]!.verdict).toBe('loss');
    expect(checkTrades(t, p, doubling).noDividends).toEqual(['A']);
  });
  it('can leave franking credits out of the index', () => {
    const market = parseMarket('date,asx,asx_cash\n2020-01-01,100,100\n2020-01-15,110,105\n').data;
    expect(Object.keys(market.levels)).toEqual(['asx']);
    expect(blend(market, { asx: 1 }).at(day('2020-01-15'))).toBeCloseTo(1.1);
    expect(blend(market, { asx: 1 }, false).at(day('2020-01-15'))).toBeCloseTo(1.05);
  });
});

describe('checking sales', () => {
  const t = trades('A,2020-01-01,Buy,100,10,0,AUD,\nA,2020-01-01,Sell,-100,10,0,AUD,\n');
  it('is good when the shares went on to lag the index', () => {
    const { sells } = checkTrades(t, [{ code: 'A', day: day('2021-01-01'), price: 12 }], doubling);
    expect(sells[0]!.verdict).toBe('win');
    expect(sells[0]!.difference).toBeCloseTo(800);
    expect(sells[0]!.flipYield).toBeGreaterThan(0);
  });
  it('is not when the shares went on to beat it', () => {
    const { sells } = checkTrades(t, [{ code: 'A', day: day('2021-01-01'), price: 30 }], doubling);
    expect(sells[0]).toMatchObject({ verdict: 'loss', flipYield: null });
  });
  it('warns when more is sold than held', () => {
    expect(checkTrades(trades('A,2020-01-01,Sell,-1,10,0,AUD,\n'), [], doubling).warnings).toHaveLength(1);
  });
});

describe('portfolio against the index', () => {
  it('puts money in and takes dividends out on the same days', () => {
    const t = trades('A,2020-01-01,Buy,100,10,0,AUD,\n');
    const valuations = [
      { day: day('2020-01-01'), portfolio: 1000, dividends: 0, franking: 0 },
      { day: day('2021-01-01'), portfolio: 1500, dividends: 70, franking: 30 },
    ];
    const result = compareWithIndex(t, valuations, doubling)!;
    expect(result.points[1]!.index).toBeCloseTo(1900);
    expect(result.points[1]!.ownMoney).toBeCloseTo(900);
    expect(result.portfolioRate).toBeCloseTo(0.6, 2);
    expect(result.indexRate).toBeCloseTo(1, 2);
  });
  it('a portfolio that is the index comes out level', () => {
    const data = readFiles(startingFiles);
    const line = blend(data.market, { us: 60, asx: 40 });
    const { points } = compareWithIndex(data.trades, data.valuations, line)!;
    const copy = data.valuations.map((v, i) => ({ ...v, portfolio: points[i]!.index }));
    const again = compareWithIndex(data.trades, copy, line)!;
    expect(again.portfolioRate).toBeCloseTo(again.indexRate!, 10);
  });
});

describe('sample data', () => {
  it('reads cleanly', () => {
    const data = readFiles(startingFiles);
    const { warnings, buys } = checkTrades(data.trades, data.prices, blend(data.market, { us: 1, asx: 1 }));
    expect(warnings).toEqual([]);
    expect(buys.length).toBeGreaterThan(10);
    expect(readFiles(NO_FILES).trades).toEqual([]);
  });
});
