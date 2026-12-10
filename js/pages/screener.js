/* Stock screener (#picks) and market stats (#market).
   Data: data/screener/picks.js and data/screener/stats.js, built every weekday evening
   by scripts/build_screener.py (GitHub Action screener-data.yml) from Yahoo daily candles
   for every NSE main-board stock. The page only reads those files; charts load live
   daily candles through the price proxy (js/practice/live.js), falling back to the
   bundled Nifty 50 files.

   Routes:
     #picks[/d|w[/buy|sell|track]]          today's (d) or this week's (w) picks, or the track record
     #picks/s/<d|w>/<list>/<SYM>            one pick: the checklist point by point, chart, replay and trade links
     #picks/chart/<SYM>                     any stock's chart (from the market stats tables)
     #market[/<list>]                       market stats: indices, breadth, top gainers/losers, most active, 52-week highs/lows */
(function () {
  const PR = MP.practice;
  const esc = function (s) { return MP.ui.esc(s); };
  const POINTS = [
    ['zone', 'In the zone', 'At a support/resistance level, or just broke through one. Every pick passes this.'],
    ['pattern', 'Pattern', 'A candlestick pattern from the lessons in the last 3 candles (daily: or a chart pattern in the last 5 sessions), pointing the same way.'],
    ['trend', 'Trend before', 'Bounce/rejection: a 5%+ move into the level over 8 candles (Varsity\'s prior trend). Breakout/breakdown: the 20 average on the right side of the 50.'],
    ['volume', 'Volume', 'Last candle\'s volume at least the 10-candle average (breakouts want 1.5×).'],
    ['rsi', 'RSI', 'Bounce: RSI under 40 in the last 3 candles. Breakout: RSI over 60. Mirror for sells. Every pick passes this: it names the list.'],
    ['macd', 'MACD', 'Bounce: MACD above its signal line or its histogram rising. Breakout: MACD above the signal and above zero.'],
    ['ema', 'EMA', 'Bounce: close back above the 9 EMA. Breakout: 9 EMA above the 21 EMA.'],
    ['rr', 'Reward : risk', 'At least 1.5 to 1. Stop just past the level; target = the next swing level.'],
    ['big', 'Long-term trend', 'Price on the right side of the 200-day (weekly: 40-week) average.']
  ];
  const LISTS = {
    buyBounce: { side: 1, name: 'Bounce at support', tag: 'RSI under 40', icon: '🟢',
      desc: 'Price fell into a support level that has held before, with RSI under 40 (oversold-ish), and closed above it. The idea: buy the bounce, stop just under the level.' },
    buyBreak: { side: 1, name: 'Breakout', tag: 'RSI over 60', icon: '🚀',
      desc: 'Price closed above a resistance level in the last 3 candles with RSI over 60 (momentum). The idea: buy strength, stop back under the old resistance.' },
    sellBounce: { side: -1, name: 'Rejected at resistance', tag: 'RSI over 60', icon: '🔴',
      desc: 'Price rallied into a resistance level with RSI over 60 (overbought-ish) and closed below it. The idea: short the rejection, stop just above the level.' },
    sellBreak: { side: -1, name: 'Breakdown', tag: 'RSI under 40', icon: '📉',
      desc: 'Price closed below a support level in the last 3 candles with RSI under 40 (weak). The idea: short weakness, stop back above the old support.' }
  };
  const TIERS = [['2', 'All liquid stocks'], ['1', 'Nifty 500'], ['0', 'Nifty 50']];

  /* ---------------- data files ---------------- */
  const loads = {};
  function stampKey() { return Math.floor(Date.now() / 21600000); }
  function loadFile(name, varName) {
    if (MP[varName]) return Promise.resolve(MP[varName]);
    if (!loads[name]) {
      loads[name] = new Promise(function (ok, fail) {
        const s = document.createElement('script');
        s.src = 'data/screener/' + name + '.js?v=' + stampKey();
        s.onload = function () { MP[varName] ? ok(MP[varName]) : fail(new Error('data/screener/' + name + '.js is empty')); };
        s.onerror = function () { delete loads[name]; s.remove(); fail(new Error('The screener data has not been built yet (data/screener/' + name + '.js).')); };
        document.head.appendChild(s);
      });
    }
    return loads[name];
  }
  const picks = function () { return loadFile('picks', 'screenerPicks'); };
  const stats = function () { return loadFile('stats', 'screenerStats'); };

  /* Daily candles for a chart: live first (fresh), then the bundled files. */
  function candlesFor(sym) {
    const bundled = function () {
      if ((((MP.marketIndex || {}).symbols || {})[sym] || {})['1d']) return MP.market.load(sym, '1d').then(function (f) { return f.cs; });
      if (MP.forwardData) return MP.forwardData.load(sym);
      return Promise.reject(new Error('no bundled data'));
    };
    const live = MP.live && MP.live.has() ? MP.live.daily(sym) : Promise.reject(new Error('no proxy'));
    return live.catch(function (e1) {
      return bundled().catch(function () { throw new Error('Could not load the chart (' + e1.message + ').'); });
    });
  }
  function weekly(cs) {
    const out = []; let key = null;
    cs.forEach(function (c) {
      const d = new Date(c.t + 'T00:00:00Z'), wd = (d.getUTCDay() + 6) % 7;
      const k = new Date(d.getTime() - wd * 86400000).toISOString().slice(0, 10);
      if (k !== key) { out.push({ t: c.t, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v }); key = k; }
      else { const w = out[out.length - 1]; w.h = Math.max(w.h, c.h); w.l = Math.min(w.l, c.l); w.c = c.c; w.v += c.v; }
    });
    return out;
  }

  /* ---------------- small helpers ---------------- */
  function fmtDate(t) { return new Date(t + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); }
  function pct(x, d) { return x == null ? '–' : (x > 0 ? '+' : '') + x.toFixed(d == null ? 2 : d) + '%'; }
  function cls(x) { return x == null ? '' : x > 0 ? 'up' : x < 0 ? 'dn' : ''; }
  function istToday() { return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); }
  function prefs() { return MP.store.get('screenerPrefs', {}) || {}; }
  function setPref(k, v) { MP.store.update('screenerPrefs', {}, function (p) { p = p || {}; p[k] = v; return p; }); }
  function patName(pat, side) { return pat ? PR.evName({ p: pat.p, d: side }) : null; }
  function staleNote(asOf) {
    const late = MP.progress.daysBetween(asOf, istToday());
    return late > 3 ? '<p class="fw-warn">The newest data is from <b>' + fmtDate(asOf) + '</b>, ' + late + ' days ago. The nightly update may have failed.</p>' : '';
  }
  function spark(xs, o) {
    o = o || {};
    if (!xs || xs.length < 2) return '';
    const W = 150, H = 40;
    const all = xs.concat([o.level, o.stop, o.target].filter(function (v) { return v != null; }));
    const lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), r = hi - lo || 1;
    const y = function (v) { return (H - 3 - (v - lo) / r * (H - 6)).toFixed(1); };
    const pts = xs.map(function (v, i) { return (i / (xs.length - 1) * W).toFixed(1) + ',' + y(v); }).join(' ');
    const line = function (v, c) { return v == null ? '' : '<line x1="0" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + c + '" stroke-width="1" stroke-dasharray="3 3"/>'; };
    const up = xs[xs.length - 1] >= xs[0];
    return '<svg class="sc-spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' + line(o.level, '#7c3aed') + line(o.stop, '#e11d48') + line(o.target, '#16a34a') +
      '<polyline fill="none" stroke="' + (up ? '#16a34a' : '#e11d48') + '" stroke-width="1.6" points="' + pts + '"/></svg>';
  }
  function dots(pass) {
    return '<span class="sc-dots" aria-label="' + pass.length + ' of 9 checklist points">' + POINTS.map(function (p) {
      return '<i class="' + (pass.indexOf(p[0]) >= 0 ? 'on' : '') + '" title="' + p[1] + '"></i>'; }).join('') + '</span>';
  }
  function seg(key, opts, cur) {
    return '<div class="seg" data-k="' + key + '">' + opts.map(function (o) { return '<button data-v="' + o[0] + '" class="' + (String(cur) === String(o[0]) ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  function tradeHref(sym, side, stop, target) {
    return 'trade.html#pick/' + encodeURIComponent(sym) + '/' + (side > 0 ? 'buy' : 'sell') + (stop != null ? '/' + stop + '/' + target : '');
  }
  function replayHref(sym) { return '#replay/sym/' + encodeURIComponent(sym); }
  function tvHref(sym) { return 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent('NSE:' + sym); }
  function disclaimer() {
    return '<p class="small muted sc-disc">For practice only, not investment advice. The screener ticks boxes mechanically from the site\'s checklist; it does not know news, results or the wider market. Check the chart yourself, and paper trade before you risk money.</p>';
  }

  /* ---------------- #picks ---------------- */
  function renderPicks(main, args) {
    main.innerHTML = '<article class="topic sc"><div id="sc"></div></article>';
    const el = MP.ui.$('#sc', main);
    PR.loading(el, 'Loading today\'s picks…');
    if (args[0] === 'chart' && args[1]) return chartView(el, decodeURIComponent(args[1]));
    picks().then(function (D) {
      if (!PR.here(el)) return;
      if (args[0] === 's') return pickView(el, D, args[1], args[2], decodeURIComponent(args[3] || ''));
      const tf = args[0] === 'w' ? 'w' : 'd', side = ['buy', 'sell', 'track'].indexOf(args[1]) >= 0 ? args[1] : 'buy';
      listView(el, D, tf, side);
    }).catch(function (e) { PR.fail(el, e); });
  }

  function header(D, tf, side) {
    const built = new Date(D.built.replace('Z', ':00Z')).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    return '<h1>' + (tf === 'w' ? 'This week\'s picks' : 'Today\'s picks') + '</h1>' +
      '<p class="muted pintro">Every evening the screener runs the trade checklist on all ' + D.scanned.toLocaleString('en-IN') + ' NSE stocks it could download, on the ' +
      (tf === 'w' ? 'weekly' : 'daily') + ' chart. Only the ' + D.liquid.toLocaleString('en-IN') + ' liquid ones (price over ₹' + D.rules.minPrice + ', over ₹' + D.rules.minTurnoverCr + ' crore traded a day) can be picked. Each list shows the ' + D.rules.top + ' best scores with at least ' + D.rules.minScore + ' of 9 points.</p>' +
      '<div class="fw-head"><div><b>Data as of ' + fmtDate(D.asOf) + ' close</b><span class="muted"> · updated ' + built + '</span></div>' +
      (tf === 'w' && !D.weekDone ? '<div class="small">This week\'s candle is still forming: it is final after Friday\'s close.</div>' : '') + '</div>' + staleNote(D.asOf) +
      '<div class="pbar sc-bar">' + seg('tf', [['d', 'Daily · today'], ['w', 'Weekly · this week']], tf) + seg('side', [['buy', 'Buy side'], ['sell', 'Sell side'], ['track', 'Track record']], side) + '</div>';
  }

  function listView(el, D, tf, side) {
    const P = prefs();
    const tier = P.tier != null ? String(P.tier) : '2';
    let h = header(D, tf, side);
    if (side === 'track') { el.innerHTML = h + trackView(D) + disclaimer(); wireTop(el, tf, side); return; }
    h += '<div class="pbar">' + seg('tier', TIERS, tier) + '</div>';
    const keys = side === 'buy' ? ['buyBounce', 'buyBreak'] : ['sellBounce', 'sellBreak'];
    keys.forEach(function (k) {
      const L = LISTS[k], rows = (D[tf][k] || []).filter(function (r) { return r.tier <= +tier; });
      h += '<section class="sc-list"><h2>' + L.icon + ' ' + L.name + ' <span class="pill grey">' + L.tag + '</span> <span class="muted small">(' + rows.length + ')</span></h2><p class="small muted">' + L.desc + '</p>';
      if (!rows.length) h += '<p class="empty">No stock scored ' + D.rules.minScore + '+ in this list' + (tier !== '2' ? ' among ' + TIERS.find(function (t) { return t[0] === tier; })[1] : '') + '. Not trading is a valid decision.</p>';
      else h += '<div class="sc-grid">' + rows.map(function (r) { return card(r, tf, k); }).join('') + '</div>';
      h += '</section>';
    });
    h += '<details class="sc-how"><summary>How a stock gets picked</summary><ol>' + POINTS.map(function (p) { return '<li><b>' + p[1] + '</b>: ' + p[2] + '</li>'; }).join('') + '</ol>' +
      '<p class="small">These are the site\'s <a href="#checklist">trade checklist</a> points, scored the same way for every stock. Varsity uses RSI and MACD only as confirmation: a high score is a reason to look at the chart, not a reason to trade. Ties are broken by reward to risk, then by how much the stock trades.</p></details>' + disclaimer();
    el.innerHTML = h;
    wireTop(el, tf, side);
  }
  function card(r, tf, k) {
    const L = LISTS[k], pn = patName(r.pat, L.side);
    return '<a class="sc-card ' + (L.side > 0 ? 'bull' : 'bear') + '" href="#picks/s/' + tf + '/' + k + '/' + encodeURIComponent(r.sym) + '">' +
      '<div class="sc-top"><b>' + esc(r.sym) + '</b><span class="sc-score">' + r.score + '/9</span></div>' +
      '<div class="small muted sc-name">' + esc(r.name) + '</div>' + dots(r.pass) +
      spark(r.sp, { level: r.level }) +
      '<div class="small">₹' + PR.px(r.entry) + ' · RSI ' + Math.round(r.rsi) + ' · R:R ' + (r.rr >= 10 ? '10+' : r.rr.toFixed(1)) + '</div>' +
      (pn ? '<div class="small">' + (L.side > 0 ? '▲ ' : '▼ ') + esc(pn) + '</div>' : '') + '</a>';
  }
  function wireTop(el, tf, side) {
    MP.ui.$$('.seg[data-k] button', el).forEach(function (b) {
      b.onclick = function () {
        const k = b.parentNode.dataset.k, v = b.dataset.v;
        if (k === 'tier') { setPref('tier', +v); listView(el, MP.screenerPicks, tf, side); return; }
        location.hash = '#picks/' + (k === 'tf' ? v : tf) + '/' + (k === 'side' ? v : side);
      };
    });
  }

  function trackView(D) {
    const t = D.track || [], S = D.trackSum || {};
    let h = '<p class="small">Every pick is followed on the daily candles after its day for up to 60 sessions: did it reach the <b>target first</b> or the <b>stop first</b> (if one candle touches both, the stop counts)? Entry = the close on the pick day. R = result in units of the risk (entry to stop); "closed" includes picks that ran out of time. A stock that stays in a list for days counts once a week (daily lists) or once in two weeks (weekly lists).</p>';
    if (!Object.keys(S).length) return h + '<p class="empty">No earlier picks yet. The record starts filling from the next trading day.</p>';
    h += '<div class="sc-scroll"><table class="tbl sc-tbl"><thead><tr><th>List</th><th>Picks</th><th>Target first</th><th>Stop first</th><th>Still open</th><th>Average R (closed)</th></tr></thead><tbody>';
    ['d', 'w'].forEach(function (tf) {
      Object.keys(LISTS).forEach(function (k) {
        const x = S[tf + ':' + k];
        if (!x) return;
        h += '<tr><td>' + LISTS[k].name + ' <small>' + (tf === 'd' ? 'daily' : 'weekly') + '</small></td><td>' + x.n + '</td><td>' + x.tg + (x.tg + x.st ? ' <small>(' + Math.round(x.tg / (x.tg + x.st) * 100) + '%)</small>' : '') + '</td><td>' + x.st + '</td><td>' + x.open + '</td><td class="' + cls(x.avgR) + '">' + (x.avgR == null ? '–' : (x.avgR > 0 ? '+' : '') + x.avgR.toFixed(2) + 'R') + '</td></tr>';
      });
    });
    h += '</tbody></table></div><p class="small muted">Since ' + (D.trackSince ? fmtDate(D.trackSince) : '–') + '. Picks before 10 Dec 2026 were made later by running the same rules on the old candles (nothing after each day was used, but the stock list is today\'s). Charges are not included. An average R near or below zero means the checklist alone was not an edge in this period: the chart, the market and your judgement still matter. A few months is also a small sample.</p>';
    const recent = t.slice().sort(function (a, b) { return a.asOf < b.asOf ? 1 : a.asOf > b.asOf ? -1 : 0; }).slice(0, 40);
    h += '<h2>Latest picks and what happened</h2><div class="sc-scroll"><table class="tbl sc-tbl"><thead><tr><th>Picked</th><th>Stock</th><th>List</th><th>Entry → stop / target</th><th>Result</th></tr></thead><tbody>' + recent.map(function (x) {
      const res = x.state === 'target' ? '<span class="up">Target ' + fmtDate(x.on) + '</span>' : x.state === 'stop' ? '<span class="dn">Stop ' + fmtDate(x.on) + '</span>' : x.state === 'time' ? '60 sessions, closed' : 'Open, ' + x.n + ' session' + (x.n === 1 ? '' : 's');
      return '<tr><td>' + fmtDate(x.asOf) + '</td><td><a href="#picks/chart/' + encodeURIComponent(x.sym) + '">' + esc(x.sym) + '</a></td><td>' + (x.side > 0 ? 'Buy' : 'Sell') + ' · ' + LISTS[x.list].name + ' <small>' + (x.tf === 'd' ? 'D' : 'W') + ' ' + x.score + '/9</small></td>' +
        '<td>' + PR.px(x.entry) + ' → ' + PR.px(x.stop) + ' / ' + PR.px(x.target) + '</td><td>' + res + ' <b class="' + cls(x.r) + '">' + (x.r > 0 ? '+' : '') + x.r.toFixed(2) + 'R</b></td></tr>';
    }).join('') + '</tbody></table></div>';
    return h;
  }

  /* One pick, point by point */
  function pickView(el, D, tf, k, sym) {
    const L = LISTS[k], r = L && D[tf === 'w' ? 'w' : 'd'][k].find(function (x) { return x.sym === sym; });
    if (!r) { el.innerHTML = '<div class="crumb"><a href="#picks">← Picks</a></div><p class="err">' + esc(sym) + ' is not in this list any more (the lists change every evening).</p><p><a href="#picks/chart/' + encodeURIComponent(sym) + '">See its chart</a></p>'; return; }
    tf = tf === 'w' ? 'w' : 'd';
    const pn = patName(r.pat, L.side), long = L.side > 0;
    let h = '<div class="crumb"><a href="#picks/' + tf + '/' + (long ? 'buy' : 'sell') + '">← ' + (tf === 'w' ? 'This week\'s' : 'Today\'s') + ' picks</a></div>' +
      '<h1>' + esc(r.sym) + ' <span class="muted">' + esc(r.name) + '</span></h1>' +
      '<p><span class="pill ' + (long ? 'green' : '') + '">' + (long ? 'Buy' : 'Sell') + ' · ' + L.name + '</span> <span class="pill grey">' + (tf === 'w' ? 'Weekly chart' : 'Daily chart') + '</span> <b class="sc-big">' + r.score + '/9</b> ' + dots(r.pass) + '</p>' +
      staleNote(D.asOf) +
      '<div class="sc-plan"><div><span>' + (long ? 'Entry (last close)' : 'Short entry (last close)') + '</span><b>₹' + PR.px(r.entry) + '</b></div><div><span>Stop loss</span><b class="dn">₹' + PR.px(r.stop) + '</b><small>' + r.risk.toFixed(1) + '% risk</small></div>' +
      '<div><span>Target</span><b class="up">₹' + PR.px(r.target) + '</b><small>' + pct((r.target / r.entry - 1) * 100, 1) + '</small></div><div><span>Reward : risk</span><b>' + (r.rr >= 10 ? '10+' : r.rr.toFixed(1)) + '</b></div></div>' +
      '<div class="btnrow sc-actions"><a class="btn" href="' + tradeHref(r.sym, L.side, r.stop, r.target) + '">📝 Paper trade it</a><a class="btn ghost" href="' + replayHref(r.sym) + '">⏯️ Replay the run-up</a>' +
      (r.tier === 0 ? '<a class="btn ghost" href="#forward/sym/' + encodeURIComponent(r.sym) + '">🎯 Call it (forward test)</a>' : '') +
      '<a class="btn ghost" href="' + tvHref(r.sym) + '" target="_blank" rel="noopener">TradingView ↗</a></div>' +
      '<div id="scChart" class="sc-chart"></div>' +
      '<h2>The checklist, point by point</h2><ul class="sc-check">' + POINTS.map(function (p, i) {
        const ok = r.pass.indexOf(p[0]) >= 0;
        let why = esc(r.why[i] || '');
        if (p[0] === 'pattern' && r.pat) why = esc(pn) + ' · ' + (r.pat.chart ? 'breakout on ' : 'ended ') + fmtDate(r.pat.e) + ' · <a href="#' + r.pat.p + '">lesson</a>';
        return '<li class="' + (ok ? 'ok' : 'no') + '"><span class="sc-mark">' + (ok ? '✓' : '✗') + '</span><div><b>' + p[1] + '</b><div class="small">' + why + '</div></div></li>';
      }).join('') + '</ul>' +
      '<p class="small muted">The stop sits just past the level (or the pattern\'s own stop, whichever is further), so a normal wiggle does not hit it. The target is the next swing ' + (long ? 'high' : 'low') + '; with nothing there it is 2R. ' +
      (tf === 'w' ? 'Weekly picks suit trades held for weeks; size them for the wider stop.' : 'Daily picks suit trades held for days to a few weeks.') + '</p>' + disclaimer();
    el.innerHTML = h;
    drawChart(MP.ui.$('#scChart', el), r.sym, tf, { level: r.level, stop: r.stop, target: r.target, long: long });
  }

  /* Chart with level, stop and target, plus volume, RSI and MACD panes */
  function drawChart(box, sym, tf, o) {
    box.innerHTML = '<p class="muted loading">Loading the chart…</p>';
    candlesFor(sym).then(function (cs) {
      if (!PR.here(box)) return;
      const ser = tf === 'w' ? weekly(cs) : cs;
      const b = ser.length - 1, a = Math.max(0, b - (tf === 'w' ? 90 : 110));
      const cl = ser.map(function (c) { return c.c; });
      const rsi = MP.ind.rsi(cl, 14), m = MP.ind.macd(cl), e9 = MP.ind.ema(cl, 9), e21 = MP.ind.ema(cl, 21), lt = MP.ind.sma(cl, tf === 'w' ? 40 : 200);
      const vavg = MP.ind.sma(ser.map(function (c) { return c.v; }), 10);
      const hl = [];
      if (o.level != null) hl.push({ price: o.level, text: 'Level', color: MP.COLORS.purple, dash: true });
      if (o.stop != null) hl.push({ price: o.stop, text: 'Stop', color: MP.COLORS.down, from: b - 8 });
      if (o.target != null) hl.push({ price: o.target, text: 'Target', color: MP.COLORS.up, from: b - 8 });
      const sp = PR.spec(ser, a, b, { hlines: hl, padR: 70, height: 260 });
      const sl = function (arr) { return arr.slice(a, b + 1); };
      sp.overlays = [{ values: sl(e9), color: '#ea580c' }, { values: sl(e21), color: '#2563eb' }, { values: sl(lt), color: '#64748b', dash: true }];
      sp.panes = [{ kind: 'volume', title: 'Volume (dashed: 10-candle average)', avg: sl(vavg) }, { kind: 'rsi', title: 'RSI 14 (40 and 60 matter here)', values: sl(rsi) },
        { kind: 'macd', title: 'MACD 12 26 9', macd: sl(m.macd), signal: sl(m.signal), hist: sl(m.hist) }];
      const last = ser[b];
      box.innerHTML = '<div class="svgwrap">' + MP.ui.svg(sp) + '</div><p class="small muted">' + (tf === 'w' ? 'Weekly' : 'Daily') + ' candles to ' + fmtDate(last.t) +
        ' · orange 9 EMA, blue 21 EMA, grey dashed ' + (tf === 'w' ? '40-week' : '200-day') + ' average' + (o.level != null ? ' · purple = the level' : '') + '</p>';
    }).catch(function (e) {
      if (!PR.here(box)) return;
      box.innerHTML = '<p class="small muted">' + esc(e.message) + ' Open it on <a href="' + tvHref(sym) + '" target="_blank" rel="noopener">TradingView</a> instead.</p>';
    });
  }

  /* Any stock: chart plus its stats row */
  function chartView(el, sym) {
    Promise.all([stats().catch(function () { return null; }), picks().catch(function () { return null; })]).then(function (res) {
      if (!PR.here(el)) return;
      const S = res[0], D = res[1];
      const row = S ? rowObj(S, S.rows.find(function (x) { return x[0] === sym; })) : null;
      const P = prefs(), tf = P.chartTf === 'w' ? 'w' : 'd';
      const inPicks = [];
      if (D) ['d', 'w'].forEach(function (t) { Object.keys(LISTS).forEach(function (k) { if ((D[t][k] || []).some(function (r) { return r.sym === sym; })) inPicks.push([t, k]); }); });
      let h = '<div class="crumb"><a href="javascript:history.back()">← Back</a> · <a href="#market">Market stats</a> · <a href="#picks">Picks</a></div><h1>' + esc(sym) + (row ? ' <span class="muted">' + esc(row.name) + '</span>' : '') + '</h1>';
      if (row) h += '<p class="small">₹' + PR.px(row.c) + ' <b class="' + cls(row.d1) + '">' + pct(row.d1) + '</b> today · 1W <span class="' + cls(row.w1) + '">' + pct(row.w1, 1) + '</span> · 1M <span class="' + cls(row.m1) + '">' + pct(row.m1, 1) + '</span> · 1Y <span class="' + cls(row.y1) + '">' + pct(row.y1, 1) + '</span>' +
        ' · RSI ' + (row.rsi == null ? '–' : Math.round(row.rsi)) + ' · volume ' + (row.volx == null ? '–' : row.volx.toFixed(1) + '× avg') + ' · ₹' + row.val.toFixed(1) + ' cr traded' + (row.pHi != null ? ' · ' + Math.abs(row.pHi).toFixed(1) + '% below the 52-week high' : '') + '</p>';
      if (inPicks.length) h += '<p class="okbox">In today\'s screener: ' + inPicks.map(function (p) { return '<a href="#picks/s/' + p[0] + '/' + p[1] + '/' + encodeURIComponent(sym) + '">' + LISTS[p[1]].name + ' (' + (p[0] === 'w' ? 'weekly' : 'daily') + ')</a>'; }).join(', ') + '</p>';
      h += '<div class="pbar">' + seg('ctf', [['d', 'Daily'], ['w', 'Weekly']], tf) + '</div><div id="scChart" class="sc-chart"></div>' +
        '<div class="btnrow sc-actions"><a class="btn" href="' + tradeHref(sym, 1) + '">📝 Paper trade it</a><a class="btn ghost" href="' + replayHref(sym) + '">⏯️ Replay the last 3 months</a><a class="btn ghost" href="' + tvHref(sym) + '" target="_blank" rel="noopener">TradingView ↗</a></div>' + disclaimer();
      el.innerHTML = h;
      drawChart(MP.ui.$('#scChart', el), sym, tf, {});
      MP.ui.$$('.seg[data-k=ctf] button', el).forEach(function (b) {
        b.onclick = function () { setPref('chartTf', b.dataset.v); MP.ui.$$('.seg[data-k=ctf] button', el).forEach(function (x) { x.classList.toggle('on', x === b); }); drawChart(MP.ui.$('#scChart', el), sym, b.dataset.v, {}); };
      });
    });
  }

  /* ---------------- #market ---------------- */
  function rowObj(S, r) { if (!r) return null; const o = {}; S.cols.forEach(function (c, i) { o[c] = r[i]; }); return o; }
  const MKT = {
    gainers: { name: 'Top gainers', per: true, sort: function (a, b, p) { return b[p] - a[p]; }, ok: function (r, p) { return r[p] != null && r[p] > 0; } },
    losers: { name: 'Top losers', per: true, sort: function (a, b, p) { return a[p] - b[p]; }, ok: function (r, p) { return r[p] != null && r[p] < 0; } },
    value: { name: 'Most active (₹ value)', col: ['val', 'Traded', function (r) { return '₹' + r.val.toLocaleString('en-IN', { maximumFractionDigits: 0 }) + ' cr'; }], sort: function (a, b) { return b.val - a.val; } },
    volume: { name: 'Most active (shares)', col: ['vol', 'Volume', function (r) { return r.vol.toLocaleString('en-IN'); }], sort: function (a, b) { return b.vol - a.vol; } },
    shockers: { name: 'Volume shockers', col: ['volx', 'Vs 20-day avg', function (r) { return r.volx.toFixed(1) + '×'; }], sort: function (a, b) { return b.volx - a.volx; }, ok: function (r) { return r.volx != null && r.volx >= 3; } },
    high52: { name: '52-week highs', col: ['pHi', 'RSI', function (r) { return r.rsi == null ? '–' : Math.round(r.rsi); }], sort: function (a, b) { return b.d1 - a.d1; }, ok: function (r) { return r.hi52; } },
    low52: { name: '52-week lows', col: ['rsi', 'RSI', function (r) { return r.rsi == null ? '–' : Math.round(r.rsi); }], sort: function (a, b) { return a.d1 - b.d1; }, ok: function (r) { return r.lo52; } },
    overbought: { name: 'Overbought (RSI > 70)', col: ['rsi', 'RSI', function (r) { return Math.round(r.rsi); }], sort: function (a, b) { return b.rsi - a.rsi; }, ok: function (r) { return r.rsi != null && r.rsi > 70; } },
    oversold: { name: 'Oversold (RSI < 30)', col: ['rsi', 'RSI', function (r) { return Math.round(r.rsi); }], sort: function (a, b) { return a.rsi - b.rsi; }, ok: function (r) { return r.rsi != null && r.rsi < 30; } }
  };
  function renderMarket(main, args) {
    main.innerHTML = '<article class="topic sc"><div id="sc"></div></article>';
    const el = MP.ui.$('#sc', main);
    PR.loading(el, 'Loading market stats…');
    stats().then(function (S) {
      if (!PR.here(el)) return;
      const P = prefs();
      const st = { tier: P.mTier != null ? String(P.mTier) : '1', list: MKT[args[0]] ? args[0] : 'gainers', per: P.mPer || 'd1', junk: P.mJunk !== false, n: 10 };
      const all = S.rows.map(function (r) { return rowObj(S, r); });
      function draw() {
        const fresh = all.filter(function (r) { return r.last === S.asOf; });
        const uni = fresh.filter(function (r) { return r.tier <= +st.tier; });
        const clean = uni.filter(function (r) { return !st.junk || (r.c >= 20 && r.val >= 1); });
        const adv = uni.filter(function (r) { return r.d1 > 0; }).length, dec = uni.filter(function (r) { return r.d1 < 0; }).length, unch = uni.length - adv - dec;
        const cnt = function (f) { return uni.filter(f).length; };
        const a200 = uni.filter(function (r) { return r.a200 != null; }), above = a200.filter(function (r) { return r.a200; }).length;
        let h = '<h1>Market stats</h1><p class="muted pintro">The whole NSE main board after the ' + fmtDate(S.asOf) + ' close: who moved, who traded most, and how many stocks are stretched. Updated every weekday evening.</p>' + staleNote(S.asOf);
        h += '<div class="sc-idx">' + (S.indices || []).map(function (x) {
          return '<div class="sc-ix"><span>' + esc(x.name) + '</span><b>' + PR.px(x.c) + '</b><span class="' + cls(x.d1) + '">' + pct(x.d1) + '</span>' + spark(x.sp) + '<small>1W ' + pct(x.w1, 1) + ' · 1M ' + pct(x.m1, 1) + '</small></div>';
        }).join('') + '</div>';
        h += '<div class="pbar">' + seg('tier', [['0', 'Nifty 50'], ['1', 'Nifty 500'], ['2', 'All NSE']], st.tier) + '</div>';
        h += '<div class="sc-breadth"><div class="sc-ad"><i class="a" style="flex:' + adv + '"></i><i class="u" style="flex:' + unch + '"></i><i class="d" style="flex:' + dec + '"></i></div>' +
          '<div class="small"><b class="up">' + adv + ' up</b> · ' + unch + ' unchanged · <b class="dn">' + dec + ' down</b> of ' + uni.length + ' stocks</div></div>';
        const tiles = [['high52', '52-week highs', cnt(function (r) { return r.hi52; })], ['low52', '52-week lows', cnt(function (r) { return r.lo52; })],
          ['overbought', 'RSI above 70', cnt(function (r) { return r.rsi > 70; })], ['oversold', 'RSI below 30', cnt(function (r) { return r.rsi != null && r.rsi < 30; })],
          [null, 'RSI above 60', cnt(function (r) { return r.rsi > 60; })], [null, 'RSI below 40', cnt(function (r) { return r.rsi != null && r.rsi < 40; })],
          [null, 'Above the 200-day average', a200.length ? Math.round(above / a200.length * 100) + '%' : '–'], ['shockers', 'Volume 3× or more', cnt(function (r) { return r.volx >= 3; })]];
        h += '<div class="sc-tiles">' + tiles.map(function (t) { return (t[0] ? '<button data-list="' + t[0] + '"' : '<div') + ' class="sc-tile"><b>' + t[2] + '</b><span>' + t[1] + '</span>' + (t[0] ? '</button>' : '</div>'); }).join('') + '</div>';
        const L = MKT[st.list];
        h += '<div class="sc-tabs" role="tablist">' + Object.keys(MKT).map(function (k) { return '<button role="tab" data-list="' + k + '" class="' + (k === st.list ? 'on' : '') + '">' + MKT[k].name + '</button>'; }).join('') + '</div>';
        h += '<div class="pbar">' + (L.per ? seg('per', [['d1', '1 day'], ['w1', '1 week'], ['m1', '1 month'], ['y1', '1 year']], st.per) : '') +
          (st.tier === '2' ? '<label class="fw-chk"><input type="checkbox" id="scJunk"' + (st.junk ? ' checked' : '') + '> Hide penny and thin stocks (under ₹20 or under ₹1 crore traded today)</label>' : '') + '</div>';
        const p = st.per;
        let rows = (st.tier === '2' ? clean : uni).filter(function (r) { return L.ok ? L.ok(r, p) : true; });
        rows = rows.slice().sort(function (a, b) { return L.sort(a, b, p); });
        const shown = rows.slice(0, st.n);
        const extra = L.per ? [p, { d1: '1D', w1: '1W', m1: '1M', y1: '1Y' }[p], function (r) { return pct(r[p], 1); }] : L.col;
        h += rows.length ? '<div class="sc-scroll"><table class="tbl sc-tbl sc-mkt"><thead><tr><th>#</th><th>Stock</th><th>Price</th><th>Today</th>' + (L.per && p === 'd1' ? '<th>Traded</th>' : '<th>' + extra[1] + '</th>') + '</tr></thead><tbody>' +
          shown.map(function (r, i) {
            const ex = L.per && p === 'd1' ? '₹' + r.val.toLocaleString('en-IN', { maximumFractionDigits: 1 }) + ' cr' : L.per ? '<span class="' + cls(r[p]) + '">' + extra[2](r) + '</span>' : extra[2](r);
            return '<tr data-sym="' + esc(r.sym) + '"><td>' + (i + 1) + '</td><td><a href="#picks/chart/' + encodeURIComponent(r.sym) + '"><b>' + esc(r.sym) + '</b></a><br><small>' + esc(r.name) + '</small></td><td>' + PR.px(r.c) + '</td><td class="' + cls(r.d1) + '">' + pct(r.d1) + '</td><td>' + ex + '</td></tr>';
          }).join('') + '</tbody></table></div>' + (rows.length > st.n ? '<button class="btn ghost" id="scMore">Show more (' + (rows.length - st.n) + ' left)</button>' : '')
          : '<p class="empty">No stocks in this list today.</p>';
        h += '<p class="small muted">Prices are Yahoo Finance daily closes; a stock that has not traded today is left out. 52-week high/low = today\'s high/low beyond the previous 250 sessions. Nifty 50/500 membership comes from the NSE index files, refreshed weekly.</p>';
        el.innerHTML = h;
        MP.ui.$$('.seg[data-k] button', el).forEach(function (b) {
          b.onclick = function () {
            const k = b.parentNode.dataset.k; st[k] = b.dataset.v; st.n = 10;
            setPref(k === 'tier' ? 'mTier' : 'mPer', k === 'tier' ? +st.tier : st.per); draw();
          };
        });
        MP.ui.$$('[data-list]', el).forEach(function (b) { b.onclick = function () { st.list = b.dataset.list; st.n = 10; history.replaceState(null, '', '#market/' + st.list); draw(); }; });
        const j = MP.ui.$('#scJunk', el); if (j) j.onchange = function () { st.junk = j.checked; setPref('mJunk', st.junk); draw(); };
        const more = MP.ui.$('#scMore', el); if (more) more.onclick = function () { st.n += 25; draw(); };
      }
      draw();
    }).catch(function (e) { PR.fail(el, e); });
  }

  MP.page({ id: 'picks', title: 'Today\'s picks', nav: 'Today\'s picks', order: 12, render: renderPicks });
  MP.page({ id: 'market', title: 'Market stats', nav: 'Market stats', order: 13, render: renderMarket });
})();
