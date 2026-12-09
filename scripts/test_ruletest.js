/* Tests for the strategy rule tester engine (js/practice/ruletest-engine.js).
   Run: node scripts/test_ruletest.js */
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
global.window = global; global.MP = {};
eval(fs.readFileSync(path.join(root, 'js/indicators.js'), 'utf8'));
eval(fs.readFileSync(path.join(root, 'js/practice/ruletest-engine.js'), 'utf8'));
const RT = MP.ruleTest;
let pass = 0;
function t(name, fn) { try { fn(); pass++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; } }
function file(rows, events, info) {
  return { sym: 'TEST', tf: '1d', info: info || {}, events: events || [],
    cs: rows.map(function (r, i) { return { t: '2024-01-' + String(i + 1).padStart(2, '0'), o: r[0], h: r[1], l: r[2], c: r[3], v: r[4] || 1000 }; }) };
}
function rule(o) { return Object.assign(RT.defaults(), { costs: false, slip: 0, hold: 0 }, o); }
const flat = function (n, p) { const a = []; for (let i = 0; i < n; i++) a.push([p, p + 1, p - 1, p]); return a; };

t('enters at next open, target hit', function () {
  const rows = flat(5, 100).concat([[100, 101, 99, 100], [100, 103, 99.5, 102], [102, 106, 101, 105]]);
  const f = file(rows, [{ p: 'hammer', s: 5, e: 5, d: 1, q: 't', k: 't' }]);
  const r = RT.runFile(f, rule({ pattern: { id: 'hammer' }, stop: { t: 'candle' }, target: { t: 'r', v: 2 } }));
  assert.strictEqual(r.trades.length, 1);
  const x = r.trades[0];
  assert.strictEqual(x.e, 6); assert.strictEqual(x.entry, 100); assert.strictEqual(x.stop, 99); assert.strictEqual(x.target, 102);
  assert.strictEqual(x.why, 'target'); assert.strictEqual(x.exit, 102); assert.strictEqual(x.r, 2);
});
t('stop wins when one candle touches both', function () {
  const rows = flat(5, 100).concat([[100, 101, 99, 100], [100, 103, 98, 102]]);
  const f = file(rows, [{ p: 'hammer', s: 5, e: 5, d: 1, q: 't', k: 't' }]);
  const x = RT.runFile(f, rule({ pattern: { id: 'hammer' }, target: { t: 'r', v: 2 } })).trades[0];
  assert.strictEqual(x.why, 'stop'); assert.strictEqual(x.r, -1);
});
t('gap below stop fills at the open (worse than -1R)', function () {
  const rows = flat(5, 100).concat([[100, 101, 99, 100], [100, 100.5, 99.5, 100], [97, 98, 96, 97]]);
  const f = file(rows, [{ p: 'hammer', s: 5, e: 5, d: 1, q: 't', k: 't' }]);
  const x = RT.runFile(f, rule({ pattern: { id: 'hammer' }, target: { t: 'r', v: 2 } })).trades[0];
  assert.strictEqual(x.why, 'stop'); assert.strictEqual(x.exit, 97); assert.strictEqual(x.r, -3);
});
t('bearish pattern ignored for a long rule; short works', function () {
  const rows = flat(5, 100).concat([[100, 101, 99, 100], [100, 100.5, 97, 98]]);
  const evs = [{ p: 'engulfing', s: 4, e: 5, d: -1, q: 't', k: 't' }];
  assert.strictEqual(RT.runFile(file(rows, evs), rule({ pattern: { id: 'engulfing' } })).trades.length, 0);
  const x = RT.runFile(file(rows, evs), rule({ side: 'short', pattern: { id: 'engulfing' }, target: { t: 'r', v: 2 } })).trades[0];
  assert.strictEqual(x.stop, 101); assert.strictEqual(x.target, 98); assert.strictEqual(x.why, 'target'); assert.strictEqual(x.r, 2);
});
t('max hold exits at the close', function () {
  const rows = flat(5, 100).concat([[100, 101, 99, 100], [100, 100.5, 99.5, 100.2], [100.2, 100.6, 99.6, 100.4]]);
  const f = file(rows, [{ p: 'hammer', s: 5, e: 5, d: 1, q: 't', k: 't' }]);
  const x = RT.runFile(f, rule({ pattern: { id: 'hammer' }, target: { t: 'none' }, hold: 2 })).trades[0];
  assert.strictEqual(x.why, 'time'); assert.strictEqual(x.x, 7); assert.ok(Math.abs(x.r - 0.4) < 1e-9);
});
t('textbook-only filter uses the on-the-day quality', function () {
  const rows = flat(8, 100);
  const f = file(rows, [{ p: 'hammer', s: 3, e: 3, d: 1, q: 'i', k: 't' }]);
  assert.strictEqual(RT.runFile(f, rule({ pattern: { id: 'hammer', quality: 't' } })).trades.length, 0);
  assert.strictEqual(RT.runFile(f, rule({ pattern: { id: 'hammer', quality: 'any' } })).trades.length, 1);
});
t('crosses and edge-triggered states', function () {
  const L = [1, 1, 1, 3, 3, 3, 1, 3], R = [2, 2, 2, 2, 2, 2, 2, 2];
  const mk = function () { return { L: L, R: R }; };
  // RSI-free check through a fake file: price vs SMA(1) equals close, so use 'ma' with same series instead
  const f = file(L.map(function (c) { return [c, c + 0.5, c - 0.5, c]; }));
  const s = RT.signals(f, rule({ conds: [{ t: 'price', op: 'xa', k: 'sma', n: 3 }] }));
  assert.ok(s.some(Boolean));
  const st = RT.signals(f, rule({ conds: [{ t: 'price', op: 'above', k: 'sma', n: 3 }] }));
  // fires only when it turns true, not on every candle above
  const fired = st.map(function (x, i) { return x ? i : -1; }).filter(function (i) { return i >= 0; });
  fired.forEach(function (i) { assert.ok(!(st[i - 1])); });
  mk();
});
t('mirror flips ops, RSI level and bands', function () {
  const m = RT.mirrorCond({ t: 'rsi', n: 14, op: 'xa', v: 30 });
  assert.strictEqual(m.op, 'xb'); assert.strictEqual(m.v, 70);
  assert.strictEqual(RT.mirrorCond({ t: 'bb', op: 'below', band: 'lower' }).band, 'upper');
  assert.strictEqual(RT.mirrorCond({ t: 'vol', op: 'above' }).op, 'above');
});
t('charges: delivery round trip of Rs 1 lakh is about Rs 236', function () {
  const c = RT.roundTrip('CNC', 'long', 1000, 100, 100);
  assert.ok(c > 230 && c < 240, c);
});
t('summary: expectancy equals average R, drawdown', function () {
  const tr = [1, -1, -1, 2, -1].map(function (r, i) { return { r: r, t1: '2024-01-0' + (i + 1), sym: 'A', bars: 1, why: 'x' }; });
  const s = RT.summary(tr);
  assert.ok(Math.abs(s.expectancy - s.avgR) < 1e-9); assert.strictEqual(s.maxDD, -2); assert.strictEqual(s.streak, 2);
});

