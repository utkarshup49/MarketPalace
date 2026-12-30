/* Hand-checked examples for the Bar Replay detection rules (js/replay/detect.js).
   Run: node scripts/test_replay_detect.js
   Each case builds a small synthetic chart where the right answer is obvious by eye:
   a flat base with ATR about 1 (bars 100 +/- 0.5), two equal swing highs or lows at a
   known level, then the test bar(s). */
const D = require('../js/replay/detect.js');
let fails = 0, n = 0;
function ok(cond, msg) { n++; if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); }

const H = 3600;
function bar(i, o, h, l, c) { return { t: 1700000000 + i * H, o: o, h: h, l: l, c: c, v: 1 }; }
/* Base: 40 quiet bars around 100 (range 99.5-100.5, ATR ~1), with two swing highs
   at 101.0 (bars 20 and 30) and two swing lows at 99.0 (bars 15 and 25). */
function base() {
  const cs = [];
  for (let i = 0; i < 40; i++) {
    let h = 100.5, l = 99.5;
    if (i === 20 || i === 30) h = 101.0;
    if (i === 15 || i === 25) l = 99.0;
    cs.push(bar(i, 100, h, l, 100));
  }
  return cs;
}
function after(cs, list) { list.forEach(function (x) { cs.push(bar(cs.length, x[0], x[1], x[2], x[3])); }); return cs; }
function quiet(k) { const a = []; for (let i = 0; i < k; i++) a.push([100, 100.5, 99.5, 100]); return a; }
/* Only look at equal-level events from bar 40 on (prior-day levels are off: 1h bars,
   but these 40 bars span two days, so pass tf '1w' with a month unit to keep it clean). */
function events(cs) { return D.scan(cs, { tf: '1w', minIndex: 40 }).filter(function (e) { return e.src === 'equal'; }); }

// 1. Sweep of a high: wick to 101.6 above 101.0, close 100.4 back inside, then drop below 100.
{ const cs = after(base(), [[100.2, 101.6, 100.1, 100.4]].concat([[100.4, 100.5, 99.6, 99.7], [99.7, 99.8, 98.9, 99.0]], quiet(12)));
  const e = events(cs)[0];
  ok(e && e.label === 'sweep-high' && e.i === 40 && Math.abs(e.level - 101) < 1e-9, '1 sweep of equal highs at 101 -> sweep-high at bar 40'); }

// 2. Sweep of a low: wick to 98.4, close 99.6, then rally to 100.2+ (1 ATR above 99).
{ const cs = after(base(), [[99.8, 99.9, 98.4, 99.6], [99.6, 100.3, 99.5, 100.2]].concat(quiet(12)));
  const e = events(cs)[0];
  ok(e && e.label === 'sweep-low' && e.i === 40, '2 sweep of equal lows at 99 -> sweep-low'); }

// 3. Clean breakout: close 101.5 above 101, holds 3 bars, runs to 102.6 (>= 101 + 1.5 ATR).
{ const cs = after(base(), [[100.4, 101.6, 100.3, 101.5], [101.5, 101.9, 101.3, 101.8], [101.8, 102.3, 101.6, 102.2], [102.2, 102.8, 102.0, 102.6]].concat(quiet(10).map(function () { return [102.6, 102.9, 102.3, 102.6]; })));
  const e = events(cs)[0];
  ok(e && e.label === 'breakout-up' && e.i === 40, '3 close above 101, holds, follow-through -> breakout-up'); }

// 4. Breakdown: mirror of 3 below 99.
{ const cs = after(base(), [[99.6, 99.7, 98.4, 98.5], [98.5, 98.7, 98.1, 98.2], [98.2, 98.4, 97.7, 97.8], [97.8, 98.0, 97.2, 97.4]].concat(quiet(10).map(function () { return [97.4, 97.7, 97.1, 97.4]; })));
  const e = events(cs)[0];
  ok(e && e.label === 'breakdown', '4 close below 99, holds, follow-through -> breakdown'); }

// 5. Failed breakout: close 101.3 above 101, next bar closes 100.6 back inside.
{ const cs = after(base(), [[100.4, 101.4, 100.3, 101.3], [101.3, 101.4, 100.5, 100.6]].concat(quiet(12)));
  const e = events(cs)[0];
  ok(e && e.label === 'failed-up', '5 close above then back inside within 3 bars -> failed-up'); }

// 6. Closed above but no follow-through and no fail -> left out (ambiguous).
{ const cs = after(base(), [[100.4, 101.4, 100.3, 101.3]].concat(quiet(13).map(function () { return [101.3, 101.6, 101.1, 101.3]; })));
  const e = events(cs).filter(function (x) { return x.side === 'high'; })[0];
  ok(e && e.label === 'decoy' && e.how === 'cross', '6 close above with no follow-through -> decoy (cross)'); }

// 7. Wick above, close back inside, but no 1 ATR move -> not a sweep.
{ const cs = after(base(), [[100.2, 101.6, 100.1, 100.4]].concat(quiet(13).map(function () { return [100.4, 100.8, 100.2, 100.5]; })));
  const e = events(cs).filter(function (x) { return x.side === 'high'; })[0];
  ok(e && e.label === 'decoy' && e.how === 'cross', '7 wick above without the 1 ATR move -> decoy (cross), not a sweep'); }

