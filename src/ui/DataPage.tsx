import { useState, type ChangeEvent, type FormEvent } from 'react';
import { checkFile, type FileKind, type Files } from '../data/files';
import { formatDay, isoDay, parseDay } from '../engine/dates';
import type { Holding } from '../engine/tradeCheck';
import type { Day, PricePoint } from '../engine/types';

const INFO: Record<FileKind, { title: string; about: string }> = {
  trades: { title: 'Trades', about: 'Columns: code, date, type, qty, price. Optional: name, brokerage, currency, fx, value_aud, group.' },
  valuation: { title: 'Portfolio values', about: 'Columns: date, portfolio. Optional running totals: dividends, franking.' },
  market: { title: 'Index levels', about: 'A date column, then one column of total return levels for each index, such as asx and us.' },
  dividends: { title: 'Dividends', about: 'Columns: code, date, amount. The ex-dividend date and AUD paid per unit. Use 0 for a share that pays none.' },
  prices: { title: 'Share prices', about: 'Columns: code, date, price in AUD. One recent price per share is enough.' },
};

interface Props {
  files: Files;
  sample: boolean;
  holdings: Holding[];
  /** Last day the index levels can be compared with. */
  lastDay: Day | null;
  onFile: (kind: FileKind, text: string) => void;
  onPrice: (p: PricePoint) => void;
  onReset: () => void;
}

export function DataPage({ files, sample, holdings, lastDay, onFile, onPrice, onReset }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ kind: FileKind; text: string[]; ok: boolean } | null>(null);
  const pick = (kind: FileKind) => async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    const errors = checkFile(kind, text);
    input.value = '';
    if (errors.length) setMessage({ kind, ok: false, text: ['Nothing was changed. Fix these and try again:', ...errors.slice(0, 8), ...(errors.length > 8 ? [`and ${errors.length - 8} more.`] : [])] });
    else {
      onFile(kind, text);
      setMessage({ kind, ok: true, text: [`${file.name} imported.`] });
    }
  };
  const sorted = [...holdings].sort((a, b) => Number(b.qty > 0) - Number(a.qty > 0) || a.code.localeCompare(b.code));

  return (
    <>
      <h2 className="answer">Your data</h2>
      <p className="muted">Files stay in this browser. Nothing is uploaded.{sample && ' Your first import clears all the sample data.'}</p>
      <div className="files">
        {(Object.keys(INFO) as FileKind[]).map((kind) => (
          <section className="card" key={kind}>
            <h3>{INFO[kind].title}</h3>
            <p className="muted">{INFO[kind].about}</p>
            <label className="button">
              {files[kind] && !sample ? 'Replace CSV file' : 'Import CSV file'}
              <input type="file" accept=".csv,text/csv" onChange={pick(kind)} />
            </label>
            {message?.kind === kind && <div role="status" className={message.ok ? 'ok' : 'bad'}>{message.text.map((t, i) => <div key={i}>{t}</div>)}</div>}
          </section>
        ))}
      </div>
      {sorted.length > 0 && (
        <>
          <h3>Update a share price</h3>
          <p className="muted">Newer prices bring more of your trades up to date.{lastDay != null && ` Your index levels cover prices dated up to ${formatDay(lastDay)}.`}</p>
          <div className="card scroll">
            <table>
              <thead><tr><th>Share</th><th className="n">Units held</th><th className="n">Latest price</th><th>New price (AUD) and date</th></tr></thead>
              <tbody>{sorted.map((h) => <PriceRow key={h.code} holding={h} lastDay={lastDay} onPrice={onPrice} />)}</tbody>
            </table>
          </div>
        </>
      )}
      <div className="reset">
        {confirming ? (
          <>
            <span>Remove your imported files and typed prices from this browser?</span>
            <button type="button" onClick={() => { onReset(); setConfirming(false); setMessage(null); }}>Remove them</button>
            <button type="button" onClick={() => setConfirming(false)}>Keep them</button>
          </>
        ) : <button type="button" onClick={() => setConfirming(true)}>Reset to the starting data</button>}
      </div>
    </>
  );
}

function PriceRow({ holding: h, lastDay, onPrice }: { holding: Holding; lastDay: Day | null; onPrice: (p: PricePoint) => void }) {
  const today = Math.floor(Date.now() / 86_400_000);
  const latest = isoDay(Math.min(today, lastDay ?? today));
  const [price, setPrice] = useState('');
  const [date, setDate] = useState(latest);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const day = parseDay(date);
    if (day == null || !(+price > 0)) return;
    onPrice({ code: h.code, day, price: +price });
    setPrice('');
  };
  return (
    <tr>
      <td><strong>{h.code}</strong><small>{h.name}</small></td>
      <td className="n">{h.qty ? h.qty.toLocaleString('en-AU', { maximumFractionDigits: 3 }) : 'Sold'}</td>
      <td className="n">{h.lastPrice ? <>${h.lastPrice.price.toLocaleString('en-AU', { maximumFractionDigits: 4 })}<small>{formatDay(h.lastPrice.day)}</small></> : 'None'}</td>
      <td>
        <form className="price" onSubmit={submit}>
          <input type="number" min="0" step="any" required value={price} onChange={(e) => setPrice(e.target.value)} aria-label={`New price for ${h.code}`} />
          <input type="date" max={latest} required value={date} onChange={(e) => setDate(e.target.value)} aria-label={`Date of the new price for ${h.code}`} />
          <button type="submit">Save</button>
        </form>
      </td>
    </tr>
  );
}
