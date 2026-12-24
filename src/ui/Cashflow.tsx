import { expectedIncome, firstYearCovered, pastIncome } from '../engine/cashflow';
import { formatDay, yearOf } from '../engine/dates';
import { project, RETURN_SPREAD, type Plan } from '../engine/projection';
import type { Holding } from '../engine/tradeCheck';
import type { Dividend, Valuation } from '../engine/types';
import type { CashPlan } from '../data/store';
import { money, percent, roughMoney } from './format';
import { LineChart, type ChartRow } from './LineChart';
import { NumberField } from './NumberField';

/** Shown until someone enters their own. It is marked as an example on the page. */
const EXAMPLE_LIVING = 80_000;
const LONGEST = 50;

interface Props {
  holdings: Holding[];
  dividends: Dividend[];
  valuations: Valuation[];
  plan: Plan;
  cash: CashPlan;
  onChange: (cash: CashPlan) => void;
  onEditPlan: () => void;
}

export function Cashflow({ holdings, dividends, valuations, plan, cash, onChange, onEditPlan }: Props) {
  const now = valuations.at(-1)!;
  const set = (change: Partial<CashPlan>) => onChange({ ...cash, ...change });
  const living = cash.living ?? EXAMPLE_LIVING;

  const shares = expectedIncome(holdings, dividends, now.day, cash.averageYears);
  const income = shares.reduce((sum, h) => sum + (h.income ?? 0), 0);
  const unknown = shares.filter((h) => h.income == null && h.value >= 1);
  const rate = now.portfolio > 0 ? income / now.portfolio : 0;

  // Everything here is in today's dollars, so living costs stay level.
  const points = project(now.portfolio, { ...plan, years: LONGEST, todaysDollars: true });
  const year = (n: number | null) => (n == null ? null : yearOf(now.day) + n);
  const byDividends = firstYearCovered(points, rate, living);
  const byDrawing = firstYearCovered(points, cash.drawRate, living);
  const found = [byDividends, byDrawing].filter((n) => n != null);
  const shown = Math.min(LONGEST, Math.max(10, ...found.map((n) => n + 5)));
  const past = pastIncome(valuations);
  const future: ChartRow[] = points.slice(0, shown + 1).map((p) => ({
    day: now.day + p.year * 365.25,
    label: p.year ? `${year(p.year)}, in ${p.year} ${p.year === 1 ? 'year' : 'years'}` : 'Now',
    values: { received: p.year ? undefined : past.at(-1)?.dividends, expected: p.value * rate, draw: p.value * cash.drawRate, living },
  }));
  const history: ChartRow[] = past.slice(0, -1).map((p) => ({ day: p.day, label: `Year to ${formatDay(p.day)}`, values: { received: p.dividends } }));
  // The table shows one past row a year, counting back from now.
  const yearly = history.filter((_, i) => (history.length - i) % 12 === 0);
  const range = (r: number) => {
    const text = (n: number | null) => (n == null ? `not within ${LONGEST} years` : n === 0 ? 'already' : `${year(n)}`);
    return `Returns ${RETURN_SPREAD * 100} points lower: ${text(firstYearCovered(points, r, living, 'low'))}. Higher: ${text(firstYearCovered(points, r, living, 'high'))}.`;
  };
  const when = (n: number | null) => (n == null ? `Not within ${LONGEST} years` : n === 0 ? 'Now' : `${year(n)}`);

  const drawText = percent(cash.drawRate, 1).replace('.0%', '%');

  return (
    <>
      <form className="card fields" onSubmit={(e) => e.preventDefault()}>
        <div>
          <NumberField id="living" label="Living costs a year ($)" value={living} min={1} max={10_000_000} onChange={(v) => set({ living: v })} />
          {cash.living == null && <small className="example">Example amount. Enter your own, in today’s dollars.</small>}
        </div>
        <label htmlFor="average">Expect dividends like the last
          <select id="average" value={cash.averageYears} onChange={(e) => set({ averageYears: +e.target.value })}>
            <option value={1}>1 year</option>
            <option value={3}>3-year average</option>
            <option value={5}>5-year average</option>
          </select>
        </label>
        <NumberField id="draw" label="Or draw each year (%)" value={+(cash.drawRate * 100).toFixed(2)} min={0.1} max={20} onChange={(v) => set({ drawRate: v / 100 })} />
      </form>
      <p className="muted plan-line">
        Uses your projection: {percent(plan.annualReturn, 2).replace(/\.?0+%$/, '%')} a year, adding {money(plan.contribution)} a {plan.frequency}, {percent(plan.inflation, 2).replace(/\.?0+%$/, '%')} inflation.{' '}
        <button type="button" className="link" onClick={onEditPlan}>Change</button>
      </p>

      <h2 className="answer">
        {byDividends == null ? `Dividends alone don’t cover ${money(living)} within ${LONGEST} years`
          : byDividends === 0 ? `Your dividends already cover ${money(living)} a year`
            : <>Dividends could cover {money(living)} a year around <span>{year(byDividends)}</span></>}
      </h2>
      <p className="muted">In today’s dollars and before tax. An estimate from steady returns, not a promise.</p>
      <div className="tiles">
        <div className="tile"><div>Expected dividends now</div><b>{roughMoney(income)} a year</b><small>{percent(rate)} of your portfolio, {percent(income / living, 0)} of your living costs</small></div>
        <div className="tile"><div>Living on dividends only</div><b>{when(byDividends)}</b><small>{range(rate)}</small></div>
        <div className="tile"><div>Drawing {drawText} a year</div><b>{when(byDrawing)}</b><small>Dividends plus selling some shares. {range(cash.drawRate)}</small></div>
      </div>
      <section className="card">
        <h3>Your cashflow, past and future</h3>
        <LineChart rows={[...history, ...future]} tableRows={[...yearly, ...future]} marker={{ day: now.day, label: 'Today' }}
          description="Dividends received each year so far, then expected dividends and drawings against living costs."
          series={[
            { key: 'received', name: 'Dividends received', tone: 'main' },
            { key: 'expected', name: 'Expected dividends', tone: 'main', dashed: true },
            { key: 'draw', name: `Drawing ${drawText} a year`, tone: 'second', dashed: true },
            { key: 'living', name: 'Living costs', tone: 'plain' },
          ]} />
      </section>
      <section className="card gap">
        <h3>Where your dividends should come from</h3>
        {unknown.length > 0 && <p className="muted">No dividend data for {unknown.map((h) => h.code).join(', ')}, so nothing is counted for {unknown.length === 1 ? 'it' : 'them'}.</p>}
        <div className="scroll">
          <table>
            <thead><tr><th>Share</th><th className="n">Expected a year</th><th className="n">Yield now</th><th className="n">Value</th></tr></thead>
            <tbody>
              {shares.filter((h) => h.value >= 1).map((h) => (
                <tr key={h.code}>
                  <td><strong>{h.code}</strong><small>{h.name}</small></td>
                  <td className="n">{h.income == null ? 'Unknown' : money(h.income)}</td>
                  <td className="n">{h.income == null ? '' : percent(h.income / h.value)}</td>
                  <td className="n">{money(h.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <details className="notes">
        <summary>How this is worked out</summary>
        <p>Dividends received: each point on the solid line adds up the 12 months before it, in the dollars of the time and without franking credits. Amounts after today are in today’s dollars.</p>
        <p>Expected dividends: each share you hold now is assumed to pay what it averaged over the years you chose. Fund payouts can swing a lot from year to year, so try the other averages too.</p>
        <p>Future years: your portfolio grows as on the Projection page, with dividends reinvested until you retire. Dividends stay the same share of its value.</p>
        <p>Drawing a set percentage is the usual “FIRE” approach. The common 4% starting point comes from US research into 30-year retirements, so a longer retirement may need less.</p>
        <p>Tax, franking credits, super, the Age Pension and other income aren’t included. The dates also ignore bad years early in retirement, which can matter a lot.</p>
      </details>
    </>
  );
}
