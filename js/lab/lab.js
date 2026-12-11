/* Indicator settings Lab (lab.html). Shows what scripts/build_lab.js found: for each stock and timeframe,
   which EMA / SMA / MACD / RSI settings worked best on the older 75% of the candles, and whether they still
   worked on the newest 25% that the search never saw. Routes:
     #              overview: every stock, verdicts per timeframe, totals
     #how           how the test works, in plain words
     #s/<SYM>/<tf>[/<family>]   one stock on one timeframe
     #research[/...]  the screener study (js/lab/research.js) */
window.MP = window.MP || {};
(function () {
  const X = MP.labIndex || { symbols: {}, families: [], method: {} };
  const M = X.method || {};
  const FAM = {}; (X.families || []).forEach(function (f) { FAM[f.id] = f; });
  const TFS = [['1d', 'Daily'], ['4h', '4 hours'], ['1h', '1 hour']];
  const TFN = { '1d': 'daily', '4h': '4-hour', '1h': 'hourly' };
  const SPAN = { '1d': 'about 4¾ years', '4h': 'about 2½ years', '1h': 'about 8½ months' };
  const VERD = {
    suits: ['Suits', 'ok', 'Made money on the unseen candles, beat the standard setting, buy-and-hold and 80% of random entries.'],
    partly: ['Maybe', 'warn', 'Made money on the unseen candles and beat the standard setting, but not buy-and-hold or random entries.'],
    avoid: ['Avoid', 'bad', 'The picked setting lost money (or did worse than the standard setting) on the unseen candles, or even on the fit candles.'],
    'few-test': ['Too few trades', 'grey', 'Fewer than ' + (M.minTest || 5) + ' trades on the unseen candles: not enough to judge.'],
    'few-fit': ['Too few trades', 'grey', 'No setting had ' + (M.minFit || 12) + ' or more trades on the fit candles.']
  };
  const RANK = { suits: 4, partly: 3, 'few-test': 2, avoid: 1, 'few-fit': 0 };
  const POINTS = [
    ['1. Strong candle pattern', 'A bullish candle pattern that passes the rules cleanly, in the signal candle or the 2 before it'],
    ['2. Prior fall', 'Price fell at least 5% (daily) or 2% (4H, 1H) from a high to a low in the 15 candles before the signal'],
    ['3. Volume', 'Signal candle volume at or above its 10-candle average'],
    ['4. Support near the stop', 'An earlier swing low within 4% of the stop loss (stop = 2 × ATR below the close)'],
    ['5. Dow theory pattern', 'A bullish chart pattern (double bottom, flag, etc.) found in the last 60 candles'],
    ['6. Reward to risk ≥ 1.5', 'Next swing high above the close vs the stop'],
    ['7. RSI or MACD confirms', 'RSI(14) below 30 in the last 3 candles, or MACD(12,26,9) above its signal line']
  ];
  const files = {}, waiting = {};
  MP.lab = { add: function (sym, d) { files[sym] = d; (waiting[sym] || []).forEach(function (f) { f[0](d); }); delete waiting[sym]; } };
  function load(sym) {
    if (files[sym]) return Promise.resolve(files[sym]);
    return new Promise(function (ok, fail) {
      if (!waiting[sym]) {
        waiting[sym] = [];
        const s = document.createElement('script');
        s.src = 'data/lab/' + encodeURIComponent(sym) + '.js';
        s.onerror = function () { (waiting[sym] || []).forEach(function (f) { f[1](new Error('Could not load ' + sym)); }); delete waiting[sym]; };
        document.head.appendChild(s);
      }
      waiting[sym].push([ok, fail]);
    });
  }

  /* ---------- helpers ---------- */
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 3500); }
  MP.ui = MP.ui || { toast: toast, esc: esc };
  function label(fid, p) {
    if (!p) return '–';
    if (fid === 'ema' || fid === 'sma') return fid.toUpperCase() + ' ' + p[0] + '/' + p[1];
    if (fid === 'macd') return 'MACD ' + p.join('/');
    return 'RSI ' + p[0] + ' (' + p[1] + '/' + (100 - p[1]) + ')';
  }
  const params = function (fid, k) { return k == null ? null : FAM[fid].list[k]; };
  const R = function (v) { return v == null ? '–' : '<span class="num ' + (v > 0 ? 'up' : v < 0 ? 'dn' : '') + '">' + (v > 0 ? '+' : '') + v.toFixed(2) + 'R</span>'; };
  const P = function (v) { return v == null ? '–' : '<span class="num ' + (v > 0 ? 'up' : v < 0 ? 'dn' : '') + '">' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span>'; };
  const W = function (v) { return v == null ? '–' : Math.round(v * 100) + '%'; };
  const chip = function (v, txt) { const d = VERD[v] || VERD.avoid; return '<span class="lchip ' + d[1] + '" title="' + esc(d[2]) + '">' + esc(txt || d[0]) + '</span>'; };
  const date = function (t) { return t ? esc(t.length > 10 ? t.slice(0, 10) + ' ' + t.slice(11) : t) : '–'; };
  function bestOf(row) {
    let best = null;
    Object.keys(row || {}).forEach(function (fid) { const r = row[fid]; if (!best || RANK[r[0]] > RANK[best[1][0]] || (RANK[r[0]] === RANK[best[1][0]] && (r[2] || -9) > (best[1][2] || -9))) best = [fid, r]; });
    return best;
  }
  function rhoWords(r) {
    if (r == null) return 'not enough settings with trades to say';
    const a = Math.abs(r);
    return (r < 0 ? 'the opposite of predicted' : a < 0.2 ? 'almost no link' : a < 0.5 ? 'a weak link' : 'a fair link') + ' (' + r.toFixed(2) + ')';
  }

  /* ---------- nav ---------- */
  function nav(active) {
    const link = function (h, txt, extra) { return '<a href="#' + h + '"' + (active === h ? ' class="active"' : '') + '>' + txt + (extra || '') + '</a>'; };
    return '<div class="nav-group"><div class="nav-title">Research</div>' + link('research', 'Screener study') + '<a href="labpicks.html#lpicks">Lab screener</a></div>' +
      '<div class="nav-group"><div class="nav-title">Indicator settings</div>' + link('', 'Overview') + link('how', 'How the test works') + '</div>' +
      '<div class="nav-group"><div class="nav-title">Stocks and indices</div>' +
      Object.keys(X.symbols).sort().map(function (s) {
        const b = bestOf((X.symbols[s].tfs || {})['1d']);
        return link('s/' + s + '/1d', esc(s), b && b[1][0] === 'suits' ? ' <small class="up">●</small>' : '');
      }).join('') + '</div>';
  }

  /* ---------- overview ---------- */
  function overview(main, st) {
    const syms = Object.keys(X.symbols).sort();
    const count = {};
    syms.forEach(function (s) { TFS.forEach(function (t) { const row = (X.symbols[s].tfs || {})[t[0]] || {}; Object.keys(row).forEach(function (fid) { const k = t[0] + row[fid][0]; count[k] = (count[k] || 0) + 1; }); }); });
    const tf = st.tf || '1d';
    let h = '<div class="tp lab"><h1>Indicator settings Lab</h1>' +
      '<p class="sub">Does each stock have its own best EMA, SMA, MACD or RSI setting? For every Nifty 50 stock and timeframe, ' + (X.families || []).reduce(function (a, f) { return a + f.list.length; }, 0) + ' settings were tested on the older 75% of the candles, the top ' + (M.top || 5) + ' were then tested on the newest 25% that the search never saw. <a href="#how">How it works</a>.</p>' +
      '<div class="alert info">A test, not advice. Prices up to ' + esc(X.data || '?') + ', results built ' + esc(X.built || '?') + '. Long trades only, after Zerodha charges.</div>';
    /* totals */
    h += '<h2>What it found</h2><div class="tiles">' + TFS.map(function (t) {
      const n = function (v) { return count[t[0] + v] || 0; };
      const tot = ['suits', 'partly', 'avoid', 'few-test', 'few-fit'].reduce(function (a, v) { return a + n(v); }, 0);
      return '<div class="tile"><span>' + t[1] + ' (' + tot + ' stock × indicator tests)</span><b>' + n('suits') + ' suit</b><small>' + n('partly') + ' maybe · ' + n('avoid') + ' avoid · ' + (n('few-test') + n('few-fit')) + ' too few trades</small></div>';
    }).join('') + '</div>';
    const ag = X.agg || {};
    if (ag['1d']) {
      h += '<p><b>Did the best past setting stay the best?</b> Across all settings, the link between the rank on the fit candles and the rank on the unseen candles (median over the stocks, 1 = perfect, 0 = none):</p><div class="tblw"><table class="ltbl"><tr><th></th>' +
        (X.families || []).map(function (f) { return '<th>' + esc(f.name) + '</th>'; }).join('') + '</tr>' +
        TFS.map(function (t) { const a = ag[t[0]] || { rho: {} }; return '<tr><th>' + t[1] + '</th>' + (X.families || []).map(function (f) { const r = a.rho[f.id]; return '<td class="num">' + (r ? r.median.toFixed(2) : '–') + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>' +
        '<p class="small muted">Numbers near 0 mean the settings that looked best in the past were, on new candles, no more likely to do well than the others. That is the curve-fitting trap: with hundreds of settings, some always look great by luck.</p>';
      h += '<p><b>Does the Varsity checklist help?</b> Every trade the picked settings took on the unseen candles, grouped by how many checklist points passed on the signal candle:</p><div class="tblw"><table class="ltbl"><tr><th>Points passed</th>' + TFS.map(function (t) { return '<th colspan="3">' + t[1] + '</th>'; }).join('') + '</tr><tr><th></th>' +
        TFS.map(function () { return '<th>Trades</th><th>Won</th><th>Avg R</th>'; }).join('') + '</tr>' +
        [0, 1, 2, 3, 4, 5, 6, 7].map(function (k) {
          if (!TFS.some(function (t) { return ((ag[t[0]] || {}).ck || {})[k]; })) return '';
          return '<tr><th>' + k + '</th>' + TFS.map(function (t) { const B = ((ag[t[0]] || {}).ck || {})[k]; return B ? '<td class="num">' + B.n + '</td><td class="num">' + W(B.wins / B.n) + '</td><td>' + R(B.sumR / B.n) + '</td>' : '<td></td><td></td><td></td>'; }).join('') + '</tr>';
        }).join('') + '</table></div><p class="small muted">Daily checks all 7 points (6 on indices: no volume); hourly has no chart patterns (point 5); 4-hour has no candle or chart patterns (points 1 and 5). Small groups (under ~30 trades) are mostly noise.</p>';
    }
    /* table */
    h += '<h2>Every stock</h2><p class="small muted">Each cell shows the best verdict of the four indicators on that timeframe and the setting it picked. Tap a stock for the details.</p>' +
      '<div class="seg lseg" id="ovtf">' + TFS.map(function (t) { return '<button data-tf="' + t[0] + '" class="' + (t[0] === tf ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div class="tblw"><table class="ltbl sym"><tr><th>Symbol</th>' + (X.families || []).map(function (f) { return '<th>' + esc(f.name) + '</th>'; }).join('') + '</tr>' +
      syms.map(function (s) {
        const row = (X.symbols[s].tfs || {})[tf];
        if (!row) return '';
        return '<tr><th><a href="#s/' + s + '/' + tf + '">' + esc(s) + '</a></th>' + (X.families || []).map(function (f) {
          const r = row[f.id]; if (!r) return '<td>–</td>';
          return '<td><a href="#s/' + s + '/' + tf + '/' + f.id + '">' + chip(r[0]) + '<br><small>' + esc(label(f.id, params(f.id, r[1]))) + (r[2] != null && r[3] ? ' · ' + R(r[2]) : '') + '</small></a></td>';
        }).join('') + '</tr>';
      }).join('') + '</table></div></div>';
    main.innerHTML = h;
    $('#ovtf', main).onclick = function (e) { const b = e.target.closest('button'); if (b) { st.tf = b.dataset.tf; overview(main, st); } };
  }

  /* ---------- how ---------- */
  function how(main) {
    main.innerHTML = '<div class="tp lab topic"><h1>How the test works</h1>' +
      '<p class="sub">The idea: instead of one indicator setting for every stock, find the setting that suits each stock and timeframe, and check honestly whether that was skill or luck.</p>' +
      '<h2>1. Same number of candles on every timeframe</h2><p>Each chart uses its last <b>' + (M.window || 1200) + ' candles</b> (daily ≈ ' + SPAN['1d'] + ', 4-hour ≈ ' + SPAN['4h'] + ', hourly ≈ ' + SPAN['1h'] + '), plus ' + (M.warm || 200) + ' older candles only so slow averages like the 200 SMA already have values. The 4-hour candles are built from the hourly ones (9:15 and 13:15 sessions).</p>' +
      '<h2>2. Fit on the older 75%</h2><p>Every setting is tested on the first <b>' + Math.round((M.window || 1200) * (M.fit || 0.75)) + ' candles</b>:</p><ul>' +
      (X.families || []).map(function (f) { return '<li><b>' + esc(f.name) + '</b>: ' + f.list.length + ' settings (' + f.axes.map(function (a) { return a[0].toLowerCase() + ' ' + a[1].join(', '); }).join('; ') + '). Standard: ' + esc(label(f.id, f.def)) + '.</li>'; }).join('') +
      '</ul><p>Trade rules (the same engine as the Strategy tester): buy at the next candle\'s open after the signal closes; stop loss 2 × ATR(14) below the entry; sell at the next open after the opposite signal (fast line crosses back below, MACD crosses below its signal, RSI crosses below 100 minus the buy level). If one candle hits the stop, the stop fills (at the open if it gapped through). Zerodha charges and 0.05% slippage are taken off every trade. Long only.</p>' +
      '<p>Settings are ranked by <b>expectancy in R</b>: the average profit per trade as a multiple of the money risked (entry minus stop). Win rate alone can mislead: 75% small wins and 25% big losses still lose money. To avoid lucky one-offs, the rank uses a <b>plateau score</b>: the setting\'s own expectancy averaged with its neighbours on the grid (one step up or down on each setting). A setting needs at least ' + (M.minFit || 12) + ' trades to be ranked.</p>' +
      '<h2>3. Test the top ' + (M.top || 5) + ' on the newest 25%</h2><p>The top ' + (M.top || 5) + ' and the standard setting are run on the last <b>' + Math.round((M.window || 1200) * (1 - (M.fit || 0.75))) + ' candles</b>. The ranking never saw these candles, so this is the honest score. Indicators still use older candles to warm up, but no trade or rank uses a candle after its own time.</p>' +
      '<h2>4. Then the whole window</h2><p>The same top settings on all ' + (M.window || 1200) + ' candles. This includes the candles they were picked on, so it always looks better than what you would really have got. It is shown only for comparison.</p>' +
      '<h2>5. The verdict</h2><p>Only the setting ranked <b>first on the fit candles</b> is judged (picking whichever of the five did best on the test would be peeking). It must:</p><ol>' +
      '<li>make money on the fit candles,</li><li>take at least ' + (M.minTest || 5) + ' trades on the unseen candles,</li><li>make money on them after charges (expectancy above 0R),</li><li>do better there than the standard setting,</li><li>beat buy-and-hold over the same unseen candles,</li><li>beat at least 80% of ' + (M.randomRuns || 500) + ' random-entry runs (same number of trades, same holding lengths, random start candles) — the luck check.</li></ol>' +
      '<p>' + chip('suits') + ' = all six. ' + chip('partly') + ' = 1 to 4 pass but not 5 or 6. ' + chip('avoid') + ' = fails 1, 3 or 4: for this stock, this indicator is better left alone. ' + chip('few-test') + ' = not enough trades to say.</p>' +
      '<h2>6. The Varsity checklist on each signal</h2><p>Varsity\'s 7 points are written for candle patterns. For an indicator signal they are read like this (long side):</p><ol>' + POINTS.map(function (p) { return '<li><b>' + esc(p[0].replace(/^\d\. /, '')) + '</b>: ' + esc(p[1]) + '.</li>'; }).join('') + '</ol>' +
      '<p class="small muted">Candle and chart patterns come from the same rule-based detectors as the lessons. Chart patterns are found with hindsight (a pattern is only confirmed once it breaks out), so point 5 can look a little better than it would have on the day.</p>' +
      '<h2>Limits</h2><ul><li>With ' + (X.families || []).reduce(function (a, f) { return a + f.list.length; }, 0) + ' settings per chart, a few stocks will pass every check by pure luck. A "Suits" is a reason to watch, not a proof.</li>' +
      '<li>The unseen part is short: ' + Math.round((M.window || 1200) * (1 - (M.fit || 0.75))) + ' candles. On daily charts crossovers are rare, so many tests end with "too few trades".</li>' +
      '<li>One market period. A setting that worked in a rising market may not in a falling one.</li><li>Yahoo hourly data only goes back about 2 years, so hourly and 4-hour charts cover less time than daily.</li></ul></div>';
  }

  /* ---------- one stock ---------- */
  function heat(fid, F, extraIdx) {
    const fam = FAM[fid], ax = fam.axes, tops = {};
    F.tops.forEach(function (t, i) { tops[t.k] = i + 1; });
    const defKey = fam.def.join();
    function cell(k) {
      if (k == null) return '<td class="hx na"></td>';
      const g = F.grid[k], p = fam.list[k], n = g[0], v = g[1];
      const ok = n >= (M.minFit || 12);
      const a = Math.min(1, Math.abs(v || 0) / 0.6);
      const bg = !ok ? '' : v >= 0 ? 'background:rgba(37,99,235,' + (0.12 + 0.75 * a).toFixed(2) + ')' : 'background:rgba(234,88,12,' + (0.12 + 0.75 * a).toFixed(2) + ')';
      const cls = 'hx' + (ok ? '' : ' few') + (tops[k] ? ' pick' : '') + (ok && a > 0.55 ? ' dark' : '');
      return '<td class="' + cls + '" style="' + bg + '" title="' + esc(label(fid, p) + ': ' + n + ' trades, ' + (v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(2) + 'R') + ' per trade, ' + Math.round((g[2] || 0) * 100) + '% won on the fit candles') + '">' +
        (tops[k] ? '<b>' + tops[k] + '</b>' : p.join() === defKey ? '★' : '') + '</td>';
    }
    const at = {}; fam.list.forEach(function (p, k) { at[p.join()] = k; });
    function table(fixed) {
      return '<table class="heat"><tr><th class="ax">' + esc(ax[0][0]) + ' ↓ ' + esc(ax[1][0]) + ' →</th>' + ax[1][1].map(function (b) { return '<th>' + b + '</th>'; }).join('') + '</tr>' +
        ax[0][1].map(function (a) {
          return '<tr><th>' + a + '</th>' + ax[1][1].map(function (b) { const key = (fixed != null ? [a, b, fixed] : [a, b]).join(); return cell(at[key]); }).join('') + '</tr>';
        }).join('') + '</table>';
    }
    if (ax.length === 3) return '<div class="heats">' + ax[2][1].map(function (g) { return '<div><div class="small"><b>Signal ' + g + '</b></div>' + table(g) + '</div>'; }).join('') + '</div>';
    return table(null);
  }
  function ckTable(t, pts) {
    const rows = t.ck || []; if (!rows.length) return '<p class="muted">No trades.</p>';
    const by = {}, per = POINTS.map(function () { return { y: [0, 0, 0], n: [0, 0, 0] }; });
    rows.forEach(function (c) {
      const s = c[0], k = s.split('').filter(function (x) { return x === '1'; }).length;
      const B = by[k] || (by[k] = { n: 0, w: 0, r: 0 }); B.n++; if (c[1] > 0) B.w++; B.r += c[1];
      for (let i = 0; i < 7; i++) { if (s[i] === '2') continue; const Q = s[i] === '1' ? per[i].y : per[i].n; Q[0]++; if (c[1] > 0) Q[1]++; Q[2] += c[1]; }
    });
    return '<div class="lgrid"><div><div class="tblw"><table class="ltbl"><tr><th>Points passed (of ' + pts + ')</th><th>Trades</th><th>Won</th><th>Avg R</th></tr>' +
      Object.keys(by).sort(function (a, b) { return a - b; }).map(function (k) { const B = by[k]; return '<tr><th>' + k + '</th><td class="num">' + B.n + '</td><td class="num">' + W(B.w / B.n) + '</td><td>' + R(B.r / B.n) + '</td></tr>'; }).join('') + '</table></div></div>' +
      '<div><div class="tblw"><table class="ltbl"><tr><th>Point</th><th>Passed: trades, avg R</th><th>Failed: trades, avg R</th></tr>' +
      POINTS.map(function (p, i) {
        const y = per[i].y, n = per[i].n; if (!y[0] && !n[0]) return '<tr><th title="' + esc(p[1]) + '">' + esc(p[0]) + '</th><td colspan="2" class="muted">not available here</td></tr>';
        return '<tr><th title="' + esc(p[1]) + '">' + esc(p[0]) + '</th><td>' + y[0] + ', ' + (y[0] ? R(y[2] / y[0]) : '–') + '</td><td>' + n[0] + ', ' + (n[0] ? R(n[2] / n[0]) : '–') + '</td></tr>';
      }).join('') + '</table></div></div></div><p class="small muted">All ' + rows.length + ' trades of the picked setting over the whole window. With this few trades per group, treat the differences as hints.</p>';
  }
  function stock(main, sym, tf, fid) {
    main.innerHTML = '<div class="tp lab"><p class="muted">Loading ' + esc(sym) + '…</p></div>';
    load(sym).then(function (d) {
      const T = d[tf];
      if (!T) { main.innerHTML = '<div class="tp lab"><p>No ' + TFN[tf] + ' data for ' + esc(sym) + '.</p></div>'; return; }
      fid = fid && T.fams[fid] ? fid : (bestOf((X.symbols[sym].tfs || {})[tf]) || ['ema'])[0];
      const F = T.fams[fid], fam = FAM[fid], b = F.tops[0], c = T.candles;
      let h = '<div class="tp lab"><p class="crumb"><a href="#">Lab</a> › ' + esc(sym) + '</p><h1>' + esc(sym) + '</h1>' +
        '<div class="seg lseg">' + TFS.map(function (t) { return d[t[0]] ? '<a href="#s/' + sym + '/' + t[0] + '/' + fid + '" class="' + (t[0] === tf ? 'on' : '') + '">' + t[1] + '</a>' : ''; }).join('') + '</div>' +
        '<p class="small muted">' + (c.fit + c.test) + ' ' + TFN[tf] + ' candles: picked on <b>' + c.fit + '</b> (' + date(c.from) + ' to ' + date(c.split) + '), tested on the next <b>' + c.test + '</b> (' + date(c.split) + ' to ' + date(c.to) + ').</p>' +
        '<div class="ftabs">' + (X.families || []).map(function (f) { const r = T.fams[f.id]; return '<a href="#s/' + sym + '/' + tf + '/' + f.id + '" class="' + (f.id === fid ? 'on' : '') + '">' + esc(f.name) + '<br>' + chip(r.verdict) + '</a>'; }).join('') + '</div>';
      /* verdict */
      const ck = F.checks, defL = label(fid, fam.def);
      h += '<div class="vcard ' + (VERD[F.verdict] || VERD.avoid)[1] + '"><div>' + chip(F.verdict) + ' <b class="big">' + (b ? esc(label(fid, params(fid, b.k))) : 'no setting') + '</b>' + (b ? ' <span class="muted">picked first on the fit candles</span>' : '') + '</div>' +
        '<p>' + esc((VERD[F.verdict] || VERD.avoid)[2]) + '</p>' +
        (ck ? '<ul class="checks">' + [
          [ck.fit, 'Made money on the fit candles (' + (b.fit.avgR > 0 ? '+' : '') + b.fit.avgR.toFixed(2) + 'R per trade over ' + b.fit.n + ' trades)'],
          [ck.trades, b.test.n + ' trades on the unseen candles (need ' + (M.minTest || 5) + ')'],
          [ck.profit, 'Made money on the unseen candles: ' + (b.test.avgR == null ? '–' : (b.test.avgR > 0 ? '+' : '') + b.test.avgR.toFixed(2) + 'R per trade') + ', ' + (b.test.ret > 0 ? '+' : '') + b.test.ret + '% in total'],
          [ck.std, 'Did better than the standard ' + defL + (F.def ? ' (' + (F.def.test.avgR == null ? 'no trades' : (F.def.test.avgR > 0 ? '+' : '') + F.def.test.avgR.toFixed(2) + 'R') + ')' : '')],
          [ck.bh, 'Beat buy-and-hold over the unseen candles (' + (b.test.ret > 0 ? '+' : '') + b.test.ret + '% vs ' + (T.bh.test > 0 ? '+' : '') + T.bh.test + '%)'],
          [ck.rand, 'Beat ' + (b.rand == null ? '–' : Math.round(b.rand * 100) + '%') + ' of random-entry runs (need 80%)']
        ].map(function (x) { return '<li class="' + (x[0] ? 'y' : 'n') + '">' + (x[0] ? '✓ ' : '✗ ') + x[1] + '</li>'; }).join('') + '</ul>' : '') +
        (b ? '<p class="small">' + (b.now ? '<b>Now:</b> in a trade since ' + date(b.now.since) + ' (entry ' + b.now.entry.toFixed(2) + ', stop ' + b.now.stop.toFixed(2) + ').' : '<b>Now:</b> no open trade. Last entry ' + date(b.lastSig) + '.') + '</p>' : '') + '</div>';
      /* table */
      const row = function (name, t, cls) {
        return '<tr class="' + (cls || '') + '"><th>' + name + '</th><td class="num">' + t.fit.n + '</td><td class="num">' + W(t.fit.win) + '</td><td>' + R(t.fit.avgR) + '</td>' +
          '<td class="num sep">' + t.test.n + '</td><td class="num">' + W(t.test.win) + '</td><td>' + R(t.test.avgR) + '</td><td class="num">' + (t.test.pf == null ? '–' : t.test.pf.toFixed(2)) + '</td><td>' + P(t.test.ret) + '</td><td>' + P(t.test.dd) + '</td><td class="num">' + (t.rand == null ? '–' : Math.round(t.rand * 100) + '%') + '</td>' +
          '<td class="num sep">' + t.whole.n + '</td><td>' + R(t.whole.avgR) + '</td><td>' + P(t.whole.ret) + '</td></tr>';
      };
      h += '<h2>Top ' + F.tops.length + ' on the fit candles, then on unseen candles</h2>' +
        '<p>' + F.stayed + ' of the top ' + F.tops.length + ' made money on the unseen candles. Across all ' + F.rhoN + ' settings with enough trades, the fit rank and the unseen rank had ' + rhoWords(F.rho) + '.</p>' +
        '<div class="tblw"><table class="ltbl res"><tr><th></th><th colspan="3">Fit (older ' + c.fit + ')</th><th colspan="7" class="sep">Unseen (newest ' + c.test + ') — the honest score</th><th colspan="3" class="sep">Whole window</th></tr>' +
        '<tr><th>Setting</th><th>Trades</th><th>Won</th><th>Avg R</th><th class="sep">Trades</th><th>Won</th><th>Avg R</th><th title="Total gains ÷ total losses">PF</th><th>Return</th><th title="Deepest fall from a peak">Max DD</th><th title="Share of random-entry runs it beat">Luck check</th><th class="sep">Trades</th><th>Avg R</th><th>Return</th></tr>' +
        F.tops.map(function (t, i) { return row('#' + (i + 1) + ' ' + esc(label(fid, params(fid, t.k))), t, i ? '' : 'first'); }).join('') +
        (F.def ? row('★ Standard ' + esc(defL), F.def, 'std') : '') +
        '<tr class="bh"><th>Buy and hold</th><td colspan="3" class="num">' + P(T.bh.fit) + '</td><td colspan="4" class="sep"></td><td>' + P(T.bh.test) + '</td><td colspan="2"></td><td colspan="2" class="sep"></td><td>' + P(T.bh.whole) + '</td></tr>' +
        '</table></div><p class="small muted">Avg R = average profit per trade as a multiple of the money risked, after charges. Return = all trades one after another with the full amount each time. The "whole window" column includes the candles the settings were picked on, so it flatters them.</p>';
      /* heatmap */
      h += '<h2>Every setting on the fit candles</h2><p class="small muted"><span class="sw pos"></span> made money per trade <span class="sw neg"></span> lost money (darker = more). Pale grey = under ' + (M.minFit || 12) + ' trades. Numbers = top ' + F.tops.length + ', ★ = standard. Look for a broad blue area: a lone dark square among orange ones is usually luck.</p>' +
        '<div class="tblw">' + heat(fid, F) + '</div>';
      /* checklist */
      h += '<h2>Varsity checklist on ' + (b ? esc(label(fid, params(fid, b.k))) : 'the picked setting') + '\'s trades</h2>' + (b ? ckTable(b, T.points) : '<p class="muted">No setting picked.</p>') +
        '<p class="small"><a href="#how">How each point is checked</a></p>';
      /* tester */
      if (b && tf !== '4h') h += '<h2>Try it on every stock</h2><p>Does this setting only suit ' + esc(sym) + ', or every stock? Open it in the Strategy tester on all Nifty 50 ' + TFN[tf] + ' charts.</p><button class="btn" id="totester">Open ' + esc(label(fid, params(fid, b.k))) + ' in the Strategy tester</button>';
      h += '</div>';
      main.innerHTML = h;
      const btn = $('#totester', main);
      if (btn) btn.onclick = function () {
        const p = params(fid, b.k);
        const cond = fid === 'ema' || fid === 'sma' ? { t: 'ma', k1: fid, n1: p[0], k2: fid, n2: p[1], op: 'xa' } : fid === 'macd' ? { t: 'macd', f: p[0], s: p[1], g: p[2], vs: 'signal', op: 'xa' } : { t: 'rsi', n: p[0], v: p[1], op: 'xa' };
        const rule = { name: label(fid, p) + ' (from Lab, ' + sym + ')', side: 'long', tf: tf, universe: X.symbols[sym].index ? 'index' : 'stocks', pattern: { id: '', quality: 'any' },
          conds: [cond], win: 1, confirm: false, stop: { t: 'atr', v: 2 }, target: { t: 'opposite' }, hold: 0, costs: true, slip: 0.05, size: 100000 };
        MP.store.update('ruleTests', {}, function (x) { x = x || {}; x.draft = rule; return x; });
        location.href = 'index.html#rule-test';
      };
    }, function (e) { main.innerHTML = '<div class="tp lab"><div class="alert bad">' + esc(e.message) + '</div></div>'; });
  }

  /* ---------- router ---------- */
  const st = { tf: '1d' };
  function render() {
    const h = location.hash.slice(1), main = $('#main'), parts = h.split('/');
    if (parts[0] === 'research') { $('#nav').innerHTML = nav('research'); MP.labResearch(main, parts[1]); }
    else if (parts[0] === 's' && X.symbols[parts[1]]) { $('#nav').innerHTML = nav('s/' + parts[1] + '/1d'); stock(main, parts[1], ['1d', '4h', '1h'].indexOf(parts[2]) >= 0 ? parts[2] : '1d', parts[3]); }
    else if (h === 'how') { $('#nav').innerHTML = nav('how'); how(main); }
    else { $('#nav').innerHTML = nav(''); overview(main, st); }
  }
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); document.body.classList.remove('nav-open'); });
  document.addEventListener('DOMContentLoaded', function () {
    $('#menu').addEventListener('click', function () { document.body.classList.toggle('nav-open'); });
    render();
  });
})();
