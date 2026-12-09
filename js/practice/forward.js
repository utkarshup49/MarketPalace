/* Forward test (#forward): call TODAY's real charts, get graded later.
   Every weekday evening a GitHub Action (scripts/build_forward.py) adds the day's
   Nifty 50 candles and the patterns the lesson rules find on them, with no look-ahead.
   You log a call (up / sideways / down, plus an optional entry, stop and target);
   after N sessions the site grades it from the new candles. Nobody, not even the
   site, knows the answer when you make the call.

   Routes: #forward (signals), #forward/calls, #forward/stats, #forward/sym/<SYM>[/<pattern>/<end date>],
           #forward/call/<id>
   Saved doc 'forward' (MP.store, merged per call by js/sync.js):
     { calls: [{ id, sym, asOf, made, dir:'up'|'side'|'down', n, entryMode:'open'|'price', entry, stop, target,
                 close, atr, late, sig:{p,d,q,e}|null, why, del, res:{...} }] }
   Grading rules (shown on the page):
   - Direction: close N sessions after the call's day vs that day's close. Up/down = moved more than
     1 ATR(14) (the same rule as "What happens next?"); otherwise sideways.
   - Plan: "next open" fills at the next session's open; "my price" fills on the first session whose
     range touches it. Stop and target are then checked candle by candle; if one candle touches both,
     the stop counts (as in Replay). Still open after N sessions: closed at that close. Result in R. */
