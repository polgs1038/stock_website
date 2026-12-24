import { useState } from 'react';
import { money } from './format';

const short = (v: number) => (v >= 1000 ? `$${Math.round(v / 1000)}K` : money(v));

export interface Bar {
  key: string;
  label: string;
  /** Fuller wording for the tooltip and screen readers. */
  detail: string;
  value: number;
  faded?: boolean;
}

export function BarChart({ bars }: { bars: Bar[] }) {
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(...bars.map((b) => b.value), 1);
  return (
    <ul className="bars">
      {bars.map((b) => (
        <li key={b.key} tabIndex={0} aria-label={`${b.detail}: ${money(b.value)}`}
          onPointerEnter={() => setActive(b.key)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(b.key)} onBlur={() => setActive(null)}>
          <span className="bar-space">
            <span className="bar-value">{short(b.value)}</span>
            <span className={b.faded ? 'bar faded' : 'bar'} style={{ height: `${(Math.max(0, b.value) / max) * 82}%` }} />
          </span>
          <span className="bar-label">{b.label}</span>
          {active === b.key && <span className="tip bar-tip"><strong>{money(b.value)}</strong> {b.detail}</span>}
        </li>
      ))}
    </ul>
  );
}
