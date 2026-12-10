/* Indicator settings Lab: for every symbol and timeframe, search many indicator settings and check
   whether the best one still works on candles the search never saw.

   Method (the user's plan, 2026-12-10):
     - Use the last WINDOW candles of each chart (same candle count on every timeframe), plus WARM candles
       before them so the slow averages already have values on the first candle.
     - "Fit" part = the first 75% of the window: every setting is tested and ranked here.
     - "Test" part = the last 25%: the top 5 settings (and the standard setting) are tested on it. The ranking
       never sees these candles, so this is the honest score.
     - "Whole" = the top 5 on the full window. It includes the fit candles, so it always looks better than reality.
   Trades use the strategy tester's engine (js/practice/ruletest-engine.js), so the numbers match #rule-test:
   long only, enter at the next open, stop 2 x ATR(14), exit on the opposite signal, Zerodha charges, 0.05% slippage.

   Run: node scripts/build_lab.js [SYM ...]      writes data/lab/<SYM>.js and data/lab/index.js */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
global.window = global; global.MP = { marketIndex: { symbols: {} } };
eval(fs.readFileSync(path.join(root, 'data/market/index.js'), 'utf8'));
eval(fs.readFileSync(path.join(root, 'js/indicators.js'), 'utf8'));
eval(fs.readFileSync(path.join(root, 'js/practice/ruletest-engine.js'), 'utf8'));
/* Only the MP.market loader from core.js (the rest needs a browser). */
eval(fs.readFileSync(path.join(root, 'js/practice/core.js'), 'utf8').split('/* ---------------- helpers')[0] + '})();');
const RT = MP.ruleTest, IND = MP.ind;

const WINDOW = 1200, WARM = 200, FIT = 0.75, TOP = 5, MIN_FIT = 12, MIN_TEST = 5, RANDOM_RUNS = 500;
const OUT = path.join(root, 'data/lab');

/* ---------------- the settings searched ---------------- */
function maGrid(kind, def) {
  const F = [5, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50], S = [20, 21, 25, 30, 35, 40, 50, 60, 75, 100, 125, 150, 200];
  const list = [];
  F.forEach(function (a, ai) { S.forEach(function (b, bi) { if (b >= a + 5 && b >= a * 1.3) list.push({ p: [a, b], at: [ai, bi] }); }); });
  return { id: kind, name: kind === 'ema' ? 'EMA crossover' : 'SMA crossover', axes: [['Fast', F], ['Slow', S]], def: def, list: list,
    label: function (p) { return kind.toUpperCase() + ' ' + p[0] + '/' + p[1]; },
    cond: function (p) { return [{ t: 'ma', k1: kind, n1: p[0], k2: kind, n2: p[1], op: 'xa' }]; } };
}
const FAMILIES = [
  maGrid('ema', [9, 21]),   /* Varsity's moving-average chapter: 9 and 21 EMA */
  maGrid('sma', [20, 50]),
  (function () {
    const F = [5, 8, 10, 12, 15], S = [17, 21, 26, 30, 35], G = [5, 7, 9, 12], list = [];
    F.forEach(function (a, ai) { S.forEach(function (b, bi) { G.forEach(function (g, gi) { if (b > a + 4) list.push({ p: [a, b, g], at: [ai, bi, gi] }); }); }); });
    return { id: 'macd', name: 'MACD crossover', axes: [['Fast', F], ['Slow', S], ['Signal', G]], def: [12, 26, 9], list: list,
      label: function (p) { return 'MACD ' + p.join('/'); },
      cond: function (p) { return [{ t: 'macd', f: p[0], s: p[1], g: p[2], vs: 'signal', op: 'xa' }]; } };
  })(),
  (function () {
    const N = [7, 9, 11, 14, 18, 21, 25], L = [20, 25, 30, 35, 40], list = [];
    N.forEach(function (n, ni) { L.forEach(function (l, li) { list.push({ p: [n, l], at: [ni, li] }); }); });
    return { id: 'rsi', name: 'RSI leaves oversold', axes: [['Period', N], ['Buy level', L]], def: [14, 30], list: list,
      label: function (p) { return 'RSI ' + p[0] + ' (' + p[1] + '/' + (100 - p[1]) + ')'; },
      /* buy when RSI crosses back above the low level; the mirrored rule (exit) = crosses below 100 - level */
      cond: function (p) { return [{ t: 'rsi', n: p[0], v: p[1], op: 'xa' }]; } };
  })()
];
function ruleFor(fam, p) {
  return Object.assign(RT.defaults(), { name: fam.label(p), side: 'long', conds: fam.cond(p), win: 1, stop: { t: 'atr', v: 2 }, target: { t: 'opposite' }, hold: 0, costs: true, slip: 0.05 });
}

