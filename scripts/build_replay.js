/* Bar Replay: offline scenario scan. Writes data/replay/cands-<market>-<tf>.js
   (candidate start points) and data/replay/fut/<SYM>.js (futures daily candles).

   Run: NODE_USE_ENV_PROXY=1 node scripts/build_replay.js [--only crypto|nse|fut] [--tf 5m,1h]
   Crypto candles come from Binance public klines (data-api.binance.vision) and are cached
   in .cache/replay (not committed); the page fetches them again in the browser, so only
   the candidate list is stored in the repo. NSE uses the bundled data/market files
   (1h -> 1h/4h, 1d -> 1d/1w) plus the 5m/15m archive in data/replay/nse/.
   Futures daily candles come from Yahoo and are bundled (small).

   Rules for a candidate:
   - the event bar has at least 1 year of history before it (NSE 5m/15m: whatever the
     archive holds, at least 400 bars, marked short history)
   - no bar from 80 bars before to 10 after the event gaps more than 20% (unadjusted
     splits/bonuses in Yahoo data)
   - NSE 1H-1W: at least 20 bars before the event lie inside the hourly data (about the
     last 2 years), so the page can switch between every timeframe
   - at most CAP events per symbol, timeframe and label (seeded random sample), so the
     files stay small. */
const fs = require('fs'), path = require('path');
const D = require('../js/replay/detect.js');
const G = require('../js/replay/agg.js');
const ROOT = path.join(__dirname, '..');
const CACHE = path.join(ROOT, '.cache', 'replay');
fs.mkdirSync(CACHE, { recursive: true });

const CRYPTO = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT', 'LINKUSDT', 'AVAXUSDT'];
const FUT = { 'SB=F': 'Sugar No.11', 'CC=F': 'Cocoa', 'CT=F': 'Cotton No.2', 'KC=F': 'Coffee', 'CL=F': 'WTI crude' };
const TFS = ['5m', '15m', '1h', '4h', '1d', '1w'];
/* Crypto history to scan per tf (years back from now). 1h and up: all of it. */
const YEARS = { '5m': 3, '15m': 4 };
const CAP = 60, CAP_DECOY = 120;
const YEAR = 365 * 86400;
const LABELS = ['sweep-low', 'sweep-high', 'breakout-up', 'breakdown', 'failed-up', 'failed-down', 'chop', 'decoy'];

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const onlyTf = args.includes('--tf') ? args[args.indexOf('--tf') + 1].split(',') : null;

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function getJSON(url, tries) {
  for (let k = 0; k < (tries || 5); k++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (r.ok) return await r.json();
      if (r.status === 404) throw new Error('404 ' + url);
    } catch (e) { if (k === (tries || 5) - 1) throw e; }
    await sleep(1000 * (k + 1));
  }
  throw new Error('failed ' + url);
}

/* seeded random */
function rng(seed) { let s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function hash(str) { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

async function binance(sym, tf) {
  const file = path.join(CACHE, sym + '-' + tf + '.json');
  let cs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  const ms = G.SEC[tf] * 1000;
  let start = cs.length ? cs[cs.length - 1].t * 1000 + ms : (YEARS[tf] ? Date.now() - YEARS[tf] * YEAR * 1000 : 0);
  const now = Date.now();
  while (start < now - ms) {
    const k = await getJSON('https://data-api.binance.vision/api/v3/klines?symbol=' + sym + '&interval=' + tf + '&limit=1000&startTime=' + start);
    if (!k.length) break;
    k.forEach(function (x) { if (x[6] < now) cs.push({ t: x[0] / 1000, o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5] }); });
    start = k[k.length - 1][0] + ms;
    if (k.length < 1000) break;
  }
  fs.writeFileSync(file, JSON.stringify(cs));
  return cs;
}

/* Bundled NSE files: MP.market.add(sym, tf, {t:[deltas], o,h,l,c,v}) */
function loadMarket(file, tf) {
  let got = null;
  const MP = { market: { add: function (s, t, d) { got = d; } } };
  new Function('MP', fs.readFileSync(file, 'utf8'))(MP);
  const cs = []; let t = 0;
  for (let i = 0; i < got.t.length; i++) {
    t += got.t[i];
    const sec = tf === '1d' ? t * 86400 + 555 * 60 - 19800 : t * 60;
    cs.push({ t: sec, o: got.o[i], h: got.h[i], l: got.l[i], c: got.c[i], v: got.v[i] || 0 });
  }
  return cs;
}

async function yahooDaily(sym) {
  const j = await getJSON('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?interval=1d&range=max');
  const r = j.chart.result[0], q = r.indicators.quote[0], cs = [];
  r.timestamp.forEach(function (t, i) {
    if (q.open[i] == null || q.close[i] == null || q.high[i] == null || q.low[i] == null) return;
    cs.push({ t: Math.floor(t / 86400) * 86400, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume[i] || 0 });
  });
  return cs.filter(function (c, i) { return i === 0 || c.t > cs[i - 1].t; });
}

function round(x) { return +x.toPrecision(7); }
function pick(events, cs, sym, tf, minHist, out, shortHist, h1) {
  const minT = cs.length ? cs[0].t + minHist : 0;
  const by = {};
  events.forEach(function (e) {
    if (cs[e.i].t < minT || e.i < 80) return;
    if (shortHist && e.i < 400) return;
    /* NSE: the replay window must sit where hourly data exists, so every timeframe from
       1H to 1W can be shown (at least 20 bars of this timeframe before the event). */
    if (h1 != null && cs[e.i - 20].t < h1) return;
    for (let m = Math.max(1, e.i - 80); m <= Math.min(cs.length - 1, e.i + 10); m++) {
      if (Math.abs(cs[m].o / cs[m - 1].c - 1) > 0.2) return;
    }
    (by[e.label] = by[e.label] || []).push(e);
  });
  LABELS.forEach(function (lab) {
    const list = by[lab] || [], r = rng(hash(sym + tf + lab));
    for (let k = list.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); const x = list[k]; list[k] = list[j]; list[j] = x; }
    list.slice(0, lab === 'decoy' ? CAP_DECOY : CAP).forEach(function (e) {
      const o = { s: sym, t: cs[e.i].t, l: lab, v: round(e.level), a: round(e.atr), src: e.src };
      if (e.side) o.sd = e.side === 'high' ? 'h' : 'l';
      if (e.how) o.how = e.how;
      if (e.hi != null) { o.hi = round(e.hi); o.lo = round(e.lo); }
      if (shortHist) o.sh = 1;
      if (h1 != null) o.h1 = h1;
      out.push(o);
    });
  });
}

