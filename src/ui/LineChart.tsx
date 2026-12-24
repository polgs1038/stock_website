import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { parseDay, yearOf } from '../engine/dates';
import { axisMoney, money } from './format';

const HEIGHT = 320;
const PAD = { top: 12, right: 12, bottom: 28, left: 56 };

export interface ChartRow {
  day: number;
  /** How the date reads in the tooltip and table. */
  label: string;
  /** A series with no value on some dates is drawn only where it has one. */
  values: Record<string, number | undefined>;
}

export interface ChartSeries {
  key: string;
  name: string;
  /** Sets the colour. See styles.css. */
  tone: 'main' | 'second' | 'plain';
  dashed?: boolean;
}

interface Props {
  rows: ChartRow[];
  /** First is most important: it leads the legend and is drawn on top. */
  series: ChartSeries[];
  /** Shades the space between two values. */
  band?: { low: string; high: string; lowName: string; highName: string };
  /** Rows for the table view. All of them when left out. */
  tableRows?: ChartRow[];
  description: string;
  /** Marks one date with a labelled line. */
  marker?: { day: number; label: string };
}

/** The last row of each calendar year, to keep a table short. */
export const yearEnds = (rows: ChartRow[]): ChartRow[] =>
  rows.filter((r, i) => yearOf(r.day) !== (rows[i + 1] && yearOf(rows[i + 1]!.day)));

function niceStep(max: number): number {
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].find((m) => m * power >= raw)! * power;
}

export function LineChart({ rows, series, band, tableRows = rows, description, marker }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry!.contentRect.width)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const first = rows[0]!.day;
  const last = rows.at(-1)!.day;
  const columns = [...series, ...(band ? [{ key: band.high, name: band.highName, tone: 'band' }, { key: band.low, name: band.lowName, tone: 'band' }] : [])];
  const values = rows.flatMap((r) => columns.map((c) => r.values[c.key]).filter((v) => v != null));
  const step = niceStep(Math.max(...values, 1));
  const top = Math.ceil(Math.max(...values, 1) / step) * step;
  const bottom = Math.floor(Math.min(...values, 0) / step) * step;
  const x = (day: number) => PAD.left + ((day - first) / (last - first || 1)) * (width - PAD.left - PAD.right);
  const y = (v: number) => HEIGHT - PAD.bottom - ((v - bottom) / (top - bottom)) * (HEIGHT - PAD.top - PAD.bottom);

  const yTicks: number[] = [];
  for (let v = bottom; v <= top + step / 2; v += step) yTicks.push(v);
  const startYear = yearOf(first) + 1;
  const endYear = yearOf(last);
  const every = Math.max(1, Math.ceil((endYear - startYear + 1) / ((width - PAD.left) / 60)));
  const xTicks: number[] = [];
  for (let yr = startYear; yr <= endYear; yr += every) xTicks.push(yr);

  const nearest = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const day = first + ((px - PAD.left) / (width - PAD.left - PAD.right)) * (last - first);
    let best = 0;
    rows.forEach((r, i) => { if (Math.abs(r.day - day) < Math.abs(rows[best]!.day - day)) best = i; });
    setActive(best);
  };
  const onKey = (e: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    setActive((i) => Math.min(rows.length - 1, Math.max(0, (i ?? rows.length - 1) + move)));
  };
  const row = active == null ? null : rows[active];
  const path = (key: string, from: ChartRow[] = rows) => from.filter((r) => r.values[key] != null).map((r) => `${x(r.day).toFixed(1)},${y(r.values[key]!).toFixed(1)}`).join('L');
  const backToFront = [...series].reverse();

  return (
    <>
      <div className="legend">
        {series.map((s) => <span key={s.key}><i className={`key ${s.tone}${s.dashed ? ' dashed' : ''}`} />{s.name}</span>)}
        {band && <span><i className="key band" />{band.lowName} to {band.highName.toLowerCase()}</span>}
      </div>
      <div className="chart" ref={box}>
        <svg width={width} height={HEIGHT} role="img" tabIndex={0}
          aria-label={`${description} Use the left and right arrow keys to read values.`}
          onPointerMove={nearest} onPointerDown={nearest} onPointerLeave={() => setActive(null)}
          onFocus={() => setActive((i) => i ?? rows.length - 1)} onBlur={() => setActive(null)} onKeyDown={onKey}>
          {yTicks.map((v) => (
            <g key={v}>
              <line className={v === 0 ? 'baseline' : 'grid'} x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
              <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end">{axisMoney(v)}</text>
            </g>
          ))}
          {xTicks.map((yr) => <text key={yr} x={x(parseDay(`${yr}-01-01`)!)} y={HEIGHT - 8} textAnchor="middle">{yr}</text>)}
          {band && <path className="band-area" d={`M${path(band.high)}L${path(band.low, [...rows].reverse())}Z`} />}
          {marker && <line className="marker" x1={x(marker.day)} x2={x(marker.day)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
          {marker && <text x={x(marker.day) - 6} y={PAD.top + 10} textAnchor="end">{marker.label}</text>}
          {backToFront.map((s) => <path key={s.key} className={`line ${s.tone}${s.dashed ? ' dashed' : ''}`} d={`M${path(s.key)}`} />)}
          {row && <line className="cross" x1={x(row.day)} x2={x(row.day)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
          {row && backToFront.filter((s) => row.values[s.key] != null).map((s) => <circle key={s.key} className={`dot ${s.tone}`} cx={x(row.day)} cy={y(row.values[s.key]!)} r={4} />)}
        </svg>
        {row && (
          <div className="tip" style={x(row.day) > width / 2 ? { right: width - x(row.day) + 12 } : { left: x(row.day) + 12 }}>
            <div>{row.label}</div>
            {columns.filter((c) => row.values[c.key] != null).map((c) => (
              <div className="tip-row" key={c.key}><i className={`key ${c.tone}${'dashed' in c && c.dashed ? ' dashed' : ''}`} /><strong>{money(row.values[c.key]!)}</strong> {c.name}</div>
            ))}
          </div>
        )}
      </div>
      <details>
        <summary>Show as a table</summary>
        <div className="scroll">
          <table>
            <thead><tr><th>Date</th>{columns.map((c) => <th className="n" key={c.key}>{c.name}</th>)}</tr></thead>
            <tbody>
              {tableRows.map((r) => (
                <tr key={r.day}><td>{r.label}</td>{columns.map((c) => <td className="n" key={c.key}>{r.values[c.key] == null ? '' : money(r.values[c.key]!)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
