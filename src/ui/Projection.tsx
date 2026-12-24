import { formatDay, yearOf } from '../engine/dates';
import { project, RETURN_SPREAD, type Frequency, type Plan } from '../engine/projection';
import type { Valuation } from '../engine/types';
import { money, roughMoney } from './format';
import { LineChart, yearEnds, type ChartRow } from './LineChart';
import { NumberField } from './NumberField';

interface Props {
  /** Portfolio values so far, oldest first. The projection starts from the last one. */
  valuations: Valuation[];
  plan: Plan;
  onChange: (plan: Plan) => void;
}

const RATES = { min: 0, max: 20 };

export function Projection({ valuations, plan, onChange }: Props) {
  const set = (change: Partial<Plan>) => onChange({ ...plan, ...change });
  const latest = valuations.at(-1);
  const from = latest ? { day: latest.day, value: latest.portfolio } : { day: Math.floor(Date.now() / 86_400_000), value: 0 };
  const points = project(from.value, plan);
  const end = points.at(-1)!;
  const future: ChartRow[] = points.map((p) => ({
    day: from.day + p.year * 365.25,
    label: p.year ? `${yearOf(from.day) + p.year}, in ${p.year} ${p.year === 1 ? 'year' : 'years'}` : 'Now',
    values: { past: p.year ? undefined : latest?.portfolio, value: p.value, low: p.low, high: p.high, putIn: p.putIn },
  }));
  // The latest value is the first projected row, so the two lines meet there.
  const history: ChartRow[] = valuations.map((v) => ({ day: v.day, label: formatDay(v.day), values: { past: v.portfolio } }));
  const yearly = yearEnds(history).slice(0, -1);
  const spread = RETURN_SPREAD * 100;
  const rate = +(plan.annualReturn * 100).toFixed(2);

  return (
    <>
      <form className="card fields" onSubmit={(e) => e.preventDefault()}>
        <NumberField id="return" label="Return a year (%)" value={rate} {...RATES} onChange={(v) => set({ annualReturn: v / 100 })} />
        <div className="pair">
          <NumberField id="contribution" label="You add ($)" value={plan.contribution} min={0} max={1_000_000} onChange={(contribution) => set({ contribution })} />
          <label htmlFor="frequency">How often
            <select id="frequency" value={plan.frequency} onChange={(e) => set({ frequency: e.target.value as Frequency })}>
              <option value="week">Weekly</option>
              <option value="fortnight">Fortnightly</option>
              <option value="month">Monthly</option>
            </select>
          </label>
        </div>
        <NumberField id="years" label="Years" value={plan.years} min={1} max={50} whole onChange={(years) => set({ years })} />
        <NumberField id="inflation" label="Inflation a year (%)" value={+(plan.inflation * 100).toFixed(2)} {...RATES} onChange={(v) => set({ inflation: v / 100 })} />
        <div className="checks">
          <label><input type="checkbox" checked={plan.todaysDollars} onChange={(e) => set({ todaysDollars: e.target.checked })} /> Show in today’s dollars</label>
          <label><input type="checkbox" checked={plan.growContribution} onChange={(e) => set({ growContribution: e.target.checked })} /> Raise what I add with inflation</label>
        </div>
      </form>
      <h2 className="answer">About <span>{roughMoney(end.value)}</span> in {plan.years} {plan.years === 1 ? 'year' : 'years'}</h2>
      <p className="muted">
        {plan.todaysDollars ? 'In today’s dollars' : 'In future dollars, before allowing for inflation'}, if you earn {rate}% every year. Real returns jump around, so treat this as a rough guide.
      </p>
      <div className="tiles">
        <div className="tile"><div>If returns are {spread} points lower</div><b>{roughMoney(end.low)}</b><small>{+(rate - spread).toFixed(2)}% a year</small></div>
        <div className="tile"><div>If returns are {spread} points higher</div><b>{roughMoney(end.high)}</b><small>{+(rate + spread).toFixed(2)}% a year</small></div>
        <div className="tile"><div>Growth on top of what you put in</div><b>{roughMoney(end.value - end.putIn)}</b><small>{money(from.value)} now plus {money(end.putIn - from.value)} added</small></div>
      </div>
      <section className="card">
        <h3>{latest ? 'Your portfolio, past and future' : 'Your projection'}</h3>
        <LineChart rows={[...history.slice(0, -1), ...future]} tableRows={[...yearly, ...future]} marker={latest && { day: from.day, label: 'Today' }}
          description={`${latest ? 'Portfolio value so far, then projected' : 'Projected portfolio'} value by year.`}
          series={[
            ...(latest ? [{ key: 'past', name: 'Your portfolio so far', tone: 'main' as const }] : []),
            { key: 'value', name: `At ${rate}% a year`, tone: 'main', dashed: true },
            { key: 'putIn', name: 'Now plus what you add', tone: 'plain' },
          ]}
          band={{ low: 'low', high: 'high', lowName: `${spread} points lower`, highName: `${spread} points higher` }} />
      </section>
      <details className="notes">
        <summary>How this is worked out</summary>
        <p>It starts from {latest ? 'your latest portfolio value' : 'zero, because no portfolio values are loaded'} and grows it by the same return every year. What you add is spread evenly and goes in at the end of each month.</p>
        {latest && plan.todaysDollars && <p>The solid line shows what your portfolio was worth on each date, in the dollars of the time. Amounts after today are in today’s dollars.</p>}
        <p>The return should include dividends, because the projection assumes you reinvest them. Tax, fees and brokerage aren’t taken out, so use a lower return to allow for them.</p>
        <p>The starting numbers are examples, not a forecast for your shares.</p>
      </details>
    </>
  );
}
