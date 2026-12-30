/* Bar Replay: nightly archive of NSE 5m and 15m candles.
   Yahoo serves only the last 60 days of 5m/15m bars, so this keeps every day it has
   seen in data/replay/nse/<5m|15m>/<SYM>.js and adds new days on each run. The
   history grows by one day per trading day; once a symbol has a year of it, the
   Bar Replay candidates for that timeframe meet the full 1-year rule.
   Run: NODE_USE_ENV_PROXY=1 node scripts/archive_nse_intraday.js  (then build_replay.js --only nse --tf 5m,15m) */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const syms = fs.readdirSync(path.join(ROOT, 'data/market/1d')).map(function (f) { return f.replace(/\.js$/, ''); });
const YH = { NIFTY: '^NSEI', BANKNIFTY: '^NSEBANK' };
/* 5m is kept for the two indices and ten of the most traded stocks only (size: about
   10 MB a year); 15m for all bundled symbols (about 16 MB a year). */
const FIVE = ['NIFTY', 'BANKNIFTY', 'RELIANCE', 'HDFCBANK', 'ICICIBANK', 'INFY', 'TCS', 'SBIN', 'BHARTIARTL', 'ITC', 'LT', 'AXISBANK'];
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function read(file) {
  if (!fs.existsSync(file)) return [];
  let g = null; const MP = { market: { add: function (s, t, d) { g = d; } } };
  new Function('MP', fs.readFileSync(file, 'utf8'))(MP);
  const out = []; let t = 0;
  for (let i = 0; i < g.t.length; i++) { t += g.t[i]; out.push([t, g.o[i], g.h[i], g.l[i], g.c[i], g.v[i]]); }
  return out;
}
function write(file, sym, tf, rows) {
  const d = { t: [], o: [], h: [], l: [], c: [], v: [] }; let prev = 0;
  rows.forEach(function (r) { d.t.push(r[0] - prev); prev = r[0]; d.o.push(r[1]); d.h.push(r[2]); d.l.push(r[3]); d.c.push(r[4]); d.v.push(r[5]); });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '/* NSE ' + tf + ' candles from Yahoo Finance, archived nightly by scripts/archive_nse_intraday.js. t = minutes since 1970 UTC (deltas). */\n' +
    'MP.market.add(' + JSON.stringify(sym) + ',"' + tf + '",' + JSON.stringify(d) + ');\n');
}
function rp(x) { return +(+x).toPrecision(7); }

(async function () {
  let added = 0;
  for (const tf of ['5m', '15m']) {
    for (const sym of syms) {
      if (tf === '5m' && FIVE.indexOf(sym) < 0) continue;
      const y = YH[sym] || sym + '.NS';
      let j = null;
      for (let k = 0; k < 4 && !j; k++) {
        try {
          const r = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(y) + '?interval=' + tf + '&range=60d', { headers: { 'User-Agent': 'Mozilla/5.0' } });
          if (r.ok) j = await r.json(); else await sleep(1500 * (k + 1));
        } catch (e) { await sleep(1500 * (k + 1)); }
      }
      const res = j && j.chart && j.chart.result && j.chart.result[0];
      if (!res || !res.timestamp) { console.log('no data', sym, tf); continue; }
      const q = res.indicators.quote[0];
      const file = path.join(ROOT, 'data/replay/nse', tf, sym + '.js');
      const have = read(file), seen = {};
      have.forEach(function (r) { seen[r[0]] = 1; });
      const step = tf === '5m' ? 5 : 15;
      const nowMin = Date.now() / 60000;
      res.timestamp.forEach(function (t, i) {
        const m = Math.round(t / 60);
        if (seen[m] || q.open[i] == null || q.close[i] == null || q.high[i] == null || q.low[i] == null) return;
        if (m + step > nowMin) return; /* bar not closed yet */
        have.push([m, rp(q.open[i]), rp(q.high[i]), rp(q.low[i]), rp(q.close[i]), q.volume[i] || 0]); seen[m] = 1; added++;
      });
      have.sort(function (a, b) { return a[0] - b[0]; });
      write(file, sym, tf, have);
    }
  }
  console.log('added', added, 'bars');
})().catch(function (e) { console.error(e); process.exit(1); });