/* ---------------- data ---------------- */
function load(sym, tf) {
  const p = path.join(root, 'data/market', tf, sym + '.js');
  if (!fs.existsSync(p)) return null;
  eval(fs.readFileSync(p, 'utf8'));
  return MP.market.get(sym, tf);
}
function fourOf(c) { return c.t.slice(0, 10) + (c.t.slice(11) < '13:15' ? 'a' : 'b'); } /* NSE 4H candles: 9:15 and 13:15 */
function to4h(cs) {
  const out = []; let cur = null, k0 = null;
  cs.forEach(function (c) {
    const k = fourOf(c);
    if (k !== k0) { cur = { t: c.t, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v || 0 }; out.push(cur); k0 = k; }
    else { cur.h = Math.max(cur.h, c.h); cur.l = Math.min(cur.l, c.l); cur.c = c.c; cur.v += c.v || 0; }
  });
  return out;
}
function mkFile(sym, tf, cs, events, info) { return { sym: sym, tf: tf, cs: cs, events: events, info: info }; }

/* ---------------- maths ---------------- */
function netPct(t) { return t.pct - t.costRs / (t.qty * t.entry) * 100; }
function stats(trades, cs) {
  const s = RT.summary(trades);
  let eq = 1, peak = 1, dd = 0, bars = 0;
  s.sorted.forEach(function (t) { eq *= 1 + netPct(t) / 100; peak = Math.max(peak, eq); dd = Math.min(dd, eq / peak - 1); bars += t.bars; });
  return { n: s.n, win: s.winRate, avgR: s.avgR, pf: s.pf, ddR: s.maxDD, ret: (eq - 1) * 100, dd: dd * 100, inMkt: cs ? bars / cs : null };
}
function r3(x) { return x == null || !isFinite(x) ? null : Math.round(x * 1000) / 1000; }
function r1(x) { return x == null || !isFinite(x) ? null : Math.round(x * 10) / 10; }
function packStats(s) { return { n: s.n, win: r3(s.win), avgR: r3(s.avgR), pf: s.pf == null ? null : r3(Math.min(s.pf, 99)), ddR: r3(s.ddR), ret: r1(s.ret), dd: r1(s.dd), inMkt: r3(s.inMkt) }; }
function rng(seed) { let x = seed >>> 0 || 7; return function () { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
function seedOf(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/* Spearman rank correlation */
function spearman(a, b) {
  const rank = function (v) { const idx = v.map(function (x, i) { return [x, i]; }).sort(function (p, q) { return p[0] - q[0]; }); const r = new Array(v.length); idx.forEach(function (p, k) { r[p[1]] = k; }); return r; };
  const n = a.length; if (n < 5) return null;
  const ra = rank(a), rb = rank(b); let d = 0;
  for (let i = 0; i < n; i++) d += (ra[i] - rb[i]) * (ra[i] - rb[i]);
  return 1 - 6 * d / (n * (n * n - 1));
}

/* Random entries in the test part: same number of trades, same holding lengths, same average cost.
   Returns the share of random runs whose total return was below the strategy's. */
function randomCheck(cs, from, trades, seed) {
  if (!trades.length) return null;
  const R = rng(seed), lens = trades.map(function (t) { return t.bars; });
  const cost = trades.reduce(function (a, t) { return a + t.costRs / (t.qty * t.entry) * 100; }, 0) / trades.length;
  const mine = trades.reduce(function (a, t) { return a * (1 + netPct(t) / 100); }, 1);
  const last = cs.length - 1; let below = 0;
  for (let k = 0; k < RANDOM_RUNS; k++) {
    let eq = 1;
    lens.forEach(function (L) {
      const e = from + 1 + Math.floor(R() * Math.max(1, last - from - 1)), x = Math.min(last, e + L - 1);
      eq *= 1 + ((cs[x].c - cs[e].o) / cs[e].o * 100 - cost) / 100;
    });
    if (eq < mine) below++;
  }
  return below / RANDOM_RUNS;
}

/* ---------------- Varsity checklist on an indicator signal ---------------- */
/* Points adapted from Varsity ch.19 for an indicator entry (long). Unavailable points are null (not counted). */
const CANDLE_IDS = ['marubozu', 'spinning-top', 'doji', 'hammer', 'hanging-man', 'inverted-hammer', 'shooting-star', 'engulfing', 'piercing', 'dark-cloud',
  'harami', 'morning-star', 'evening-star', 'inside-bar', 'tweezer', 'three-soldiers', 'three-inside', 'three-outside', 'kicker', 'three-methods'];
function checklister(f, tf, hasCandles, hasCharts) {
  const cs = f.cs, cl = cs.map(function (c) { return c.c; });
  const rsi = IND.rsi(cl, 14), m = IND.macd(cl, 12, 26, 9), atr = IND.atr(cs, 14);
  const fall = tf === '1d' ? 5 : 2;
  const candleAt = {}, chartEnds = [];
  f.events.forEach(function (ev) {
    if (ev.d !== 1) return;
    if (CANDLE_IDS.indexOf(ev.p) >= 0) { if (ev.q === 't') candleAt[ev.e] = true; }
    else if (ev.p !== 'support-resistance') chartEnds.push(ev.e);
  });
  const vol = !f.info.index && cs.slice(-50).some(function (c) { return c.v > 0; });
  function pivots(a, upto, k) {
    const out = [];
    for (let i = Math.max(a, k); i <= upto - k; i++) {
      let H = true, L = true;
      for (let j = i - k; j <= i + k; j++) { if (cs[j].h > cs[i].h) H = false; if (cs[j].l < cs[i].l) L = false; }
      if (H) out.push({ type: 'H', p: cs[i].h }); if (L) out.push({ type: 'L', p: cs[i].l });
    }
    return out;
  }
  return function (i) {
    const entry = cs[i].c, stop = atr[i] != null ? entry - 2 * atr[i] : null;
    const piv = pivots(Math.max(0, i - 125), i, 5);
    let hi = -Infinity, lo = Infinity;
    for (let j = Math.max(0, i - 15); j < i; j++) { hi = Math.max(hi, cs[j].h); lo = Math.min(lo, cs[j].l); }
    const supp = stop == null ? [] : piv.filter(function (p) { return p.type === 'L'; }).map(function (p) { return Math.abs(p.p - stop) / stop * 100; });
    const tg = piv.filter(function (p) { return p.type === 'H' && p.p > entry * 1.002; }).map(function (p) { return p.p; }).sort(function (a, b) { return a - b; })[0];
    let vavg = 0; for (let j = i - 10; j < i; j++) vavg += cs[j].v || 0; vavg /= 10;
    return [
      hasCandles ? !!(candleAt[i] || candleAt[i - 1] || candleAt[i - 2]) : null,
      hi > 0 && (hi - lo) / hi * 100 >= fall,
      vol ? cs[i].v >= vavg : null,
      supp.length ? Math.min.apply(null, supp) <= 4 : false,
      hasCharts ? chartEnds.some(function (e) { return e <= i && e >= i - 60; }) : null,
      stop != null && tg != null ? (tg - entry) / (entry - stop) >= 1.5 : false,
      Math.min(rsi[i], rsi[i - 1], rsi[i - 2]) < 30 || m.macd[i] > m.signal[i]
    ];
  };
}

/* Yahoo prices are not adjusted for splits and bonuses (e.g. TRENT 2026-01-01 shows a fake -33% gap).
   Trades that hold through an open more than 20% away from the previous close are dropped. */
function run(f, rule, o) {
  const r = RT.runFile(f, rule, o), cs = f.cs;
  r.trades = r.trades.filter(function (t) { for (let j = Math.max(1, t.e); j <= t.x; j++) if (Math.abs(cs[j].o / cs[j - 1].c - 1) > 0.2) return false; return true; });
  return r;
}

/* ---------------- one symbol, one timeframe ---------------- */
function runTf(sym, tf, base) {
  let cs = base.cs, events = base.events, hasCandles = true, hasCharts = tf === '1d';
  if (tf === '4h') { cs = to4h(cs); events = []; hasCandles = false; }
  const W = Math.min(WINDOW, cs.length - WARM);
  if (W < 400) return null;
  const warm = cs.length - W - WARM, fitN = Math.round(W * FIT);
  const all = cs.slice(warm), info = base.info;
  const evs = events.map(function (e) { return Object.assign({}, e, { s: e.s - warm, e: e.e - warm }); }).filter(function (e) { return e.s >= 0; });
  const full = mkFile(sym, tf, all, [], info);
  const fit = mkFile(sym, tf, all.slice(0, WARM + fitN), [], info);
  const split = WARM + fitN;  /* first test candle (index in `all`) */
  const ck = checklister(mkFile(sym, tf, all, evs, info), tf, hasCandles, hasCharts);
  const bh = function (a, b) { return r1((all[b].c / all[a].c - 1) * 100); };
  const res = {
    candles: { from: all[WARM].t, split: all[split].t, to: all[all.length - 1].t, fit: fitN, test: W - fitN },
    bh: { fit: bh(WARM - 1, split - 1), test: bh(split - 1, all.length - 1), whole: bh(WARM - 1, all.length - 1) },
    points: [hasCandles, true, !info.index, true, hasCharts, true, true].filter(Boolean).length,
    fams: {}
  };
  FAMILIES.forEach(function (fam) {
    /* 1. fit every setting */
    const fitS = fam.list.map(function (g) {
      const r = run(fit, ruleFor(fam, g.p), { from: WARM });
      return stats(r.trades, fitN);
    });
    /* plateau score: average expectancy of the setting and its grid neighbours (one step on any axis) */
    const key = function (at) { return at.join(','); }, byAt = {};
    fam.list.forEach(function (g, k) { byAt[key(g.at)] = k; });
    const plateau = fam.list.map(function (g, k) {
      if (fitS[k].n < MIN_FIT) return null;
      const xs = [fitS[k].avgR];
      g.at.forEach(function (v, d) { [-1, 1].forEach(function (s) {
        const at = g.at.slice(); at[d] = v + s; const j = byAt[key(at)];
        if (j != null && fitS[j].n >= MIN_FIT) xs.push(fitS[j].avgR); else if (j != null) xs.push(Math.min(0, fitS[j].avgR));
      }); });
      return xs.reduce(function (a, b) { return a + b; }, 0) / xs.length;
    });
    const order = fam.list.map(function (g, k) { return k; }).filter(function (k) { return plateau[k] != null; })
      .sort(function (a, b) { return plateau[b] - plateau[a]; });
    const top = order.slice(0, TOP);
    const defK = fam.list.findIndex(function (g) { return g.p.join() === fam.def.join(); });
    /* 2. test the top 5 and the standard setting on the unseen candles, then on the whole window */
    const one = function (k) {
      const rule = ruleFor(fam, fam.list[k].p);
      const t = run(full, rule, { from: split }), w = run(full, rule, { from: WARM });
      const testTr = t.trades;
      const out = { k: k, fit: packStats(fitS[k]), test: packStats(stats(testTr, W - fitN)), whole: packStats(stats(w.trades, W)), plateau: r3(plateau[k]),
        rand: r3(randomCheck(all, split, testTr, seedOf(sym + tf + fam.id + k))) };
      /* checklist score of every trade in the whole window */
      out.ck = w.trades.map(function (x) { const p = ck(x.sig); return [p.map(function (v) { return v == null ? 2 : v ? 1 : 0; }).join(''), r3(x.r), x.sig >= split ? 1 : 0]; });
      const lastT = w.trades[w.trades.length - 1];
      out.now = lastT && lastT.why === 'open' ? { since: lastT.t0, entry: r3(lastT.entry), stop: r3(lastT.stop) } : null;
      out.lastSig = lastT ? lastT.t0 : null;
      return out;
    };
    const tops = top.map(one), def = defK >= 0 ? one(defK) : null;
    /* how well does the fit ranking predict the test ranking, over all settings with enough trades? */
    const pairs = [];
    fam.list.forEach(function (g, k) {
      if (fitS[k].n < MIN_FIT) return;
      const t = stats(run(full, ruleFor(fam, g.p), { from: split }).trades, W - fitN);
      if (t.n >= 2) pairs.push([fitS[k].avgR, t.avgR]);
    });
    const rho = spearman(pairs.map(function (p) { return p[0]; }), pairs.map(function (p) { return p[1]; }));
    /* verdict on the setting the fit ranked first (choosing by the test result would peek at the test) */
    let verdict = 'none', checks = null;
    if (!tops.length) verdict = 'few-fit';
    else {
      const b = tops[0], T = b.test;
      checks = { fit: b.fit.avgR > 0, trades: T.n >= MIN_TEST, profit: T.avgR > 0, std: !def || T.avgR > def.test.avgR || def.k === b.k, bh: T.ret > res.bh.test, rand: b.rand != null && b.rand >= 0.8 };
      if (!checks.fit) verdict = 'avoid';  /* even the best setting lost money on the fit candles */
      else if (!checks.trades) verdict = 'few-test';
      else if (!checks.profit || !checks.std) verdict = 'avoid';
      else if (checks.bh && checks.rand) verdict = 'suits';
      else verdict = 'partly';
    }
    res.fams[fam.id] = {
      grid: fam.list.map(function (g, k) { return [fitS[k].n, r3(fitS[k].avgR), r3(fitS[k].win)]; }),
      tops: tops, def: def, rho: r3(rho), rhoN: pairs.length, verdict: verdict, checks: checks,
      stayed: tops.filter(function (t) { return t.test.n >= MIN_TEST && t.test.avgR > 0; }).length
    };
  });
  return res;
}

function main() {
  const want = process.argv.slice(2);
  const syms = want.length ? want : Object.keys(MP.marketIndex.symbols);
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
  const indexPath = path.join(OUT, 'index.js');
  let index = { symbols: {} };
  if (want.length && fs.existsSync(indexPath)) { global.MP.labIndex = null; eval(fs.readFileSync(indexPath, 'utf8')); index = MP.labIndex; }
  const t0 = Date.now();
  /* totals over every symbol: checklist score buckets (fit #1 setting, test-part trades only) and fit-vs-test correlation */
  const agg = {};
  syms.forEach(function (sym) {
    const d = load(sym, '1d'), h = load(sym, '1h');
    const out = {};
    if (d) out['1d'] = runTf(sym, '1d', d);
    if (h) { out['4h'] = runTf(sym, '4h', h); out['1h'] = runTf(sym, '1h', h); }
    const row = {};
    Object.keys(out).forEach(function (tf) {
      if (!out[tf]) return;
      const A = agg[tf] || (agg[tf] = { ck: {}, rho: {} });
      Object.keys(out[tf].fams).forEach(function (id) {
        const F = out[tf].fams[id];
        if (F.rho != null) (A.rho[id] || (A.rho[id] = [])).push(F.rho);
        (F.tops[0] ? F.tops[0].ck : []).forEach(function (c) {
          if (!c[2]) return;
          const pts = c[0].split('').filter(function (x) { return x === '1'; }).length;
          const B = A.ck[pts] || (A.ck[pts] = { n: 0, wins: 0, sumR: 0 });
          B.n++; if (c[1] > 0) B.wins++; B.sumR += c[1];
        });
      });
      const r = {};
      Object.keys(out[tf].fams).forEach(function (id) { const F = out[tf].fams[id]; const b = F.tops[0]; r[id] = [F.verdict, b ? b.k : null, b ? b.test.avgR : null, b ? b.test.n : 0]; });
      row[tf] = r;
    });
    index.symbols[sym] = { index: !!(MP.marketIndex.symbols[sym] || {}).index, tfs: row };
    fs.writeFileSync(path.join(OUT, sym + '.js'), '/* Indicator settings Lab results. Generated by scripts/build_lab.js. Do not edit. */\nMP.lab.add(' + JSON.stringify(sym) + ',' + JSON.stringify(out) + ');\n');
    console.log(sym, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  });
  if (!want.length) {
    Object.keys(agg).forEach(function (tf) {
      Object.keys(agg[tf].rho).forEach(function (id) { const v = agg[tf].rho[id].sort(function (a, b) { return a - b; }); agg[tf].rho[id] = { median: r3(v[Math.floor(v.length / 2)]), n: v.length }; });
      Object.keys(agg[tf].ck).forEach(function (k) { const B = agg[tf].ck[k]; B.sumR = r3(B.sumR); });
    });
    index.agg = agg;
  }
  index.built = new Date().toISOString().slice(0, 10);
  index.data = MP.marketIndex.built;
  index.method = { window: WINDOW, warm: WARM, fit: FIT, top: TOP, minFit: MIN_FIT, minTest: MIN_TEST, randomRuns: RANDOM_RUNS };
  index.families = FAMILIES.map(function (f) { return { id: f.id, name: f.name, axes: f.axes, def: f.def, list: f.list.map(function (g) { return g.p; }) }; });
  fs.writeFileSync(indexPath, '/* Indicator settings Lab: summary of every symbol. Generated by scripts/build_lab.js. Do not edit. */\nMP.labIndex = ' + JSON.stringify(index) + ';\n');
}
main();
