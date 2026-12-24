import { useMemo, useState } from 'react';
import { readFiles, type FileKind } from '../data/files';
import { clear, currentFiles, load, save, showsSample, startingState, type Saved } from '../data/store';
import { blend } from '../engine/blend';
import { compareWithIndex } from '../engine/portfolio';
import { checkTrades } from '../engine/tradeCheck';
import { Cashflow } from './Cashflow';
import { DataPage } from './DataPage';
import { IndexPicker } from './IndexPicker';
import { Overview } from './Overview';
import { Projection } from './Projection';
import { Trades } from './Trades';

const PAGES = { overview: 'Overview', trades: 'Trades', projection: 'Projection', cashflow: 'Cashflow', data: 'Data' } as const;
type Page = keyof typeof PAGES;

export function App() {
  const [state, setState] = useState<Saved>(load);
  const [page, setPage] = useState<Page>('overview');
  const [unsaved, setUnsaved] = useState(false);
  const update = (next: Saved) => {
    setState(next);
    setUnsaved(!save(next));
  };

  const files = useMemo(() => currentFiles(state), [state.imported]);
  const sample = showsSample(state);
  const data = useMemo(() => readFiles(files), [files]);
  const keys = Object.keys(data.market.levels);
  const weights = useMemo(() => {
    // Keep only weights for indexes that exist. Fall back to an even split.
    const names = Object.keys(data.market.levels);
    const known = [...new Set([...Object.keys(state.weights), ...names])].filter((k) => names.includes(k));
    const usable = known.some((k) => (state.weights[k] ?? 0) > 0);
    return Object.fromEntries(known.map((k) => [k, usable ? state.weights[k] ?? 0 : 1]));
  }, [data, state.weights]);
  const index = useMemo(() => (data.market.days.length ? blend(data.market, weights) : null), [data, weights]);
  const check = useMemo(() => (index ? checkTrades(data.trades, [...data.prices, ...state.typedPrices], blend(data.market, weights, false), data.dividends) : null), [data, state.typedPrices, index, weights]);
  const comparison = useMemo(() => (index ? compareWithIndex(data.trades, data.valuations, index) : null), [data, index]);

  const importFile = (kind: FileKind, text: string) => {
    update({ ...state, typedPrices: sample ? [] : state.typedPrices, imported: { ...state.imported, [kind]: text } });
  };
  const latest = data.valuations.at(-1);
  const need = !data.trades.length ? 'your trades' : !index ? 'index levels' : null;

  return (
    <main>
      <header>
        <h1>Portfolio check</h1>
        <nav className="tabs">
          {(Object.keys(PAGES) as Page[]).map((p) => (
            <button key={p} type="button" aria-current={page === p ? 'page' : undefined} onClick={() => setPage(p)}>{PAGES[p]}</button>
          ))}
        </nav>
      </header>
      {sample && <p className="notice">This is a made-up portfolio with made-up prices. Import your own on the Data page.</p>}
      {unsaved && <p className="notice">This browser won’t save your changes, so they’ll be gone when you close the page.</p>}
      {check?.warnings.map((w) => <p className="notice" key={w}>{w}</p>)}
      {(page === 'overview' || page === 'trades') && index && <IndexPicker keys={Object.keys(weights).length === keys.length ? Object.keys(weights) : keys} weights={weights} onChange={(w) => update({ ...state, weights: w })} />}
      {page === 'overview' && (comparison && !need
        ? <Overview comparison={comparison} weights={weights} />
        : <p className="empty">Import {need ?? (data.valuations.length ? 'index levels that cover all your dates' : 'your portfolio values')} on the Data page to see this.</p>)}
      {page === 'trades' && (check && !need ? <Trades check={check} weights={weights} /> : <p className="empty">Import {need} on the Data page to see this.</p>)}
      {page === 'projection' && <Projection start={latest ? { day: latest.day, value: latest.portfolio } : null} plan={state.plan} onChange={(plan) => update({ ...state, plan })} />}
      {page === 'cashflow' && (check && latest && !need
        ? <Cashflow holdings={check.holdings} dividends={data.dividends} valuations={data.valuations} plan={state.plan} cash={state.cash}
            onChange={(cash) => update({ ...state, cash })} onEditPlan={() => setPage('projection')} />
        : <p className="empty">Import {need ?? 'your portfolio values'} on the Data page to see this.</p>)}
      {page === 'data' && (
        <DataPage files={files} sample={sample} holdings={check?.holdings ?? []} lastDay={index?.end ?? null} onFile={importFile}
          onPrice={(p) => update({ ...state, typedPrices: [...state.typedPrices, p] })}
          onReset={() => { clear(); setState(startingState()); setUnsaved(false); }} />
      )}
      <footer>General information only. Not financial advice.</footer>
    </main>
  );
}
