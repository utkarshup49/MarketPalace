/* Lab screener: research picks (labpicks.html#lpicks). Same layout as Today's picks (js/pages/screener.js,
   which this file does not touch), but the lists use the rules from the Lab's Research tab.
   Data: data/labscreener/ (scripts/build_lab_screener.py, Action lab-screener-data.yml), live files on the
   'live-lab' branch (lab-screener-live.yml). Scanner tabs reuse the main screener's scan facts
   (data/screener/scan.js, days/, live-data) and sort them by the research points.

   Routes:
     #lpicks[/@<date>|@live][/buy|sell|track]       research picks of a day
     #lpicks[/@..]/s/<list>/<SYM>                    one pick, point by point
     #lpicks[/@..]/x/<section>                       scanner tab (near highs, lows, momentum, weekly)
     #lpicks/chart/<SYM>                             any stock's chart */
(function () {
  const PR = MP.practice;
  const esc = function (s) { return MP.ui.esc(s); };
  const BUY_PTS = [
    ['trend', 'Uptrend', 'Close above the 50- and 200-day averages, and the 50 above the 200.'],
    ['mom', 'Leader', 'Up 25% or more over the last 60 sessions (about 3 months).'],
    ['near', 'Near the top', 'Within 15% of the 52-week high, and that high was made in the last 30 sessions.'],
    ['quiet', 'Resting', 'Up less than 1.5% over the last 5 sessions: not chasing a spike.'],
    ['lowvol', 'Quiet volume', 'Last day\'s volume below its 20-day average.'],
    ['atr', 'Normal volatility', 'ATR(14) between 3% and 5% of the price.']
  ];
  const SELL_PTS = [
    ['down', 'Downtrend', '50-day average below the 200-day.'],
    ['far', 'Broken stock', '25% or more below its 52-week high.'],
    ['rally', 'Relief rally', 'Up 10% or more over the last 20 sessions.'],
    ['rsi', 'Stretched', 'RSI(14) above 60.'],
    ['volm', 'Busy', 'Last day\'s volume at least 1.2× its 20-day average.']
  ];
  const ZONE = ['zone', 'In the zone', 'At a support/resistance level or just through one, found exactly as Today\'s picks find it.'];
  const LISTS = {
    buyRest: { side: 1, name: 'Strong stock, resting', icon: '🏆', min: 5,
      desc: 'A leader (big 3-month gain, near its 52-week high, in an uptrend) that had a quiet week. In the study this was the best buy setup: it beat the average stock in every year from 2019 to 2026.' },
    buyBounce: { side: 1, name: 'Bounce at support', icon: '🟢', zone: true, min: 4,
      desc: 'Price tested a support level, like Today\'s picks, but only strong stocks qualify (4+ buy points). In the study this did clearly better than the old bounce list.' },
    buyBreak: { side: 1, name: 'Breakout', icon: '🚀', zone: true, min: 5,
      desc: 'Closed above a resistance level, but only in strong stocks (5+ buy points). Better than the old breakout list in the study, yet only about as good as an average stock: breakouts often give back.' },
    sellFade: { side: -1, name: 'Relief rally in a broken stock', icon: '🎈', min: 4,
      desc: 'A stock far below its high and in a downtrend that just bounced hard on heavy volume. In the study these tended to fall back. Shorting overnight needs futures.' },
    sellBounce: { side: -1, name: 'Rejected at resistance', icon: '🔴', zone: true, min: 4,
      desc: 'Rallied into a resistance level, but only broken stocks qualify (4+ sell points). Better than the old list in the study.' },
    sellBreak: { side: -1, name: 'Breakdown', icon: '📉', zone: true, min: 3,
      desc: 'Closed below a support level in a weak stock (3+ sell points). Better than the old list in the study.' }
  };
  const SIDE_KEYS = { buy: ['buyRest', 'buyBounce', 'buyBreak'], sell: ['sellFade', 'sellBounce', 'sellBreak'] };
  const ptsOf = function (side) { return side > 0 ? BUY_PTS : SELL_PTS; };
  const TIERS = [['2', 'All liquid stocks'], ['1', 'Nifty 500'], ['0', 'Nifty 50']];

  /* ---------------- data files ---------------- */
  const loads = {};
  function stampKey() { return Math.floor(Date.now() / 21600000); }
  function loadScript(src, get, missing) {
    if (get()) return Promise.resolve(get());
    if (!loads[src]) {
      loads[src] = new Promise(function (ok, fail) {
        const s = document.createElement('script');
        s.src = src + '?v=' + stampKey();
        s.onload = function () { get() ? ok(get()) : fail(new Error(src + ' is empty')); };
        s.onerror = function () { delete loads[src]; s.remove(); fail(new Error(missing || ('Could not load ' + src))); };
        document.head.appendChild(s);
      });
    }
    return loads[src];
  }
  const picks = function () { return loadScript('data/labscreener/picks.js', function () { return MP.labPicks; }, 'The Lab screener has not been built yet (data/labscreener/picks.js).'); };
  const rscan = function () { return loadScript('data/labscreener/scan.js', function () { return MP.labScan; }); };
  const stats = function () { return loadScript('data/screener/stats.js', function () { return MP.screenerStats; }); };
  const scan = function () { return loadScript('data/screener/scan.js', function () { return MP.screenerScan; }); };
  const dayList = function () { return loadScript('data/labscreener/days/index.js', function () { return MP.labDayList; }).catch(function () { return []; }); };
  const loadDay = function (d) { return loadScript('data/labscreener/days/' + d + '.js', function () { return (MP.labDays || {})[d]; }, 'No saved Lab picks for that day.'); };
  const loadMainDay = function (d) { return loadScript('data/screener/days/' + d + '.js', function () { return (MP.screenerDays || {})[d]; }, 'No saved scanner for that day.'); };

  /* ---- live (provisional) files: written every 30 minutes while the market is open ---- */
  const RAW = 'https://raw.githubusercontent.com/utkarshup49/MarketPalace/';
  const live = {};
  function liveFile(branch, name) {
    const k = branch + '/' + name;
    if (!live[k]) {
      live[k] = fetch(RAW + branch + '/' + name + '.json?t=' + Math.floor(Date.now() / 120000), { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('No live data yet (' + r.status + ').');
        return r.json();
      }).catch(function (e) { delete live[k]; throw e; });
      live[k].then(function (j) { if (k === 'live-lab/picks') MP.labLive = j; }, function () {});
    }
    return live[k];
  }
  function liveNewer() { return !!(MP.labLive && MP.labPicks && MP.labLive.asOf > MP.labPicks.asOf); }

  /* Daily candles for a chart: live first (fresh), then the bundled files. */
  function candlesFor(sym) {
    const bundled = function () {
      if ((((MP.marketIndex || {}).symbols || {})[sym] || {})['1d']) return MP.market.load(sym, '1d').then(function (f) { return f.cs; });
      if (MP.forwardData) return MP.forwardData.load(sym);
      return Promise.reject(new Error('no bundled data'));
    };
    const lv = MP.live && MP.live.has() ? MP.live.daily(sym) : Promise.reject(new Error('no proxy'));
    return lv.catch(function (e1) { return bundled().catch(function () { throw new Error('Could not load the chart (' + e1.message + ').'); }); });
  }

  /* ---------------- small helpers ---------------- */
  function fmtDate(t) { return new Date(t + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); }
  function pct(x, d) { return x == null ? '–' : (x > 0 ? '+' : '') + x.toFixed(d == null ? 2 : d) + '%'; }
  function cls(x) { return x == null ? '' : x > 0 ? 'up' : x < 0 ? 'dn' : ''; }
  function istToday() { return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); }
  function istTime(iso) { return new Date(iso.replace('Z', ':00Z')).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }); }
  function prefs() { return MP.store.get('screenerPrefs', {}) || {}; }
  function setPref(k, v) { MP.store.update('screenerPrefs', {}, function (p) { p = p || {}; p[k] = v; return p; }); }
  function staleNote(asOf) {
    if (isPast() || VIEW.day === 'live') return '';
    const late = MP.progress.daysBetween(asOf, istToday());
    return late > 3 ? '<p class="fw-warn">The newest data is from <b>' + fmtDate(asOf) + '</b>, ' + late + ' days ago. The nightly update may have failed.</p>' : '';
  }
  function spark(xs, o) {
    o = o || {};
    if (!xs || xs.length < 2) return '';
    const W = 150, H = 40;
    const all = xs.concat([o.level].filter(function (v) { return v != null; }));
    const lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), r = hi - lo || 1;
    const y = function (v) { return (H - 3 - (v - lo) / r * (H - 6)).toFixed(1); };
    const pts = xs.map(function (v, i) { return (i / (xs.length - 1) * W).toFixed(1) + ',' + y(v); }).join(' ');
    const line = o.level == null ? '' : '<line x1="0" x2="' + W + '" y1="' + y(o.level) + '" y2="' + y(o.level) + '" stroke="#7c3aed" stroke-width="1" stroke-dasharray="3 3"/>';
    const up = xs[xs.length - 1] >= xs[0];
    return '<svg class="sc-spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' + line +
      '<polyline fill="none" stroke="' + (up ? '#16a34a' : '#e11d48') + '" stroke-width="1.6" points="' + pts + '"/></svg>';
  }
  function dots(pass, side, zone) {
    const P = (zone ? [ZONE] : []).concat(ptsOf(side));
    return '<span class="sc-dots" aria-label="' + pass.length + ' of ' + P.length + ' points">' + P.map(function (p) {
      return '<i class="' + (pass.indexOf(p[0]) >= 0 ? 'on' : '') + '" title="' + p[1] + '"></i>'; }).join('') + '</span>';
  }
  function seg(key, opts, cur) {
    return '<div class="seg" data-k="' + key + '">' + opts.map(function (o) { return '<button data-v="' + o[0] + '" class="' + (String(cur) === String(o[0]) ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  function tradeHref(sym, side, stop, target) { return 'trade.html#pick/' + encodeURIComponent(sym) + '/' + (side > 0 ? 'buy' : 'sell') + (stop != null ? '/' + stop + '/' + target : ''); }
  function replayHref(sym) { return 'index.html#replay/sym/' + encodeURIComponent(sym); }
  function tvHref(sym) { return 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent('NSE:' + sym); }
  function disclaimer() {
    return '<p class="small muted sc-disc">For practice only, not investment advice. These lists follow rules that did a little better than the average stock on 2019–2026 charts (see <a href="lab.html#research">Research</a>); they still lost money in weak years. They know nothing about news or results. Paper trade before you risk money.</p>';
  }

  /* ---------------- past days, live ---------------- */
  const VIEW = { day: null };
  function link(path) {
    const tok = VIEW.day === 'live' ? (liveNewer() ? '' : '@live') : VIEW.day ? '@' + VIEW.day : liveNewer() && MP.labPicks ? '@' + MP.labPicks.asOf : '';
    return '#lpicks/' + (tok ? tok + (path ? '/' : '') : '') + path;
  }
  function isPast() { return VIEW.day && VIEW.day !== 'live' && MP.labPicks && VIEW.day !== MP.labPicks.asOf; }
  function viewPicks() {
    if (VIEW.day === 'live') return Promise.all([picks(), liveFile('live-lab', 'picks')]).then(function (r) { return Object.assign({}, r[0], r[1], { track: r[0].track, trackSum: r[0].trackSum, trackSince: r[0].trackSince }); });
    return picks().then(function (D) {
      if (!VIEW.day || VIEW.day === D.asOf) { VIEW.day = null; return D; }
      return loadDay(VIEW.day).then(function (x) { return Object.assign({}, D, { asOf: x.asOf, built: '', d: x.d }); });
    });
  }
  /* Research points by symbol for the day viewed: {sym: [bs, bp, ss, sp]} */
  function viewRScan() {
    const toMap = function (rows) { const m = {}; (rows || []).forEach(function (r) { m[r[0]] = r; }); return m; };
    if (VIEW.day === 'live') return liveFile('live-lab', 'scan').then(function (j) { return toMap(j.rows); });
    if (VIEW.day) return loadDay(VIEW.day).then(function (x) { return toMap(x.sc); });
    return rscan().then(function (j) { return toMap(j.rows); });
  }
  /* The main screener's scanner facts for the day viewed */
  function viewScan() {
    if (VIEW.day === 'live') return liveFile('live-data', 'scan');
    return scan().then(function (S) {
      if (!VIEW.day || VIEW.day === S.asOf) return S;
      return Promise.all([loadMainDay(VIEW.day), stats().catch(function () { return null; })]).then(function (q) {
        const x = q[0], names = {};
        S.rows.forEach(function (row) { names[row.sym] = row.name; });
        if (q[1]) q[1].rows.forEach(function (row) { if (!names[row[0]]) names[row[0]] = row[1]; });
        return { asOf: x.asOf, weekDone: x.weekDone, rows: x.scan.rows.map(function (a) { const row = {}; x.scan.cols.forEach(function (c, i) { row[c] = a[i]; }); row.name = names[row.sym] || row.sym; return row; }) };
      });
    });
  }
  function finalHref() {
    const rest = location.hash.replace(/^#lpicks\/?/, '').replace(/^@[\w-]+\/?/, '');
    return '#lpicks/@' + MP.labPicks.asOf + (rest ? '/' + rest : '');
  }
  function liveBanner() {
    if (VIEW.day !== 'live' || !MP.labLive) return '';
    const L = MP.labLive, built = new Date(L.built.replace('Z', ':00Z')), age = Math.round((Date.now() - built.getTime()) / 60000);
    const ist = new Date(built.getTime() + 330 * 60000), closedAt = ist.getUTCHours() * 60 + ist.getUTCMinutes() >= 15 * 60 + 30;
    return '<p class="sc-live">🔴 <b>Live, provisional.</b> Built from prices at <b>' + istTime(L.built) + '</b> (Yahoo, can lag about 15 minutes)' + (age > 50 && !closedAt ? ', ' + age + ' minutes ago: GitHub sometimes runs late' : '') + '. ' +
      (closedAt ? 'The market has closed; the <b>final picks</b> replace these after the evening run.' : 'Today\'s candle is still forming, so these can change at every refresh (every 30 minutes) until the 3:30 PM close.') +
      ' <a href="' + finalHref() + '">See the last final picks (' + fmtDate(MP.labPicks.asOf) + ')</a></p>';
  }
  function dayBar(cur) {
    const L = (MP.labDayList || []).slice().reverse();
    if ((L.length < 2 && !liveNewer()) || cur === 'track' || cur === '') return '';
    const latest = MP.labPicks ? MP.labPicks.asOf : L[0];
    const sel = VIEW.day || latest, ln = liveNewer();
    const path = function (d) {
      const rest = location.hash.replace(/^#lpicks\/?/, '').replace(/^@[\w-]+\/?/, '');
      const tok = d === 'live' ? (ln ? '' : '@live') : d === latest && !ln ? '' : '@' + d;
      return '#lpicks/' + (tok ? tok + (rest ? '/' : '') : '') + rest;
    };
    let lastWeek = null;
    return '<div class="sc-days" role="tablist" aria-label="Day">' + (ln ? '<a href="' + path('live') + '" class="sc-livechip' + (sel === 'live' ? ' on' : '') + '"><small>🔴 Live</small><b>' + new Date(MP.labLive.asOf + 'T00:00:00Z').getUTCDate() + '</b><small>' + istTime(MP.labLive.built) + '</small></a><span class="sc-wsep"></span>' : '') + L.map(function (d) {
      const dt = new Date(d + 'T00:00:00Z'), wk = Math.floor((dt.getTime() / 86400000 + 3) / 7);
      const sep = lastWeek != null && wk !== lastWeek ? '<span class="sc-wsep"></span>' : ''; lastWeek = wk;
      return sep + '<a href="' + path(d) + '" class="' + (d === sel ? 'on' : '') + '"><small>' + dt.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' }) + '</small><b>' + dt.getUTCDate() + '</b><small>' + (d === latest ? (ln ? 'Final' : 'Latest') : dt.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' })) + '</small></a>';
    }).join('') + '</div>';
  }
  function pastBanner() {
    if (!isPast()) return '';
    return '<p class="sc-past">📅 You are looking at the Lab picks from the <b>' + fmtDate(VIEW.day) + '</b> close. Cards show how far each stock has moved since then, up to the latest close. <a href="' + location.hash.replace(/@[\d-]+\/?/, '') + '">Back to the latest</a></p>';
  }
  function since(sym, from, dir) {
    if (!isPast() || !MP.screenerStats) return '';
    const row = MP.screenerStats.rows.find(function (x) { return x[0] === sym; });
    if (!row || !from) return '';
    const m = (row[3] / from - 1) * 100, good = m * dir > 0;
    return '<div class="small sc-since ' + (good ? 'up' : m ? 'dn' : '') + '">Since then: ' + pct(m, 1) + ' (now ₹' + PR.px(row[3]) + ')' + (dir < 0 ? ', ' + (good ? 'good' : 'bad') + ' for a short' : '') + '</div>';
  }

  /* ---------------- #lpicks ---------------- */
  function render(main, args) {
    VIEW.day = null;
    let explicit = false;
    if (args[0] && args[0].charAt(0) === '@') { VIEW.day = args[0].slice(1); args = args.slice(1); explicit = true; }
    main.innerHTML = '<article class="topic sc lp"><div id="sc"></div></article>';
    const el = MP.ui.$('#sc', main);
    PR.loading(el, 'Loading the Lab picks…');
    stats().catch(function () {});
    if (args[0] === 'chart' && args[1]) return chartView(el, decodeURIComponent(args[1]));
    if (!explicit) {
      Promise.all([picks().catch(function () { return null; }), liveFile('live-lab', 'picks').catch(function () { return null; })]).then(function () {
        if (liveNewer()) VIEW.day = 'live';
        route(el, args);
      });
      return;
    }
    route(el, args);
  }
  function route(el, args) {
    if (args[0] === 'x' && SECTIONS[args[1]]) {
      PR.loading(el, 'Loading the scanners…');
      Promise.all([viewScan(), viewRScan(), viewPicks().catch(function () { return null; }), dayList()]).then(function (r) { if (PR.here(el)) scanView(el, r[0], r[1], r[2], args[1]); }).catch(function (e) { PR.fail(el, e); });
      return;
    }
    Promise.all([viewPicks(), dayList(), stats().catch(function () { return null; })]).then(function (res) {
      const D = res[0];
      if (!PR.here(el)) return;
      if (args[0] === 's') return pickView(el, D, args[1], decodeURIComponent(args[2] || ''));
      const side = ['buy', 'sell', 'track'].indexOf(args[0]) >= 0 ? args[0] : 'buy';
      listView(el, D, side);
    }).catch(function (e) { PR.fail(el, e); });
  }
  function topBar(cur) {
    const tabs = [['checklist', '🧪 Research picks', link('')]].concat(Object.keys(SECTIONS).map(function (k) { return [k, SECTIONS[k].icon + ' ' + SECTIONS[k].name, link('x/' + k)]; }))
      .concat([['track', '📊 Track record', '#lpicks/track']]);
    return '<div class="crumb"><a href="lab.html">Lab</a> · <a href="lab.html#research">Research</a> · Lab screener</div>' +
      '<div class="sc-tabs sc-sections">' + tabs.map(function (t) { return '<a href="' + t[2] + '" class="' + (t[0] === cur ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</div>' +
      dayBar(cur) + '<div class="sc-find"><input id="scFind" list="scFindList" type="search" placeholder="Look up any stock: symbol or name" autocomplete="off" autocapitalize="characters" aria-label="Look up any stock"><datalist id="scFindList"></datalist></div>';
  }
  function header(D, side) {
    const built = /Z$/.test(D.built || '') ? new Date(D.built.replace('Z', ':00Z')).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    return topBar(side === 'track' ? 'track' : 'checklist') + '<h1>' + (VIEW.day === 'live' ? 'Live research picks <span class="pill sc-livepill">provisional</span>' : isPast() || liveNewer() ? (liveNewer() ? 'Final research picks of ' : 'Research picks of ') + fmtDate(D.asOf) : 'Today\'s research picks') + ' <span class="pill grey">Lab</span></h1>' +
      '<p class="muted pintro">The same ' + D.liquid.toLocaleString('en-IN') + ' liquid NSE stocks as Today\'s picks, but scored on the rules that held up in the <a href="lab.html#research">Research study</a>: strong stocks that are resting for buys, broken stocks after a relief rally for sells. Daily chart only. Each list shows up to ' + D.rules.top + ' stocks.</p>' +
      pastBanner() + liveBanner() + '<div class="fw-head"><div><b>Data as of ' + fmtDate(D.asOf) + (D.live ? ', ' + istTime(D.built) + ' (provisional)' : ' close') + '</b><span class="muted">' + (built ? ' · updated ' + built : '') + '</span></div></div>' + staleNote(D.asOf) +
      '<div class="pbar sc-bar">' + seg('side', [['buy', 'Buy side'], ['sell', 'Sell side'], ['track', 'Track record']], side) + '</div>';
  }
  function listView(el, D, side) {
    VIEW.D = D;
    const P = prefs(), tier = P.tier != null ? String(P.tier) : '2';
    let h = header(D, side);
    if (side === 'track') { el.innerHTML = h + trackView(D) + disclaimer(); wireTop(el, side); wireSearch(el); return; }
    h += '<div class="pbar">' + seg('tier', TIERS, tier) + '</div>';
    SIDE_KEYS[side].forEach(function (k) {
      const L = LISTS[k], rows = ((D.d || {})[k] || []).filter(function (r) { return r.tier <= +tier; });
      h += '<section class="sc-list"><h2>' + L.icon + ' ' + L.name + ' <span class="pill grey">' + L.min + '+ of ' + ptsOf(L.side).length + (L.zone ? ' + zone' : '') + '</span> <span class="muted small">(' + rows.length + ')</span></h2><p class="small muted">' + L.desc + '</p>';
      h += rows.length ? '<div class="sc-grid">' + rows.map(function (r) { return card(r, k); }).join('') + '</div>' : '<p class="empty">No stock met these rules' + (tier !== '2' ? ' among ' + TIERS.find(function (t) { return t[0] === tier; })[1] : '') + '. Not trading is a valid decision.</p>';
      h += '</section>';
    });
    h += '<details class="sc-how"><summary>How a stock gets picked</summary><p class="small"><b>Buy points</b> (of 6):</p><ol class="small">' + BUY_PTS.map(function (p) { return '<li><b>' + p[1] + '</b>: ' + p[2] + '</li>'; }).join('') + '</ol>' +
      '<p class="small"><b>Sell points</b> (of 5):</p><ol class="small">' + SELL_PTS.map(function (p) { return '<li><b>' + p[1] + '</b>: ' + p[2] + '</li>'; }).join('') + '</ol>' +
      '<p class="small">Bounce, breakout, rejection and breakdown lists also need the stock to be in the support/resistance zone, found exactly as Today\'s picks do. Ties are broken by the 3-month gain (buys) or the 20-day rally (sells), then by how much the stock trades. Stop 3 ATR from the close, target 4 ATR, and give it about 15 sessions: in the study, tight stops were the biggest loser. ' +
      '<a href="lab.html#research/checklist">See the test results</a>.</p></details>' + disclaimer();
    el.innerHTML = h;
    wireTop(el, side);
    wireSearch(el);
  }
  function card(r, k) {
    const L = LISTS[k];
    return '<a class="sc-card ' + (L.side > 0 ? 'bull' : 'bear') + '" href="' + link('s/' + k + '/' + encodeURIComponent(r.sym)) + '">' +
      '<div class="sc-top"><b>' + esc(r.sym) + '</b><span class="sc-score">' + r.score + '/' + r.max + '</span></div>' +
      '<div class="small muted sc-name">' + esc(r.name) + '</div>' + dots(r.pass, L.side, L.zone) + spark(r.sp, { level: r.level }) +
      '<div class="small">₹' + PR.px(r.entry) + ' · 3M ' + pct(r.r60, 0) + ' · ' + Math.abs(r.p52h).toFixed(0) + '% off high</div>' +
      '<div class="small muted">RSI ' + Math.round(r.rsi) + ' · stop ' + r.risk.toFixed(1) + '% away</div>' + since(r.sym, r.entry, L.side) + '</a>';
  }
  function wireTop(el, side) {
    MP.ui.$$('.seg[data-k] button', el).forEach(function (b) {
      b.onclick = function () {
        const k = b.parentNode.dataset.k, v = b.dataset.v;
        if (k === 'tier') { setPref('tier', +v); listView(el, VIEW.D || MP.labPicks, side); return; }
        location.hash = v === 'track' ? '#lpicks/track' : link(v);
      };
    });
  }
  function trackView(D) {
    const t = D.track || [], S = D.trackSum || {};
    let h = '<p class="small">Every pick is followed on the daily candles after its day for up to ' + D.rules.hold + ' sessions: did it reach the <b>target first</b> or the <b>stop first</b> (if one candle touches both, the stop counts)? Entry = the close on the pick day, stop ' + D.rules.stopAtr + ' ATR away, target ' + D.rules.tgtAtr + ' ATR. R = result in units of the risk. A stock that stays on a list counts once a week.</p>';
    if (!Object.keys(S).length) return h + '<p class="empty">No earlier picks yet.</p>';
    h += '<div class="sc-scroll"><table class="tbl sc-tbl"><thead><tr><th>List</th><th>Picks</th><th>Target first</th><th>Stop first</th><th>Out at 15 sessions</th><th>Still open</th><th>Average R (closed)</th></tr></thead><tbody>';
    Object.keys(LISTS).forEach(function (k) {
      const x = S[k]; if (!x) return;
      h += '<tr><td>' + (LISTS[k].side > 0 ? 'Buy · ' : 'Sell · ') + LISTS[k].name + '</td><td>' + x.n + '</td><td>' + x.tg + (x.closed ? ' <small>(' + Math.round(x.tg / x.closed * 100) + '%)</small>' : '') + '</td><td>' + x.st + '</td><td>' + x.tm + '</td><td>' + x.open + '</td><td class="' + cls(x.avgR) + '">' + (x.avgR == null ? '–' : (x.avgR > 0 ? '+' : '') + x.avgR.toFixed(2) + 'R') + '</td></tr>';
    });
    h += '</tbody></table></div><p class="small muted">Since ' + (D.trackSince ? fmtDate(D.trackSince) : '–') + '. Picks before 11 Dec 2026 were made afterwards by running the same rules on the old candles (nothing after each day was used). Charges are not included. A few months is a small sample: the <a href="lab.html#research/checklist">eight-year test</a> is the better guide.</p>';
    const recent = t.slice(0, 40);
    h += '<h2>Latest picks and what happened</h2><div class="sc-scroll"><table class="tbl sc-tbl"><thead><tr><th>Picked</th><th>Stock</th><th>List</th><th>Entry → stop / target</th><th>Result</th></tr></thead><tbody>' + recent.map(function (x) {
      const res = x.state === 'target' ? '<span class="up">Target ' + fmtDate(x.on) + '</span>' : x.state === 'stop' ? '<span class="dn">Stop ' + fmtDate(x.on) + '</span>' : x.state === 'time' ? D.rules.hold + ' sessions, closed' : 'Open, ' + x.n + ' session' + (x.n === 1 ? '' : 's');
      return '<tr><td>' + fmtDate(x.asOf) + '</td><td><a href="#lpicks/chart/' + encodeURIComponent(x.sym) + '">' + esc(x.sym) + '</a></td><td>' + (x.side > 0 ? 'Buy' : 'Sell') + ' · ' + LISTS[x.list].name + ' <small>' + x.score + '/' + ptsOf(x.side).length + '</small></td>' +
        '<td>' + PR.px(x.entry) + ' → ' + PR.px(x.stop) + ' / ' + PR.px(x.target) + '</td><td>' + res + ' <b class="' + cls(x.r) + '">' + (x.r > 0 ? '+' : '') + x.r.toFixed(2) + 'R</b></td></tr>';
    }).join('') + '</tbody></table></div>';
    return h;
  }

  /* One pick, point by point */
  function pickView(el, D, k, sym) {
    const L = LISTS[k], r = L && ((D.d || {})[k] || []).find(function (x) { return x.sym === sym; });
    if (!r) { el.innerHTML = '<div class="crumb"><a href="' + link('') + '">← Research picks</a></div><p class="err">' + esc(sym) + ' is not in this list any more (the lists change every evening).</p><p><a href="#lpicks/chart/' + encodeURIComponent(sym) + '">See its chart</a></p>'; return; }
    const long = L.side > 0, items = (L.zone ? [ZONE] : []).concat(ptsOf(L.side));
    let h = '<div class="crumb"><a href="' + link(long ? 'buy' : 'sell') + '">← ' + (VIEW.day && VIEW.day !== 'live' ? 'Research picks of ' + fmtDate(VIEW.day) : 'Today\'s research picks') + '</a></div>' + pastBanner() +
      '<h1>' + esc(r.sym) + ' <span class="muted">' + esc(r.name) + '</span></h1>' +
      '<p><span class="pill ' + (long ? 'green' : '') + '">' + (long ? 'Buy' : 'Sell') + ' · ' + L.name + '</span> <span class="pill grey">Daily chart · Lab rules</span> <b class="sc-big">' + r.score + '/' + r.max + '</b> ' + dots(r.pass, L.side, L.zone) + '</p>' + staleNote(D.asOf) +
      '<div class="sc-plan"><div><span>' + (long ? 'Entry (last close)' : 'Short entry (last close)') + '</span><b>₹' + PR.px(r.entry) + '</b></div><div><span>Stop loss (3 ATR)</span><b class="dn">₹' + PR.px(r.stop) + '</b><small>' + r.risk.toFixed(1) + '% risk</small></div>' +
      '<div><span>Target (4 ATR)</span><b class="up">₹' + PR.px(r.target) + '</b><small>' + pct((r.target / r.entry - 1) * 100, 1) + '</small></div><div><span>Time limit</span><b>15 sessions</b><small>exit at the close if neither is hit</small></div></div>' +
      '<div class="btnrow sc-actions"><a class="btn" href="' + tradeHref(r.sym, L.side, r.stop, r.target) + '">📝 Paper trade it</a><a class="btn ghost" href="' + replayHref(r.sym) + '">⏯️ Replay the run-up</a>' +
      '<a class="btn ghost" href="' + tvHref(r.sym) + '" target="_blank" rel="noopener">TradingView ↗</a></div>' +
      '<div id="scChart" class="sc-chart"></div>' +
      '<h2>The research checklist, point by point</h2><ul class="sc-check">' + items.map(function (p, i) {
        const ok = r.pass.indexOf(p[0]) >= 0;
        return '<li class="' + (ok ? 'ok' : 'no') + '"><span class="sc-mark">' + (ok ? '✓' : '✗') + '</span><div><b>' + p[1] + '</b> <span class="small muted">' + esc(p[2]) + '</span><div class="small">' + esc(r.why[i] || '') + '</div></div></li>';
      }).join('') + '</ul>' +
      '<p class="small muted">Why a wide stop: in the study, a 1 ATR stop was hit by normal noise about 6 times in 10 within 15 sessions, and 3 ATR stops did best. Size the trade so 3 ATR is an amount you are fine losing (<a href="index.html#risk-calc">risk calculator</a>).</p>' + disclaimer();
    el.innerHTML = h;
    drawChart(MP.ui.$('#scChart', el), r.sym, { level: r.level, stop: r.stop, target: r.target });
  }

  /* Chart with level, stop and target, plus volume, RSI and MACD panes */
  function drawChart(box, sym, o) {
    box.innerHTML = '<p class="muted loading">Loading the chart…</p>';
    candlesFor(sym).then(function (cs) {
      if (!PR.here(box)) return;
      const ser = cs, b = ser.length - 1, a = Math.max(0, b - 110);
      const cl = ser.map(function (c) { return c.c; });
      const rsi = MP.ind.rsi(cl, 14), m = MP.ind.macd(cl), s50 = MP.ind.sma(cl, 50), s200 = MP.ind.sma(cl, 200);
      const vavg = MP.ind.sma(ser.map(function (c) { return c.v; }), 20);
      const hl = [];
      if (o.level != null) hl.push({ price: o.level, text: 'Level', color: MP.COLORS.purple, dash: true });
      if (o.stop != null) hl.push({ price: o.stop, text: 'Stop', color: MP.COLORS.down, from: b - 8 });
      if (o.target != null) hl.push({ price: o.target, text: 'Target', color: MP.COLORS.up, from: b - 8 });
      const sp = PR.spec(ser, a, b, { hlines: hl, padR: 70, height: 260 });
      const sl = function (arr) { return arr.slice(a, b + 1); };
      sp.overlays = [{ values: sl(s50), color: '#2563eb' }, { values: sl(s200), color: '#64748b', dash: true }];
      sp.panes = [{ kind: 'volume', title: 'Volume (dashed: 20-day average)', avg: sl(vavg) }, { kind: 'rsi', title: 'RSI 14', values: sl(rsi) },
        { kind: 'macd', title: 'MACD 12 26 9', macd: sl(m.macd), signal: sl(m.signal), hist: sl(m.hist) }];
      box.innerHTML = '<div class="svgwrap">' + MP.ui.svg(sp) + '</div><p class="small muted">Daily candles to ' + fmtDate(ser[b].t) + ' · blue 50-day, grey dashed 200-day average' + (o.level != null ? ' · purple = the level' : '') + '</p>';
    }).catch(function (e) {
      if (!PR.here(box)) return;
      box.innerHTML = '<p class="small muted">' + esc(e.message) + ' Open it on <a href="' + tvHref(sym) + '" target="_blank" rel="noopener">TradingView</a> instead.</p>';
    });
  }
  /* Any stock: chart plus its research points */
  function chartView(el, sym) {
    Promise.all([stats().catch(function () { return null; }), picks().catch(function () { return null; }), rscan().catch(function () { return null; })]).then(function (res) {
      if (!PR.here(el)) return;
      const S = res[0], D = res[1], R = res[2];
      const row = S ? (function (r) { if (!r) return null; const o = {}; S.cols.forEach(function (c, i) { o[c] = r[i]; }); return o; })(S.rows.find(function (x) { return x[0] === sym; })) : null;
      const rs = R ? R.rows.find(function (x) { return x[0] === sym; }) : null;
      const inPicks = [];
      if (D) Object.keys(LISTS).forEach(function (k) { if (((D.d || {})[k] || []).some(function (r) { return r.sym === sym; })) inPicks.push(k); });
      let h = topBar('') + '<h1>' + esc(sym) + (row ? ' <span class="muted">' + esc(row.name) + '</span>' : '') + '</h1>';
      if (row) h += '<p class="small">₹' + PR.px(row.c) + ' <b class="' + cls(row.d1) + '">' + pct(row.d1) + '</b> today · 1W <span class="' + cls(row.w1) + '">' + pct(row.w1, 1) + '</span> · 1M <span class="' + cls(row.m1) + '">' + pct(row.m1, 1) + '</span> · 1Y <span class="' + cls(row.y1) + '">' + pct(row.y1, 1) + '</span> · RSI ' + (row.rsi == null ? '–' : Math.round(row.rsi)) + '</p>';
      if (inPicks.length) h += '<p class="okbox">In today\'s research picks: ' + inPicks.map(function (k) { return '<a href="#lpicks/s/' + k + '/' + encodeURIComponent(sym) + '">' + LISTS[k].name + '</a>'; }).join(', ') + '</p>';
      if (rs) h += '<div class="sc-facts"><div><span>Research buy points</span><b>' + rs[1] + ' / 6</b><small>' + BUY_PTS.filter(function (p, i) { return rs[2][i] === '1'; }).map(function (p) { return p[1]; }).join(', ') + '</small></div>' +
        '<div><span>Research sell points</span><b>' + rs[3] + ' / 5</b><small>' + SELL_PTS.filter(function (p, i) { return rs[4][i] === '1'; }).map(function (p) { return p[1]; }).join(', ') + '</small></div></div>';
      else if (row) h += '<p class="small muted">Too thinly traded for the screener (it needs over ₹5 crore a day).</p>';
      if (!row && S) h += '<p class="err">' + esc(sym) + ' is not in today\'s NSE list.</p>';
      h += '<div id="scChart" class="sc-chart"></div><div class="btnrow sc-actions"><a class="btn" href="' + tradeHref(sym, 1) + '">📝 Paper trade it</a><a class="btn ghost" href="' + replayHref(sym) + '">⏯️ Replay</a><a class="btn ghost" href="' + tvHref(sym) + '" target="_blank" rel="noopener">TradingView ↗</a></div>' + disclaimer();
      el.innerHTML = h;
      drawChart(MP.ui.$('#scChart', el), sym, {});
      wireSearch(el);
    });
  }
  function wireSearch(el) {
    const on = MP.ui.$('.sc-days a.on', el);
    if (on && on.parentNode.scrollWidth > on.parentNode.clientWidth) on.parentNode.scrollLeft = Math.max(0, on.offsetLeft - on.parentNode.offsetLeft - 40);
    const inp = MP.ui.$('#scFind', el); if (!inp) return;
    inp.addEventListener('focus', function () {
      stats().then(function (S) {
        const dl = MP.ui.$('#scFindList', el); if (!dl || dl.children.length) return;
        dl.innerHTML = S.rows.map(function (r) { return '<option value="' + esc(r[0]) + '">' + esc(r[1]) + '</option>'; }).join('');
      }).catch(function () {});
    }, { once: true });
    const go = function () {
      const v = inp.value.trim().toUpperCase(); if (!v) return;
      const S = MP.screenerStats;
      let sym = v;
      if (S && !S.rows.some(function (r) { return r[0] === v; })) { const hit = S.rows.find(function (r) { return r[1].toUpperCase().indexOf(v) >= 0; }); if (hit) sym = hit[0]; }
      location.hash = '#lpicks/chart/' + encodeURIComponent(sym);
    };
    inp.addEventListener('change', go);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
  }

  /* ---------------- scanner tabs: the main screener's lists, sorted by research points ---------------- */
  const SECTIONS = {
    highs: { name: 'Near highs', icon: '🏔️', intro: 'Stocks making or near new highs. The research liked strong stocks near their highs, but not on the spike day: the best ones here have a quiet week and normal volume.', lists: [
      { id: 'ath', name: 'New all-time high today', dir: 1, f: function (r) { return r.athNew; }, m: function (r) { return 'High ₹' + PR.px(r.hi52) + (r.athClose ? ', closed above the old record' : ', closed back under the old record'); } },
      { id: 'athNear', name: 'Within 5% of the all-time high', dir: 1, f: function (r) { return r.pAth != null && !r.athNew && r.pAth >= -5; }, m: function (r) { return Math.abs(r.pAth).toFixed(1) + '% below the record ₹' + PR.px(r.ath); } },
      { id: 'hi52', name: 'New 52-week high today', dir: 1, f: function (r) { return r.new52 && !r.athNew; }, m: function (r) { return r.pAth != null ? Math.abs(r.pAth).toFixed(0) + '% below the all-time high' : ''; } },
      { id: 'hi52Near', name: 'Within 3% of the 52-week high', dir: 1, f: function (r) { return !r.new52 && r.pHi52 >= -3; }, m: function (r) { return Math.abs(r.pHi52).toFixed(1) + '% below ₹' + PR.px(r.hi52); } }
    ] },
    lows: { name: 'Near lows', icon: '🕳️', intro: 'Stocks making or near new lows. The research found sell trades worked best in broken stocks right after a sharp bounce, not at the low itself.', lists: [
      { id: 'lo52', name: 'New 52-week low today', dir: -1, f: function (r) { return r.new52lo; }, m: function (r) { return r.pAth != null ? Math.abs(r.pAth).toFixed(0) + '% below the all-time high' : ''; } },
      { id: 'lo52Near', name: 'Within 3% of the 52-week low', dir: -1, f: function (r) { return !r.new52lo && r.pLo52 <= 3; }, m: function (r) { return r.pLo52.toFixed(1) + '% above ₹' + PR.px(r.lo52); } },
      { id: 'oversold', name: 'Oversold (RSI under 30)', dir: -1, f: function (r) { return r.rsi < 30; }, m: function (r) { return 'RSI ' + Math.round(r.rsi); } }
    ] },
    momentum: { name: 'Breakouts & momentum', icon: '🚀', intro: 'Range breakouts, squeezes and crosses. In the study, buying the breakout day itself often gave back over the next weeks; these are sorted so strong stocks with a calm setup come first.', lists: [
      { id: 'brkUp', name: '20-day breakout on high volume', dir: 1, f: function (r) { return r.brk20 === 1 && r.volx >= 1.5; }, m: function (r) { return 'Closed above the 20-day high · volume ' + r.volx.toFixed(1) + '×'; } },
      { id: 'coil', name: 'Coiling near highs (squeeze, not broken yet)', dir: 1, f: function (r) { return r.sqz === 2 && r.pHi52 >= -10; }, m: function (r) { return '15-day range ' + r.base.toFixed(1) + '% · ' + Math.abs(r.pHi52).toFixed(1) + '% below the 52-week high'; } },
      { id: 'rs', name: 'Beating the Nifty (3 months) in a weekly uptrend', dir: 1, f: function (r) { return r.rs3 >= 10 && r.wTr === 1; }, m: function (r) { return '3 months ' + pct(r.r3, 1) + ', ' + r.rs3.toFixed(0) + ' points better than the Nifty'; } },
      { id: 'brkDn', name: '20-day breakdown on high volume', dir: -1, f: function (r) { return r.brk20 === -1 && r.volx >= 1.5; }, m: function (r) { return 'Closed below the 20-day low · volume ' + r.volx.toFixed(1) + '×'; } },
      { id: 'death', name: 'Death cross (50-day below 200-day, last 10 days)', dir: -1, f: function (r) { return r.cross === -1; }, m: function (r) { return 'RSI ' + Math.round(r.rsi); } }
    ] },
    weekly: { name: 'Weekly (higher timeframe)', icon: '🗓️', intro: 'Weekly chart signals from the main screener, sorted by the daily research points.', lists: [
      { id: 'wPull', name: 'Weekly uptrend, daily pullback (RSI under 45)', dir: 1, f: function (r) { return r.wTr === 1 && r.rsi < 45; }, m: function (r) { return 'Daily RSI ' + Math.round(r.rsi) + ' · weekly RSI ' + Math.round(r.wRsi); } },
      { id: 'wBrk', name: 'Weekly close above the 26-week high', dir: 1, f: function (r) { return r.wBrk === 1; }, m: function (r) { return 'Weekly RSI ' + Math.round(r.wRsi); } },
      { id: 'wBounce', name: 'Weekly downtrend, daily bounce (RSI over 55)', dir: -1, f: function (r) { return r.wTr === -1 && r.rsi > 55; }, m: function (r) { return 'Daily RSI ' + Math.round(r.rsi) + ' · weekly RSI ' + Math.round(r.wRsi); } },
      { id: 'wBrkDn', name: 'Weekly close below the 26-week low', dir: -1, f: function (r) { return r.wBrk === -1; }, m: function (r) { return 'Weekly RSI ' + Math.round(r.wRsi); } }
    ] }
  };
  function rpts(R, sym, dir) { const x = R[sym]; return x ? (dir > 0 ? x[1] : x[3]) : -1; }
  function scanCard(r, L, R, D) {
    const n = rpts(R, r.sym, L.dir), max = L.dir > 0 ? 6 : 5;
    const inP = D && Object.keys(LISTS).some(function (k) { return ((D.d || {})[k] || []).some(function (x) { return x.sym === r.sym; }); });
    return '<a class="sc-card ' + (L.dir > 0 ? 'bull' : 'bear') + '" href="#lpicks/chart/' + encodeURIComponent(r.sym) + '">' +
      '<div class="sc-top"><b>' + esc(r.sym) + '</b><span class="' + cls(r.d1) + ' small">' + pct(r.d1) + '</span></div>' +
      '<div class="small muted sc-name">' + esc(r.name) + ' · ₹' + PR.px(r.c) + '</div>' +
      '<div class="sc-pri" title="Research ' + (L.dir > 0 ? 'buy' : 'sell') + ' points"><i style="width:' + Math.max(0, n) / max * 100 + '%"></i><span>Research ' + (n < 0 ? '–' : n) + '/' + max + '</span></div>' +
      '<div class="small">' + esc(L.m(r)) + '</div>' + (inP ? '<div class="small sc-also">🧪 Also a research pick</div>' : '') + since(r.sym, r.c, L.dir) + '</a>';
  }
  function scanView(el, S, R, D, sec) {
    const P = prefs(), tier = P.tier != null ? String(P.tier) : '2', X = SECTIONS[sec], open = {};
    function draw() {
      const rows = S.rows.filter(function (r) { return r.tier <= +tier; });
      let h = topBar(sec) + '<h1>' + X.icon + ' ' + X.name + ' <span class="pill grey">Lab</span></h1><p class="muted pintro">' + X.intro + '</p>' + pastBanner() + liveBanner() +
        '<div class="fw-head"><div><b>Data as of ' + fmtDate(S.asOf) + (S.live ? ' (provisional)' : ' close') + '</b></div></div>' + staleNote(S.asOf) +
        '<div class="pbar">' + seg('tier', TIERS, tier) + '</div>' +
        '<nav class="sc-jump">' + X.lists.map(function (L) { return '<a href="#" data-jump="' + L.id + '">' + esc(L.name) + ' <b>' + rows.filter(L.f).length + '</b></a>'; }).join('') + '</nav>';
      X.lists.forEach(function (L) {
        const xs = rows.filter(L.f).sort(function (a, b) { return rpts(R, b.sym, L.dir) - rpts(R, a.sym, L.dir) || (L.dir > 0 ? b.up - a.up : b.dn - a.dn); });
        const n = open[L.id] ? xs.length : 8;
        h += '<section class="sc-list" id="sl-' + L.id + '"><h2>' + (L.dir > 0 ? '▲ ' : '▼ ') + esc(L.name) + ' <span class="muted small">(' + xs.length + ')</span></h2>';
        h += xs.length ? '<div class="sc-grid">' + xs.slice(0, n).map(function (r) { return scanCard(r, L, R, D); }).join('') + '</div>' + (xs.length > n ? '<button class="btn ghost" data-more="' + L.id + '">Show all ' + xs.length + '</button>' : '') : '<p class="empty">None today.</p>';
        h += '</section>';
      });
      h += '<p class="small muted">Sorted by research points (buy points of 6 for ▲ lists, sell points of 5 for ▼ lists), then by the main screener\'s priority. The lists themselves are the same as in Today\'s picks.</p>' + disclaimer();
      el.innerHTML = h;
      MP.ui.$$('.seg[data-k=tier] button', el).forEach(function (b) { b.onclick = function () { setPref('tier', +b.dataset.v); scanView(el, S, R, D, sec); }; });
      MP.ui.$$('[data-more]', el).forEach(function (b) { b.onclick = function () { open[b.dataset.more] = 1; const y = window.scrollY; draw(); window.scrollTo(0, y); }; });
      MP.ui.$$('[data-jump]', el).forEach(function (a) { a.onclick = function (e) { e.preventDefault(); const t = MP.ui.$('#sl-' + a.dataset.jump, el); if (t) t.scrollIntoView({ behavior: 'smooth' }); }; });
      wireSearch(el);
    }
    draw();
  }

  MP.page({ id: 'lpicks', title: 'Lab screener', render: render });
})();
