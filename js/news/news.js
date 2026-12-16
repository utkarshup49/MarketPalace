/* News section (news.html). Stories tagged with the NSE stocks they affect, and how stocks moved after
   similar news before. Data (rule-based, no AI), built by GitHub Actions:
     news-data branch  latest.json, days/<date>.json, universe.json   scripts/news/build_news.py (news-live.yml)
     news-hist branch  hist/index.json, hist/themes.json, hist/kinds/<kind>.json   scripts/news/build_history.py
   Routes:
     #f/<n500|other|all>[/@<day>]   the feed (Nifty 500, other liquid stocks, or both), latest or one archived day
     #n/<id>                         one story: summary, sources, tags, today's move, history panel
     #s/<SYM>                        one stock: its stories and its past events
     #themes                         the theme map: which news hits which stocks, and how it went before
     #how                            how it works and its limits */
window.MP = window.MP || {};
(function () {
  const Q = new URLSearchParams(location.search);
  const RAW = 'https://raw.githubusercontent.com/utkarshup49/MarketPalace/';
  const LIVE = Q.get('live') || RAW + 'news-data/';
  const HIST = Q.get('hist') || RAW + 'news-hist/hist/';
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 3500); }
  MP.ui = MP.ui || { toast: toast, esc: esc };

  /* ---------- data ---------- */
  const cache = {};
  function getJSON(url, fresh) {
    const key = url;
    if (cache[key] && !fresh) return cache[key];
    const u = url + (fresh ? (url.indexOf('?') < 0 ? '?' : '&') + 't=' + Math.floor(Date.now() / 60000) : '');
    cache[key] = fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status === 404 ? 'not built yet' : 'HTTP ' + r.status); return r.json(); })
      .catch(function (e) { delete cache[key]; throw e; });
    return cache[key];
  }
  const D = { uni: null, latest: null, days: {}, idx: null, hist: null, themes: null, kinds: {} };
  function loadBase() {
    return Promise.all([getJSON(LIVE + 'universe.json'), getJSON(LIVE + 'latest.json', true)]).then(function (r) {
      D.uni = r[0]; D.latest = r[1];
      D.groupOf = {};
      Object.keys(D.uni.stocks).forEach(function (s) { D.groupOf[s] = D.uni.stocks[s][3] || []; });
      D.kindName = {}; D.kindDir = {};
      D.uni.kinds.forEach(function (k) { D.kindName[k.id] = k.name; D.kindDir[k.id] = k.dir; });
      D.theme = {}; D.uni.themes.forEach(function (t) { D.theme[t.id] = t; });
      return D;
    });
  }
  function loadDay(day) {
    if (D.days[day]) return Promise.resolve(D.days[day]);
    return getJSON(LIVE + 'days/' + day + '.json', true).then(function (d) { D.days[day] = d; return d; });
  }
  function loadIndex() { return getJSON(LIVE + 'days/index.json', true).then(function (d) { D.idx = d; return d; }).catch(function () { return { days: [] }; }); }
  function loadHist() { return getJSON(HIST + 'index.json').then(function (d) { D.hist = d; return d; }); }
  function loadThemes() { return getJSON(HIST + 'themes.json').then(function (d) { D.themes = d.events; return d.events; }); }
  function loadKind(k) {
    if (D.kinds[k]) return Promise.resolve(D.kinds[k]);
    return getJSON(HIST + 'kinds/' + k + '.json').then(function (d) {
      const c = {}; d.cols.forEach(function (n, i) { c[n] = i; });
      D.kinds[k] = d.rows.map(function (r) { const o = {}; Object.keys(c).forEach(function (n) { o[n] = r[c[n]]; }); o.kind = k; return o; });
      return D.kinds[k];
    }).catch(function () { D.kinds[k] = []; return []; });
  }

  /* ---------- helpers ---------- */
  const stock = function (s) { return (D.uni && D.uni.stocks[s]) || null; };
  const tierOf = function (s) { const x = stock(s); return x ? x[1] : 3; };
  const TIER = ['Nifty 50', 'Nifty 500', 'Other liquid'];
  function storyTier(s) {
    const syms = s.syms.length ? s.syms : s.aff.map(function (a) { return a[0]; });
    return syms.reduce(function (m, x) { return Math.min(m, tierOf(x)); }, 3);
  }
  const IST = 330 * 60000;
  function istDate(sec) { return new Date(sec * 1000 + IST).toISOString().slice(0, 10); }
  function istTime(sec) { return new Date(sec * 1000 + IST).toISOString().slice(11, 16); }
  function ago(sec) {
    const m = Math.round((Date.now() / 1000 - sec) / 60);
    if (m < 60) return m + ' min ago'; if (m < 60 * 24) return Math.round(m / 60) + ' h ago'; return Math.round(m / 1440) + ' d ago';
  }
  function when(sec) {
    const d = istDate(sec), today = istDate(Date.now() / 1000);
    return (d === today ? 'Today' : fmtDay(d)) + ' ' + istTime(sec) + ' IST';
  }
  function fmtDay(d) { const x = new Date(d + 'T00:00:00Z'); return x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: x.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : 'numeric', timeZone: 'UTC' }); }
  /* Before the 9:15 open: published after the previous session's 15:30 close (weekends counted) and before 9:15. */
  function preOpen(sec) {
    const t = new Date(sec * 1000 + IST), hm = t.getUTCHours() * 60 + t.getUTCMinutes(), dow = t.getUTCDay();
    return dow === 0 || dow === 6 || hm < 9 * 60 + 15 || hm >= 15 * 60 + 30;
  }
  function sessionFor(sec) { /* the IST trading day a story first hits (weekday only, holidays not known) */
    let t = new Date(sec * 1000 + IST);
    const hm = t.getUTCHours() * 60 + t.getUTCMinutes();
    if (hm >= 15 * 60 + 30) t = new Date(t.getTime() + 86400000);
    while (t.getUTCDay() === 0 || t.getUTCDay() === 6) t = new Date(t.getTime() + 86400000);
    return t.toISOString().slice(0, 10);
  }
  const ARROW = { '1': '↑', '-1': '↓', '0': '↕' };
  const dirCls = function (d) { return d > 0 ? 'up' : d < 0 ? 'dn' : ''; };
  function pct(v, sign) { if (v == null) return '–'; const x = v / 10; return (x > 0 && sign !== false ? '+' : '') + x.toFixed(1) + '%'; }
  function pctCls(v) { return v == null ? '' : v > 0 ? 'up' : v < 0 ? 'dn' : ''; }
  function median(a) { if (!a.length) return null; const s = a.slice().sort(function (x, y) { return x - y; }); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function chip(sym, d, faint) {
    const x = stock(sym);
    return '<a class="nchip ' + (faint ? 'faint ' : '') + dirCls(d) + '" href="#s/' + encodeURIComponent(sym) + '" title="' + esc(x ? x[0] + ' · ' + TIER[x[1]] : sym) + '">' + esc(sym) + (d != null && d !== 0 ? ' ' + ARROW[d] : '') + '</a>';
  }
  const MOVING_KINDS = { other: 0, tips: 0, listing: 0, deal: 0, capacity: 0, board: 0 };
  function moving(s) { return s.themes.length > 0 || (!(s.kind in MOVING_KINDS) && s.w >= 4) || s.nsrc >= 4; }

  /* ---------- nav ---------- */
  function nav(active) {
    const link = function (h, txt, extra) { return '<a href="#' + h + '"' + (active === h ? ' class="active"' : '') + '>' + txt + (extra || '') + '</a>'; };
    const days = (D.idx && D.idx.days) || [];
    return '<div class="nav-group"><div class="nav-title">Feed</div>' + link('f/n500', 'Nifty 500') + link('f/other', 'Other liquid stocks') + link('f/all', 'All stocks') + '</div>' +
      '<div class="nav-group"><div class="nav-title">Explore</div>' + link('themes', 'Theme map and history') + link('how', 'How it works, limits') + '</div>' +
      (days.length ? '<div class="nav-group"><div class="nav-title">Past days</div>' + days.slice(0, 30).map(function (d) { return link('f/all/@' + d, fmtDay(d)); }).join('') + '</div>' : '');
  }

  /* ---------- feed ---------- */
  const F = MP.store ? MP.store.get('newsFilters', null) || {} : {};
  const st = { show: F.show || 'moving', q: '', sort: F.sort || 'new', pre: false };
  function saveF() { if (MP.store) MP.store.set('newsFilters', { show: st.show, sort: st.sort }); }
  function feed(main, tab, day) {
    const src = day ? loadDay(day) : Promise.resolve(D.latest);
    src.then(function (data) {
      const all = data.stories || [];
      const built = D.latest && D.latest.built;
      const tabs = [['n500', 'Nifty 500'], ['other', 'Other liquid'], ['all', 'All']];
      const inTab = function (s) { const t = storyTier(s); return tab === 'all' || (tab === 'n500' ? t <= 1 : t === 2); };
      const counts = {}; tabs.forEach(function (t) { counts[t[0]] = all.filter(function (s) { const x = storyTier(s); return t[0] === 'all' || (t[0] === 'n500' ? x <= 1 : x === 2); }).length; });
      let h = '<div class="tp news"><h1>' + (day ? 'News on ' + esc(fmtDay(day)) : 'Stock news') + '</h1>' +
        '<p class="sub">Each story is tagged with the NSE stocks it affects. Open one for a summary, the source articles and how stocks moved after similar news before. ' +
        (built ? 'Updated ' + esc(when(Date.parse(built) / 1000)) + ' (' + ago(Date.parse(built) / 1000) + ').' : '') + ' <a href="#how">Limits</a>.</p>' +
        '<div class="lseg ntabs">' + tabs.map(function (t) { return '<a href="#f/' + t[0] + (day ? '/@' + day : '') + '"' + (t[0] === tab ? ' class="on"' : '') + '>' + t[1] + ' <small>' + counts[t[0]] + '</small></a>'; }).join('') + '</div>' +
        '<div class="nfilters"><input id="nq" type="search" placeholder="Stock or word (e.g. MAHABANK, waiver)" value="' + esc(st.q) + '" aria-label="Search">' +
        '<select id="nshow" aria-label="Show">' + [['moving', 'Market-moving only'], ['all', 'Everything'], ['nse', 'NSE filings only'], ['themes', 'Policy / sector themes'], ['tips', 'Broker tips and lists']].map(function (o) { return '<option value="' + o[0] + '"' + (st.show === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
        '<select id="nsort" aria-label="Sort"><option value="new"' + (st.sort === 'new' ? ' selected' : '') + '>Newest first</option><option value="imp"' + (st.sort === 'imp' ? ' selected' : '') + '>Biggest first</option></select>' +
        '<label class="npre"><input type="checkbox" id="npre"' + (st.pre ? ' checked' : '') + '> Before 9:15 only</label></div><div id="nlist"></div></div>';
      main.innerHTML = h;
      const draw = function () {
        const q = st.q.trim().toLowerCase();
        let rows = all.filter(inTab).filter(function (s) {
          if (st.show === 'moving' && (!moving(s) || s.kind === 'tips')) return false;
          if (st.show === 'nse' && !s.nse) return false;
          if (st.show === 'themes' && !s.themes.length) return false;
          if (st.show === 'tips' && s.kind !== 'tips') return false;
          if (st.pre && !preOpen(s.t)) return false;
          if (q) {
            const hay = (s.h + ' ' + s.syms.join(' ') + ' ' + s.syms.map(function (x) { return (stock(x) || [''])[0]; }).join(' ') + ' ' + s.aff.map(function (a) { return a[0]; }).join(' ')).toLowerCase();
            if (hay.indexOf(q) < 0) return false;
          }
          return true;
        });
        rows.sort(st.sort === 'imp' ? function (a, b) { return b.w - a.w || b.u - a.u; } : function (a, b) { return b.t - a.t; });
        const total = rows.length;
        rows = rows.slice(0, 300);
        $('#nlist').innerHTML = rows.length ? '<p class="small muted">' + total + ' stories' + (total > 300 ? ', newest 300 shown' : '') + '.</p>' + rows.map(card).join('') :
          '<div class="empty">Nothing matches. ' + (st.show !== 'all' ? 'Try “Everything”.' : '') + '</div>';
      };
      draw();
      $('#nq').addEventListener('input', function (e) { st.q = e.target.value; draw(); });
      $('#nshow').addEventListener('change', function (e) { st.show = e.target.value; saveF(); draw(); });
      $('#nsort').addEventListener('change', function (e) { st.sort = e.target.value; saveF(); draw(); });
      $('#npre').addEventListener('change', function (e) { st.pre = e.target.checked; draw(); });
    }, function (e) { main.innerHTML = '<div class="tp news"><h1>Stock news</h1><div class="alert bad">Could not load the news (' + esc(e.message) + '). The news job may not have run yet.</div></div>'; });
  }
  function card(s) {
    const k = D.kindName[s.kind] || s.kind;
    const syms = s.syms.slice(0, 4).map(function (x) { return chip(x, s.dir); }).join('');
    const aff = s.aff.slice(0, 4).map(function (a) { return chip(a[0], a[1], true); }).join('');
    const more = s.aff.length > 4 ? '<span class="nmore">+' + (s.aff.length - 4) + ' more</span>' : '';
    return '<div class="ncard ' + dirCls(s.dir) + '" data-href="#n/' + s.id + '"><div class="nmeta"><span>' + esc(when(s.t)) + '</span>' +
      (preOpen(s.t) ? '<span class="nbadge pre">Before 9:15</span>' : '') +
      (s.kind !== 'other' ? '<span class="nbadge k ' + dirCls(s.dir) + '">' + esc(k) + '</span>' : '') +
      s.themes.map(function (t) { return '<span class="nbadge th">' + esc((D.theme[t] || {}).name || t) + '</span>'; }).join('') +
      (s.nse ? '<span class="nbadge nse">NSE filing</span>' : '') + '</div>' +
      '<a class="nh" href="#n/' + s.id + '">' + esc(s.h) + '</a>' +
      '<div class="nchips">' + syms + aff + more + '<span class="nsrc">' + (s.nsrc > 1 ? s.nsrc + ' sources' : esc((s.links[0] || {}).s || '')) + '</span></div></div>';
  }

  /* ---------- one story ---------- */
  function findStory(id) {
    const hit = (D.latest.stories || []).find(function (s) { return s.id === id; });
    if (hit) return Promise.resolve(hit);
    return loadIndex().then(function (ix) {
      const days = ix.days || [];
      let i = 0;
      const next = function () {
        if (i >= days.length) return null;
        return loadDay(days[i++]).then(function (d) { return (d.stories || []).find(function (s) { return s.id === id; }) || next(); });
      };
      return next();
    });
  }
  function story(main, id) {
    main.innerHTML = '<div class="tp news"><p class="muted">Loading…</p></div>';
    findStory(id).then(function (s) {
      if (!s) { main.innerHTML = '<div class="tp news"><p><a href="#f/n500">← News</a></p><div class="alert bad">This story is older than 30 days or the link is wrong.</div></div>'; return; }
      const focus = s.syms[0] || (s.aff[0] || [])[0];
      const exp = s.dir ? (s.dir > 0 ? 'usually up' : 'usually down') : 'either way';
      let h = '<div class="tp news"><p class="crumb"><a href="#f/' + (storyTier(s) === 2 ? 'other' : 'n500') + '">← News</a></p>' +
        '<div class="nmeta">' + esc(when(s.t)) + (preOpen(s.t) ? '<span class="nbadge pre">Before 9:15: first hits the ' + esc(fmtDay(sessionFor(s.t))) + ' open</span>' : '<span class="nbadge">During market hours</span>') + '</div>' +
        '<h1 class="nh1">' + esc(s.h) + '</h1>';
      /* stocks */
      h += '<div class="nstocks">' + s.syms.map(function (x) { return stockLine(x, s.dir, 'Named in the news'); }).join('') + '</div>';
      /* summary */
      h += '<h2>Summary</h2>' + (s.sum ? '<p class="nsum">' + esc(s.sum) + '</p>' : '<p class="muted">The sources give no summary, only the headline' + (s.links.length > 1 ? 's below' : '') + '.</p>') +
        '<p class="small muted">Summary text is the publisher\'s own snippet or the NSE filing summary, not written by this site.</p>';
      h += '<h2>Read it at the source</h2><ul class="nlinks">' + s.links.map(function (l) {
        const u = l.u.indexOf('c:') === 0 ? 'https://nsearchives.nseindia.com/corporate/' + l.u.slice(2) : l.u;
        return '<li><a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(l.h || s.h) + '</a> <small class="muted">' + esc(l.s) + ' · ' + esc(when(l.t)) + '</small></li>';
      }).join('') + '</ul>' + (s.n > s.links.length ? '<p class="small muted">' + s.n + ' articles from ' + s.nsrc + ' sources were grouped into this story.</p>' : '');
      /* tags */
      h += '<h2>What kind of news</h2><p><span class="nbadge k ' + dirCls(s.dir) + '">' + esc(D.kindName[s.kind] || s.kind) + '</span> ' +
        (s.kind !== 'other' && s.kind !== 'tips' ? 'For this kind of news the stock is ' + exp + ' by the site\'s rule of thumb. The history below shows how it really went.' : 'No specific kind of company news was recognised in the headline.') + '</p>';
      s.themes.forEach(function (t) {
        const th = D.theme[t] || { name: t, hits: [] };
        h += '<div class="ntheme"><b>Theme: ' + esc(th.name) + '</b>' + (th.note ? '<p class="small">' + esc(th.note) + '</p>' : '') +
          '<p class="small">Stocks this theme usually hits (rule, not a forecast):</p><div class="nchips">' + s.aff.map(function (a) { return chip(a[0], a[1]); }).join('') + '</div></div>';
      });
      h += '<h2>How stocks moved after similar news</h2><div id="nhist"><p class="muted">Loading past events…</p></div>';
      if (focus) h += '<h2>Practice it</h2><p class="sc-actions"><a class="btn" href="index.html#replay/sym/' + encodeURIComponent(focus) + '">Replay ' + esc(focus) + '\'s chart</a> <a class="btn ghost" href="index.html#picks/chart/' + encodeURIComponent(focus) + '">Chart and facts</a> <a class="btn ghost" href="trade.html">Paper trade</a></p>';
      h += '<p class="small muted">News tags are made by keyword rules and can be wrong. Practice and research only, not advice.</p></div>';
      main.innerHTML = h;
      liveMoves(s);
      history($('#nhist'), s, focus);
    });
  }
  function stockLine(sym, d, why) {
    const x = stock(sym) || [sym, 3, -1, []];
    return '<div class="nstock" data-sym="' + esc(sym) + '"><a href="#s/' + encodeURIComponent(sym) + '"><b>' + esc(sym) + '</b></a> <span>' + esc(x[0]) + '</span> <small class="muted">' + esc(TIER[x[1]] || '') + '</small>' +
      '<span class="nmove" data-sym="' + esc(sym) + '">' + (MP.live && MP.live.has() ? '…' : '') + '</span></div>';
  }
  function liveMoves(s) {
    if (!(MP.live && MP.live.has())) return;
    const day = sessionFor(s.t);
    s.syms.forEach(function (sym) {
      const el = document.querySelector('.nmove[data-sym="' + CSS.escape(sym) + '"]');
      const from = new Date(Date.parse(day) - 20 * 86400000).toISOString().slice(0, 10);
      MP.live.daily(sym, from).then(function (cs) {
        const i = cs.findIndex(function (c) { return c.t >= day; });
        if (i < 1) { el.textContent = 'not traded since the news yet'; return; }
        const base = cs[i - 1].c, last = cs[cs.length - 1];
        const gap = (cs[i].o / base - 1) * 1000, d1 = (cs[i].c / base - 1) * 1000, now = (last.c / base - 1) * 1000;
        el.innerHTML = 'Open <b class="' + pctCls(gap) + '">' + pct(gap) + '</b> · day 1 <b class="' + pctCls(d1) + '">' + pct(d1) + '</b>' + (cs.length - 1 > i ? ' · since <b class="' + pctCls(now) + '">' + pct(now) + '</b>' : '') + ' <small class="muted">vs close before the news</small>';
      }).catch(function () { el.textContent = ''; });
    });
  }

  /* ---------- history panel ---------- */
  function stats(vals) {
    const v = vals.filter(function (x) { return x != null; });
    if (!v.length) return null;
    return { n: v.length, up: v.filter(function (x) { return x > 0; }).length, med: median(v), min: Math.min.apply(null, v), max: Math.max.apply(null, v) };
  }
  function statLine(label, rows, key, nkey) {
    const s = stats(rows.map(function (r) { return r[key]; }));
    if (!s) return '';
    const rel = nkey ? stats(rows.map(function (r) { return r[key] != null && r[nkey] != null ? r[key] - r[nkey] : null; })) : null;
    return '<tr><th>' + label + '</th><td class="num">' + s.n + '</td><td class="num">' + Math.round(100 * s.up / s.n) + '%</td><td class="' + pctCls(s.med) + '">' + pct(s.med) + '</td>' +
      '<td class="dn">' + pct(s.min) + '</td><td class="up">' + pct(s.max) + '</td>' + (nkey ? '<td class="' + pctCls(rel && rel.med) + '">' + pct(rel && rel.med) + '</td>' : '') + '</tr>';
  }
  function statTable(rows, title) {
    if (!rows.length) return '';
    const few = rows.length < 5 ? '<div class="alert warn small">Only ' + rows.length + ' past case' + (rows.length > 1 ? 's' : '') + ': too few to trust.</div>' : '';
    return '<h3>' + title + '</h3>' + few + '<div class="tblw"><table class="ltbl nstat"><tr><th></th><th>Cases</th><th>Went up</th><th>Median</th><th>Worst</th><th>Best</th><th title="Median of the stock\'s change minus the Nifty\'s">vs Nifty</th></tr>' +
      statLine('Gap at open', rows, 'gap') + statLine('Day 1 close', rows, 'd1', 'n1') + statLine('Day 3 close', rows, 'd3', 'n3') + statLine('Day 5 close', rows, 'd5', 'n5') + '</table></div>';
  }
  function eventRows(rows, showSym, max) {
    rows = rows.slice().sort(function (a, b) { return a.day < b.day ? 1 : -1; });
    return '<div class="tblw"><table class="ltbl nev"><tr><th>Day</th>' + (showSym ? '<th>Stock</th>' : '') + '<th>News</th><th>Gap</th><th>Day 1</th><th>Day 3</th><th>Day 5</th><th title="Change over the 5 sessions before: a big run-up means the news may have leaked">5 days before</th></tr>' +
      rows.slice(0, max).map(function (r) {
        const u = !r.link ? '' : r.link.indexOf('c:') === 0 ? 'https://nsearchives.nseindia.com/corporate/' + r.link.slice(2) : r.link.indexOf('i:') === 0 ? 'https://nsearchives.nseindia.in/corporate/' + r.link.slice(2) : r.link;
        return '<tr><td>' + esc(fmtDay(r.day)) + (r.mode === 'intraday' ? ' <small title="News came during market hours: day 1 includes the hours before it">·mkt</small>' : r.mode === 'date' ? ' <small title="Source gives only the date">·date</small>' : '') + '</td>' +
          (showSym ? '<td><a href="#s/' + encodeURIComponent(r.sym) + '">' + esc(r.sym) + '</a></td>' : '') +
          '<td class="ntext">' + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(r.text || 'filing') + '</a>' : esc(r.text)) + '</td>' +
          ['gap', 'd1', 'd3', 'd5', 'pre'].map(function (k) { return '<td class="' + pctCls(r[k]) + '">' + pct(r[k]) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</table></div>' + (rows.length > max ? '<p class="small muted">Newest ' + max + ' of ' + rows.length + ' shown.</p>' : '');
  }
  function peersOf(sym) {
    const g = D.groupOf[sym] || [], x = stock(sym), ind = x ? x[2] : -1, out = {};
    Object.keys(D.uni.stocks).forEach(function (s) {
      if (s === sym) return;
      const y = D.uni.stocks[s];
      if ((y[3] || []).some(function (k) { return g.indexOf(k) >= 0; }) || (ind >= 0 && y[2] === ind)) out[s] = 1;
    });
    return out;
  }
  function history(el, s, focus) {
    const parts = [];
    /* kinds the filings history does not split (results beat/miss) fall back to the wider kind */
    const ALT = { results_good: 'results', results_bad: 'results', guidance_up: 'results', guidance_cut: 'results', rating: 'rating_up' };
    const kindP = s.kind && s.kind !== 'other' && s.kind !== 'tips' ? loadHist().then(function () {
      return loadKind(s.kind).then(function (r) { return r.length || !ALT[s.kind] ? r : loadKind(ALT[s.kind]); });
    }) : Promise.resolve([]);
    const themeP = s.themes.length ? loadThemes() : Promise.resolve([]);
    Promise.all([kindP, themeP]).then(function (r) {
      const krows = r[0].filter(function (x) { return x.day < sessionFor(s.t); }), tev = r[1];
      let h = '';
      /* themes */
      s.themes.forEach(function (t) {
        const th = D.theme[t] || { name: t };
        const ev = tev.filter(function (e) { return e.th === t && e.day < sessionFor(s.t); });
        h += '<h3>Past “' + esc(th.name) + '” news (' + ev.length + ' events since ' + esc((D.hist && D.hist.from) || '2021') + ')</h3>';
        if (!ev.length) { h += '<p class="muted">No past events found for this theme yet.</p>'; return; }
        const focusT = s.syms.concat(s.aff.map(function (a) { return a[0]; })).filter(function (x, i, a) { return a.indexOf(x) === i && ev.some(function (e) { return e.mv[x]; }); }).slice(0, 4);
        focusT.forEach(function (sym) {
          const rows = ev.filter(function (e) { return e.mv[sym]; }).map(function (e) { const m = e.mv[sym]; return { gap: m[0], d1: m[1], d3: m[2], d5: m[3], pre: m[4], n1: e.nifty[0], n3: e.nifty[1], n5: e.nifty[2] }; });
          h += statTable(rows, esc(sym) + ' after these events');
        });
        const groupRows = [];
        ev.forEach(function (e) { Object.keys(e.mv).forEach(function (x) { const m = e.mv[x]; groupRows.push({ gap: m[0], d1: m[1], d3: m[2], d5: m[3], n1: e.nifty[0], n3: e.nifty[1], n5: e.nifty[2] }); }); });
        h += statTable(groupRows, 'All stocks this theme hits, every event');
        h += '<div class="tblw"><table class="ltbl nev"><tr><th>Day</th><th>Headline</th>' + focusT.map(function (x) { return '<th>' + esc(x) + ' day 1</th><th>day 5</th>'; }).join('') + '<th>Nifty day 1</th></tr>' +
          ev.slice().reverse().slice(0, 40).map(function (e) {
            return '<tr><td>' + esc(fmtDay(e.day)) + (e.mode === 'date' ? ' <small>·date</small>' : e.mode === 'intraday' ? ' <small>·mkt</small>' : '') + '</td><td class="ntext"><a href="' + esc(e.u) + '" target="_blank" rel="noopener">' + esc(e.h) + '</a>' + (e.src ? ' <small class="muted">' + esc(e.src) + '</small>' : '') + (e.n > 1 ? ' <small class="muted">+' + (e.n - 1) + ' more</small>' : '') + '</td>' +
              focusT.map(function (x) { const m = e.mv[x]; return m ? '<td class="' + pctCls(m[1]) + '">' + pct(m[1]) + '</td><td class="' + pctCls(m[3]) + '">' + pct(m[3]) + '</td>' : '<td>–</td><td>–</td>'; }).join('') +
              '<td class="' + pctCls(e.nifty[0]) + '">' + pct(e.nifty[0]) + '</td></tr>';
          }).join('') + '</table></div><p class="small muted">Past events are found by keyword search, so some are only loosely related: read the headline before trusting a row.</p>';
      });
      /* kind */
      if (s.kind && s.kind !== 'other' && s.kind !== 'tips') {
        const kn = D.kindName[s.kind] || s.kind;
        if (!krows.length) h += '<h3>Past “' + esc(kn) + '” news</h3><p class="muted">No past events of this kind in the history yet.</p>';
        else {
          const own = focus ? krows.filter(function (r) { return r.sym === focus; }) : [];
          const peers = focus ? peersOf(focus) : {};
          const prow = krows.filter(function (r) { return peers[r.sym]; });
          if (focus) {
            h += statTable(own, esc(focus) + ': past “' + esc(kn) + '” news') + (own.length ? eventRows(own, false, 15) : '<h3>' + esc(focus) + '</h3><p class="muted">No past “' + esc(kn) + '” news for ' + esc(focus) + ' since ' + esc((D.hist && D.hist.from) || '2021') + '.</p>');
            h += statTable(prow, 'Similar companies (' + Object.keys(peers).length + ' peers by sector)') + (prow.length ? eventRows(prow, true, 12) : '');
          }
          const pre = krows.filter(function (r) { return r.mode === 'pre' || r.mode === 'post'; });
          h += statTable(krows, 'Every liquid stock: “' + esc(kn) + '”') +
            (pre.length >= 5 ? statTable(pre, 'Only news that came out before the open (the 9:15 trade)') : '');
        }
      }
      if (!h) h = '<p class="muted">This story has no recognised kind or theme, so there is nothing to compare it with.</p>';
      h += '<p class="small muted">Changes are from the close before the news: gap = the open, day 1 = that day\'s close, day 3 and day 5 = closes two and four sessions later. ' +
        '“vs Nifty” takes out the market\'s own move. Prices adjusted for splits and dividends. History built ' + esc((D.hist && D.hist.built) || '?') + '.</p>';
      el.innerHTML = h;
    }).catch(function (e) { el.innerHTML = '<div class="alert warn">The history is not built yet (' + esc(e.message) + '). It is made by a weekly job.</div>'; });
  }

  /* ---------- one stock ---------- */
  function stockPage(main, sym) {
    const x = stock(sym);
    const mine = (D.latest.stories || []).filter(function (s) { return s.syms.indexOf(sym) >= 0 || s.aff.some(function (a) { return a[0] === sym; }); });
    let h = '<div class="tp news"><p class="crumb"><a href="#f/' + (tierOf(sym) === 2 ? 'other' : 'n500') + '">← News</a></p><h1>' + esc(sym) + ' <small class="muted">' + esc(x ? x[0] : '') + '</small></h1>' +
      '<p class="sub">' + esc(x ? TIER[x[1]] : 'Not in the liquid list') + ((D.groupOf[sym] || []).length ? ' · ' + D.groupOf[sym].map(function (g) { return esc(D.uni.groups[g] || g); }).join(', ') : '') + '</p>' +
      '<p class="sc-actions"><a class="btn ghost" href="index.html#picks/chart/' + encodeURIComponent(sym) + '">Chart and facts</a> <a class="btn ghost" href="index.html#replay/sym/' + encodeURIComponent(sym) + '">Replay</a></p>' +
      '<h2>News in the last 4 days</h2>' + (mine.length ? mine.map(card).join('') : '<p class="muted">No stories tagged with ' + esc(sym) + ' in the last 4 days.</p>') +
      '<h2>Past events for ' + esc(sym) + '</h2><div id="nsh"><button class="btn" id="nshb">Load ' + esc(sym) + '\'s past events</button> <small class="muted">(downloads the history files, a few MB)</small></div></div>';
    main.innerHTML = h;
    $('#nshb').onclick = function () {
      $('#nsh').innerHTML = '<p class="muted">Loading…</p>';
      loadHist().then(function (ix) {
        return Promise.all(Object.keys(ix.kinds).map(loadKind));
      }).then(function (lists) {
        const rows = [].concat.apply([], lists).filter(function (r) { return r.sym === sym; });
        const byK = {};
        rows.forEach(function (r) { (byK[r.kind] = byK[r.kind] || []).push(r); });
        $('#nsh').innerHTML = rows.length ? Object.keys(byK).sort(function (a, b) { return byK[b].length - byK[a].length; }).map(function (k) {
          return statTable(byK[k], esc(D.kindName[k] || k)) + eventRows(byK[k], false, 10);
        }).join('') : '<p class="muted">No past events for ' + esc(sym) + '.</p>';
      }).catch(function (e) { $('#nsh').innerHTML = '<div class="alert warn">History not built yet (' + esc(e.message) + ').</div>'; });
    };
  }

  /* ---------- theme map ---------- */
  function themesPage(main) {
    let h = '<div class="tp news"><h1>Theme map</h1><p class="sub">Policy, macro and sector news often names no company (a state farm loan waiver, a crude oil spike). These rules link such news to the stocks it usually hits. ↑ usually up, ↓ usually down, ↕ either way. The numbers show what really happened after past cases.</p><div id="nthemes"><p class="muted">Loading history…</p></div></div>';
    main.innerHTML = h;
    const draw = function (ev) {
      $('#nthemes').innerHTML = D.uni.themes.map(function (t) {
        const e = (ev || []).filter(function (x) { return x.th === t.id; });
        const rows = []; e.forEach(function (x) { Object.keys(x.mv).forEach(function (s) { const m = x.mv[s]; rows.push({ d1: m[1], n1: x.nifty[0] }); }); });
        const s1 = stats(rows.map(function (r) { return r.d1; }));
        return '<div class="ntheme"><b>' + esc(t.name) + '</b> <small class="muted">' + e.length + ' past events</small>' + (t.note ? '<p class="small">' + esc(t.note) + '</p>' : '') +
          '<p class="small">' + (t.hits.length ? t.hits.map(function (g) { return '<span class="nbadge ' + dirCls(g[1]) + '">' + esc(D.uni.groups[g[0]] || g[0]) + ' ' + ARROW[g[1]] + '</span>'; }).join(' ') : 'Only the company named in the news.') + '</p>' +
          (s1 ? '<p class="small">Day 1 across those stocks: went up in ' + Math.round(100 * s1.up / s1.n) + '% of ' + s1.n + ' cases, median <b class="' + pctCls(s1.med) + '">' + pct(s1.med) + '</b>.</p>' : '') + '</div>';
      }).join('') + '<h2>Stock groups</h2>' + Object.keys(D.uni.groups).map(function (g) {
        const syms = Object.keys(D.uni.stocks).filter(function (s) { return (D.groupOf[s] || []).indexOf(g) >= 0; });
        return '<p><b>' + esc(D.uni.groups[g]) + '</b>: ' + syms.map(function (s) { return chip(s); }).join('') + '</p>';
      }).join('');
    };
    loadHist().then(loadThemes).then(draw, function () { draw([]); });
  }

  /* ---------- how ---------- */
  function how(main) {
    main.innerHTML = '<div class="tp news"><h1>How the news section works</h1>' +
      '<h2>Where the news comes from</h2><ul><li><b>NSE filings</b>: every company announcement (orders, results, penalties, resignations, ratings). Routine filings are dropped. The summary is NSE\'s own.</li>' +
      '<li><b>Google News</b>: searches for each of about 1,000 liquid stocks (twice a day), for each policy theme, and for stocks making big moves (every run).</li>' +
      '<li><b>Publisher feeds</b>: Economic Times, Business Standard, Livemint and BusinessLine market and company news.</li></ul>' +
      '<h2>When it updates</h2><p>A GitHub job runs at about 06:30, 08:00 and 08:50 IST before the open, every 30 minutes in market hours, and a few times in the evening. GitHub often starts these jobs late, so the feed can be 30 to 90 minutes behind. Overnight news (the 9:15 trade) is the most reliable part. This will not beat TV or paid terminals for breaking news in market hours.</p>' +
      '<h2>How stories are tagged</h2><p>Keyword rules, no AI: company names and aliases find the stocks, phrases find the kind of news (order win, US FDA warning, block deal, weak results…), and the <a href="#themes">theme map</a> links policy news to whole groups of stocks. Rules make mistakes: a word can be read the wrong way, and broker names or listicles get tagged. Always read the headline.</p>' +
      '<h2>How the history is measured</h2><p>Past events come from NSE filings since 2021, Google News searches by half-year for each theme, and this feed\'s own stories as they age. For each one: the session it first hit (news before 09:15 counts that day, after 15:30 the next day), the gap at the open, the closes on day 1, 3 and 5 against the close before, the same for the Nifty, and the 5-day run-up before (a big run-up hints the news leaked).</p>' +
      '<ul><li>Fewer than 5 past cases: shown with a warning.</li><li>Option prices are not in this data: a 10% stock fall is not shown as the 500% a put made.</li><li>Old Google articles often have only a date, so their day 1 can be a day early or late (marked “date”).</li><li>Hindsight makes news trades look obvious. The point of the history is to see how often the same kind of news did not move the stock.</li></ul>' +
      '<p class="small muted">Practice and research only, not advice.</p></div>';
  }

  /* ---------- router ---------- */
  function render() {
    const h = location.hash.slice(1), parts = h.split('/'), main = $('#main');
    if (!D.uni) {
      main.innerHTML = '<div class="tp news"><p class="muted">Loading news…</p></div>';
      Promise.all([loadBase(), loadIndex()]).then(render, function (e) {
        $('#nav').innerHTML = '';
        main.innerHTML = '<div class="tp news"><h1>Stock news</h1><div class="alert bad">Could not load the news (' + esc(e.message) + '). The news job may not have run yet, or you are offline.</div></div>';
      });
      return;
    }
    if (parts[0] === 'n' && parts[1]) { $('#nav').innerHTML = nav(''); story(main, parts[1]); }
    else if (parts[0] === 's' && parts[1]) { $('#nav').innerHTML = nav(''); stockPage(main, decodeURIComponent(parts[1])); }
    else if (h === 'themes') { $('#nav').innerHTML = nav('themes'); themesPage(main); }
    else if (h === 'how') { $('#nav').innerHTML = nav('how'); how(main); }
    else {
      const tab = ['n500', 'other', 'all'].indexOf(parts[1]) >= 0 ? parts[1] : 'n500';
      const day = parts[2] && parts[2][0] === '@' ? parts[2].slice(1) : null;
      $('#nav').innerHTML = nav(day ? 'f/all/@' + day : 'f/' + tab);
      feed(main, tab, day);
    }
  }
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); document.body.classList.remove('nav-open'); });
  document.addEventListener('click', function (e) { /* a whole card opens its story; links inside keep their own target */
    const c = e.target.closest && e.target.closest('.ncard');
    if (c && !e.target.closest('a')) location.hash = c.getAttribute('data-href');
  });
  document.addEventListener('DOMContentLoaded', function () {
    $('#menu').addEventListener('click', function () { document.body.classList.toggle('nav-open'); });
    render();
  });
})();
