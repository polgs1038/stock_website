const whole = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 0 });

export const money = (v: number): string => `${Math.round(v) < 0 ? '−' : ''}$${whole.format(Math.abs(v))}`;
export const signedMoney = (v: number): string => (Math.round(v) > 0 ? '+' : '') + money(v);
export const percent = (v: number, digits = 1): string => `${v < 0 ? '−' : ''}${(Math.abs(v) * 100).toFixed(digits)}%`;

/** Up to two decimals, with no trailing zeros: 4%, 3.75%. */
export const shortPercent = (v: number): string => `${+(v * 100).toFixed(2)}%`;

/** Three significant figures, for estimates that shouldn't look exact. */
export const roughMoney = (v: number): string => money(+v.toPrecision(3));

export function axisMoney(v: number): string {
  if (Math.abs(v) >= 1e6) return `$${+(v / 1e6).toFixed(2)}M`;
  if (Math.abs(v) >= 1e4) return `$${+(v / 1e3).toFixed(1)}K`;
  return money(v);
}

const NAMES: Record<string, string> = { us: 'US', asx: 'Australia' };
export const indexName = (key: string): string => NAMES[key] ?? key.toUpperCase();

export function blendName(weights: Record<string, number>): string {
  const parts = Object.entries(weights).filter(([, w]) => w > 0);
  const total = parts.reduce((s, [, w]) => s + w, 0);
  return parts.map(([k, w]) => `${Math.round((w / total) * 100)}% ${indexName(k)}`).join(' / ');
}
