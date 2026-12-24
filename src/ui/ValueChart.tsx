import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatDay, isoDay, parseDay } from '../engine/dates';
import type { ComparisonPoint } from '../engine/portfolio';
import { axisMoney, money } from './format';

const HEIGHT = 320;
const PAD = { top: 12, right: 12, bottom: 28, left: 56 };
const SERIES = [
  { key: 'ownMoney', name: 'Your own money in', cls: 'own' },
  { key: 'index', name: 'Same money in your index', cls: 'index' },
  { key: 'portfolio', name: 'Your portfolio', cls: 'portfolio' },
] as const;

function niceStep(max: number): number {
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].find((m) => m * power >= raw)! * power;
}

export function ValueChart({ points }: { points: ComparisonPoint[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry!.contentRect.width)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const first = points[0]!.day;
  const last = points.at(-1)!.day;
  const values = points.flatMap((p) => [p.portfolio, p.index, p.ownMoney]);
  const step = niceStep(Math.max(...values, 1));
  const top = Math.ceil(Math.max(...values, 1) / step) * step;
  const bottom = Math.floor(Math.min(...values, 0) / step) * step;
  const x = (day: number) => PAD.left + ((day - first) / (last - first || 1)) * (width - PAD.left - PAD.right);
  const y = (v: number) => HEIGHT - PAD.bottom - ((v - bottom) / (top - bottom)) * (HEIGHT - PAD.top - PAD.bottom);

  const yTicks: number[] = [];
  for (let v = bottom; v <= top + step / 2; v += step) yTicks.push(v);
  const startYear = +isoDay(first).slice(0, 4) + 1;
  const endYear = +isoDay(last).slice(0, 4);
  const every = Math.max(1, Math.ceil((endYear - startYear + 1) / ((width - PAD.left) / 60)));
  const xTicks: number[] = [];
  for (let yr = startYear; yr <= endYear; yr += every) xTicks.push(yr);

  const nearest = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const day = first + ((px - PAD.left) / (width - PAD.left - PAD.right)) * (last - first);
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(p.day - day) < Math.abs(points[best]!.day - day)) best = i; });
    setActive(best);
  };
  const onKey = (e: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    setActive((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length - 1) + move)));
  };
  const p = active == null ? null : points[active];
  const yearEnds = points.filter((pt, i) => i === points.length - 1 || isoDay(pt.day).slice(0, 4) !== isoDay(points[i + 1]!.day).slice(0, 4));

  return (
    <>
      <div className="legend">
        {[...SERIES].reverse().map((s) => <span key={s.key}><i className={`key ${s.cls}`} />{s.name}</span>)}
      </div>
      <div className="chart" ref={box}>
        <svg width={width} height={HEIGHT} role="img" tabIndex={0}
          aria-label="Portfolio value over time against the same money in your index. Use the left and right arrow keys to read values."
          onPointerMove={nearest} onPointerDown={nearest} onPointerLeave={() => setActive(null)}
          onFocus={() => setActive((i) => i ?? points.length - 1)} onBlur={() => setActive(null)} onKeyDown={onKey}>
          {yTicks.map((v) => (
            <g key={v}>
              <line className={v === 0 ? 'baseline' : 'grid'} x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
              <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end">{axisMoney(v)}</text>
            </g>
          ))}
          {xTicks.map((yr) => <text key={yr} x={x(parseDay(`${yr}-01-01`)!)} y={HEIGHT - 8} textAnchor="middle">{yr}</text>)}
          {SERIES.map((s) => (
            <path key={s.key} className={`line ${s.cls}`}
              d={points.map((pt, i) => `${i ? 'L' : 'M'}${x(pt.day).toFixed(1)},${y(pt[s.key]).toFixed(1)}`).join('')} />
          ))}
          {p && <line className="cross" x1={x(p.day)} x2={x(p.day)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
          {p && SERIES.map((s) => <circle key={s.key} className={`dot ${s.cls}`} cx={x(p.day)} cy={y(p[s.key])} r={4} />)}
        </svg>
        {p && (
          <div className="tip" style={x(p.day) > width / 2 ? { right: width - x(p.day) + 12 } : { left: x(p.day) + 12 }}>
            <div>{formatDay(p.day)}</div>
            {[...SERIES].reverse().map((s) => (
              <div className="tip-row" key={s.key}><i className={`key ${s.cls}`} /><strong>{money(p[s.key])}</strong> {s.name}</div>
            ))}
          </div>
        )}
      </div>
      <details>
        <summary>Show as a table</summary>
        <div className="scroll">
          <table>
            <thead><tr><th>Date</th><th className="n">Your portfolio</th><th className="n">Same money in your index</th><th className="n">Your own money in</th></tr></thead>
            <tbody>
              {yearEnds.map((r) => (
                <tr key={r.day}><td>{formatDay(r.day)}</td><td className="n">{money(r.portfolio)}</td><td className="n">{money(r.index)}</td><td className="n">{money(r.ownMoney)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
