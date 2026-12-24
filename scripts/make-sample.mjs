// Writes the made-up portfolio in sample/. Every share, price and index here is invented.
import { writeFileSync } from 'node:fs';

let seed = 20;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

const START = Date.UTC(2019, 0, 4) / 864e5;
const WEEKS = 390;
const iso = (d) => new Date(d * 864e5).toISOString().slice(0, 10);
const walk = (start, yearly, vol, market, beta) => {
  const out = [start];
  for (let i = 1; i < WEEKS; i++) {
    const shared = market ? beta * Math.log(market[i] / market[i - 1]) : 0;
    out.push(out[i - 1] * Math.exp(yearly / 52 + shared + (vol / Math.sqrt(52)) * normal()));
  }
  return out;
};
const asx = walk(1000, 0.08, 0.14);
const us = walk(1000, 0.115, 0.16);

const shares = {
  WATL: { name: 'Wattle Bank (made up)', group: 'Equities - Aus', price: walk(40, -0.03, 0.16, asx, 0.9), yield: 0.05 },
  BNKS: { name: 'Banksia Mining (made up)', group: 'Equities - Aus', price: walk(6, 0.05, 0.3, asx, 0.8), yield: 0.03 },
  KOAL: { name: 'Koala Top 200 Fund (made up)', group: 'Equities - Aus', price: walk(80, -0.04, 0.01, asx, 1), yield: 0.04 },
  WMBT: { name: 'Wombat World Fund (made up)', group: 'Equities - International', price: walk(60, -0.015, 0.03, us, 0.95), yield: 0.015 },
  PLTY: { name: 'Platypus Tech (made up)', group: 'Equities - International', price: walk(300, 0.06, 0.28, us, 0.9), yield: 0 },
};
const plan = [
  [2, 'KOAL', 'Buy', 120], [10, 'WATL', 'Buy', 150], [22, 'BNKS', 'Buy', 900], [40, 'WMBT', 'Buy', 160],
  [61, 'KOAL', 'Buy', 90], [66, 'WMBT', 'Buy', 140], [80, 'WATL', 'Reinvestment', 4], [95, 'PLTY', 'Buy', 25],
  [118, 'BNKS', 'Sell', 400], [140, 'WMBT', 'Buy', 110], [158, 'PLTY', 'Split', 9], [175, 'KOAL', 'Buy', 100],
  [190, 'WATL', 'Sell', 60], [212, 'PLTY', 'Buy', 200], [240, 'WMBT', 'Buy', 90], [262, 'BNKS', 'Sell', 500],
  [285, 'KOAL', 'Buy', 80], [310, 'WATL', 'Buy', 70], [335, 'WMBT', 'Sell', 100], [360, 'KOAL', 'Buy', 60],
];

const held = Object.fromEntries(Object.keys(shares).map((c) => [c, 0]));
const factor = Object.fromEntries(Object.keys(shares).map((c) => [c, 1]));
const trades = ['code,name,date,type,qty,price,currency,brokerage,fx,value_aud,group'];
const valuation = ['date,portfolio,dividends,franking'];
const paid = ['code,date,amount'];
let dividends = 0;
let franking = 0;
for (let w = 0; w < WEEKS; w++) {
  for (const [week, code, type, n] of plan.filter((p) => p[0] === w)) {
    const s = shares[code];
    if (type === 'Split') {
      trades.push([code, s.name, iso(START + 7 * week), type, held[code] * n, '', 'AUD', '', '', '', s.group].join(','));
      held[code] *= n + 1;
      factor[code] /= n + 1;
      continue;
    }
    const price = +(s.price[w] * factor[code]).toFixed(2);
    const qty = type === 'Sell' ? -n : n;
    const brokerage = type === 'Reinvestment' ? 0 : 9.5;
    trades.push([code, s.name, iso(START + 7 * week), type, qty, price, 'AUD', brokerage, 1, (qty * price + brokerage).toFixed(2), s.group].join(','));
    held[code] += qty;
  }
  if (w < 2) continue;
  let value = 0;
  for (const [code, s] of Object.entries(shares)) {
    const v = held[code] * s.price[w] * factor[code];
    value += v;
    if (w % 26 === 20) {
      const perUnit = (s.price[w] * factor[code] * s.yield) / 2;
      // Banksia Mining's dividends are left out, to show what a gap looks like.
      if (code !== 'BNKS') paid.push([code, iso(START + 7 * w), perUnit.toFixed(4)].join(','));
      dividends += perUnit * held[code];
      if (s.group === 'Equities - Aus') franking += perUnit * held[code] * 0.3;
    }
  }
  valuation.push([iso(START + 7 * w), Math.round(value), Math.round(dividends), Math.round(franking)].join(','));
}
const market = ['date,asx,us', ...asx.map((a, i) => [iso(START + 7 * i), a.toFixed(3), us[i].toFixed(3)].join(','))];
const lastDay = iso(START + 7 * (WEEKS - 1));
// Wattle Bank is left without a current price, to show what a gap looks like.
const prices = ['code,date,price', ...['BNKS', 'KOAL', 'WMBT', 'PLTY'].map((c) => [c, lastDay, (shares[c].price[WEEKS - 1] * factor[c]).toFixed(2)].join(','))];

for (const [file, lines] of Object.entries({ trades, market, valuation, prices, dividends: paid })) {
  writeFileSync(new URL(`../sample/${file}.csv`, import.meta.url), lines.join('\n') + '\n');
}
