import { parseDay } from './dates';
import type { Dividend, Market, PricePoint, Trade, TradeType, Valuation } from './types';

export interface Parsed<T> {
  data: T;
  errors: string[];
}

interface Row {
  line: number;
  get: (column: string) => string;
}

function splitCsv(text: string): { line: number; cells: string[] }[] {
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRecord = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim() !== '')) records.push({ line: start, cells });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\n') line++;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { cells.push(cell); cell = ''; }
    else if (c === '\n') { endRecord(); start = line; }
    else if (c !== '\r') cell += c;
  }
  endRecord();
  return records;
}

function readRows(text: string, required: string[]): { rows: Row[]; header: string[]; errors: string[] } {
  const [first, ...rest] = splitCsv(text.replace(/^\uFEFF/, ''));
  if (!first) return { rows: [], header: [], errors: ['The file is empty.'] };
  const header = first.cells.map((h) => h.trim().toLowerCase());
  const missing = required.filter((c) => !header.includes(c));
  if (missing.length) return { rows: [], header, errors: [`Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`] };
  const rows = rest.map(({ line, cells }) => ({
    line,
    get: (column: string) => (cells[header.indexOf(column)] ?? '').trim(),
  }));
  return { rows, header, errors: rows.length ? [] : ['The file has no rows.'] };
}

/** Accepts $1,234.50 and (1,234.50). Returns null for blank or unreadable text. */
function num(text: string): number | null {
  const negative = /^\(.*\)$/.test(text);
  const clean = text.replace(/[$,\s()]/g, '');
  if (clean === '') return null;
  const n = Number(clean);
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}

const TYPES: Record<string, TradeType> = {
  buy: 'Buy',
  sell: 'Sell',
  reinvestment: 'Reinvestment',
  split: 'Split',
  consolidation: 'Consolidation',
  'merge (cancel)': 'Merge (Cancel)',
  'merge buy': 'Merge buy',
};

export function parseTrades(text: string): Parsed<Trade[]> {
  const { rows, header, errors } = readRows(text, ['code', 'date', 'type', 'qty', 'price']);
  const trades: Trade[] = [];
  for (const row of rows) {
    const fail = (why: string) => errors.push(`Line ${row.line}: ${why}`);
    const code = row.get('code').toUpperCase();
    const day = parseDay(row.get('date'));
    const type = TYPES[row.get('type').toLowerCase()];
    let qty = num(row.get('qty'));
    if (!code) { fail('no share code.'); continue; }
    if (day == null) { fail(`can't read the date "${row.get('date')}".`); continue; }
    if (!type) { fail(`unknown trade type "${row.get('type')}".`); continue; }
    if (!qty) { fail(`can't read the quantity "${row.get('qty')}".`); continue; }
    if (type === 'Sell' || type === 'Merge (Cancel)') qty = -Math.abs(qty);
    if ((type === 'Buy' || type === 'Reinvestment' || type === 'Merge buy') && qty < 0) { fail(`a ${type} needs a positive quantity.`); continue; }

    const fxText = row.get('fx');
    const fx = fxText === '' ? 1 : num(fxText);
    if (!fx || fx < 0) { fail(`can't read the exchange rate "${fxText}".`); continue; }
    const currency = row.get('currency').toUpperCase();
    if (currency && currency !== 'AUD' && fxText === '') { fail(`a ${currency} trade needs an exchange rate in the fx column.`); continue; }

    const priceText = row.get('price');
    const rawPrice = num(priceText);
    const cashTrade = type === 'Buy' || type === 'Sell' || type === 'Reinvestment';
    if ((rawPrice == null && (cashTrade || priceText !== '')) || (rawPrice ?? 0) < 0) { fail(`can't read the price "${priceText}".`); continue; }

    let value = 0;
    if (type !== 'Split' && type !== 'Consolidation') {
      const given = header.includes('value_aud') ? num(row.get('value_aud')) : null;
      // fx is foreign currency per Australian dollar; brokerage adds to a buy and comes off a sale.
      value = given ?? (qty * (rawPrice ?? 0) + (num(row.get('brokerage')) ?? 0)) / fx;
    }
    trades.push({
      id: row.line,
      code,
      name: row.get('name') || code,
      day,
      type,
      qty,
      price: rawPrice == null ? null : rawPrice / fx,
      value,
      group: row.get('group'),
    });
  }
  // Keep file order within a day.
  trades.sort((a, b) => a.day - b.day || a.id - b.id);
  return { data: trades, errors };
}

/** One date column plus one column per index. A column such as asx_cash is the asx index without franking credits. */
export function parseMarket(text: string): Parsed<Market> {
  const { rows, header, errors } = readRows(text, ['date']);
  const keys = header.filter((h) => h && h !== 'date');
  if (!keys.length && !errors.length) errors.push('No index columns found.');
  const good: { day: number; levels: number[] }[] = [];
  for (const row of rows) {
    const day = parseDay(row.get('date'));
    const levels = keys.map((k) => num(row.get(k)));
    if (day == null) errors.push(`Line ${row.line}: can't read the date "${row.get('date')}".`);
    else if (levels.some((l) => l == null || l <= 0)) errors.push(`Line ${row.line}: every index needs a level above zero.`);
    else good.push({ day, levels: levels as number[] });
  }
  good.sort((a, b) => a.day - b.day);
  if (good.some((g, i) => i > 0 && g.day === good[i - 1]!.day)) errors.push('The same date appears twice.');
  const columns = keys.map((k, i) => [k, good.map((g) => g.levels[i]!)] as const);
  return {
    data: {
      days: good.map((g) => g.day),
      levels: Object.fromEntries(columns.filter(([k]) => !k.endsWith('_cash'))),
      cashLevels: Object.fromEntries(columns.filter(([k]) => k.endsWith('_cash')).map(([k, v]) => [k.slice(0, -5), v])),
    },
    errors,
  };
}

export function parseValuations(text: string): Parsed<Valuation[]> {
  const { rows, errors } = readRows(text, ['date', 'portfolio']);
  const data: Valuation[] = [];
  for (const row of rows) {
    const day = parseDay(row.get('date'));
    const portfolio = num(row.get('portfolio'));
    if (day == null || portfolio == null) errors.push(`Line ${row.line}: needs a date and a portfolio value.`);
    else data.push({ day, portfolio, dividends: num(row.get('dividends')) ?? 0, franking: num(row.get('franking')) ?? 0 });
  }
  data.sort((a, b) => a.day - b.day);
  return { data, errors };
}

export function parsePrices(text: string): Parsed<PricePoint[]> {
  const { rows, errors } = readRows(text, ['code', 'date', 'price']);
  const data: PricePoint[] = [];
  for (const row of rows) {
    const code = row.get('code').toUpperCase();
    const day = parseDay(row.get('date'));
    const price = num(row.get('price'));
    if (!code || day == null || price == null || price < 0) errors.push(`Line ${row.line}: needs a code, a date and a price.`);
    else data.push({ code, day, price });
  }
  return { data, errors };
}

export function parseDividends(text: string): Parsed<Dividend[]> {
  const { rows, errors } = readRows(text, ['code', 'date', 'amount']);
  const data: Dividend[] = [];
  for (const row of rows) {
    const code = row.get('code').toUpperCase();
    const day = parseDay(row.get('date'));
    const amount = num(row.get('amount'));
    if (!code || day == null || amount == null || amount < 0) errors.push(`Line ${row.line}: needs a code, a date and an amount.`);
    else data.push({ code, day, amount });
  }
  return { data, errors };
}