// 8. Decoy: touch 100.9 (within tolerance of 101, not beyond), then nothing for 10 bars.
{ const cs = after(base(), [[100.3, 100.9, 100.2, 100.5]].concat(quiet(13).map(function () { return [100.4, 100.6, 100.2, 100.4]; })));
  const e = events(cs)[0];
  ok(e && e.label === 'decoy' && e.how === 'touch' && e.side === 'high', '8 touch of 101 with nothing after -> decoy'); }

// 9. Chop: 40 bars inside 99.5-100.5 with ATR ~1 -> chop (range 1 <= 2 ATR).
{ const cs = []; for (let i = 0; i < 60; i++) cs.push(bar(i, 100, 100.5, 99.5, 100));
  const e = D.scan(cs, { tf: '1w' }).filter(function (x) { return x.label === 'chop'; })[0];
  ok(e && e.i >= 44, '9 flat 1-ATR range for 30+ bars -> chop'); }

// 10. Trend is not chop.
{ const cs = []; for (let i = 0; i < 80; i++) cs.push(bar(i, 100 + i, 101 + i, 99.5 + i, 100.8 + i));
  ok(!D.scan(cs, { tf: '1w' }).some(function (x) { return x.label === 'chop'; }), '10 steady trend -> no chop'); }

// 11. Tolerance band: 0.1% floor, 0.3% cap.
ok(Math.abs(D.tolAt(100, 0.01) - 0.1) < 1e-9 && Math.abs(D.tolAt(100, 5) - 0.3) < 1e-9 && Math.abs(D.tolAt(100, 0.8) - 0.2) < 1e-9, '11 tolerance 0.1-0.3% scaled by ATR');

// 12. Scoring.
ok(D.isRight('sweep-low', 'sweep', 'long') && !D.isRight('sweep-low', 'sweep', 'short') && D.isRight('decoy', 'none') &&
   D.isRight('chop', 'none') && !D.isRight('decoy', 'chop') && D.isRight('failed-up', 'fail', 'short'), '12 right/wrong calls');

// 13. Prior-day high on hourly bars: day 1 high 105, day 2 wicks to 105.8 and closes 104.6, then falls.
{ const cs = []; const t0 = Date.UTC(2024, 0, 1) / 1000;
  for (let i = 0; i < 24; i++) cs.push({ t: t0 + i * H, o: 104, h: i === 12 ? 105 : 104.5, l: 103.5, c: 104, v: 1 });
  cs.push({ t: t0 + 24 * H, o: 104, h: 105.8, l: 103.9, c: 104.6, v: 1 });
  cs.push({ t: t0 + 25 * H, o: 104.6, h: 104.7, l: 103.6, c: 103.7, v: 1 });
  for (let i = 26; i < 40; i++) cs.push({ t: t0 + i * H, o: 103.7, h: 104, l: 103.4, c: 103.7, v: 1 });
  const e = D.scan(cs, { tf: '1h' }).filter(function (x) { return x.src === 'prior'; })[0];
  ok(e && e.label === 'sweep-high' && e.level === 105 && e.i === 24, '13 sweep of the prior day high'); }


// ---- trade simulation (js/replay/sim.js) ----
const S = require('../js/replay/sim.js');
function B(o, h, l, c) { return { o: o, h: h, l: l, c: c }; }
{ const r = S.run({ dir: 'long', type: 'market', entry: 100, stop: 98, target: 104 }, [B(100, 101, 99.5, 100.5), B(100.5, 104.5, 100, 104)]);
  ok(r.filled && r.how === 'target' && Math.abs(r.r - 2) < 1e-9, '14 market long hits 2R target'); }
{ const r = S.run({ dir: 'long', type: 'market', entry: 100, stop: 98, target: 104 }, [B(100, 104.5, 97.5, 101)]);
  ok(r.how === 'stop' && Math.abs(r.r + 1) < 1e-9, '15 bar touching stop and target -> stop counts'); }
{ const r = S.run({ dir: 'short', type: 'limit', entry: 102, stop: 103, target: 99 }, [B(100, 101, 99.5, 100.5), B(100.5, 102.2, 100.4, 101.8), B(101.8, 101.9, 98.8, 99)]);
  ok(r.fill === 102 && r.how === 'target' && Math.abs(r.r - 3) < 1e-9, '16 sell limit fills at 102, target 99 = 3R'); }
{ const r = S.run({ dir: 'long', type: 'stop', entry: 101, stop: 99, target: 105 }, [B(102, 102.5, 101.5, 102)]);
  ok(r.fill === 102 && r.how === 'open at end' && Math.abs(r.r) < 1e-9, '17 buy stop gaps above -> fills at open 102; marked at the last close (0R)'); }
{ const r = S.run({ dir: 'long', type: 'market', entry: 100, stop: 98, target: 106 }, [B(100, 100.5, 99.8, 100), B(97, 97.5, 96, 96.5)]);
  ok(r.how === 'stop' && Math.abs(r.r + 1.5) < 1e-9, '18 gap below the stop exits at the open (-1.5R)'); }
{ const r = S.run({ dir: 'long', type: 'limit', entry: 95, stop: 93, target: 99, expiry: 2 }, [B(100, 101, 99, 100), B(100, 101, 99, 100), B(96, 96, 94, 95)]);
  ok(!r.filled && /cancel/.test(r.how) && r.r === 0, '19 limit not filled within expiry -> cancelled, 0R'); }

console.log(fails ? fails + ' of ' + n + ' failed' : 'all ' + n + ' passed');
process.exit(fails ? 1 : 0);
