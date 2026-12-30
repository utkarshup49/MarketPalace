/* Checks for the paper trading engine: node scripts/test_trade.js */
const assert = require('assert');
const R = require('../js/trade/rules.js');
const E = require('../js/trade/engine.js');
const S = require('../js/trade/stats.js');
global.MP = global.MP || {};
let n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }
const near = (a, b, eps) => assert.ok(Math.abs(a - b) < (eps || 0.01), a + ' != ' + b);
let id = 0; const ev = (a, t, k, x) => Object.assign({ id: 'e' + String(++id).padStart(4, '0'), a: a, t: t, k: k }, x);

t('CNC round trip with Zerodha charges', () => {
  const A = { id: 'A', kind: 'india', start: 100000 };
  const i = { m: 'NSE', sym: 'RELIANCE', type: 'EQ', lot: 1 };
  const s = E.build(A, [ev('A', 1, 'ord', { oid: 'o1', inst: i, side: 1, qty: 10, ot: 'MKT', px: 1000, prod: 'CNC', stop: 980 }), ev('A', 2, 'fill', { oid: 'o1', px: 1000 }),
    ev('A', 3, 'ord', { oid: 'o2', inst: i, side: -1, qty: 10, ot: 'MKT', px: 1050, prod: 'CNC' }), ev('A', 4, 'fill', { oid: 'o2', px: 1050 })]);
  assert.equal(s.trades.length, 1);
  const tr = s.trades[0];
  near(tr.gross, 500);
  /* buy: STT 10, txn 0.307, sebi 0.01, stamp 1.5, gst 0.057; sell: STT 10.5, txn .322, sebi .0105, gst .06, DP 15.34 */
  near(tr.charges, 11.88 + 10.5 + 0.32 + 0.01 + 0.06 + 15.34, 0.05);
  near(tr.R, tr.net / 200);
  near(s.cash, 100000 + tr.net);
});

t('CNC cannot short; MIS can, with 20% margin', () => {
  const A = { id: 'A', kind: 'india', start: 100000 };
  const s = E.build(A, []);
  const i = { m: 'NSE', sym: 'TCS', type: 'EQ', lot: 1 };
  assert.equal(E.preview(s, { inst: i, side: -1, qty: 5, px: 3000, prod: 'CNC', ot: 'MKT' }, {}).ok, false);
  const p = E.preview(s, { inst: i, side: -1, qty: 100, px: 3000, prod: 'MIS', ot: 'MKT' }, {});
  assert.equal(p.ok, true); near(p.margin, 60000);
  assert.equal(E.preview(s, { inst: i, side: -1, qty: 200, px: 3000, prod: 'MIS', ot: 'MKT' }, {}).ok, false);
});

t('MIS short squared off by broker with fee', () => {
  const A = { id: 'A', kind: 'india', start: 100000 };
  const i = { m: 'NSE', sym: 'TCS', type: 'EQ', lot: 1 };
  const s = E.build(A, [ev('A', 1, 'ord', { oid: 'o1', inst: i, side: -1, qty: 10, ot: 'MKT', px: 3000, prod: 'MIS', stop: 3030 }), ev('A', 2, 'fill', { oid: 'o1', px: 3000 }),
    ev('A', 3, 'sq', { pk: 'NSE:TCS|MIS', px: 2970 })]);
  assert.equal(Object.keys(s.pos).length, 0);
  const tr = s.trades[0];
  near(tr.gross, 300); assert.equal(tr.exitBy, 'sq');
  assert.ok(tr.charges > 59, 'includes ₹59 square-off fee');
  near(s.cash, 100000 + tr.net);
});

t('Option buy expires worthless; option sell blocks margin', () => {
  const A = { id: 'A', kind: 'india', start: 500000 };
  const ce = { m: 'NFO', sym: 'NIFTY', und: 'NIFTY', type: 'CE', expiry: '2026-12-15', strike: 26000, lot: 65 };
  const s = E.build(A, [ev('A', 1, 'ord', { oid: 'o1', inst: ce, side: 1, qty: 65, ot: 'MKT', px: 100, prod: 'NRML' }), ev('A', 2, 'fill', { oid: 'o1', px: 100 }),
    ev('A', 3, 'exp', { pk: R.key(ce) + '|NRML', px: 0, und: 25900 })]);
  near(s.trades[0].gross, -6500);
  const s2 = E.build(A, []);
  const pv = E.preview(s2, { inst: ce, side: -1, qty: 65, px: 100, prod: 'NRML', ot: 'MKT', mpct: 12 }, {});
  assert.ok(pv.ok); near(pv.margin, 65 * 26000 * 0.12);
  assert.equal(E.preview(s2, { inst: ce, side: 1, qty: 60, px: 100, prod: 'NRML', ot: 'MKT' }, {}).ok, false, 'must be whole lots');
});

