import { formatDay, yearOf } from '../engine/dates';
import type { Comparison } from '../engine/portfolio';
import { blendName, money, percent } from './format';
import type { Weights } from '../engine/types';
import { LineChart, type ChartRow } from './LineChart';

export function Overview({ comparison, weights }: { comparison: Comparison; weights: Weights }) {
  const last = comparison.points.at(-1)!;
  const gap = last.portfolio - last.index;
  const { portfolioRate, indexRate } = comparison;
  const rows: ChartRow[] = comparison.points.map(({ day, portfolio, index, ownMoney }) => ({ day, label: formatDay(day), values: { portfolio, index, ownMoney } }));
  const yearEnds = rows.filter((r, i) => yearOf(r.day) !== (rows[i + 1] && yearOf(rows[i + 1]!.day)));
  return (
    <>
      <h2 className="answer">
        {gap >= 0 ? 'You’re ahead of your index by ' : 'You’re behind your index by '}<span>{money(Math.abs(gap))}</span>
      </h2>
      <p className="muted">At {formatDay(last.day)}, against {blendName(weights)}.</p>
      <div className="tiles">
        <div className="tile"><div>Your portfolio</div><b>{money(last.portfolio)}</b><small>{portfolioRate == null ? 'Less than a year of data' : `${percent(portfolioRate)} a year on your money`}</small></div>
        <div className="tile"><div>Same money in your index</div><b>{money(last.index)}</b><small>{indexRate == null ? 'Less than a year of data' : `${percent(indexRate)} a year on your money`}</small></div>
        <div className="tile"><div>Your own money in</div><b>{money(last.ownMoney)}</b><small>Buys less sales, dividends and franking credits</small></div>
      </div>
      <section className="card">
        <LineChart rows={rows} tableRows={yearEnds} description="Portfolio value over time against the same money in your index."
          series={[
            { key: 'portfolio', name: 'Your portfolio', tone: 'main' },
            { key: 'index', name: 'Same money in your index', tone: 'second' },
            { key: 'ownMoney', name: 'Your own money in', tone: 'plain' },
          ]} />
      </section>
      <details className="notes">
        <summary>How this is worked out</summary>
        <p>Every time you put money in or took money out, the same amount goes into or out of your index on the same day. Dividends and franking credits count as money you took out, until you buy shares with them.</p>
        <p>Your index is a total return index, so its dividends are reinvested. It is reset to your chosen split at the start of each month and pays no brokerage or tax.</p>
      </details>
    </>
  );
}