function write(market, tf, list) {
  list.sort(function (a, b) { return a.t - b.t; });
  const f = path.join(ROOT, 'data', 'replay', 'cands-' + market + '-' + tf + '.js');
  fs.writeFileSync(f, '/* Bar Replay candidates. Generated by scripts/build_replay.js. Do not edit. */\n' +
    'MP.replayCands.add("' + market + '","' + tf + '",' + JSON.stringify(list) + ');\n');
  const counts = {}; list.forEach(function (c) { counts[c.l] = (counts[c.l] || 0) + 1; });
  console.log(market, tf, list.length, JSON.stringify(counts));
  return counts;
}

(async function () {
  const summary = {};
  const doTf = function (tf) { return !onlyTf || onlyTf.includes(tf); };
  if (!only || only === 'crypto') {
    for (const tf of TFS) {
      if (!doTf(tf)) continue;
      const out = [];
      for (const sym of CRYPTO) {
        const cs = await binance(sym, tf);
        pick(D.scan(cs, { tf: tf, tz: 0 }), cs, sym, tf, YEAR, out);
      }
      summary['crypto-' + tf] = write('crypto', tf, out);
    }
  }
  if (!only || only === 'nse') {
    const syms = fs.readdirSync(path.join(ROOT, 'data/market/1d')).map(function (f) { return f.replace(/\.js$/, ''); });
    for (const tf of TFS) {
      if (!doTf(tf)) continue;
      const out = [];
      for (const sym of syms) {
        let cs;
        if (tf === '5m' || tf === '15m') {
          const f = path.join(ROOT, 'data/replay/nse', tf, sym + '.js');
          if (!fs.existsSync(f)) continue;
          cs = loadMarket(f, tf);
          pick(D.scan(cs, { tf: tf, tz: 330 }), cs, sym, tf, 0, out, true);
          continue;
        }
        const src = (tf === '1h' || tf === '4h') ? '1h' : '1d';
        const f = path.join(ROOT, 'data/market', src, sym + '.js');
        if (!fs.existsSync(f)) continue;
        cs = loadMarket(f, src);
        if (tf !== src) cs = G.aggregate(cs, tf, 'nse');
        const h1f = path.join(ROOT, 'data/market/1h', sym + '.js');
        if (!fs.existsSync(h1f)) continue;
        pick(D.scan(cs, { tf: tf, tz: 330 }), cs, sym, tf, YEAR, out, false, loadMarket(h1f, '1h')[0].t);
      }
      summary['nse-' + tf] = write('nse', tf, out);
    }
  }
  if (!only || only === 'fut') {
    fs.mkdirSync(path.join(ROOT, 'data/replay/fut'), { recursive: true });
    const d1 = [], w1 = [];
    for (const sym of Object.keys(FUT)) {
      const cs = await yahooDaily(sym);
      const cols = { t: [], o: [], h: [], l: [], c: [], v: [] }; let prev = 0;
      cs.forEach(function (c) { cols.t.push(c.t / 86400 - prev); prev = c.t / 86400; cols.o.push(round(c.o)); cols.h.push(round(c.h)); cols.l.push(round(c.l)); cols.c.push(round(c.c)); cols.v.push(c.v); });
      fs.writeFileSync(path.join(ROOT, 'data/replay/fut', sym + '.js'), '/* ' + FUT[sym] + ' front-month futures, daily, from Yahoo Finance. Generated by scripts/build_replay.js. */\n' +
        'MP.replayData.add("' + sym + '","1d",' + JSON.stringify(cols) + ');\n');
      pick(D.scan(cs, { tf: '1d', tz: 0 }), cs, sym, '1d', YEAR, d1);
      const wk = G.aggregate(cs, '1w', 'fut');
      pick(D.scan(wk, { tf: '1w', tz: 0 }), wk, sym, '1w', YEAR, w1);
    }
    summary['fut-1d'] = write('fut', '1d', d1);
    summary['fut-1w'] = write('fut', '1w', w1);
  }
  const sf = path.join(ROOT, 'data/replay/summary.json');
  const old = fs.existsSync(sf) ? JSON.parse(fs.readFileSync(sf, 'utf8')) : {};
  Object.assign(old, summary);
  fs.writeFileSync(sf, JSON.stringify(old, null, 1) + '\n');
})().catch(function (e) { console.error(e); process.exit(1); });