t('Perp: isolated liquidation price, funding, liquidation', () => {
  near(R.liqPrice(1, 1, 100, 10, 0.004), 90.36);
  near(R.liqPrice(-1, 1, 100, 10, 0.004), 109.56);
  const A = { id: 'C', kind: 'crypto', start: 1000 };
  const i = { m: 'PERP', sym: 'BTCUSDT', type: 'PERP', lot: 1 };
  const evs = [ev('C', 1, 'ord', { oid: 'o1', inst: i, side: 1, qty: 0.1, ot: 'MKT', px: 50000, prod: 'ISO', lev: 10, stop: 49000 }), ev('C', 2, 'fill', { oid: 'o1', px: 50000 })];
  let s = E.build(A, evs);
  near(s.pos['PERP:BTCUSDT|ISO'].margin, 500);
  const m = E.mark(s, { 'PERP:BTCUSDT': { price: 50000 } });
  near(m.rows[0].liq, (500 - 5000) / (0.1 * 0.004 - 0.1), 0.5);
  evs.push(ev('C', 3, 'fund', { pk: 'PERP:BTCUSDT|ISO', rate: 0.0001, mark: 50000 }));
  s = E.build(A, evs);
  near(s.funding, -0.5);
  evs.push(ev('C', 4, 'liq', { pk: 'PERP:BTCUSDT|ISO', px: 45180 }));
  s = E.build(A, evs);
  const tr = s.trades[0];
  assert.equal(tr.exitBy, 'liq');
  assert.ok(tr.net < -500, 'loses about the whole margin: ' + tr.net);
});

t('OCO stop and target: target fills, stop cancelled; stop wins ties', () => {
  const A = { id: 'A', kind: 'crypto', start: 10000 };
  const i = { m: 'CRYPTO', sym: 'ETHUSDT', type: 'SPOT', lot: 1 };
  const evs = [ev('A', 1, 'ord', { oid: 'o1', inst: i, side: 1, qty: 1, ot: 'LMT', px: 3000, prod: 'SPOT', stop: 2900, tgt: 3300 }),
    ev('A', 1, 'ord', { oid: 's1', inst: i, side: -1, qty: 1, ot: 'SLM', trg: 2900, px: 2900, prod: 'SPOT', ro: true, oco: 'g', parent: 'o1' }),
    ev('A', 1, 'ord', { oid: 't1', inst: i, side: -1, qty: 1, ot: 'LMT', px: 3300, prod: 'SPOT', ro: true, oco: 'g', parent: 'o1' })];
  /* stop "fill" before the entry is ignored */
  let s = E.build(A, evs.concat([ev('A', 2, 'fill', { oid: 's1', px: 2900 })]));
  assert.equal(s.orders.s1.status, 'open');
  evs.push(ev('A', 3, 'fill', { oid: 'o1', px: 3000 }), ev('A', 4, 'fill', { oid: 't1', px: 3300 }));
  s = E.build(A, evs);
  assert.equal(s.orders.s1.status, 'cancelled'); assert.equal(s.trades.length, 1); near(s.trades[0].R, s.trades[0].net / 100);
  assert.equal(E.triggerPx({ side: -1, ot: 'SLM', trg: 2900 }, { o: 2950, h: 2960, l: 2850, c: 2900 }), 2900);
  assert.equal(E.triggerPx({ side: -1, ot: 'SLM', trg: 2900 }, { o: 2800, h: 2860, l: 2750, c: 2800 }), 2800, 'gap down fills at open');
  assert.equal(E.triggerPx({ side: 1, ot: 'LMT', px: 3000 }, { o: 3050, h: 3060, l: 3001, c: 3010 }), null);
});

t('Flip from long to short splits into two trades', () => {
  const A = { id: 'A', kind: 'india', start: 1e6 };
  const i = { m: 'NSE', sym: 'SBIN', type: 'EQ', lot: 1 };
  const s = E.build(A, [ev('A', 1, 'ord', { oid: 'o1', inst: i, side: 1, qty: 10, ot: 'MKT', px: 800, prod: 'MIS' }), ev('A', 2, 'fill', { oid: 'o1', px: 800 }),
    ev('A', 3, 'ord', { oid: 'o2', inst: i, side: -1, qty: 25, ot: 'MKT', px: 810, prod: 'MIS' }), ev('A', 4, 'fill', { oid: 'o2', px: 810 })]);
  assert.equal(s.trades.length, 1); near(s.pos['NSE:SBIN|MIS'].qty, -15);
});

