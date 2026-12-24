import { useState } from 'react';
import { formatDay } from '../engine/dates';
import type { TradeCheck, TradeResult, Verdict } from '../engine/tradeCheck';
import type { Weights } from '../engine/types';
import { blendName, money, percent, signedMoney } from './format';

type Side = 'buys' | 'sells';
type Sort = 'date' | 'best' | 'worst';

const LABELS: Record<Side, Record<Verdict, string>> = {
  buys: { win: '▲ Beat your index', loss: '▼ Behind your index', dividends: 'Depends on dividends', early: 'Too early to say', unknown: 'Can’t check yet' },
  sells: { win: '▲ Good sale', loss: '▼ Shares did better', dividends: 'Depends on dividends', early: 'Too early to say', unknown: 'Can’t check yet' },
};

function dividendNote(side: Side, r: TradeResult): string | null {
  if (r.flipYield == null) return null;
  const y = percent(r.flipYield);
  return side === 'buys' ? `Level if dividends were ${y} a year` : `Good call if dividends were under ${y} a year`;
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function Trades({ check, weights }: { check: TradeCheck; weights: Weights }) {
  const [side, setSide] = useState<Side>('buys');
  const [sort, setSort] = useState<Sort>('date');
  const results = check[side];
  const tally = (v: Verdict) => results.filter((r) => r.verdict === v).length;
  const early = tally('early');
  const missing = tally('unknown');
  const rank = (r: TradeResult) => (r.verdict === 'unknown' ? null : r.difference);
  const rows = [...results].sort((a, b) => {
    if (sort === 'date') return b.trade.day - a.trade.day || b.trade.id - a.trade.id;
    const ra = rank(a);
    const rb = rank(b);
    if (ra == null || rb == null) return Number(ra == null) - Number(rb == null);
    return sort === 'best' ? rb - ra : ra - rb;
  });

  return (
    <>
      <div className="tabs small" role="group" aria-label="Which trades">
        <button type="button" aria-pressed={side === 'buys'} onClick={() => setSide('buys')}>Buys</button>
        <button type="button" aria-pressed={side === 'sells'} onClick={() => setSide('sells')}>Sales</button>
      </div>
      <h2 className="answer">
        {side === 'buys' ? `${count(tally('win'), 'buy')} beat your index, ${tally('loss')} fell behind` : `${count(tally('win'), 'sale')} ${tally('win') === 1 ? 'was a good call' : 'were good calls'}, ${tally('loss')} ${tally('loss') === 1 ? 'wasn’t' : 'weren’t'}`}
      </h2>
      <p className="muted">
        {tally('dividends') > 0 && `${count(tally('dividends'), 'other trade')} ${tally('dividends') === 1 ? 'depends' : 'depend'} on dividends we don’t have.`}
        {(missing > 0 || early > 0) && ` Not judged: ${[missing && `${count(missing, 'trade')} missing a price or cost`, early && `${count(early, 'trade')} measured over less than three months`].filter(Boolean).join(', ')}.`}
        {side === 'buys' ? ` Compared with the same money in ${blendName(weights)}.` : ` A sale is a good call when the shares went on to do worse than ${blendName(weights)}.`}
      </p>
      {check.noDividends.length > 0 && (
        <p className="notice"><strong>Dividends are missing for {check.noDividends.join(', ')}.</strong> Trades in those shares are marked “Depends on dividends” when a yield of 8% a year or less would change the answer.</p>
      )}
      <label className="sort">Sort by{' '}
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="date">Newest first</option>
          <option value="best">Best first</option>
          <option value="worst">Worst first</option>
        </select>
      </label>
      <div className="card scroll">
        <table>
          <thead>
            <tr>
              <th>{side === 'buys' ? 'Bought' : 'Sold'}</th><th>Result</th><th className="n">Difference</th>
              <th className="n">Amount</th><th className="n">Shares became</th><th className="n">Index became</th><th>Measured to</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.trade.id}>
                <td><strong>{r.trade.code}</strong> {formatDay(r.trade.day)}<small>{r.trade.name}{r.trade.type === 'Reinvestment' ? ', reinvested dividend' : ''}</small></td>
                <td><span className={`verdict ${r.verdict}`}>{LABELS[side][r.verdict]}</span><small>{r.verdict === 'unknown' ? r.reason : dividendNote(side, r)}</small></td>
                {r.verdict === 'unknown' ? <td className="n" colSpan={5} /> : (
                  <>
                    <td className="n"><strong>{signedMoney(r.difference)}</strong></td>
                    <td className="n">{money(r.measured)}{r.reason && <small>of {money(Math.abs(r.trade.value))}</small>}</td>
                    <td className="n">{money(r.shares)}{r.dividends >= 0.5 && <small>{money(r.dividends)} from dividends</small>}</td>
                    <td className="n">{money(r.index)}</td>
                    <td>{formatDay(r.measuredTo!)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="notes">
        <summary>How this is worked out</summary>
        <p>Buys: each buy is compared with the same money in your index from the same day. Shares you later sold are measured to the day you sold them, oldest shares first. Shares you still hold are measured to the latest price available.</p>
        <p>Sales: your sale money goes into your index on the day you sold, and is compared with what the shares would have been worth at the latest price available.</p>
        <p>Dividends: each one goes into your index on its ex-dividend date, so both sides stay invested. Franking credits are left out of both sides here when the index file allows it, and tax isn’t included.</p>
        <p>Brokerage is included for your trades. When there is no current price, the latest price comes from your own later trades in that share, so check the “Measured to” date. Trades measured over less than three months aren’t judged. Shares received in a spin-off aren’t added back to the original buy.</p>
      </details>
    </>
  );
}
