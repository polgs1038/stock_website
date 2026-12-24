import type { Weights } from '../engine/types';
import { indexName } from './format';

export function IndexPicker({ keys, weights, onChange }: { keys: string[]; weights: Weights; onChange: (w: Weights) => void }) {
  const [a, b] = keys;
  if (keys.length !== 2 || !a || !b) {
    return (
      <div className="picker many">
        <strong>Your index</strong>
        {keys.map((k) => (
          <label key={k}>
            {indexName(k)} %{' '}
            <input type="number" min={0} max={100} value={weights[k] ?? 0} onChange={(e) => onChange({ ...weights, [k]: Math.max(0, +e.target.value) })} />
          </label>
        ))}
      </div>
    );
  }
  // With two indexes, one slider sets both.
  const total = (weights[a] ?? 0) + (weights[b] ?? 0) || 1;
  const left = Math.round(((weights[a] ?? 0) / total) * 100);
  const set = (v: number) => onChange({ [a]: v, [b]: 100 - v });
  return (
    <div className="picker">
      <div className="picker-head">
        <strong>Your index</strong>
        <span>{left}% {indexName(a)}</span>
        <span>{100 - left}% {indexName(b)}</span>
      </div>
      <input type="range" min={0} max={100} step={5} value={left} onChange={(e) => set(+e.target.value)}
        aria-label={`Share of your index in ${indexName(a)}`} aria-valuetext={`${left}% ${indexName(a)}, ${100 - left}% ${indexName(b)}`} />
      <div className="presets">
        {[100, 60, 40, 0].map((v) => (
          <button key={v} type="button" aria-pressed={left === v} onClick={() => set(v)}>
            {v === 100 ? `All ${indexName(a)}` : v === 0 ? `All ${indexName(b)}` : `${v}/${100 - v}`}
          </button>
        ))}
      </div>
    </div>
  );
}