t('Deposits do not count as profit; stats', () => {
  const A = { id: 'A', kind: 'us', start: 1000, charges: false };
  const i = { m: 'US', sym: 'AAPL', type: 'EQ', lot: 1 };
  const evs = [ev('A', 1, 'dep', { amt: 500 })];
  [[100, 110], [100, 95], [100, 120], [100, 98]].forEach((p, k) => {
    evs.push(ev('A', 10 + k * 4, 'ord', { oid: 'b' + k, inst: i, side: 1, qty: 1, ot: 'MKT', px: p[0], prod: 'CASH', stop: 95 }), ev('A', 11 + k * 4, 'fill', { oid: 'b' + k, px: p[0] }),
      ev('A', 12 + k * 4, 'ord', { oid: 's' + k, inst: i, side: -1, qty: 1, ot: 'MKT', px: p[1], prod: 'CASH' }), ev('A', 13 + k * 4, 'fill', { oid: 's' + k, px: p[1] }));
  });
  const s = E.build(A, evs);
  const m = E.mark(s, {});
  near(m.pnl, 10 - 5 + 20 - 2);
  const x = S.summary(s.trades);
  assert.equal(x.n, 4); near(x.hit, 0.5); near(x.avgR, (2 - 1 + 4 - 0.4) / 4); near(x.pf, 30 / 7);
  near(S.drawdown(S.curve(s.trades), 0).dd, 5);
});

t('Sync merge keeps both devices\' events', () => {
  global.window = { MP: {} };
  const sync = require('../js/sync.js');
  delete global.window;
  const a = { docs: { ptrade: { accounts: { A: { id: 'A', stamp: 1 } }, events: [{ id: 'x', t: 1 }], notes: {} } }, stamps: { ptrade: 1 } };
  const b = { docs: { ptrade: { accounts: { A: { id: 'A', name: 'new', stamp: 2 } }, events: [{ id: 'y', t: 2 }, { id: 'x', t: 1 }], notes: {} } }, stamps: { ptrade: 2 } };
  const m = sync.merge(a, b).docs.ptrade;
  assert.equal(m.events.length, 2); assert.equal(m.accounts.A.name, 'new');
});

t('Expiry dates are Tuesdays', () => {
  R.expiries('NIFTY', 'CE', Date.parse('2026-12-09T05:00:00Z')).forEach(d => assert.equal(new Date(d + 'T00:00:00Z').getUTCDay(), 2));
  assert.deepEqual(R.expiries('BANKNIFTY', 'FUT', Date.parse('2026-12-09T05:00:00Z')), ['2026-12-29', '2027-01-26', '2027-02-23']);
});
t('Commodity with no expiry: cash cannot short, margin short at 10%, P&L in account money', () => {
  const A = { id: 'A', kind: 'india', start: 100000, charges: true };
  const i = { m: 'CMDTY', sym: 'NATGAS', type: 'SPOT', lot: 1, cur: 'INR' };
  assert.ok(R.canOpen('india', i, 'CASH', -1));
  assert.equal(R.canOpen('india', i, 'MARGIN', -1), '');
  near(R.margin(i, 'MARGIN', 100, 250, { marginPct: 10 }), 2500);
  const evs = [ev('A', 1, 'dep', { amt: 100000 }),
    ev('A', 2, 'ord', { oid: 'o1', inst: i, side: -1, qty: 100, ot: 'MKT', px: 250, prod: 'MARGIN', mpct: 10, stop: 260 }), ev('A', 3, 'fill', { oid: 'o1', px: 250 }),
    ev('A', 4, 'ord', { oid: 'o2', inst: i, side: 1, qty: 100, ot: 'MKT', px: 240, prod: 'MARGIN', ro: true }), ev('A', 5, 'fill', { oid: 'o2', px: 240 })];
  const s = E.build(A, evs), tr = s.trades[0];
  near(tr.gross, 1000); near(tr.charges, 25000 * 0.0005 + 24000 * 0.0005); near(tr.R, tr.net / 1000);
});
console.log(n + ' checks passed');
