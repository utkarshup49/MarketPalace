/* Bar Replay page (replay.html): practise sweep vs breakout calls on hidden real charts.
   Routes: #setup (new rep), #play (the replay), #journal, #stats, #rules.
   Saved data (MP.store): 'barReplay' {reps:[...]} (synced, merged by rep id),
   'barReplayPrefs' (setup choices). Screenshots stay on this device (IndexedDB). */
window.MP = window.MP || {};
(function () {
  'use strict';
  const D = MP.replayDetect, G = MP.replayAgg, API = MP.replayDataApi, SIM = MP.replaySim, ST = MP.store;
  const LW = window.LightweightCharts;
  const $ = function (s, el) { return (el || document).querySelector(s); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  const MARKETS = {
    nse: 'NSE: Nifty, Bank Nifty and 50 stocks', 'nse-idx': 'NSE indices only (Nifty, Bank Nifty)', 'nse-stk': 'NSE stocks only',
    crypto: 'Crypto (BTC, ETH, SOL and 6 more)', fut: 'Futures: sugar, cocoa, cotton, coffee, crude', any: 'Any market'
  };
  const TFS = ['5m', '15m', '1h', '4h', '1d', '1w'];
  const TFNAME = { '5m': '5m', '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1D', '1w': '1W' };
  const SCEN = {
    random: 'Random (any)', 'sweep-low': 'Liquidity sweep of a low', 'sweep-high': 'Sweep of a high', 'breakout-up': 'Clean breakout up',
    breakdown: 'Breakdown', failed: 'Failed breakout (either side)', chop: 'Range / chop'
  };
  const GROUP = { 'sweep-low': ['sweep-low'], 'sweep-high': ['sweep-high'], 'breakout-up': ['breakout-up'], breakdown: ['breakdown'], failed: ['failed-up', 'failed-down'], chop: ['chop'] };
  const LABEL = {
    'sweep-low': 'Sweep of a low', 'sweep-high': 'Sweep of a high', 'breakout-up': 'Breakout up', breakdown: 'Breakdown',
    'failed-up': 'Failed breakout (up)', 'failed-down': 'Failed breakdown', chop: 'Range / chop', decoy: 'Look-alike: nothing tradeable'
  };
  const CALLS = { sweep: 'Sweep', breakout: 'Breakout', fail: 'Failed breakout', chop: 'Chop / range', none: 'No trade' };
  const CONV = [
    { k: 5, name: 'Very convinced' }, { k: 4, name: 'Convinced' }, { k: 3, name: 'Medium' },
    { k: 2, name: 'Not sure, but the reward is worth it' }, { k: 1, name: 'Just a guess' }
  ];
  const FUTNAME = { 'SB=F': 'Sugar No.11 (ICE)', 'CC=F': 'Cocoa (ICE)', 'CT=F': 'Cotton No.2 (ICE)', 'KC=F': 'Coffee (ICE)', 'CL=F': 'WTI crude (NYMEX)' };
  const FUTTV = { 'SB=F': 'ICEUS:SB1!', 'CC=F': 'ICEUS:CC1!', 'CT=F': 'ICEUS:CT1!', 'KC=F': 'ICEUS:KC1!', 'CL=F': 'NYMEX:CL1!' };
  const FOLLOW = 40; /* bars shown after the event before the reveal */

  function prefs() { return Object.assign({ market: 'nse', stf: 'any', scen: 'random', decoy: 50, eye: false, speed: 3, expiry: 10, jumpAnytime: false }, ST.get('barReplayPrefs', {}) || {}); }
  function setPref(k, v) { const p = prefs(); p[k] = v; ST.set('barReplayPrefs', p); }
  function reps() { return ((ST.get('barReplay', {}) || {}).reps) || []; }
  function saveRep(r) {
    ST.update('barReplay', {}, function (d) {
      d = d || {}; d.reps = (d.reps || []).filter(function (x) { return x.id !== r.id; });
      d.reps.push(r);
      if (d.reps.length > 3000) d.reps = d.reps.slice(-3000);
      return d;
    });
  }
  function toast(s) { const t = $('#toast'); t.textContent = s; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function () { t.hidden = true; }, 2600); }
  function rnd(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function pickOne(a) { return a[Math.floor(Math.random() * a.length)]; }
  function marketOf(m) { return m.indexOf('nse') === 0 ? 'nse' : m; }
  function tz(market) { return market === 'nse' ? 330 : 0; }
  function fmtDate(t, market, tf) {
    const d = new Date((t + tz(market) * 60) * 1000).toISOString();
    return tf === '1d' || tf === '1w' ? d.slice(0, 10) : d.slice(0, 16).replace('T', ' ') + (market === 'nse' ? ' IST' : ' UTC');
  }
  function symName(market, s) { return market === 'fut' ? (FUTNAME[s] || s) : market === 'crypto' ? s.replace('USDT', '/USDT') : s; }
  function tvLink(market, s) {
    const sym = market === 'fut' ? FUTTV[s] : market === 'crypto' ? 'BINANCE:' + s : 'NSE:' + (s === 'NIFTY' ? 'NIFTY' : s === 'BANKNIFTY' ? 'BANKNIFTY' : s.replace('&', '_').replace('-', '_'));
    return 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(sym);
  }
  function tfsFor(market) { return market === 'fut' ? ['1d', '1w'] : TFS; }
  function sideOf(label) { return /low|down/.test(label) ? 'l' : /high|up/.test(label) ? 'h' : null; }

  /* ================= picking a scenario ================= */
  /* Setup timeframe 'any': try the market's timeframes in random order until one has a
     scenario that fits. */
  function pickCandidate(p) {
    const ms = p.market === 'any' ? ['nse', 'crypto', 'fut'] : [marketOf(p.market)];
    const tries = [];
    ms.forEach(function (m) { tfsFor(m).forEach(function (tf) { if (p.stf === 'any' || p.stf === tf) tries.push({ m: m, tf: tf }); }); });
    for (let i = tries.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const x = tries[i]; tries[i] = tries[j]; tries[j] = x; }
    if (!tries.length) return Promise.reject(new Error('Futures have daily and weekly setups only.'));
    function next(k, lastErr) {
      if (k >= tries.length) return Promise.reject(lastErr || new Error('No scenarios found.'));
      return pickFrom(tries[k].m, tries[k].tf, p).catch(function (e) { return next(k + 1, e); });
    }
    return next(0);
  }
  function pickFrom(m0, tf, p) {
    return API.cands(m0, tf).then(function (l) { return [{ m: m0, l: l }]; }).then(function (parts) {
      let all = [];
      parts.forEach(function (x) {
        x.l.forEach(function (c) {
          if (p.market === 'nse-idx' && API.NSE_INDICES.indexOf(c.s) < 0) return;
          if (p.market === 'nse-stk' && API.NSE_INDICES.indexOf(c.s) >= 0) return;
          all.push(Object.assign({ m: x.m, tf: tf }, c));
        });
      });
      if (!all.length) throw new Error('No scenarios for that market and timeframe yet.');
      const seen = (ST.get('barReplaySeen', []) || []);
      const fresh = all.filter(function (c) { return seen.indexOf(c.m + c.s + c.t) < 0; });
      if (fresh.length > 20) all = fresh;
      const decoyP = (p.decoy || 0) / 100;
      let pool;
      if (p.scen === 'random') {
        if (Math.random() < decoyP) pool = all.filter(function (c) { return c.l === 'decoy'; });
        if (!pool || !pool.length) {
          const groups = Object.keys(GROUP).map(function (g) { return all.filter(function (c) { return GROUP[g].indexOf(c.l) >= 0; }); }).filter(function (g) { return g.length; });
          pool = pickOne(groups);
        }
      } else {
        const want = GROUP[p.scen];
        if (Math.random() < decoyP) {
          /* look-alikes: other outcomes at the same kind of level (same side), plus decoys */
          const sides = want.map(sideOf);
          pool = all.filter(function (c) {
            if (want.indexOf(c.l) >= 0) return false;
            if (p.scen === 'chop') return c.l === 'decoy';
            if (p.scen === 'failed') return c.l !== 'chop';
            return c.sd && sides.indexOf(c.sd) >= 0;
          });
        }
        if (!pool || !pool.length) pool = all.filter(function (c) { return want.indexOf(c.l) >= 0; });
      }
      if (!pool.length) throw new Error('No ' + SCEN[p.scen] + ' scenarios for this market' + (p.stf !== 'any' ? ' on ' + TFNAME[p.stf] : '') + '.');
      const c = pickOne(pool);
      seen.push(c.m + c.s + c.t); while (seen.length > 400) seen.shift();
      ST.set('barReplaySeen', seen);
      return c;
    });
  }

  /* ================= the replay ================= */
  /* One clock for every timeframe: R.T = the time up to which the chart is revealed.
     A bar of any timeframe is shown whole once it has ended (its end <= T); the bar that
     is still running is built from smaller-timeframe bars up to T. So switching
     timeframe never shows a future bar. Each timeframe's candles are kept in R.ser. */
  let R = null; /* current rep */
  let chart = null, cs = null, vs = null, drawer = null, playT = null, lines = [], markersApi = null, busy = false;
  const SMALLER = {
    crypto: { '15m': '5m', '1h': '15m', '4h': '1h', '1d': '4h', '1w': '1d' },
    nse: { '15m': '5m', '1h': '15m', '4h': '1h', '1d': '1h', '1w': '1d' },
    fut: { '1w': '1d' }
  };
  function simTfOf(m, tf) { return m === 'fut' ? '1d' : TFS.indexOf(tf) <= TFS.indexOf('1h') ? tf : '1h'; }

  function ser(tf) { return R.ser[tf] || (R.ser[tf] = { bars: [], loaded: false, floor: false, ceil: false }); }
  function endOf(s, tf, i) { return i + 1 < s.bars.length ? s.bars[i + 1].t : s.bars[i].t + G.SEC[tf]; }
  function addBars(s, got) {
    const seen = {}; s.bars.forEach(function (b) { seen[b.t] = 1; });
    got.forEach(function (b) { if (!seen[b.t]) s.bars.push(b); });
    s.bars.sort(function (a, b) { return a.t - b.t; });
  }
  /* Make sure timeframe tf has candles covering [lo, hi] (crypto loads 1000-bar chunks). */
  function ensure(tf, lo, hi) {
    const s = ser(tf);
    if (R.m !== 'crypto') {
      if (s.loaded) return Promise.resolve(s);
      return API.full(R.m, R.c.s, tf).then(function (b) { s.bars = b; s.loaded = true; return s; });
    }
    hi = Math.min(hi, R.tEnd + G.SEC[tf], Date.now() / 1000);
    let guard = 0;
    function more() {
      if (++guard > 40) return Promise.resolve(s);
      const b = s.bars;
      if (!b.length) return API.cryptoChunk(R.c.s, tf, { end: hi }).then(function (g) { if (!g.length) { s.floor = s.ceil = true; return s; } addBars(s, g); return more(); });
      if (lo < b[0].t && !s.floor) {
        const first = b[0].t;
        return API.cryptoChunk(R.c.s, tf, { end: first - 1 }).then(function (g) { if (!g.length || g[0].t >= first) s.floor = true; else addBars(s, g); return more(); });
      }
      if (hi > b[b.length - 1].t + G.SEC[tf] && !s.ceil) {
        const lastT = b[b.length - 1].t;
        return API.cryptoChunk(R.c.s, tf, { start: lastT + G.SEC[tf] }).then(function (g) { if (!g.length || g[g.length - 1].t <= lastT) s.ceil = true; else addBars(s, g); return more(); });
      }
      return Promise.resolve(s);
    }
    return more();
  }
  /* index of the first bar whose end is after T (= number of finished bars) */
  function doneCount(s, tf, T) {
    let lo = 0, hi = s.bars.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (endOf(s, tf, m) <= T) lo = m + 1; else hi = m; }
    return lo;
  }
  /* The still-running bar of tf that started at `from`, built from smaller bars up to T. */
  function partial(tf, from, T) {
    const sub = (SMALLER[R.m] || {})[tf];
    if (!sub) return Promise.resolve(null);
    return ensure(sub, from - G.SEC[sub], T).then(function (s) {
      if (!s.bars.length || s.bars[0].t > from) return null; /* no smaller data here */
      const n = doneCount(s, sub, T);
      const parts = s.bars.slice(0, n).filter(function (b) { return b.t >= from; });
      const nx = s.bars[n];
      const tail = nx && nx.t < T && nx.t >= from ? partial(sub, nx.t, T) : Promise.resolve(null);
      return tail.then(function (p) {
        if (p) parts.push(p);
        if (!parts.length) return null;
        const o = { t: from, o: parts[0].o, h: -Infinity, l: Infinity, c: parts[parts.length - 1].c, v: 0 };
        parts.forEach(function (b) { o.h = Math.max(o.h, b.h); o.l = Math.min(o.l, b.l); o.v += b.v || 0; });
        return o;
      });
    });
  }
  /* What timeframe tf shows at time T. */
  function barsAt(tf, T) {
    return ensure(tf, T - 600 * G.SEC[tf], T + 2 * G.SEC[tf]).then(function (s) {
      const n = doneCount(s, tf, T);
      const out = s.bars.slice(0, n);
      const nx = s.bars[n];
      if (!nx || nx.t >= T) return out;
      return partial(tf, nx.t, T).then(function (p) { if (p) out.push(p); return out; });
    });
  }
  function hasTf(tf) {
    if (tfsFor(R.m).indexOf(tf) < 0) return false;
    if (R.m === 'nse' && (tf === '5m' || tf === '15m')) { const s = R.ser[tf]; return !!(s && s.bars.length && s.bars[0].t <= R.T0 - 20 * G.SEC[tf]); }
    return true;
  }

  function startRep() {
    const p = prefs();
    const main = $('#brmain');
    stopPlay();
    main.innerHTML = '<p class="muted br-pad">Finding a chart…</p>';
    if (location.hash !== '#play') history.replaceState(null, '', '#play');
    document.querySelectorAll('#brtabs a').forEach(function (x) { x.classList.toggle('on', x.getAttribute('href') === '#play'); });
    return pickCandidate(p).then(function (c) {
      const tf = c.tf, sec = G.SEC[tf];
      R = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), c: c, m: c.m, tf: tf, view: tf, ser: {},
        drawings: [], call: null, done: false, eye: !!p.eye, scen: p.scen, decoyP: p.decoy, at: Date.now(), tEnd: c.t + (FOLLOW + 5) * sec * (tf === '1d' ? 1.6 : tf === '1w' ? 1.1 : 1) };
      if (R.m === 'nse') R.tEnd = c.t + 400 * 86400;
      return ensure(tf, c.t - 900 * sec, c.t + (FOLLOW + 3) * sec).then(function (s) {
        let e = -1, lo = 0, hi = s.bars.length - 1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (s.bars[mid].t === c.t) { e = mid; break; } if (s.bars[mid].t < c.t) lo = mid + 1; else hi = mid - 1; }
        if (e < 80) throw new Error('retry');
        let kMax = 60;
        if (c.h1) { let j = e; while (j > 0 && s.bars[j - 1].t >= c.h1) j--; kMax = Math.min(60, e - j - 1); }
        if (kMax < 20) throw new Error('retry');
        const k = rnd(20, kMax), si = e - k;
        R.e = e; R.si = si; R.ref = s.bars[si].c;
        R.T0 = endOf(s, tf, si); R.Te = endOf(s, tf, e);
        R.tEnd = endOf(s, tf, Math.min(s.bars.length - 1, e + FOLLOW));
        R.T = R.T0;
        R.simTf = simTfOf(R.m, tf);
        /* NSE: load 5m/15m to know if they cover this date */
        const extra = R.m === 'nse' ? Promise.all(['5m', '15m'].map(function (x) { return ensure(x, 0, 0); })) : Promise.resolve();
        return extra.then(renderPlay);
      });
    }).catch(function (err) {
      if (err && err.message === 'retry') return startRep();
      main.innerHTML = '<div class="br-pad"><p class="err">' + esc(err.message || err) + '</p><p><a class="btn" href="#setup">Back to setup</a></p></div>';
    });
  }

  function pct(p) { const v = (p / R.ref - 1) * 100; return (v >= 0 ? '+' : '') + v.toFixed(Math.abs(v) < 10 ? 2 : 1) + '%'; }
  function fmtP(p) { return R.eye ? (p >= 1000 ? p.toFixed(1) : p >= 10 ? p.toFixed(2) : p.toPrecision(5)) : pct(p); }
  function parseP(s) {
    s = String(s).trim().replace('%', '');
    if (s === '' || isNaN(+s)) return null;
    return R.eye ? +s : R.ref * (1 + (+s) / 100);
  }
  function inP(p) { return p == null ? '' : R.eye ? (+p.toPrecision(7)) : ((p / R.ref - 1) * 100).toFixed(2); }

  let curBars = [];
  function idxOfTime(t) { let lo = 0, hi = curBars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (curBars[m].t <= t) lo = m; else hi = m - 1; } return lo; }
  function xOfTime(t) {
    if (!curBars.length) return 0;
    const n = curBars.length, dur = G.SEC[R.view];
    let lg;
    if (t >= curBars[n - 1].t) lg = n - 1 + (t - curBars[n - 1].t) / dur;
    else if (t <= curBars[0].t) lg = (t - curBars[0].t) / dur;
    else { const i = idxOfTime(t); const nx = curBars[i + 1]; lg = i + (nx ? (t - curBars[i].t) / (nx.t - curBars[i].t) : 0); }
    return lgToX(lg);
  }
  /* lightweight-charts maps whole logical indexes only, so add the fraction by bar spacing. */
  function lgToX(lg) {
    const ts = chart.timeScale(), f = Math.floor(lg), x0 = ts.logicalToCoordinate(f);
    return (x0 == null ? 0 : x0) + (lg - f) * (ts.options().barSpacing || 6);
  }
  function xToLg(x) {
    const ts = chart.timeScale(), l = ts.coordinateToLogical(x);
    if (l == null) return null;
    const x0 = ts.logicalToCoordinate(l);
    return l + (x0 == null ? 0 : (x - x0) / (ts.options().barSpacing || 6));
  }
  function timeOfX(x) {
    const lg = xToLg(x);
    const n = curBars.length, dur = G.SEC[R.view];
    if (lg == null || !n) return curBars.length ? curBars[n - 1].t : 0;
    if (lg >= n - 1) return curBars[n - 1].t + (lg - (n - 1)) * dur;
    if (lg <= 0) return curBars[0].t + lg * dur;
    const i = Math.floor(lg), f = lg - i;
    return curBars[i].t + f * (curBars[i + 1].t - curBars[i].t);
  }
  function barsBetween(t1, t2) { return Math.round(Math.abs((xOfTime(t2) - xOfTime(t1)) / (chart.timeScale().options().barSpacing || 6))); }
  /* time of the bar on the current chart that contains time t */
  function viewTime(t) { return curBars.length ? curBars[idxOfTime(t)].t : t; }

  function chartOpts() {
    const dark = document.documentElement.dataset.theme === 'dark';
    return {
      autoSize: true,
      layout: { background: { color: dark ? '#0b1220' : '#ffffff' }, textColor: dark ? '#cbd5e1' : '#334155', panes: { separatorColor: dark ? '#1e293b' : '#e2e8f0' } },
      grid: { vertLines: { color: dark ? '#111b2e' : '#f1f5f9' }, horzLines: { color: dark ? '#111b2e' : '#f1f5f9' } },
      crosshair: { mode: LW.CrosshairMode.Normal },
      rightPriceScale: { borderVisible: false },
      timeScale: {
        borderVisible: false, rightOffset: 12, timeVisible: R.view !== '1d' && R.view !== '1w', secondsVisible: false,
        tickMarkFormatter: function (t) { return R.eye ? fmtDate(t, R.m, R.view).replace(/ (IST|UTC)$/, '').slice(R.view === '1d' || R.view === '1w' ? 0 : 5) : ''; }
      },
      localization: {
        timeFormatter: function (t) {
          if (R.eye) return fmtDate(t, R.m, R.view);
          const i = idxOfTime(t), j = idxOfTime(R.T0 - 1);
          return 'bar ' + (i - j >= 0 ? '+' : '') + (i - j);
        }
      }
    };
  }

  function renderPlay() {
    const main = $('#brmain');
    if (!R) { main.innerHTML = '<div class="br-pad"><p>No replay running.</p><p><a class="btn" href="#setup">Start a new rep</a></p></div>'; return; }
    const p = prefs();
    main.innerHTML =
      '<div class="br-play">' +
      '<div class="br-left">' +
      '<div class="br-bar">' +
      '<span class="br-tfs">' + TFS.map(function (t) { const ok = hasTf(t); return '<button data-view="' + t + '" class="' + (t === R.view ? 'on' : '') + '"' + (ok ? '' : ' disabled title="' + (R.m === 'fut' ? 'Futures: daily and weekly only' : 'No ' + TFNAME[t] + ' data for this date (NSE 5m/15m only exist for recent days)') + '"') + '>' + TFNAME[t] + '</button>'; }).join('') + '</span>' +
      '<span class="br-tools">' +
      [['trend', '╱', 'Trend line'], ['hline', '━', 'Horizontal line'], ['hray', '→', 'Horizontal ray'], ['rect', '▭', 'Zone'], ['ruler', '📏', 'Measure: % and bars'], ['text', 'T', 'Text note'], ['erase', '⌫', 'Delete a drawing (tap it)']]
        .map(function (x) { return '<button data-tool="' + x[0] + '" title="' + x[2] + '" aria-label="' + x[2] + '">' + x[1] + '</button>'; }).join('') +
      '<button id="brclear" title="Delete all drawings" aria-label="Delete all drawings">🗑</button></span>' +
      '<span class="br-scale"><button id="brauto" title="Auto price scale">Auto</button><button id="brlog" title="Log scale">Log</button>' +
      '<button id="breye" class="' + (R.eye ? 'on' : '') + '" title="Show or hide symbol, dates and prices" aria-label="Show or hide symbol, dates and prices">👁</button></span>' +
      '</div>' +
      '<div class="br-head" id="brhead"></div>' +
      '<div class="br-chart" id="brchart"></div>' +
      '<div class="br-ctrl">' +
      '<button id="brback" title="Step back one bar of this timeframe (←)">◀ Back</button>' +
      '<button id="brnext" class="pri" title="Next bar of this timeframe (→)">Next ▶</button>' +
      '<button id="brplay" title="Play or pause (space)">▶ Play</button>' +
      '<select id="brspeed" aria-label="Speed">' + [1, 2, 3, 5, 7, 10].map(function (x) { return '<option value="' + x + '"' + (x === p.speed ? ' selected' : '') + '>' + x + 'x</option>'; }).join('') + '</select>' +
      '<button id="brjump" title="Jump to the event (unlocks after your call)">Jump to event</button>' +
      '<button id="brend" title="Play to the end and reveal">End</button>' +
      '<span class="muted br-count" id="brcount"></span>' +
      '</div>' +
      '</div>' +
      '<aside class="br-side" id="brside"></aside>' +
      '</div>';

    if (chart) { try { chart.remove(); } catch (e) {} chart = null; }
    if (drawer) { drawer.destroy(); drawer = null; }
    curBars = [];
    const el = $('#brchart');
    chart = LW.createChart(el, chartOpts());
    cs = chart.addSeries(LW.CandlestickSeries, { priceFormat: { type: 'custom', minMove: 0.0001, formatter: fmtP }, upColor: '#16a34a', downColor: '#e11d48', borderVisible: false, wickUpColor: '#16a34a', wickDownColor: '#e11d48' });
    vs = chart.addSeries(LW.HistogramSeries, { priceFormat: { type: 'custom', minMove: 1, formatter: function (v) { return v >= 1e9 ? (v / 1e9).toFixed(1) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : String(Math.round(v)); } }, color: '#94a3b8', priceLineVisible: false, lastValueVisible: false }, 1);
    try { chart.panes()[1].setHeight(70); } catch (e) {}
    markersApi = LW.createSeriesMarkers ? LW.createSeriesMarkers(cs, []) : null;
    chart.subscribeClick(onChartClick);
    drawer = MP.replayDraw.attach({
      el: el, chart: chart, series: cs, xOfTime: xOfTime, timeOfX: timeOfX,
      label: function (a, b) { return ((b.p / a.p - 1) * 100).toFixed(2) + '% · ' + barsBetween(a.t, b.t) + ' bars'; },
      list: function () { return R.drawings; }, save: function (l) { R.drawings = l; },
      onTool: function (t) { document.querySelectorAll('[data-tool]').forEach(function (b) { b.classList.toggle('on', b.dataset.tool === t); }); }
    });
    refresh(true);

    main.querySelectorAll('[data-view]').forEach(function (b) { b.onclick = function () { if (!b.disabled) switchView(b.dataset.view); }; });
    main.querySelectorAll('[data-tool]').forEach(function (b) { b.onclick = function () { drawer.setTool(drawer.tool() === b.dataset.tool ? null : b.dataset.tool); }; });
    $('#brclear').onclick = function () { if (R.drawings.length) { R.drawings = []; toast('Drawings cleared'); } };
    $('#brauto').onclick = function () { chart.priceScale('right').applyOptions({ autoScale: true }); chart.timeScale().scrollToRealTime(); };
    $('#brlog').onclick = function () {
      const on = chart.priceScale('right').options().mode === LW.PriceScaleMode.Logarithmic;
      chart.priceScale('right').applyOptions({ mode: on ? LW.PriceScaleMode.Normal : LW.PriceScaleMode.Logarithmic });
      this.classList.toggle('on', !on);
    };
    $('#breye').onclick = function () { R.eye = !R.eye; setPref('eye', R.eye); this.classList.toggle('on', R.eye); chart.applyOptions(chartOpts()); renderHead(); renderSide(); };
    $('#brnext').onclick = function () { step(1); };
    $('#brback').onclick = function () { step(-1); };
    $('#brplay').onclick = togglePlay;
    $('#brspeed').onchange = function () { setPref('speed', +this.value); if (playT) { togglePlay(); togglePlay(); } };
    $('#brjump').onclick = function () {
      if (!canJump()) { toast('Make your call first. Jump unlocks after it.'); return; }
      if (R.T < R.Te) goTo(R.Te);
    };
    $('#brend').onclick = function () {
      if (!R.call && !R.done) { if (!confirmInline()) return; }
      stopPlay(); goTo(R.tEnd);
    };
    renderHead(); renderSide();
  }
  /* The End button without a call: first press warns, second press goes. */
  function confirmInline() {
    const b = $('#brend');
    if (b.dataset.armed) return true;
    b.dataset.armed = '1'; b.textContent = 'End without a call?';
    setTimeout(function () { if (b) { delete b.dataset.armed; b.textContent = 'End'; } }, 3000);
    return false;
  }
  function canJump() { return !!R.call || R.done || prefs().jumpAnytime; }

  function switchView(V) {
    if (busy) return;
    R.view = V;
    document.querySelectorAll('[data-view]').forEach(function (b) { b.classList.toggle('on', b.dataset.view === V); });
    chart.applyOptions(chartOpts());
    refresh(true);
  }
  /* Redraw the chart for R.view at R.T. */
  function refresh(fit) {
    busy = true;
    const rep = R;
    $('#brcount').textContent = 'Loading…';
    return barsAt(R.view, R.T).then(function (bars) {
      busy = false;
      if (rep !== R || !chart) return;
      const prevN = curBars.length, prevLast = curBars.length && curBars[curBars.length - 1].t;
      curBars = bars;
      const up = 'rgba(22,163,74,.45)', dn = 'rgba(225,29,72,.45)';
      const quick = !fit && prevN && bars.length >= prevN && bars.length - prevN <= 1 && bars[prevN - 1] && bars[prevN - 1].t === prevLast;
      if (quick) {
        const b = bars[bars.length - 1];
        if (bars.length > prevN) { const pb = bars[prevN - 1]; cs.update({ time: pb.t, open: pb.o, high: pb.h, low: pb.l, close: pb.c }); vs.update({ time: pb.t, value: pb.v || 0, color: pb.c >= pb.o ? up : dn }); }
        cs.update({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c });
        vs.update({ time: b.t, value: b.v || 0, color: b.c >= b.o ? up : dn });
      } else {
        cs.setData(bars.map(function (b) { return { time: b.t, open: b.o, high: b.h, low: b.l, close: b.c }; }));
        vs.setData(bars.map(function (b) { return { time: b.t, value: b.v || 0, color: b.c >= b.o ? up : dn }; }));
      }
      if (fit) { const n = bars.length; chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 120), to: n + 12 }); }
      drawLines(); updateCount();
    }, function (err) { busy = false; toast('Could not load candles: ' + (err.message || err)); stopPlay(); });
  }
  /* Next / back: one bar of the timeframe on screen. */
  function step(n) {
    if (!R || busy || (R.done && n > 0)) return Promise.resolve();
    const tf = R.view, s = ser(tf);
    let T;
    if (n > 0) {
      if (R.T >= R.tEnd) return Promise.resolve();
      const i = doneCount(s, tf, R.T);
      if (i >= s.bars.length) { return ensure(tf, R.T, R.T + 3 * G.SEC[tf]).then(function () { if (doneCount(s, tf, R.T) < s.bars.length) return step(1); stopPlay(); toast('No more candles.'); }); }
      T = endOf(s, tf, i);
    } else {
      const floor = R.call ? R.call.T : R.T0;
      if (R.T <= floor) { toast(R.call ? 'You cannot step back past your call.' : 'This is where the replay starts.'); return Promise.resolve(); }
      const i = doneCount(s, tf, R.T);
      T = i >= 2 ? endOf(s, tf, i - 2) : floor;
      if (T >= R.T) T = floor;
      T = Math.max(T, floor);
    }
    return goTo(Math.min(T, R.tEnd));
  }
  function goTo(T) {
    R.T = T;
    return refresh(false).then(afterStep);
  }
  function afterStep() {
    const next = R.call && !R.call.closed ? simulate() : Promise.resolve();
    return next.then(function () {
      if (R.T >= R.tEnd && !R.done) reveal();
      else { renderSide(true); drawLines(); }
    });
  }
  function togglePlay() {
    if (playT) { stopPlay(); return; }
    const sp = +($('#brspeed').value || 3);
    playT = setInterval(function () { if (!R || R.T >= R.tEnd || R.done) { stopPlay(); return; } if (!busy) step(1); }, 1000 / sp);
    $('#brplay').textContent = '❚❚ Pause';
  }
  function stopPlay() { if (playT) clearInterval(playT); playT = null; const b = $('#brplay'); if (b) b.textContent = '▶ Play'; }
  function updateCount() {
    const el = $('#brcount'); if (!el || !R) return;
    const s = ser(R.tf);
    el.textContent = 'Bar ' + (doneCount(s, R.tf, R.T) - 1 - R.si) + ' (' + TFNAME[R.tf] + ')' + (R.done ? ' · revealed' : '');
  }
  function renderHead() {
    const h = $('#brhead'); if (!h) return;
    const c = R.c;
    h.innerHTML = (R.eye || R.done)
      ? '<b>' + esc(symName(R.m, c.s)) + '</b> · setup found on ' + TFNAME[R.tf] + ' · start ' + esc(fmtDate(R.T0, R.m, '1h')) + (c.sh ? ' <span class="badge warn" title="NSE 5m/15m history is only what has been archived so far">short history</span>' : '')
      : '<b>Hidden chart</b> · setup found on ' + TFNAME[R.tf] + ' · prices as % from the starting price' + (R.scen !== 'random' ? ' · you picked: ' + esc(SCEN[R.scen]) + ' (with ' + R.decoyP + '% look-alikes)' : '');
  }

  function drawLines() {
    lines.forEach(function (l) { try { cs.removePriceLine(l); } catch (e) {} });
    lines = [];
    const add = function (price, color, title, style) { lines.push(cs.createPriceLine({ price: price, color: color, lineWidth: 1, lineStyle: style == null ? LW.LineStyle.Dashed : style, axisLabelVisible: true, title: title })); };
    const k = R.call, d = R.draft;
    const isTrade = function (x) { return x && x.call && x.call !== 'none' && x.call !== 'chop'; };
    if (isTrade(k)) {
      const fill = k.res && k.res.filled ? k.res.fill : null;
      if (fill != null || k.order.type !== 'market') add(fill != null ? fill : k.order.entry, '#2563eb', fill != null ? 'Filled' : 'Entry');
      add(k.order.stop, '#e11d48', 'Stop'); add(k.order.target, '#16a34a', 'Target');
    } else if (!k && isTrade(d)) {
      syncLevels(d);
      const o = d.order;
      if (o.type !== 'market' && o.entry != null) add(o.entry, '#2563eb', 'Entry');
      if (o.stop != null) add(o.stop, '#e11d48', 'Stop');
      if (o.target != null) add(o.target, '#16a34a', 'Target');
    }
    if (R.done) add(R.c.v, '#a855f7', LABEL[R.c.l], LW.LineStyle.Solid);
    const mk = [];
    if (R.call && R.call.res && R.call.res.filled) {
      const sb = R.call.simBars || [];
      const fb = sb[R.call.res.fillI];
      if (fb) mk.push({ time: viewTime(fb.t), position: R.call.order.dir === 'long' ? 'belowBar' : 'aboveBar', color: '#2563eb', shape: R.call.order.dir === 'long' ? 'arrowUp' : 'arrowDown', text: 'in' });
      if (R.call.res.exitI >= 0 && R.call.res.how !== 'open at end') {
        const xb = sb[R.call.res.exitI];
        if (xb) mk.push({ time: viewTime(xb.t), position: 'aboveBar', color: '#64748b', shape: 'circle', text: R.call.res.how });
      }
    }
    if (R.done) mk.push({ time: viewTime(R.c.t), position: 'aboveBar', color: '#a855f7', shape: 'square', text: 'event' });
    mk.sort(function (a, b) { return a.time - b.time; });
    for (let i = mk.length - 1; i > 0; i--) if (mk[i].time === mk[i - 1].time && mk[i].text === mk[i - 1].text) mk.splice(i, 1);
    if (markersApi) markersApi.setMarkers(mk.filter(function (m) { return m.time <= curBars[curBars.length - 1].t; }));
  }

  /* ================= the call ================= */
  function draft() {
    if (!R.draft) R.draft = { call: null, dir: null, conv: null, note: '', order: { type: 'market', entry: null, stop: null, target: null, expiry: prefs().expiry } };
    return R.draft;
  }
  /* Price now = close of the latest (possibly still running) bar on screen.
     ATR and "last 5 bars" use the timeframe on screen. */
  function last() { return curBars[curBars.length - 1]; }
  function atrNow() {
    if (!curBars.length) return 0;
    const a = D.atr(curBars.slice(-200), 14);
    return a[a.length - 1] || (last().h - last().l);
  }
  function swingStop(dir) {
    const a = atrNow(), b = curBars.slice(-5);
    return dir === 'long' ? Math.min.apply(null, b.map(function (x) { return x.l; })) - 0.1 * a : Math.max.apply(null, b.map(function (x) { return x.h; })) + 0.1 * a;
  }
  function entryPrice(o) { return o.type === 'market' ? (last() ? last().c : null) : o.entry; }
  /* Stop and target are typed as a distance in % from the entry (o.sd, o.td: positive =
     the right side for the direction), so a market order follows the current price.
     o.stop / o.target (prices) are worked out from them. */
  function sgn(d) { return d.dir === 'short' ? -1 : 1; }
  function syncLevels(d) {
    const o = d.order, en = entryPrice(o), s = sgn(d);
    o.stop = en != null && o.sd != null ? en * (1 - s * o.sd / 100) : null;
    o.target = en != null && o.td != null ? en * (1 + s * o.td / 100) : null;
  }
  function setStopPx(d, px) { const en = entryPrice(d.order); if (en != null) d.order.sd = sgn(d) * (en - px) / en * 100; syncLevels(d); }
  function setTargetPx(d, px) { const en = entryPrice(d.order); if (en != null) d.order.td = sgn(d) * (px - en) / en * 100; syncLevels(d); }
  function checks(d) {
    syncLevels(d);
    const o = d.order, out = [], a = atrNow();
    const en = entryPrice(o);
    if (!d.call) return { ok: false, msg: ['Pick what you think is setting up.'] };
    if (!d.conv) out.push('Pick how convinced you are.');
    if (d.call === 'none' || d.call === 'chop') return { ok: !out.length, msg: out, info: [] };
    if (!d.dir) out.push('Pick a direction (the way you would trade).');
    if (en == null) out.push('Set an entry price.');
    if (o.sd == null) out.push('Set a stop loss.');
    if (o.td == null) out.push('Set a target.');
    if (o.sd != null && o.sd <= 0) out.push('The stop distance must be more than 0%.');
    if (o.td != null && o.td <= 0) out.push('The target distance must be more than 0%.');
    const info = [];
    if (d.dir && en != null && o.stop != null) {
      const L = d.dir === 'long';
      if (L ? o.stop >= en : o.stop <= en) out.push('The stop must be ' + (L ? 'below' : 'above') + ' the entry for a ' + d.dir + '.');
      if (o.target != null && (L ? o.target <= en : o.target >= en)) out.push('The target must be ' + (L ? 'above' : 'below') + ' the entry.');
      if (o.type === 'limit' && (L ? o.entry >= last().c : o.entry <= last().c)) out.push('A ' + (L ? 'buy' : 'sell') + ' limit goes ' + (L ? 'below' : 'above') + ' the current price. Use Stop to enter on a break.');
      if (o.type === 'stop' && (L ? o.entry <= last().c : o.entry >= last().c)) out.push('A ' + (L ? 'buy' : 'sell') + ' stop goes ' + (L ? 'above' : 'below') + ' the current price. Use Limit to enter on a pullback.');
      const risk = Math.abs(en - o.stop);
      if (risk > 0) {
        info.push('Risk: ' + (risk / en * 100).toFixed(2) + '% of price, ' + (risk / a).toFixed(2) + ' ATR');
        if (o.target != null) {
          const rr = Math.abs(o.target - en) / risk;
          info.push('Reward:risk ' + rr.toFixed(2));
          if (rr < 1.5) info.push('⚠ Below 1.5 (the Varsity checklist minimum).');
        }
        if (risk < 0.5 * a) info.push('⚠ Stop is inside half an ATR: normal noise can hit it.');
      }
    }
    return { ok: !out.length, msg: out, info: info };
  }

  let picking = null; /* 'entry' | 'stop' | 'target' while waiting for a chart click */
  function renderSide(light) {
    const el = $('#brside'); if (!el) return;
    if (R.done) { el.innerHTML = revealHtml(); bindReveal(); return; }
    if (R.call) { el.innerHTML = lockedHtml(); bindLocked(); return; }
    if (light && el.dataset.k === 'draft') { refreshDraftInfo(); return; }
    const d = draft(), o = d.order, trade = d.call && d.call !== 'none' && d.call !== 'chop';
    el.dataset.k = 'draft';
    el.innerHTML =
      '<h3>Your call</h3>' +
      '<p class="muted small">Make it before the move. Calls after the event bar count as late.</p>' +
      '<div class="br-opts" id="brcall">' + Object.keys(CALLS).map(function (k) { return '<button data-call="' + k + '" class="' + (d.call === k ? 'on' : '') + '">' + CALLS[k] + '</button>'; }).join('') + '</div>' +
      (trade ?
        '<div class="br-row"><span>Direction</span><div class="br-opts">' +
        '<button data-dir="long" class="' + (d.dir === 'long' ? 'on' : '') + '">Long ▲</button><button data-dir="short" class="' + (d.dir === 'short' ? 'on' : '') + '">Short ▼</button></div></div>' +
        '<div class="br-row"><span>Entry</span><div class="br-opts">' +
        [['market', 'Market'], ['limit', 'Limit'], ['stop', 'Stop']].map(function (x) { return '<button data-type="' + x[0] + '" class="' + (o.type === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div></div>' +
        '<p class="muted small" id="brtypehelp">' + typeHelp(d) + '</p>' +
        field('entry', 'Entry', o.type === 'market' ? null : o.entry, o.type === 'market') +
        dist('stop', 'Stop loss', o.sd, d) +
        '<div class="br-quick"><button data-q="swing">Beyond last 5 bars</button><button data-q="atr1">1 ATR</button><button data-q="atr15">1.5 ATR</button></div>' +
        dist('target', 'Target', o.td, d) +
        '<div class="br-quick"><button data-q="r2">2R</button><button data-q="r3">3R</button></div>' +
        (o.type !== 'market' ? '<div class="br-row"><span>Cancel if not filled in</span><input id="brexp" type="number" min="1" max="200" value="' + (o.expiry || 10) + '"> ' + TFNAME[R.simTf] + ' bars</div>' : '')
        : '') +
      '<div class="br-row br-col"><span>How convinced are you?</span><div class="br-opts br-conv">' +
      CONV.map(function (c) { return '<button data-conv="' + c.k + '" class="' + (d.conv === c.k ? 'on' : '') + '">' + c.name + '</button>'; }).join('') + '</div></div>' +
      '<textarea id="brnote" rows="2" placeholder="Why? (optional) e.g. equal lows swept, closed back inside">' + esc(d.note) + '</textarea>' +
      '<div id="brinfo" class="br-info"></div>' +
      '<button id="brlock" class="btn">Lock in my call</button>';
    el.querySelectorAll('[data-call]').forEach(function (b) { b.onclick = function () { d.call = b.dataset.call; if (d.call === 'none' || d.call === 'chop') d.dir = null; renderSide(); drawLines(); }; });
    el.querySelectorAll('[data-dir]').forEach(function (b) { b.onclick = function () { d.dir = b.dataset.dir; renderSide(); drawLines(); }; });
    el.querySelectorAll('[data-type]').forEach(function (b) { b.onclick = function () { o.type = b.dataset.type; if (o.type !== 'market' && o.entry == null) o.entry = last().c; renderSide(); drawLines(); }; });
    el.querySelectorAll('[data-conv]').forEach(function (b) { b.onclick = function () { d.conv = +b.dataset.conv; renderSide(); }; });
    el.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { picking = b.dataset.pick; toast('Tap the chart to set the ' + picking); }; });
    el.querySelectorAll('input[data-f]').forEach(function (inp) {
      inp.onchange = function () {
        const f = inp.dataset.f, v = String(inp.value).trim().replace('%', '');
        if (f === 'stop') o.sd = v === '' || isNaN(+v) ? null : Math.abs(+v);
        else if (f === 'target') o.td = v === '' || isNaN(+v) ? null : Math.abs(+v);
        else o.entry = parseP(inp.value);
        renderSide(); drawLines();
      };
      inp.onkeydown = function (e) { e.stopPropagation(); };
    });
    el.querySelectorAll('[data-q]').forEach(function (b) {
      b.onclick = function () {
        if (!d.dir) { toast('Pick a direction first'); return; }
        const a = atrNow(), en = entryPrice(o), s = d.dir === 'long' ? 1 : -1;
        if (en == null) { toast('Set the entry first'); return; }
        const q = b.dataset.q;
        if (q === 'swing') setStopPx(d, swingStop(d.dir));
        if (q === 'atr1') setStopPx(d, en - s * a);
        if (q === 'atr15') setStopPx(d, en - s * 1.5 * a);
        if ((q === 'r2' || q === 'r3') && o.sd != null) o.td = o.sd * (q === 'r2' ? 2 : 3);
        renderSide(); drawLines();
      };
    });
    const ex = $('#brexp'); if (ex) { ex.onchange = function () { o.expiry = Math.max(1, +ex.value || 10); setPref('expiry', o.expiry); }; ex.onkeydown = function (e) { e.stopPropagation(); }; }
    $('#brnote').oninput = function () { d.note = this.value; };
    $('#brnote').onkeydown = function (e) { e.stopPropagation(); };
    $('#brlock').onclick = lockCall;
    refreshDraftInfo();
  }
  function field(k, name, v, disabled) {
    return '<div class="br-row"><span>' + name + (R.eye ? '' : ' (%)') + '</span><input data-f="' + k + '" inputmode="decimal" ' + (disabled ? 'disabled placeholder="next bar open"' : '') + ' value="' + esc(inP(v)) + '">' +
      (disabled ? '' : '<button data-pick="' + k + '" title="Tap the chart to set it">⌖</button>') + '</div>';
  }
  function dist(k, name, v, d) {
    const px = k === 'stop' ? d.order.stop : d.order.target;
    const side = k === 'stop' ? (d.dir === 'short' ? 'above' : 'below') : (d.dir === 'short' ? 'below' : 'above');
    return '<div class="br-row"><span>' + name + ' (% ' + side + ' entry)</span><input data-f="' + k + '" inputmode="decimal" value="' + (v == null ? '' : +v.toFixed(2)) + '">' +
      '<button data-pick="' + k + '" title="Tap the chart to set it">⌖</button></div>' +
      (px != null ? '<div class="br-lvl muted small">Level: ' + (R.eye ? fmtP(px) : pct(px) + ' from the start') + '</div>' : '');
  }
  function typeHelp(d) {
    const o = d.order, L = d.dir !== 'short';
    if (o.type === 'market') return 'Fills at the next bar\'s open.';
    if (o.type === 'limit') return (L ? 'Buy' : 'Sell') + ' limit: fills if price comes back ' + (L ? 'down' : 'up') + ' to your entry (a pullback or retest).';
    return (L ? 'Buy' : 'Sell') + ' stop: fills if price breaks ' + (L ? 'up' : 'down') + ' through your entry (enter on the break).';
  }
  function refreshDraftInfo() {
    const el = $('#brinfo'); if (!el || !R.draft) return;
    const c = checks(R.draft);
    el.innerHTML = (c.info || []).map(function (s) { return '<div>' + esc(s) + '</div>'; }).join('') + c.msg.map(function (s) { return '<div class="err">' + esc(s) + '</div>'; }).join('');
    const b = $('#brlock'); if (b) b.disabled = !c.ok;
  }
  function onChartClick(param) {
    if (!picking || !R || R.call || !param.point) return;
    const p = cs.coordinateToPrice(param.point.y);
    if (p == null) return;
    const o = draft().order;
    const d = draft();
    if (picking === 'entry') { if (o.type === 'market') o.type = 'limit'; o.entry = p; syncLevels(d); }
    else if (picking === 'stop') setStopPx(d, p);
    else setTargetPx(d, p);
    picking = null;
    renderSide(); drawLines();
  }
  function lockCall() {
    const d = draft(), c = checks(d);
    if (!c.ok) return;
    syncLevels(d);
    const o = JSON.parse(JSON.stringify(d.order));
    if (o.type === 'market') o.entry = last().c; /* planned; actual fill = next open */
    R.call = { call: d.call, dir: d.dir, conv: d.conv, note: d.note, order: Object.assign(o, { dir: d.dir }), T: R.T, late: R.T >= R.Te, view: R.view };
    picking = null;
    simulate().then(function () { renderSide(); drawLines(); });
    toast('Call locked. Step on to see it play out. Jump to event is unlocked.');
  }
  /* Trades are checked on the setup's timeframe, or 1H for 4H/1D/1W setups (futures: 1D),
     using the bars after the call up to now (or until you closed it). */
  function simulate() {
    const k = R.call;
    if (!k || k.call === 'none' || k.call === 'chop') return Promise.resolve();
    const until = k.closedAt != null ? k.closedAt : R.T, tf = R.simTf;
    return ensure(tf, k.T - G.SEC[tf], until).then(function (s) {
      const n = doneCount(s, tf, until);
      const bars = s.bars.slice(0, n).filter(function (b) { return b.t >= k.T; });
      k.simBars = bars;
      let res = SIM.run(k.order, bars);
      if (k.closedAt != null && res.filled && (res.exitI < 0 || res.how === 'open at end')) {
        const L = k.order.dir === 'long', px = k.closePx != null ? k.closePx : bars[bars.length - 1].c;
        res = Object.assign({}, res, { exit: px, exitI: bars.length - 1, how: 'closed by you', r: (L ? px - res.fill : res.fill - px) / Math.abs(k.order.entry - k.order.stop) });
      }
      k.res = res;
      if (res.how === 'stop' || res.how === 'target' || /cancel/.test(res.how) || res.how === 'closed by you') k.closed = true;
    });
  }
  function lockedHtml() {
    const k = R.call, r = k.res;
    const trade = k.call !== 'none' && k.call !== 'chop';
    let st = '';
    if (trade) {
      if (!r || !r.filled) st = r && /cancel/.test(r.how) ? 'Order cancelled: not filled in ' + k.order.expiry + ' bars.' : 'Waiting for a fill (' + k.order.type + ').';
      else if (k.closed) st = 'Closed: ' + r.how + ', <b>' + r.r.toFixed(2) + ' R</b>';
      else st = 'In the trade: <b>' + r.r.toFixed(2) + ' R</b> open';
    }
    return '<h3>Call locked</h3>' +
      '<p><b>' + CALLS[k.call] + (k.dir ? ' · ' + k.dir : '') + '</b><br><span class="muted">' + CONV.find(function (c) { return c.k === k.conv; }).name + (k.late ? ' · <span class="err">late (after the event bar)</span>' : '') + '</span></p>' +
      (trade ? '<p class="small">' + k.order.type + ' entry ' + fmtP(k.order.entry) + ' · stop ' + fmtP(k.order.stop) + ' (' + (Math.abs(k.order.entry - k.order.stop) / k.order.entry * 100).toFixed(2) + '% away) · target ' + fmtP(k.order.target) + ' (' + (Math.abs(k.order.target - k.order.entry) / k.order.entry * 100).toFixed(2) + '% away)</p><p>' + st + '</p>' +
        (r && r.filled && !k.closed ? '<button id="brclose" class="btn ghost">Close the trade now</button>' : '') +
        (r && !r.filled && !k.closed ? '<button id="brcancel" class="btn ghost">Cancel the order</button>' : '') : '<p class="muted">No position. Step on or press End to see what happened.</p>') +
      '<p class="muted small">The reveal comes ' + FOLLOW + ' ' + TFNAME[R.tf] + ' bars after the event. Press End to go straight there. Fills and exits are checked on ' + TFNAME[R.simTf] + ' bars.</p>';
  }
  function bindLocked() {
    const c = $('#brclose'); if (c) c.onclick = function () { R.call.closedAt = R.T; R.call.closePx = last().c; simulate().then(function () { renderSide(); drawLines(); }); };
    const x = $('#brcancel'); if (x) x.onclick = function () { R.call.closedAt = R.T; R.call.closed = true; R.call.res = { filled: false, how: 'cancelled by you', r: 0 }; renderSide(); };
  }

  /* ================= reveal ================= */
  function explain(c) {
    const lvl = c.src === 'equal' ? (c.sd === 'h' ? 'equal highs (2 swing highs within 0.1-0.3%)' : 'equal lows (2 swing lows within 0.1-0.3%)')
      : c.src === 'prior' ? 'the prior ' + (R.tf === '1w' ? 'month' : R.tf === '1d' ? 'week' : 'day') + '\'s ' + (c.sd === 'h' ? 'high' : 'low') : 'the range';
    switch (c.l) {
      case 'sweep-high': return 'Price wicked above ' + lvl + ', closed back below it, then fell at least 1 ATR within 10 bars.';
      case 'sweep-low': return 'Price wicked below ' + lvl + ', closed back above it, then rose at least 1 ATR within 10 bars.';
      case 'breakout-up': return 'Price closed above ' + lvl + ', the next 3 closes held above it, and it ran at least 1.5 ATR beyond.';
      case 'breakdown': return 'Price closed below ' + lvl + ', the next 3 closes held below it, and it ran at least 1.5 ATR beyond.';
      case 'failed-up': return 'Price closed above ' + lvl + ', then closed back below it within 3 bars.';
      case 'failed-down': return 'Price closed below ' + lvl + ', then closed back above it within 3 bars.';
      case 'chop': return 'Price stayed inside a range no wider than 2.5 ATR for 30+ bars.';
      default: return c.how === 'touch' ? 'Price came up to ' + lvl + ' but did nothing: no break, no sweep, no 1 ATR move for 10 bars.'
        : 'Price crossed ' + lvl + ' but it was neither a clean sweep (no 1 ATR move back) nor a breakout or failure. Nothing tradeable.';
    }
  }
  function reveal() {
    stopPlay();
    R.done = true; R.eye = true;
    const k = R.call || { call: 'none', dir: null, conv: null, nocall: true, late: false };
    const directional = ['chop', 'decoy'].indexOf(R.c.l) < 0;
    const right = D.isRight(R.c.l, k.call, k.dir) && !(k.late && directional);
    const rep = {
      id: R.id, at: R.at, done: Date.now(), m: R.m, s: R.c.s, tf: R.tf, ev: R.c.t, st: R.T0, lab: R.c.l, how: R.c.how || null, src: R.c.src,
      scen: R.scen, call: k.call, dir: k.dir, conv: k.conv, nocall: !!k.nocall, late: !!k.late, ok: right,
      r: k.res && k.res.filled ? +k.res.r.toFixed(3) : 0, exit: k.res ? k.res.how : null, type: k.order ? k.order.type : null,
      rr: k.order && k.order.target != null ? +(Math.abs(k.order.target - k.order.entry) / Math.abs(k.order.entry - k.order.stop)).toFixed(2) : null,
      note: k.note || '', ctf: k.view || R.tf, callT: k.T || null
    };
    R.rep = rep;
    saveRep(rep);
    if (MP.track) MP.track.answer({ topic: 'bar-replay', ok: right, source: 'bar-replay', noJournal: true });
    chart.applyOptions(chartOpts());
    renderHead(); drawLines(); renderSide(); updateCount();
    setTimeout(shoot, 400);
  }
  function shoot() {
    try {
      const shot = chart.takeScreenshot(true);
      const out = document.createElement('canvas'), w = 720, h = Math.round(shot.height * w / shot.width);
      out.width = w; out.height = h;
      const x = out.getContext('2d');
      x.drawImage(shot, 0, 0, w, h);
      if (drawer) x.drawImage(drawer.canvas, 0, 0, drawer.canvas.width * w / shot.width, drawer.canvas.height * w / shot.width);
      API.shotSet(R.id, out.toDataURL('image/jpeg', 0.72));
    } catch (e) { console.warn('screenshot failed', e); }
  }
  function revealHtml() {
    const r = R.rep, c = R.c;
    const conv = CONV.find(function (x) { return x.k === r.conv; });
    const ans = D.ANSWER[c.l];
    return '<h3>' + (r.ok ? '<span class="good">✓ Right</span>' : '<span class="err">✗ Not quite</span>') + '</h3>' +
      '<p class="br-lab">' + esc(LABEL[c.l]) + '</p>' +
      '<p class="small">' + esc(explain(c)) + '</p>' +
      '<p class="small">Right call: <b>' + (c.l === 'decoy' ? 'No trade' : c.l === 'chop' ? 'Chop or no trade' : CALLS[ans.call] + ', ' + ans.dir) + '</b><br>' +
      'Your call: <b>' + (r.nocall ? 'none made (counted as no trade)' : CALLS[r.call] + (r.dir ? ', ' + r.dir : '')) + '</b>' + (conv ? ' · ' + esc(conv.name) : '') + (r.late ? ' · <span class="err">late</span>' : '') + '</p>' +
      (r.call !== 'none' && r.call !== 'chop' && !r.nocall ? '<p>Trade: <b>' + r.r.toFixed(2) + ' R</b> <span class="muted">(' + esc(r.exit || '') + ')</span></p>' : '') +
      '<p class="small"><b>' + esc(symName(R.m, c.s)) + '</b> · event bar ' + esc(fmtDate(c.t, R.m, R.tf)) + ' · ' + TFNAME[R.tf] + '<br>' +
      '<a href="' + tvLink(R.m, c.s) + '" target="_blank" rel="noopener">Check it on TradingView</a></p>' +
      '<div class="br-actions"><button id="brnew" class="btn">Next rep</button><a class="btn ghost" href="#journal">Journal</a><a class="btn ghost" href="#stats">Stats</a></div>';
  }
  function bindReveal() { const b = $('#brnew'); if (b) b.onclick = startRep; }

  /* ================= setup ================= */
  function renderSetup() {
    const p = prefs(), m = $('#brmain');
    const tfs = tfsFor(marketOf(p.market));
    m.innerHTML = '<div class="br-pad br-setup">' +
      '<h1>Bar Replay</h1>' +
      '<p class="lead">A real chart with the name, dates and prices hidden. Step through it bar by bar, spot the setup, and make your call before the move: sweep, breakout, failed breakout, chop or no trade.</p>' +
      '<label>Market<select id="sm">' + Object.keys(MARKETS).map(function (k) { return '<option value="' + k + '"' + (k === p.market ? ' selected' : '') + '>' + MARKETS[k] + '</option>'; }).join('') + '</select></label>' +
      '<label>Setup found on<select id="stf"><option value="any"' + (p.stf === 'any' ? ' selected' : '') + '>Any timeframe (recommended)</option>' + TFS.map(function (t) { return '<option value="' + t + '"' + (t === p.stf ? ' selected' : '') + (tfs.indexOf(t) < 0 ? ' disabled' : '') + '>' + TFNAME[t] + ' only</option>'; }).join('') + '</select></label>' +
      '<p class="muted small">Every chart can switch between all timeframes (5m to 1W) while you replay; this only picks where the setup was found. Futures have daily and weekly only; NSE 5m and 15m exist only for recent days.</p>' +
      '<label>Scenario<select id="ssc">' + Object.keys(SCEN).map(function (k) { return '<option value="' + k + '"' + (k === p.scen ? ' selected' : '') + '>' + SCEN[k] + '</option>'; }).join('') + '</select></label>' +
      '<label>Look-alikes <b id="sdv">' + p.decoy + '%</b><input id="sd" type="range" min="0" max="80" step="10" value="' + p.decoy + '"></label>' +
      '<p class="muted small">Look-alikes are charts at the same kind of level where something else happened (or nothing did), so picking a scenario does not give the answer away. With Random they are charts where nothing tradeable happened. Your real score is Random.</p>' +
      '<label class="chk"><input id="seye" type="checkbox"' + (p.eye ? ' checked' : '') + '> Show symbol, dates and prices (you can also flip this with 👁 on the chart)</label>' +
      '<label class="chk"><input id="sjump" type="checkbox"' + (p.jumpAnytime ? ' checked' : '') + '> Allow "Jump to event" before my call (gives the setup away)</label>' +
      '<p><button id="sgo" class="btn">Start replay</button></p>' +
      '<p class="muted small">Keys: → next bar, ← back, space play/pause, Esc stop drawing.</p>' +
      '</div>';
    $('#sm').onchange = function () { setPref('market', this.value); const t = tfsFor(marketOf(this.value)); if (prefs().stf !== 'any' && t.indexOf(prefs().stf) < 0) setPref('stf', 'any'); renderSetup(); };
    $('#stf').onchange = function () { setPref('stf', this.value); };
    $('#ssc').onchange = function () { setPref('scen', this.value); };
    $('#sd').oninput = function () { $('#sdv').textContent = this.value + '%'; setPref('decoy', +this.value); };
    $('#seye').onchange = function () { setPref('eye', this.checked); };
    $('#sjump').onchange = function () { setPref('jumpAnytime', this.checked); };
    $('#sgo').onclick = startRep;
  }

  function renderRules() {
    $('#brmain').innerHTML = '<div class="br-pad br-rules">' + MP.replayRulesHtml() + '</div>';
  }

  /* ================= router ================= */
  function route() {
    const h = (location.hash || '#setup').slice(1);
    document.querySelectorAll('#brtabs a').forEach(function (a) { a.classList.toggle('on', a.getAttribute('href') === '#' + h); });
    stopPlay();
    if (h !== 'play' && chart) { try { chart.remove(); } catch (e) {} chart = null; if (drawer) { drawer.destroy(); drawer = null; } }
    if (h === 'play') { if (!chart) renderPlay(); }
    else if (h === 'journal') MP.replayJournal($('#brmain'));
    else if (h === 'stats') MP.replayStats($('#brmain'));
    else if (h === 'rules') renderRules();
    else renderSetup();
  }
  document.addEventListener('keydown', function (e) {
    if (location.hash !== '#play' || !R || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName)) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'Escape' && drawer) drawer.setTool(null);
  });
  window.addEventListener('hashchange', route);
  MP.replayApp = { _dbg: function () { return { R: R, curBars: curBars, x: xOfTime, tx: timeOfX, chart: chart, idx: idxOfTime }; }, LABEL: LABEL, CALLS: CALLS, CONV: CONV, TFNAME: TFNAME, SCEN: SCEN, MARKETS: MARKETS, reps: reps, symName: symName, fmtDate: fmtDate, esc: esc, tvLink: tvLink, saveAll: function (l) { ST.set('barReplay', { reps: l }); } };
  document.addEventListener('DOMContentLoaded', function () { setTimeout(route, 0); });
})();