(function () {
  const PR = MP.practice;
  const U = function () { return MP.ui; };
  const HORIZONS = [5, 10, 20];
  const DIRS = { up: 'Up', side: 'Sideways', down: 'Down' };
  const NEUTRAL = ['doji', 'spinning-top'];
  const LATE_DAYS = 3; /* calendar days after the data date; more = you may know what happened since */

  /* ---------------- data ---------------- */
  const files = {}, waiting = {};
  function dayStr(d) { return new Date(d * 86400000).toISOString().slice(0, 10); }
  MP.forwardData = {
    add: function (sym, d) {
      const cs = []; let t = 0;
      for (let i = 0; i < d.t.length; i++) { t += d.t[i]; cs.push({ t: dayStr(t), o: d.o[i], h: d.h[i], l: d.l[i], c: d.c[i], v: d.v[i] }); }
      files[sym] = cs;
      (waiting[sym] || []).forEach(function (w) { w[0](cs); }); delete waiting[sym];
    },
    load: function (sym) {
      if (files[sym]) return Promise.resolve(files[sym]);
      return new Promise(function (ok, fail) {
        if (!waiting[sym]) {
          waiting[sym] = [];
          script('data/forward/' + encodeURIComponent(sym) + '.js?v=' + stampKey(), function (e) {
            (waiting[sym] || []).forEach(function (w) { w[1](e); }); delete waiting[sym];
          });
        }
        waiting[sym].push([ok, fail]);
      });
    }
  };
  /* Cache-buster that changes every 6 hours, so a phone does not keep yesterday's file. */
  function stampKey() { return Math.floor(Date.now() / 21600000); }
  function script(src, onFail, onOk) {
    const s = document.createElement('script');
    s.src = src;
    s.onerror = function () { s.remove(); onFail(new Error('Could not load ' + src.split('?')[0])); };
    if (onOk) s.onload = onOk;
    document.head.appendChild(s);
  }
  let todayP = null;
  function loadToday() {
    if (MP.forwardToday) return Promise.resolve(MP.forwardToday);
    if (!todayP) {
      todayP = new Promise(function (ok, fail) {
        script('data/forward/today.js?v=' + stampKey(), function (e) { todayP = null; fail(new Error('Today\'s data has not been built yet (data/forward/today.js). ' + e.message)); },
          function () { MP.forwardToday ? ok(MP.forwardToday) : fail(new Error('data/forward/today.js is empty')); });
      });
    }
    return todayP;
  }

  /* ---------------- saved calls ---------------- */
  function doc() { const d = MP.store.get('forward', null); return d && d.calls ? d : { calls: [] }; }
  function calls() { return doc().calls.filter(function (c) { return !c.del; }); }
  function saveCall(c) {
    MP.store.update('forward', { calls: [] }, function (d) {
      d = d && d.calls ? d : { calls: [] };
      const i = d.calls.findIndex(function (x) { return x.id === c.id; });
      if (i >= 0) d.calls[i] = c; else d.calls.push(c);
      return d;
    });
  }
  function istToday() { return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); }
  function lateDays(asOf) { return MP.progress.daysBetween(asOf, istToday()); }

  /* ---------------- grading ---------------- */
  function grade(c, cs) {
    const k = cs.findIndex(function (x) { return x.t === c.asOf; });
    if (k < 0) return { state: 'nodata' };
    const avail = cs.length - 1 - k;
    const out = { state: avail >= c.n ? 'done' : 'open', seen: Math.min(avail, c.n), k: k };
    const endI = Math.min(cs.length - 1, k + c.n);
    const move = cs[endI].c - c.close;
    out.movePct = move / c.close * 100;
    out.dir = move > c.atr ? 'up' : move < -c.atr ? 'down' : 'side';
    out.right = out.dir === c.dir;
    out.endDate = cs[endI].t;
    if (c.dir !== 'side' && c.stop != null && c.target != null) out.plan = plan(c, cs, k, endI, out.state === 'done');
    return out;
  }
  function plan(c, cs, k, endI, finished) {
    const long = c.dir === 'up';
    let fill = null, entry = null;
    for (let j = k + 1; j <= endI; j++) {
      const x = cs[j];
      if (fill == null) {
        if (c.entryMode === 'open') { fill = j; entry = x.o; }
        else if (x.l <= c.entry && x.h >= c.entry) { fill = j; entry = c.entry; }
        else continue;
      }
      const risk = Math.abs(entry - c.stop);
      const hitStop = long ? x.l <= c.stop : x.h >= c.stop;
      const hitTg = long ? x.h >= c.target : x.l <= c.target;
      /* a gap through the stop at the open fills at the open (worse) */
      if (hitStop) {
        const px = j > fill && (long ? x.o < c.stop : x.o > c.stop) ? x.o : c.stop;
        return { state: 'stop', fill: cs[fill].t, entry: entry, exit: px, exitDate: x.t, r: (long ? px - entry : entry - px) / risk };
      }
      if (hitTg) return { state: 'target', fill: cs[fill].t, entry: entry, exit: c.target, exitDate: x.t, r: (long ? c.target - entry : entry - c.target) / risk };
    }
    if (fill == null) return { state: finished ? 'nofill' : 'waiting' };
    const risk = Math.abs(entry - c.stop), last = cs[endI].c;
    return { state: finished ? 'time' : 'running', fill: cs[fill].t, entry: entry, exit: last, exitDate: cs[endI].t, r: (long ? last - entry : entry - last) / risk };
  }
  /* Grade every open call whose data has arrived; save finished results once (XP too). */
  function gradeAll() {
    const open = calls().filter(function (c) { return !c.res; });
    const syms = open.map(function (c) { return c.sym; }).filter(function (s, i, a) { return a.indexOf(s) === i; });
    return Promise.all(syms.map(function (s) { return MP.forwardData.load(s).catch(function () { return null; }); })).then(function (all) {
      const live = {};
      open.forEach(function (c) {
        const cs = all[syms.indexOf(c.sym)];
        if (!cs) return;
        const g = grade(c, cs);
        live[c.id] = g;
        if (g.state === 'done' && (!g.plan || ['stop', 'target', 'time', 'nofill'].indexOf(g.plan.state) >= 0)) {
          c.res = { dir: g.dir, movePct: round(g.movePct, 2), right: g.right, endDate: g.endDate, graded: istToday() };
          if (g.plan) c.res.plan = { state: g.plan.state, r: g.plan.r != null ? round(g.plan.r, 2) : null, entry: g.plan.entry, exit: g.plan.exit, fill: g.plan.fill, exitDate: g.plan.exitDate };
          saveCall(c);
          if (!c.late) PR.answer('forward', { ok: g.right, xp: g.right ? 8 : 2 });
        }
      });
      return live;
    });
  }
  function round(x, n) { const p = Math.pow(10, n); return Math.round(x * p) / p; }

  /* ---------------- helpers ---------------- */
  function sigName(s) { return PR.evName({ p: s.p, d: s.d }); }
  function trendTxt(t) { return t > 0 ? '<span class="good">Uptrend</span>' : t < 0 ? '<span class="bad">Downtrend</span>' : 'No clear trend'; }
  function patternSays(d) { return d > 0 ? 'up' : d < 0 ? 'down' : 'side'; }
  function confTxt(s) {
    if (PR.CHART_IDS.indexOf(s.p) >= 0) return 'Breakout on ' + s.e;
    if (!s.d) return 'Indecision: wait for the next candles';
    if (s.cf === 1) return '<span class="good">Confirmed</span> by the next candle';
    if (s.cf === 0) return '<span class="bad">Not confirmed</span> by the next candle';
    return 'Confirmation pending: the next candle should be ' + (s.d > 0 ? 'green' : 'red');
  }
  function ctxLine(x) {
    const vol = x.vol != null ? ' · Volume ' + x.vol.toFixed(1) + '× avg' : '';
    return trendTxt(x.tr) + ' · RSI ' + Math.round(x.rsi) + vol + ' · ' + (x.chg >= 0 ? '+' : '') + x.chg.toFixed(2) + '% today';
  }
  function fmtDate(t) { const d = new Date(t + 'T00:00:00Z'); return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); }
  function staleBox(T) {
    const late = lateDays(T.asOf);
    if (late <= LATE_DAYS) return '';
    return '<p class="fw-warn">The newest data is from <b>' + fmtDate(T.asOf) + '</b>, ' + late + ' days ago. The nightly update may have failed. ' +
      'Calls made now are marked <b>late</b> and left out of your stats, because you may already know what happened since.</p>';
  }
  function tabs(cur) {
    const t = [['', 'Today\'s signals'], ['calls', 'My calls'], ['stats', 'Stats']];
    return '<div class="seg fw-tabs">' + t.map(function (x) { return '<a href="#forward' + (x[0] ? '/' + x[0] : '') + '" class="' + (x[0] === cur ? 'on' : '') + '">' + x[1] + '</a>'; }).join('') + '</div>';
  }

  /* ---------------- views ---------------- */
  function viewSignals(el, T) {
    const esc = U().esc;
    const prefs = MP.store.get('practicePrefs', {}) || {};
    const st = { hideNeutral: prefs.fwHide !== false, dir: prefs.fwDir || 'all', grp: prefs.fwGrp || 'all' };
    const nifty = T.symbols.NIFTY;
    let head = '<div class="fw-head"><div><b>Data as of ' + fmtDate(T.asOf) + ' close</b><span class="muted"> · updated ' +
      new Date(T.built.replace('Z', ':00Z')).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) + '</span></div>' +
      (nifty ? '<div>Nifty 50 ' + PR.px(nifty.c) + ' · ' + ctxLine(nifty) + '</div>' : '') + '</div>' + staleBox(T);
    const symOpts = Object.keys(T.symbols).sort().map(function (s) { return '<option value="' + esc(s) + '">' + esc(T.symbols[s].name) + '</option>'; }).join('');
    head += '<div class="pbar">' +
      '<div class="seg" data-k="dir">' + [['all', 'All'], ['bull', 'Bullish'], ['bear', 'Bearish']].map(function (o) { return '<button data-v="' + o[0] + '" class="' + (st.dir === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<div class="seg" data-k="grp">' + [['all', 'All'], ['candles', 'Candles'], ['charts', 'Chart patterns']].map(function (o) { return '<button data-v="' + o[0] + '" class="' + (st.grp === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<label class="fw-chk"><input type="checkbox" id="fwHide"' + (st.hideNeutral ? ' checked' : '') + '> Hide doji and spinning tops</label>' +
      '<select id="fwAny" aria-label="Call any chart"><option value="">Call any Nifty 50 chart…</option>' + symOpts + '</select></div><div id="fwList"></div>';
    el.innerHTML = head;
    function draw() {
      const list = T.signals.filter(function (s) {
        if (st.hideNeutral && NEUTRAL.indexOf(s.p) >= 0) return false;
        if (st.dir === 'bull' && s.d <= 0) return false;
        if (st.dir === 'bear' && s.d >= 0) return false;
        const chart = PR.CHART_IDS.indexOf(s.p) >= 0;
        if (st.grp === 'candles' && chart) return false;
        if (st.grp === 'charts' && !chart) return false;
        return true;
      });
      const byDay = {};
      list.forEach(function (s) { (byDay[s.e] = byDay[s.e] || []).push(s); });
      const days = Object.keys(byDay).sort().reverse();
      const mine = {};
      calls().forEach(function (c) { if (c.asOf === T.asOf) mine[c.sym] = c; });
      let h = '';
      if (!days.length) h = '<p class="empty">No signals match. Try "All", or call any chart from the list above.</p>';
      days.forEach(function (d) {
        h += '<h2>' + (d === T.asOf ? 'Today · ' : '') + fmtDate(d) + ' <span class="muted">(' + byDay[d].length + ')</span></h2><div class="fw-grid">';
        byDay[d].forEach(function (s) {
          const x = T.symbols[s.sym] || {};
          const done = mine[s.sym];
          h += '<a class="fw-sig' + (s.d > 0 ? ' bull' : s.d < 0 ? ' bear' : '') + '" href="#forward/sym/' + encodeURIComponent(s.sym) + '/' + s.p + '/' + s.e + '">' +
            '<div class="fw-top"><b>' + esc(x.name || s.sym) + '</b><span class="pill' + (s.q === 't' ? '' : ' grey') + '">' + (s.q === 't' ? 'Textbook' : 'Imperfect') + '</span></div>' +
            '<div class="fw-pat">' + (s.d > 0 ? '▲ ' : s.d < 0 ? '▼ ' : '◆ ') + esc(sigName(s)) + '</div>' +
            '<div class="small">' + confTxt(s) + '</div>' +
            (x.c ? '<div class="small muted">' + PR.px(x.c) + ' · ' + ctxLine(x) + '</div>' : '') +
            '<em>' + (done ? 'You called ' + DIRS[done.dir] + ' ✓' : 'Make your call →') + '</em></a>';
        });
        h += '</div>';
      });
      MP.ui.$('#fwList', el).innerHTML = h;
    }
    MP.ui.$$('.seg[data-k] button', el).forEach(function (b) {
      b.onclick = function () {
        const k = b.parentNode.dataset.k; st[k] = b.dataset.v;
        MP.ui.$$('button', b.parentNode).forEach(function (x) { x.classList.toggle('on', x === b); });
        setPref(k === 'dir' ? 'fwDir' : 'fwGrp', st[k]); draw();
      };
    });
    MP.ui.$('#fwHide', el).onchange = function (e) { st.hideNeutral = e.target.checked; setPref('fwHide', st.hideNeutral); draw(); };
    MP.ui.$('#fwAny', el).onchange = function (e) { if (e.target.value) location.hash = '#forward/sym/' + encodeURIComponent(e.target.value); };
    draw();
  }
  function setPref(k, v) { MP.store.update('practicePrefs', {}, function (p) { p = p || {}; p[k] = v; return p; }); }

  /* Chart of the last ~70 sessions with the pattern, and (for a call) the plan lines and what came after. */
  function chartHtml(cs, o) {
    const idx = function (t) { const i = cs.findIndex(function (x) { return x.t === t; }); return i < 0 ? null : i; };
    const k = o.asOf ? idx(o.asOf) : cs.length - 1;
    const b = o.after ? Math.min(cs.length - 1, k + o.after) : k;
    let a = Math.max(0, k - 70);
    const spec = { volume: true, volAvg: true };
    if (o.sig) {
      const s = idx(o.sig.s), e = idx(o.sig.e);
      if (s != null && e != null) { a = Math.max(0, Math.min(a, s - 10)); spec.highlight = [[s, e]]; }
      if (o.sig.ln) spec.lines = o.sig.ln.map(function (l) { return { a: [idx(l[0]), l[1]], b: [idx(l[2]), l[3]], color: MP.COLORS.purple }; }).filter(function (l) { return l.a[0] != null && l.b[0] != null; });
    }
    const hl = [];
    if (o.call && o.call.stop != null) hl.push({ price: o.call.stop, text: 'Stop', color: MP.COLORS.down, from: k });
    if (o.call && o.call.target != null) hl.push({ price: o.call.target, text: 'Target', color: MP.COLORS.up, from: k });
    if (o.call && o.call.entry != null && o.call.entryMode === 'price') hl.push({ price: o.call.entry, text: 'Entry', color: MP.COLORS.blue, from: k });
    if (hl.length) spec.hlines = hl;
    if (b > k) spec.labels = [{ i: k, text: 'Call', pos: 'below', color: MP.COLORS.blue }];
    return MP.ui.svg(PR.spec(cs, a, b, Object.assign(spec, { padR: 70 })));
  }

  function viewSymbol(el, T, sym, p, e) {
    const esc = U().esc, x = T.symbols[sym];
    if (!x) { el.innerHTML = '<p class="err">Unknown symbol ' + esc(sym) + '.</p>'; return; }
    const sigs = T.signals.filter(function (s) { return s.sym === sym; });
    const sig = sigs.find(function (s) { return s.p === p && s.e === e; }) || null;
    PR.loading(el, 'Loading ' + esc(x.name) + '…');
    MP.forwardData.load(sym).then(function (cs) {
      if (!PR.here(el)) return;
      const asOf = cs[cs.length - 1].t;
      const prev = calls().filter(function (c) { return c.sym === sym && c.asOf === asOf; });
      const tv = 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(x.tv || 'NSE:' + sym);
      let h = '<div class="crumb"><a href="#forward">← Today\'s signals</a></div><h2 class="fw-title">' + esc(x.name) + ' <span class="muted">' + PR.px(x.c) + '</span></h2>' +
        '<p class="small">' + ctxLine(x) + ' · 52-week range ' + PR.px(x.lo52) + ' to ' + PR.px(x.hi52) +
        (x.s50 ? ' · SMA50 ' + PR.px(x.s50) : '') + (x.s200 ? ' · SMA200 ' + PR.px(x.s200) : '') + ' · <a href="' + tv + '" target="_blank" rel="noopener">TradingView</a></p>' +
        staleBox(T) + '<div class="svgwrap">' + chartHtml(cs, { sig: sig }) + '</div>';
      if (sig) {
        h += '<div class="fw-note"><b>' + esc(sigName(sig)) + '</b> <span class="pill' + (sig.q === 't' ? '' : ' grey') + '">' + (sig.q === 't' ? 'Textbook' : 'Imperfect') + '</span> · ' + confTxt(sig) +
          '<p>' + esc(sig.n) + '</p><p class="small">The rules say: <b>' + DIRS[patternSays(sig.d)] + '</b>' + (sig.sl ? ' · pattern stop ' + PR.px(sig.sl) : '') + (sig.tg ? ' · measured target ' + PR.px(sig.tg) : '') +
          ' · <a href="#' + sig.p + '">Open the lesson</a></p></div>';
      } else if (sigs.length) {
        h += '<p class="small">Signals on this chart: ' + sigs.map(function (s) { return '<a href="#forward/sym/' + encodeURIComponent(sym) + '/' + s.p + '/' + s.e + '">' + esc(sigName(s)) + ' (' + fmtDate(s.e) + ')</a>'; }).join(', ') + '</p>';
      }
      if (asOf !== T.asOf) h += '<p class="fw-warn">This stock\'s newest candle is from ' + fmtDate(asOf) + ', not ' + fmtDate(T.asOf) + ' (Yahoo had no newer data).</p>';
      if (prev.length) h += '<p class="okbox">You already called this chart for ' + fmtDate(asOf) + ': <a href="#forward/call/' + prev[0].id + '">' + DIRS[prev[0].dir] + '</a>. You can add another call, but it counts separately.</p>';
      h += '<div id="fwForm"></div>';
      el.innerHTML = h;
      form(MP.ui.$('#fwForm', el), T, sym, x, sig, cs, asOf);
    }).catch(function (err) { PR.fail(el, err); });
  }

  function form(el, T, sym, x, sig, cs, asOf) {
    const st = { dir: null, n: 10, mode: 'open' };
    const last = cs[cs.length - 1];
    el.innerHTML = '<h3>Your call for the next sessions</h3>' +
      '<div class="fw-q"><span>Where will it close?</span><div class="seg" data-k="dir">' + ['up', 'side', 'down'].map(function (d) { return '<button data-v="' + d + '">' + DIRS[d] + '</button>'; }).join('') + '</div></div>' +
      '<div class="fw-q"><span>Judge it after</span><div class="seg" data-k="n">' + HORIZONS.map(function (n) { return '<button data-v="' + n + '" class="' + (n === st.n ? 'on' : '') + '">' + n + ' sessions</button>'; }).join('') + '</div></div>' +
      '<p class="small muted">Up or down means a close more than 1 ATR (' + PR.px(x.atr) + ', ' + (x.atr / last.c * 100).toFixed(1) + '%) away from today\'s close ' + PR.px(last.c) + '. Anything smaller is sideways.</p>' +
      '<div id="fwPlan"></div>' +
      '<label class="fld">Why? (optional)<input id="fwWhy" maxlength="200" placeholder="e.g. hammer at support, Nifty in uptrend"></label>' +
      '<button class="btn" id="fwGo" disabled>Lock in my call</button> <span class="small muted" id="fwMsg">Pick a direction first.</span>' +
      '<p class="small muted">Best made after 15:30 and before the next open. Once locked, a call cannot be changed.</p>';
    function planHtml() {
      if (!st.dir || st.dir === 'side') return st.dir === 'side' ? '<p class="small muted">Sideways calls are graded on direction only.</p>' : '';
      const long = st.dir === 'up';
      let stop = sig && sig.sl && (long ? sig.sl < last.c : sig.sl > last.c) && (sig.d > 0) === long ? sig.sl : round(long ? last.c - 1.5 * x.atr : last.c + 1.5 * x.atr, 2);
      let tg = sig && sig.tg && (long ? sig.tg > last.c : sig.tg < last.c) ? sig.tg : round(last.c + (long ? 2 : -2) * Math.abs(last.c - stop), 2);
      return '<fieldset class="fw-plan"><legend>Trade plan (optional, ' + (long ? 'buy' : 'short') + ')</legend>' +
        '<label class="fw-chk"><input type="checkbox" id="fwUse" checked> Grade a trade plan too</label>' +
        '<div class="fw-q"><span>Entry</span><div class="seg" data-k="mode"><button data-v="open" class="' + (st.mode === 'open' ? 'on' : '') + '">Next open</button><button data-v="price" class="' + (st.mode === 'price' ? 'on' : '') + '">At my price</button></div></div>' +
        '<div class="fw-nums"><label class="fld">Entry<input id="fwE" type="number" step="0.05" value="' + last.c + '"' + (st.mode === 'open' ? ' disabled' : '') + '></label>' +
        '<label class="fld">Stop loss<input id="fwS" type="number" step="0.05" value="' + stop + '"></label>' +
        '<label class="fld">Target<input id="fwT" type="number" step="0.05" value="' + tg + '"></label></div><p class="small" id="fwRR"></p></fieldset>';
    }
    function readPlan() {
      const use = MP.ui.$('#fwUse', el);
      if (!st.dir || st.dir === 'side' || !use || !use.checked) return null;
      const e = st.mode === 'open' ? last.c : parseFloat(MP.ui.$('#fwE', el).value);
      const s = parseFloat(MP.ui.$('#fwS', el).value), t = parseFloat(MP.ui.$('#fwT', el).value);
      const long = st.dir === 'up';
      if (!(e > 0 && s > 0 && t > 0)) return { err: 'Fill in entry, stop and target.' };
      if (long ? !(s < e && t > e) : !(s > e && t < e)) return { err: long ? 'For a buy: stop below entry, target above.' : 'For a short: stop above entry, target below.' };
      return { entry: round(e, 2), stop: round(s, 2), target: round(t, 2), rr: Math.abs(t - e) / Math.abs(e - s) };
    }
    function check() {
      const p = readPlan(), go = MP.ui.$('#fwGo', el), msg = MP.ui.$('#fwMsg', el), rr = MP.ui.$('#fwRR', el);
      if (rr) rr.innerHTML = p && !p.err ? 'Reward to risk <b>' + p.rr.toFixed(1) + '</b>' + (p.rr < 1.5 ? ' <span class="bad">(Varsity wants at least 1.5)</span>' : '') +
        ' · risk ' + (Math.abs(p.entry - p.stop) / p.entry * 100).toFixed(1) + '% per share' + (st.mode === 'open' ? ' (from today\'s close; the real fill is the next open)' : '') : '';
      go.disabled = !st.dir || !!(p && p.err);
      msg.textContent = !st.dir ? 'Pick a direction first.' : p && p.err ? p.err : '';
    }
    function wire() {
      MP.ui.$$('.seg[data-k] button', el).forEach(function (b) {
        b.onclick = function () {
          const k = b.parentNode.dataset.k; st[k] = k === 'n' ? +b.dataset.v : b.dataset.v;
          MP.ui.$$('button', b.parentNode).forEach(function (x) { x.classList.toggle('on', x === b); });
          if (k === 'dir') { MP.ui.$('#fwPlan', el).innerHTML = planHtml(); wire(); }
          if (k === 'mode') { const ei = MP.ui.$('#fwE', el); ei.disabled = st.mode === 'open'; if (st.mode === 'open') ei.value = last.c; }
          check();
        };
      });
      MP.ui.$$('#fwPlan input', el).forEach(function (i) { i.oninput = check; i.onchange = check; });
    }
    wire();
    MP.ui.$('#fwGo', el).onclick = function () {
      const p = readPlan();
      if (!st.dir || (p && p.err)) return;
      const late = lateDays(asOf) > LATE_DAYS;
      const c = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), sym: sym, asOf: asOf, made: new Date().toISOString(),
        dir: st.dir, n: st.n, close: last.c, atr: x.atr, late: late || undefined,
        sig: sig ? { p: sig.p, d: sig.d, q: sig.q, s: sig.s, e: sig.e, sl: sig.sl, tg: sig.tg, ln: sig.ln } : null,
        why: (MP.ui.$('#fwWhy', el).value || '').trim() || undefined };
      if (p) { c.entryMode = st.mode; c.entry = p.entry; c.stop = p.stop; c.target = p.target; }
      saveCall(c);
      MP.progress.addXp(2);
      location.hash = '#forward/call/' + c.id;
    };
  }

  function statusTxt(c, g) {
    if (c.res) return (c.res.right ? '<span class="good">Right</span>' : '<span class="bad">Wrong</span>') + ': it went ' + DIRS[c.res.dir].toLowerCase() + ' (' + sign(c.res.movePct) + '%)';
    if (!g || g.state === 'nodata') return 'Waiting for data';
    return g.seen + ' of ' + c.n + ' sessions · ' + sign(g.movePct) + '% so far';
  }
  function sign(x) { return (x >= 0 ? '+' : '') + x.toFixed(1); }
  function planTxt(pl) {
    if (!pl) return '';
    const r = pl.r != null ? ' (' + (pl.r >= 0 ? '+' : '') + pl.r.toFixed(2) + 'R)' : '';
    return { stop: 'Stopped out' + r, target: 'Target hit' + r, time: 'Closed at the end' + r, running: 'In the trade' + r, nofill: 'Entry never filled', waiting: 'Waiting for entry' }[pl.state] || '';
  }

  function viewCalls(el, live) {
    const esc = U().esc, list = calls().slice().sort(function (a, b) { return b.made < a.made ? -1 : 1; });
    if (!list.length) { el.innerHTML = '<p class="empty">No calls yet. Pick a signal on <a href="#forward">Today\'s signals</a> and lock in your call.</p>'; return; }
    const open = list.filter(function (c) { return !c.res; }), done = list.filter(function (c) { return c.res; });
    function row(c) {
      const g = live[c.id], pl = c.res ? c.res.plan : g && g.plan;
      return '<a class="fw-row" href="#forward/call/' + c.id + '"><b>' + esc(c.sym) + '</b><span>' + fmtDate(c.asOf) + (c.sig ? ' · ' + esc(sigName(c.sig)) : '') + '</span>' +
        '<span>Called <b>' + DIRS[c.dir] + '</b>, ' + c.n + ' sessions' + (c.late ? ' · <span class="bad">late</span>' : '') + '</span>' +
        '<span>' + statusTxt(c, g) + (pl ? ' · ' + planTxt(pl) : '') + '</span></a>';
    }
    el.innerHTML = '<h2>Open (' + open.length + ')</h2>' + (open.length ? '<div class="fw-rows">' + open.map(row).join('') + '</div>' : '<p class="muted">None open.</p>') +
      '<h2>Graded (' + done.length + ')</h2>' + (done.length ? '<div class="fw-rows">' + done.map(row).join('') + '</div>' : '<p class="muted">Calls are graded after their sessions pass. Come back then.</p>');
  }

  function viewCall(el, id, live) {
    const esc = U().esc, c = calls().find(function (x) { return x.id === id; });
    if (!c) { el.innerHTML = '<p class="err">Call not found.</p>'; return; }
    PR.loading(el);
    MP.forwardData.load(c.sym).then(function (cs) {
      if (!PR.here(el)) return;
      const g = grade(c, cs), pl = c.res ? c.res.plan : g.plan;
      const says = c.sig ? patternSays(c.sig.d) : null;
      let h = '<div class="crumb"><a href="#forward/calls">← My calls</a></div><h2 class="fw-title">' + esc(c.sym) + ' · ' + fmtDate(c.asOf) + '</h2>' +
        '<div class="kpis"><div class="kpi"><b>' + DIRS[c.dir] + '</b><span>your call, ' + c.n + ' sessions</span></div>' +
        '<div class="kpi"><b>' + (c.res ? (c.res.right ? '✓ Right' : '✗ Wrong') : (g.seen || 0) + '/' + c.n) + '</b><span>' + (c.res ? 'went ' + DIRS[c.res.dir].toLowerCase() : 'sessions so far') + '</span></div>' +
        (g.movePct != null ? '<div class="kpi"><b>' + sign(c.res ? c.res.movePct : g.movePct) + '%</b><span>close vs ' + PR.px(c.close) + ' (1 ATR = ' + (c.atr / c.close * 100).toFixed(1) + '%)</span></div>' : '') +
        (pl ? '<div class="kpi"><b>' + (pl.r != null ? (pl.r >= 0 ? '+' : '') + pl.r.toFixed(2) + 'R' : '–') + '</b><span>' + planTxt(pl) + '</span></div>' : '') + '</div>' +
        '<div class="svgwrap">' + chartHtml(cs, { asOf: c.asOf, after: c.n + 3, sig: c.sig, call: c }) + '</div>';
      if (c.sig) h += '<p class="small">Signal: <b>' + esc(sigName(c.sig)) + '</b> (' + (c.sig.q === 't' ? 'textbook' : 'imperfect') + '). The rules said ' + DIRS[says].toLowerCase() +
        '; you ' + (says === c.dir ? 'agreed' : 'went against it') + '.</p>';
      if (c.entry != null) h += '<p class="small">Plan: ' + (c.dir === 'up' ? 'buy' : 'short') + ' at ' + (c.entryMode === 'open' ? 'the next open' : PR.px(c.entry)) + ', stop ' + PR.px(c.stop) + ', target ' + PR.px(c.target) +
        (pl && pl.fill ? '. Filled ' + fmtDate(pl.fill) + ' at ' + PR.px(pl.entry) + (pl.exitDate && pl.state !== 'running' ? ', out ' + fmtDate(pl.exitDate) + ' at ' + PR.px(pl.exit) : '') : '') + '.</p>';
      if (c.why) h += '<p class="small">Your reason: “' + esc(c.why) + '”</p>';
      if (c.late) h += '<p class="fw-warn">Late call: made ' + lateDays(c.asOf) + '+ days after the data date, so it is left out of your stats.</p>';
      if (!c.res) h += '<p class="muted small">Graded automatically when the ' + c.n + ' sessions have passed (data updates every weekday evening).</p>';
      h += '<p class="small muted">Made ' + new Date(c.made).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) + '. ' +
        '<a href="https://www.tradingview.com/chart/?symbol=' + encodeURIComponent((MP.forwardToday && MP.forwardToday.symbols[c.sym] || {}).tv || 'NSE:' + c.sym) + '" target="_blank" rel="noopener">TradingView</a></p>';
      if (!c.res) h += '<button class="btn ghost" id="fwDel">Delete this call</button>';
      el.innerHTML = h;
      const del = MP.ui.$('#fwDel', el);
      if (del) del.onclick = function () {
        if (del.dataset.sure) { c.del = true; saveCall(c); location.hash = '#forward/calls'; }
        else { del.dataset.sure = 1; del.textContent = 'Tap again to delete'; }
      };
    }).catch(function (err) { PR.fail(el, err); });
  }

  function statsOf(list) {
    const s = { n: list.length, right: 0, plans: 0, wins: 0, R: 0, pat: 0, patN: 0, agree: [0, 0], against: [0, 0] };
    list.forEach(function (c) {
      if (c.res.right) s.right++;
      const pl = c.res.plan;
      if (pl && pl.r != null) { s.plans++; s.R += pl.r; if (pl.r > 0) s.wins++; }
      if (c.sig) {
        const says = patternSays(c.sig.d);
        s.patN++; if (says === c.res.dir) s.pat++;
        const b = says === c.dir ? s.agree : s.against; b[0]++; if (c.res.right) b[1]++;
      }
    });
    return s;
  }
  function pct(a, b) { return b ? Math.round(a / b * 100) + '%' : '–'; }
  function viewStats(el) {
    const esc = U().esc, all = calls().filter(function (c) { return c.res && !c.late; });
    if (!all.length) { el.innerHTML = '<p class="empty">Stats appear once your first call is graded. Each call needs its 5, 10 or 20 sessions to pass.</p>'; return; }
    const s = statsOf(all);
    const dirs = { up: 0, side: 0, down: 0 }; all.forEach(function (c) { dirs[c.res.dir]++; });
    const base = Math.max(dirs.up, dirs.side, dirs.down);
    let h = '<div class="kpis"><div class="kpi"><b>' + pct(s.right, s.n) + '</b><span>calls right (' + s.right + '/' + s.n + ')</span></div>' +
      '<div class="kpi"><b>' + pct(base, s.n) + '</b><span>always guessing the most common move</span></div>' +
      (s.plans ? '<div class="kpi"><b>' + (s.R >= 0 ? '+' : '') + s.R.toFixed(1) + 'R</b><span>' + s.plans + ' plans, ' + pct(s.wins, s.plans) + ' winners, ' + (s.R / s.plans >= 0 ? '+' : '') + (s.R / s.plans).toFixed(2) + 'R each</span></div>' : '') +
      (s.patN ? '<div class="kpi"><b>' + pct(s.pat, s.patN) + '</b><span>the pattern alone was right</span></div>' : '') + '</div>';
    h += '<p class="small muted">Beat the second number to show skill over a lazy guess. Small samples swing a lot: judge after 30+ calls.</p>';
    if (s.patN) h += '<h3>Following the pattern or not</h3><p>When you agreed with the pattern: <b>' + pct(s.agree[1], s.agree[0]) + '</b> right (' + s.agree[0] + ' calls). Against it: <b>' + pct(s.against[1], s.against[0]) + '</b> right (' + s.against[0] + ' calls).</p>';
    const by = {};
    all.forEach(function (c) { const k = c.sig ? sigName(c.sig) : 'No pattern (my own read)'; (by[k] = by[k] || []).push(c); });
    h += '<h3>By pattern</h3><div class="tscroll"><table class="tbl"><tr><th>Pattern</th><th>Calls</th><th>Right</th><th>Avg R</th></tr>' +
      Object.keys(by).sort(function (a, b) { return by[b].length - by[a].length; }).map(function (k) {
        const t = statsOf(by[k]);
        return '<tr><td>' + esc(k) + '</td><td>' + t.n + '</td><td>' + pct(t.right, t.n) + '</td><td>' + (t.plans ? (t.R / t.plans).toFixed(2) : '–') + '</td></tr>';
      }).join('') + '</table></div>';
    const months = {};
    all.forEach(function (c) { const m = c.asOf.slice(0, 7); (months[m] = months[m] || []).push(c); });
    h += '<h3>Over time</h3><div class="tscroll"><table class="tbl"><tr><th>Month</th><th>Calls</th><th>Right</th><th>Total R</th></tr>' +
      Object.keys(months).sort().reverse().map(function (m) {
        const t = statsOf(months[m]);
        return '<tr><td>' + new Date(m + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }) + '</td><td>' + t.n + '</td><td>' + pct(t.right, t.n) + '</td><td>' + (t.plans ? t.R.toFixed(1) : '–') + '</td></tr>';
      }).join('') + '</table></div>';
    const late = calls().filter(function (c) { return c.late; }).length;
    if (late) h += '<p class="small muted">' + late + ' late call' + (late > 1 ? 's' : '') + ' left out.</p>';
    el.innerHTML = h;
  }

  PR.register({
    id: 'forward', section: 'trade', icon: '🧭', name: 'Forward test',
    desc: 'Call today\'s real Nifty 50 charts. The site grades you after the next sessions play out.',
    statLine: function () {
      const l = calls(), open = l.filter(function (c) { return !c.res; }).length, done = l.filter(function (c) { return c.res && !c.late; });
      if (!l.length) return 'No calls yet';
      return open + ' open · ' + done.length + ' graded' + (done.length ? ' · ' + pct(done.filter(function (c) { return c.res.right; }).length, done.length) + ' right' : '');
    },
    intro: 'Practice on charts nobody knows the end of. Every weekday evening the site adds the day\'s Nifty 50 candles and the patterns the lesson rules find on them. Make your call; it is graded after 5, 10 or 20 sessions.',
    render: function (el, args) {
      PR.loading(el, 'Loading today\'s charts…');
      loadToday().then(function (T) {
        return gradeAll().then(function (live) {
          if (!PR.here(el)) return;
          const v = args[0] || '';
          el.innerHTML = tabs(v === 'sym' ? '' : v === 'call' ? 'calls' : v) + '<div id="fwv"></div>';
          const box = MP.ui.$('#fwv', el);
          if (v === 'calls') viewCalls(box, live);
          else if (v === 'stats') viewStats(box);
          else if (v === 'call') viewCall(box, args[1], live);
          else if (v === 'sym') viewSymbol(box, T, decodeURIComponent(args[1] || ''), args[2], args[3]);
          else viewSignals(box, T);
        });
      }).catch(function (e) { PR.fail(el, e); });
    }
  });

  /* exported for tests */
  MP.forwardTest = { grade: grade, plan: plan, statsOf: statsOf };
})();
