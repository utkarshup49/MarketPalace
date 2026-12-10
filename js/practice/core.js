/* Practice modes on REAL NSE charts: shared pieces.
   - MP.market: loads the bundled price files (data/market/<tf>/<SYMBOL>.js)
   - MP.practice: the mode registry, the hub, scoring and small chart helpers
   Each mode is its own page (MP.page), route #<mode id>; the Practice page lists them. Every candle shown comes from the data files;
   nothing here makes up prices. Saved data goes through MP.store only. */
window.MP = window.MP || {};
(function () {
  /* ---------------- market data ---------------- */
  const files = {}, waiting = {};
  function dayStr(d) { const x = new Date(d * 86400000); return x.toISOString().slice(0, 10); }
  function minStr(m) { const x = new Date((m + 330) * 60000); return x.toISOString().slice(0, 16).replace('T', ' '); } /* IST */
  MP.market = {
    /* Called by each data file. Decodes the columnar arrays into candle objects. */
    add: function (sym, tf, d) {
      const cs = []; let t = 0;
      for (let i = 0; i < d.t.length; i++) {
        t += d.t[i];
        cs.push({ t: tf === '1d' ? dayStr(t) : minStr(t), o: d.o[i], h: d.h[i], l: d.l[i], c: d.c[i], v: d.v[i] });
      }
      const key = sym + '/' + tf;
      files[key] = { sym: sym, tf: tf, cs: cs, events: d.events || [], info: (MP.marketIndex.symbols || {})[sym] || {} };
      if (waiting[key]) { waiting[key].forEach(function (w) { w[0](files[key]); }); delete waiting[key]; }
    },
    get: function (sym, tf) { return files[sym + '/' + tf]; },
    /* Promise of {sym, tf, cs, events, info}. Uses a script tag so it also works from file://. */
    /* Candles fetched at run time (e.g. a screener pick outside the bundled Nifty 50). */
    put: function (sym, tf, cs, info) {
      const key = sym + '/' + tf;
      files[key] = { sym: sym, tf: tf, cs: cs, events: [], info: info || ((MP.marketIndex || {}).symbols || {})[sym] || { name: sym, tv: 'NSE:' + sym }, live: true };
      return files[key];
    },
    load: function (sym, tf) {
      const key = sym + '/' + tf;
      if (files[key]) return Promise.resolve(files[key]);
      /* Not bundled: daily candles from Yahoo through the site's price proxy (js/practice/live.js). */
      if (!(((MP.marketIndex || {}).symbols || {})[sym] || {})[tf] && tf === '1d' && MP.live) {
        return MP.live.daily(sym).then(function (cs) { return MP.market.put(sym, tf, cs); });
      }
      return new Promise(function (ok, fail) {
        if (!waiting[key]) {
          waiting[key] = [];
          const s = document.createElement('script');
          s.src = 'data/market/' + tf + '/' + encodeURIComponent(sym) + '.js';
          s.onerror = function () { (waiting[key] || []).forEach(function (w) { w[1](new Error('Could not load ' + key)); }); delete waiting[key]; s.remove(); };
          document.head.appendChild(s);
        }
        waiting[key].push([ok, fail]);
      });
    },
    symbols: function (tf) {
      const all = (MP.marketIndex || {}).symbols || {};
      return Object.keys(all).filter(function (s) { return all[s][tf || '1d']; });
    },
    /* How many events in this symbol/timeframe match fn(pattern, kind). */
    count: function (sym, tf, fn) {
      const e = ((((MP.marketIndex || {}).symbols || {})[sym] || {})[tf] || {}).events || {};
      let n = 0;
      for (const k in e) { const p = k.split(':'); if (fn(p[0], p[1])) n += e[k]; }
      return n;
    }
  };

  /* ---------------- helpers ---------------- */
  const CANDLE_IDS = ['marubozu', 'spinning-top', 'doji', 'hammer', 'hanging-man', 'inverted-hammer', 'shooting-star',
    'engulfing', 'piercing', 'dark-cloud', 'harami', 'morning-star', 'evening-star', 'inside-bar',
    'tweezer', 'three-soldiers', 'three-inside', 'three-outside', 'kicker', 'three-methods'];
  const CHART_IDS = ['support-resistance', 'flag-pole', 'head-shoulders', 'inverse-head-shoulders', 'double-top', 'double-bottom', 'triangles', 'wedges',
    'triple-top', 'triple-bottom', 'cup-handle', 'rectangle'];
  /* Candle patterns that come in a bullish and a bearish version (one topic, two names). */
  const TWO_WAY = ['engulfing', 'harami', 'marubozu', 'inside-bar', 'kicker', 'tweezer', 'three-soldiers', 'three-inside', 'three-outside', 'three-methods'];
  function twoWay(p) { return TWO_WAY.indexOf(p) >= 0; }
  function topicName(id) { const t = (MP.topics || []).find(function (x) { return x.id === id; }); return t ? t.name : id; }
  /* Event name with direction: "Bullish engulfing". */
  function evName(ev) {
    const t = (MP.topics || []).find(function (x) { return x.id === ev.p; });
    if (t && t.dirNames && ev.d) return t.dirNames[ev.d > 0 ? 0 : 1];
    const n = topicName(ev.p);
    if (/^Bullish and bearish /.test(n)) return (ev.d > 0 ? 'Bullish ' : 'Bearish ') + n.replace(/^Bullish and bearish /, '');
    if (ev.p === 'marubozu' || ev.p === 'inside-bar') return (ev.d > 0 ? 'Bullish ' : ev.d < 0 ? 'Bearish ' : '') + n.charAt(0).toLowerCase() + n.slice(1);
    return n;
  }
  function rand(n, r) { return Math.floor((r || Math.random)() * n); }
  function pickW(items, weights, r) {
    let tot = 0; weights.forEach(function (w) { tot += w; });
    let x = (r || Math.random)() * tot;
    for (let i = 0; i < items.length; i++) { x -= weights[i]; if (x < 0) return items[i]; }
    return items[items.length - 1];
  }
  /* Average true range over n candles ending at i. */
  function atr(cs, i, n) {
    n = n || 14; let s = 0, k = 0;
    for (let j = Math.max(1, i - n + 1); j <= i; j++) { s += Math.max(cs[j].h - cs[j].l, Math.abs(cs[j].h - cs[j - 1].c), Math.abs(cs[j].l - cs[j - 1].c)); k++; }
    return k ? s / k : cs[i].h - cs[i].l;
  }
  /* What happened in the n candles after index e. Up/down = closed more than 1 ATR(14) away. */
  function outcome(cs, e, n, ev) {
    n = n || 10;
    const end = Math.min(cs.length - 1, e + n), a = atr(cs, e), base = cs[e].c, last = cs[end].c;
    const move = last - base, pct = move / base * 100;
    let stopAt = null;
    if (ev && ev.sl != null && ev.d) {
      for (let j = e + 1; j <= end; j++) if (ev.d > 0 ? cs[j].l < ev.sl : cs[j].h > ev.sl) { stopAt = j; break; }
    }
    return { n: end - e, pct: pct, atr: a, atrPct: a / base * 100, dir: move > a ? 'up' : move < -a ? 'down' : 'side', stopAt: stopAt, end: end };
  }
  /* Slice candles [a, b] into a chart spec; annotations with absolute indexes are shifted. */
  function spec(cs, a, b, o) {
    o = o || {};
    const sh = function (i) { return i == null ? undefined : i - a; };
    /* Narrow screens: a narrower drawing so text and candles stay readable when scaled down. */
    const narrow = window.innerWidth < 620;
    const s = { candles: cs.slice(a, b + 1), padR: o.padR != null ? o.padR : narrow ? 52 : 64, axis: true, height: (o.height || 250) * (narrow ? 0.8 : 1), width: narrow ? 420 : 640 };
    if (o.highlight) s.highlight = o.highlight.map(function (h) { return Array.isArray(h) ? [h[0] - a, h[1] - a] : h - a; });
    if (o.lines) s.lines = o.lines.map(function (l) { return { a: [l.a[0] - a, l.a[1]], b: [l.b[0] - a, l.b[1]], text: l.text, color: l.color, dash: l.dash }; });
    if (o.hlines) s.hlines = o.hlines.map(function (h) { return { price: h.price, text: h.text, color: h.color, from: sh(h.from), to: h.to != null ? Math.min(h.to, b) - a : undefined, dash: h.dash }; });
    if (o.zones) s.zones = o.zones.map(function (z) { return { lo: z.lo, hi: z.hi, text: z.text, color: z.color, from: sh(z.from), to: z.to != null ? Math.min(z.to, b) - a : undefined }; });
    if (o.labels) s.labels = o.labels.filter(function (l) { return l.i >= a && l.i <= b; }).map(function (l) { return { i: l.i - a, text: l.text, pos: l.pos, color: l.color }; });
    if (o.dim != null) s.dim = [o.dim - a, b - a];
    if (o.volume) s.panes = [{ kind: 'volume', title: 'Volume', avg: o.volAvg ? sma(cs.map(function (c) { return c.v; }), 10).slice(a, b + 1) : undefined }];
    return s;
  }
  function closes(cs) { return cs.map(function (c) { return c.c; }); }
  function sma(xs, n) { return MP.ind.sma(xs, n); }
  /* Swing highs/lows: highest high / lowest low of k candles each side, up to index `upto` (no look-ahead past it). */
  function pivots(cs, a, upto, k) {
    k = k || 5; const out = [];
    for (let i = Math.max(a, k); i <= upto - k; i++) {
      let H = true, L = true;
      for (let j = i - k; j <= i + k; j++) { if (cs[j].h > cs[i].h) H = false; if (cs[j].l < cs[i].l) L = false; }
      if (H) out.push({ i: i, type: 'H', p: cs[i].h });
      if (L) out.push({ i: i, type: 'L', p: cs[i].l });
    }
    return out;
  }
  /* Click/tap on a chart -> {i, price} using the data-geo the renderer writes. */
  function pointer(svgEl, ev) {
    const g = JSON.parse(svgEl.getAttribute('data-geo'));
    const pt = svgEl.createSVGPoint();
    const src = ev.touches ? ev.touches[0] : ev.changedTouches ? ev.changedTouches[0] : ev;
    pt.x = src.clientX; pt.y = src.clientY;
    const p = pt.matrixTransform(svgEl.getScreenCTM().inverse());
    return { i: Math.round((p.x - g.padL) / g.slot - 0.5), price: g.hi - (p.y - g.padT) / g.H1 * (g.hi - g.lo), x: p.x, y: p.y, geo: g };
  }
  function money(x) { return (x < 0 ? '-₹' : '₹') + Math.abs(Math.round(x)).toLocaleString('en-IN'); }
  function px(x) { return x >= 1000 ? x.toLocaleString('en-IN', { maximumFractionDigits: 1 }) : x.toFixed(2); }
  function seeded(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return MP.rng(Math.abs(h) || 7); }

  /* ---------------- scores ---------------- */
  /* Store doc 'practice': { <mode>: { played, right, total, best, last } } */
  function stats(mode) { return (MP.store.get('practice', {}) || {})[mode] || { played: 0, right: 0, total: 0 }; }
  function answer(mode, o) {
    if (o.ok) MP.progress.addXp(o.xp || 3);
    MP.store.update('practice', {}, function (d) {
      d = d || {}; const s = d[mode] || { played: 0, right: 0, total: 0 };
      s.total++; if (o.ok) s.right++; s.last = MP.progress.today(); d[mode] = s; return d;
    });
    if (MP.track && o.topic) {
      try { MP.track.answer({ topic: o.topic, ok: !!o.ok, source: mode, key: o.key, card: o.card }); } catch (e) { console.error(e); }
    }
  }
  function finish(mode, score, total) {
    let best = false;
    MP.store.update('practice', {}, function (d) {
      d = d || {}; const s = d[mode] || { played: 0, right: 0, total: 0 };
      s.played++; if (s.best == null || score > s.best) { s.best = score; best = true; } d[mode] = s; return d;
    });
    return best;
  }

  /* ---------------- registry, hub, routing ---------------- */
  const modes = [];
  const SECTIONS = [
    ['trade', 'Trade it'], ['read', 'Read the chart'], ['drill', 'Drills'], ['study', 'Study']
  ];
  MP.practice = {
    modes: modes,
    CANDLE_IDS: CANDLE_IDS, CHART_IDS: CHART_IDS, twoWay: twoWay,
    register: function (m) {
      modes.push(m);
      MP.page({ id: m.id, title: m.name, render: function (main, args) { MP.practice.render(main, m, args); } });
    },
    topicName: topicName, evName: evName, rand: rand, pickW: pickW, atr: atr, outcome: outcome, spec: spec, closes: closes, sma: sma,
    pivots: pivots, pointer: pointer, money: money, px: px, seeded: seeded, stats: stats, answer: answer, finish: finish,
    /* Choose a random real event: filter(ev, file) decides; weights come from the index so no file is loaded in vain. */
    pickEvent: function (o) {
      const tf = o.tf || '1d', r = o.rng || Math.random;
      const syms = MP.market.symbols(tf).filter(function (s) { return !o.symbols || o.symbols.indexOf(s) >= 0; });
      const w = syms.map(function (s) { return MP.market.count(s, tf, o.indexFilter || function () { return true; }); });
      const live = syms.filter(function (_, i) { return w[i] > 0; });
      if (!live.length) return Promise.reject(new Error('No matching charts in the data.'));
      const sym = pickW(live, w.filter(function (x) { return x > 0; }), r);
      const tries = o._tries || 0;
      return MP.market.load(sym, tf).then(function (f) {
        const list = f.events.filter(function (ev) { return (!o.filter || o.filter(ev, f)) && ev.s >= (o.before || 40) && ev.e + (o.after || 12) < f.cs.length; });
        if (!list.length) {
          if (tries < 6) return MP.practice.pickEvent(Object.assign({}, o, { _tries: tries + 1 }));
          throw new Error('No matching charts found. Try another setting.');
        }
        return { file: f, ev: list[rand(list.length, r)] };
      });
    },
    /* A row of answer buttons. onPick(k) is called once. */
    choices: function (el, options, correct, onPick) {
      el.innerHTML = '<div class="answers' + (options.length > 3 ? ' grid' : '') + '">' + options.map(function (o, k) { return '<button class="ans" data-k="' + k + '">' + o + '</button>'; }).join('') + '</div>';
      MP.ui.$$('.ans', el).forEach(function (b) {
        b.onclick = function () {
          const k = +b.dataset.k;
          MP.ui.$$('.ans', el).forEach(function (x) { x.disabled = true; if (+x.dataset.k === correct) x.classList.add('right'); });
          if (k !== correct) b.classList.add('wrong');
          onPick(k, k === correct);
        };
      });
    },
    hubHtml: function () {
      let h = '<p class="lead">Practise on <b>real NSE charts</b>: Nifty, Bank Nifty and ' + Math.max(0, MP.market.symbols('1d').length - 2) +
        ' Nifty 50 stocks, daily and hourly. The stock and date stay hidden until you answer.</p>';
      const daily = modes.find(function (m) { return m.id === 'daily'; });
      if (daily && daily.banner) h += daily.banner();
      SECTIONS.forEach(function (sec) {
        const ms = modes.filter(function (m) { return m.section === sec[0]; });
        if (!ms.length) return;
        h += '<h2>' + sec[1] + '</h2><div class="pmodes">' + ms.map(function (m) {
          const s = stats(m.id);
          const line = s.total ? Math.round(s.right / s.total * 100) + '% right · ' + s.total + ' answered' : s.played ? s.played + ' played' : 'Not tried yet';
          return '<a class="pmode" href="#' + m.id + '"><span class="pi">' + m.icon + '</span><b>' + m.name + '</b><span>' + m.desc + '</span><em>' + (m.statLine ? m.statLine(s) : line) + '</em></a>';
        }).join('') + '</div>';
      });
      return h;
    },
    render: function (main, m, args) {
      main.innerHTML = '<article class="topic practice"><div class="crumb"><a href="#practice">Practice</a></div><h1>' + m.icon + ' ' + m.name + '</h1>' +
        (m.intro ? '<p class="muted pintro">' + m.intro + '</p>' : '') + '<div id="pm"></div></article>';
      const el = MP.ui.$('#pm');
      if (!window.MP.marketIndex) { el.innerHTML = '<p class="err">The price data index (data/market/index.js) did not load.</p>'; return; }
      try { m.render(el, args || []); } catch (e) { console.error(e); el.innerHTML = '<p class="err">Something went wrong: ' + MP.ui.esc(e.message) + '</p>'; }
    },
    /* Is the user still on this page? (async loads finish after they may have left) */
    here: function (el) { return document.body.contains(el); },
    /* Shown after an answer: where the chart came from. */
    reveal: function (f, a, b) {
      const tv = 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(f.info.tv || ('NSE:' + f.sym));
      return '<p class="src">Chart: <b>' + MP.ui.esc(f.info.name || f.sym) + '</b> · ' + (f.tf === '1d' ? 'daily' : 'hourly') + ' · ' + f.cs[a].t + ' to ' + f.cs[b].t +
        ' · <a href="' + tv + '" target="_blank" rel="noopener">Open on TradingView</a></p>';
    },
    loading: function (el, msg) { el.innerHTML = '<p class="muted loading">' + (msg || 'Loading a real chart…') + '</p>'; },
    fail: function (el, e) { console.error(e); el.innerHTML = '<p class="err">' + MP.ui.esc(e.message || String(e)) + '</p><button class="btn" onclick="location.reload()">Reload</button>'; }
  };
})();