/* Real data smoke test: every symbol, a few rules, no crashes, no look-ahead entries. */
const dir = path.join(root, 'data/market/1d');
MP.marketIndex = { symbols: {} };
const files = [];
MP.market = { add: function (sym, tf, d) { const cs = []; let tt = 0; for (let i = 0; i < d.t.length; i++) { tt += d.t[i]; cs.push({ t: new Date(tt * 864e5).toISOString().slice(0, 10), o: d.o[i], h: d.h[i], l: d.l[i], c: d.c[i], v: d.v[i] }); } files.push({ sym: sym, tf: tf, cs: cs, events: d.events || [], info: {} }); } };
fs.readdirSync(dir).forEach(function (fn) { eval(fs.readFileSync(path.join(dir, fn), 'utf8')); });
const rules = [
  rule({ pattern: { id: 'engulfing' }, conds: [{ t: 'price', op: 'above', k: 'sma', n: 200 }], target: { t: 'r', v: 2 }, hold: 20, costs: true }),
  rule({ conds: [{ t: 'ma', k1: 'ema', n1: 20, op: 'xa', k2: 'ema', n2: 50 }], target: { t: 'opposite' }, stop: { t: 'atr', v: 2 } }),
  rule({ conds: [{ t: 'rsi', n: 14, op: 'xa', v: 30 }, { t: 'vol', op: 'above', m: 1.5, n: 20 }], stop: { t: 'pct', v: 3 }, target: { t: 'r', v: 1.5 }, hold: 10, side: 'long' }),
  rule({ side: 'short', pattern: { id: 'any-chart' }, stop: { t: 'pattern' }, target: { t: 'r', v: 2 }, confirm: true })
];
rules.forEach(function (rl, k) {
  t('real data rule ' + k, function () {
    let all = [];
    files.forEach(function (f) {
      const r = RT.runFile(f, rl);
      r.trades.forEach(function (x) {
        assert.ok(x.e > x.sig, 'entry after signal'); assert.ok(x.x >= x.e); assert.ok(isFinite(x.r));
        if (rl.confirm) assert.ok(x.e === x.sig + 2);
      });
      for (let i = 1; i < r.trades.length; i++) assert.ok(r.trades[i].e > r.trades[i - 1].x, 'one trade at a time');
      all = all.concat(r.trades);
    });
    const s = RT.summary(all);
    console.log('  rule ' + k + ': ' + s.n + ' trades, win ' + (s.winRate * 100).toFixed(0) + '%, avg ' + s.avgR.toFixed(2) + 'R, maxDD ' + s.maxDD.toFixed(1) + 'R');
    assert.ok(s.n > 0);
  });
});
console.log(pass + ' tests passed');
