/* Bar replay with paper trading, on an interactive chart (js/practice/rchart.js).

   The replay has ONE clock: the finest data it runs on ("base"): hourly
   candles for the last ~2 years, daily candles before that. Every timeframe
   (1W, 1D, 4H, 1H) is built from candles up to the clock, so the current
   weekly or daily candle is still forming, exactly as it would be live.
   You can scroll back in time freely, never forward.

   Orders fill at the OPEN of the next base candle. Stop and target are checked
   on every base candle: a gap past a level exits at that open; if one candle
   touches both, the stop counts first. No brokerage yet; one open trade at a
   time; no leverage. The virtual account (₹1,00,000) is the MP.store doc 'paper'.
   The session (clock, drawings, indicators) is the doc 'replay', so a reload resumes. */
(function () {
  const PR = MP.practice;
  const START_CASH = 100000;
  const esc = function (s) { return MP.ui.esc(s); };
  const TFS = [['1W', 'Weekly'], ['1D', 'Daily'], ['4H', '4 hours'], ['1H', '1 hour']];
  const PALETTE = ['#ea580c', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#2563eb', '#ca8a04'];

  /* ---------- indicators the user can add ---------- */
  const IND = {
    sma: { name: 'SMA', params: [['n', 'Period', 2, 250, 1]], def: { n: 20 } },
    ema: { name: 'EMA', params: [['n', 'Period', 2, 250, 1]], def: { n: 20 } },
    bb: { name: 'Bollinger', params: [['n', 'Period', 5, 100, 1], ['k', 'Std dev', 1, 4, 0.5]], def: { n: 20, k: 2 } },
    st: { name: 'SuperTrend', params: [['n', 'ATR period', 5, 50, 1], ['m', 'Multiplier', 1, 6, 0.5]], def: { n: 10, m: 3 } },
    vwap: { name: 'VWAP (intraday)', params: [], def: {} },
    rsi: { name: 'RSI', params: [['n', 'Period', 2, 50, 1], ['lo', 'Oversold', 10, 45, 1], ['hi', 'Overbought', 55, 90, 1]], def: { n: 14, lo: 30, hi: 70 } },
    macd: { name: 'MACD', params: [['f', 'Fast', 2, 50, 1], ['s', 'Slow', 5, 100, 1], ['g', 'Signal', 2, 50, 1]], def: { f: 12, s: 26, g: 9 } },
    vol: { name: 'Volume', params: [], def: {} }
  };
  const DEFAULT_IND = [{ type: 'sma', p: { n: 20 }, color: PALETTE[0] }, { type: 'sma', p: { n: 50 }, color: PALETTE[1] }, { type: 'vol', p: {} }];
  const MAX_IND = 8;

  /* ---------- account ---------- */
  function acct() {
    const a = MP.store.get('paper', null);
    return a && a.v === 1 ? a : { v: 1, start: START_CASH, cash: START_CASH, trades: [], sessions: 0, resets: [] };
  }
  function saveAcct(a) { MP.store.set('paper', a); }
  function statsOf(a) {
    const t = a.trades || [];
    const wins = t.filter(function (x) { return x.pnl > 0; });
    let eq = a.start, peak = a.start, dd = 0;
    const curve = [a.start];
    t.forEach(function (x) { eq += x.pnl; curve.push(eq); peak = Math.max(peak, eq); dd = Math.max(dd, (peak - eq) / peak * 100); });
    const rs = t.filter(function (x) { return x.r != null; }).map(function (x) { return x.r; });
    return { n: t.length, win: t.length ? wins.length / t.length * 100 : 0, avgR: rs.length ? rs.reduce(function (s, x) { return s + x; }, 0) / rs.length : 0,
      pnl: eq - a.start, eq: eq, dd: dd, curve: curve };
  }
  function sizeFor(equity, riskPct, entry, stop) {
    if (MP.risk && MP.risk.size) {
      const r = MP.risk.size({ capital: equity, riskPct: riskPct, entry: entry, stop: stop });
      if (r && r.qty != null) return r.qty;
    }
    const per = Math.abs(entry - stop);
    return per ? Math.max(0, Math.min(Math.floor(equity * riskPct / 100 / per), Math.floor(equity / entry))) : 0;
  }

  /* ---------- time buckets ---------- */
  function tsOf(t) { return Date.parse(t.length === 10 ? t + 'T09:15:00+05:30' : t.replace(' ', 'T') + ':00+05:30'); }
  function dayOf(c) { return c.t.slice(0, 10); }
  function weekOf(c) {
    const d = new Date(dayOf(c) + 'T00:00:00Z'), wd = (d.getUTCDay() + 6) % 7;
    return new Date(d.getTime() - wd * 86400000).toISOString().slice(0, 10);
  }
  /* NSE 4-hour candles start at 9:15 and 13:15 (as on TradingView). */
  function fourOf(c) { return dayOf(c) + (c.t.slice(11) < '13:15' ? 'a' : 'b'); }
  function stamp(cs) { cs.forEach(function (c) { if (c.ts == null) c.ts = tsOf(c.t); }); return cs; }
  function agg(cs, key) {
    const out = []; let cur = null, k0 = null;
    cs.forEach(function (c) {
      const k = key(c);
      if (k !== k0) { cur = { t: c.t, ts: c.ts, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v || 0 }; out.push(cur); k0 = k; }
      else { cur.h = Math.max(cur.h, c.h); cur.l = Math.min(cur.l, c.l); cur.c = c.c; cur.v += c.v || 0; }
    });
    return out;
  }

  PR.register({
    id: 'replay', section: 'trade', icon: '⏯️', name: 'Bar replay and paper trading',
    desc: 'A real chart you can scroll, zoom and draw on, revealed one candle at a time. Switch timeframes, add your own indicators, trade with a virtual ₹1 lakh.',
    statLine: function () { const s = statsOf(acct()); return s.n ? s.n + ' trades · ' + Math.round(s.win) + '% wins · ' + (s.pnl >= 0 ? '+' : '') + PR.money(s.pnl) : 'Virtual ₹1,00,000 ready'; },
    intro: 'Drag the chart to look back, scroll or pinch to zoom, double-click to come back to now. The future stays hidden until you step forward. Orders fill at the next candle\'s open; if one candle hits both stop and target, the stop counts first. No brokerage yet.',
    render: function (el, args) {
      const saved = MP.store.get('replay', null);
      if (args && args[0] === 'sym' && args[1]) return fromLink(el, decodeURIComponent(args[1]), saved);
      if (saved && saved.v === 2 && saved.sym) return resume(el, saved);
      setup(el);
    }
  });

  /* #replay/sym/<SYM>: replay the last ~3 months of daily candles up to the latest close
     (used by the screener: see how the setup formed, then decide at today's candle).
     Stocks outside the bundled files load live; the first candle is pinned (s.from) so a
     resumed session keeps the same candle numbers on a later day. */
  function fromLink(el, sym, saved) {
    if (saved && saved.v === 2 && saved.sym && !saved.done && !el.dataset.sure) {
      el.innerHTML = '<div class="okbox"><p>You have a replay in progress' + (saved.hidden ? '' : ' on <b>' + esc(saved.sym) + '</b>') + '. Starting <b>' + esc(sym) + '</b> ends it (trades already closed stay in your account).</p>' +
        '<button class="btn" data-a="new">Start ' + esc(sym) + '</button> <button class="btn ghost" data-a="old">Back to my replay</button></div>';
      el.querySelector('[data-a=new]').onclick = function () { el.dataset.sure = '1'; fromLink(el, sym, saved); };
      el.querySelector('[data-a=old]').onclick = function () { history.replaceState(null, '', '#replay'); resume(el, saved); };
      return;
    }
    PR.loading(el, 'Loading ' + esc(sym) + '…');
    liveOrBundled(sym, null).then(function (f) {
      if (!PR.here(el)) return;
      const n = f.cs.length, len = Math.min(60, n - 60);
      if (len < 10) throw new Error('Not enough price history for ' + sym + '.');
      history.replaceState(null, '', '#replay');
      play(el, { v: 2, sym: sym, base: '1d', start: n - 1 - len, cur: n - 1 - len, end: n - 1, tf: '1D', hidden: false, mood: 'any', regime: null, event: null, from: f.from || null,
        ind: JSON.parse(JSON.stringify(DEFAULT_IND)), draws: [], pos: null, order: null, log: [], eq0: statsOf(acct()).eq, n0: acct().trades.length });
    }).catch(function (e) { PR.fail(el, e); });
  }
  /* Daily candles: live (fresh, any NSE stock) when the price proxy answers, else the bundled file. */
  function liveOrBundled(sym, from) {
    const bundled = ((((MP.marketIndex || {}).symbols || {})[sym] || {})['1d']);
    const day = from || new Date(Date.now() - 3 * 365.25 * 86400000).toISOString().slice(0, 10);
    const live = MP.live && MP.live.has() ? MP.live.daily(sym, day) : Promise.reject(new Error('No price proxy set up.'));
    return live.then(function (cs) { const f = MP.market.put(sym, '1d', cs); f.from = day; return f; }, function (e) {
      if (bundled && !from) return MP.market.load(sym, '1d');
      throw new Error('Could not load ' + sym + ': ' + e.message);
    });
  }

  function setup(el) {
    const syms = MP.market.symbols('1d');
    const a = acct();
    el.innerHTML = '<div class="kpis">' + kpis(statsOf(a)) + '</div>' +
      '<div class="rp-form"><label>Period<select id="rera"><option value="h">Last 2 years: all timeframes (1W, 1D, 4H, 1H)</option><option value="d">Any time since 2021: weekly and daily</option></select></label>' +
      '<label>Chart<select id="rsym"><option value="">Random, hidden until the end</option>' + syms.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select></label>' +
      '<label>Length<select id="rlen"><option value="20">About 1 month</option><option value="60" selected>About 3 months</option><option value="125">About 6 months</option><option value="250">About 1 year</option></select></label>' +
      '<label>Market mood<select id="rmood">' + MP.regime.LIST.map(function (m) { return '<option value="' + m[0] + '">' + m[1] + '</option>'; }).join('') + '</select></label>' +
      '<div class="full"><button class="btn" id="rgo">Start replay</button> <a class="btn ghost" href="#playbook">📒 Playbook &amp; review</a></div>' +
      '<p class="full small muted" id="rmoodhint">Practise in the kind of market you find hardest. The mood is measured on the stretch you are about to play; Budget and election days start a few days before the event.</p></div>' + guardNote() + historyBlock(a);
    MP.ui.$('#rgo', el).onclick = function () {
      const era = MP.ui.$('#rera', el).value, pick = MP.ui.$('#rsym', el).value, days = +MP.ui.$('#rlen', el).value, mood = MP.ui.$('#rmood', el).value;
      const base = era === 'h' ? '1h' : '1d';
      const perDay = base === '1h' ? 7 : 1;
      const len = days * perDay, warm = base === '1h' ? 60 * 7 : 250;
      PR.loading(el, mood === 'any' ? 'Loading a real chart…' : 'Looking for a "' + MP.regime.name(mood) + '" stretch…');
      MP.regime.find({ want: mood, base: base, len: len, warm: warm, sym: pick || null }).then(function (w) {
        if (!PR.here(el)) return;
        play(el, { v: 2, sym: w.sym, base: base, start: w.start, cur: w.start, end: w.end, tf: '1D', hidden: !pick, mood: mood, regime: w.regime, event: w.event || null,
          ind: JSON.parse(JSON.stringify(DEFAULT_IND)), draws: [], pos: null, order: null, log: [], eq0: statsOf(acct()).eq, n0: acct().trades.length });
      }).catch(function (e) { PR.fail(el, e); });
    };
    wireHistory(el);
  }
  function resume(el, s) {
    PR.loading(el, 'Resuming your replay…');
    Promise.all([s.from ? liveOrBundled(s.sym, s.from) : MP.market.load(s.sym, '1d'), s.base === '1h' ? MP.market.load(s.sym, '1h') : null])
      .then(function () { play(el, s); }).catch(function (e) {
        if (!s.from) { MP.store.set('replay', null); setup(el); return; }
        /* a live chart: the network may be down for a moment, so keep the session */
        el.innerHTML = '<p class="err">' + esc(e.message) + '</p><button class="btn" data-a="retry">Try again</button> <button class="btn ghost" data-a="end">End this replay</button>';
        el.querySelector('[data-a=retry]').onclick = function () { resume(el, s); };
        el.querySelector('[data-a=end]').onclick = function () { MP.store.set('replay', null); setup(el); };
      });
  }

  function kpis(st) {
    return [['Account', PR.money(st.eq)], ['Profit / loss', '<span class="' + (st.pnl >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + (st.pnl >= 0 ? '+' : '') + PR.money(st.pnl) + '</span>'],
      ['Trades', st.n], ['Win rate', st.n ? Math.round(st.win) + '%' : '–'], ['Average R', st.n ? st.avgR.toFixed(2) + 'R' : '–'], ['Max drawdown', st.n ? st.dd.toFixed(1) + '%' : '–']]
      .map(function (k) { return '<div class="kpi"><span>' + k[0] + '</span><b>' + k[1] + '</b></div>'; }).join('');
  }
  function guardNote() {
    const g = MP.playbook.get().guard, c = MP.playbook.get().costs, on = [];
    if (g.maxTrades) on.push('max ' + g.maxTrades + ' trades');
    if (g.maxLossPct) on.push('stop after −' + g.maxLossPct + '%');
    if (g.cooldown) on.push(g.cooldown + '-candle pause after 2 losses');
    return '<p class="small muted">Your rules: ' + (on.length ? on.join(' · ') : 'no trade limits') + ' · ' + (c.on ? 'charges on' : 'charges off') + ' · slippage ' + (+c.slip || 0) + '%. <a href="#playbook/rules">Change</a></p>';
  }
  function historyBlock(a) {
    const t = (a.trades || []).slice().reverse(), st = statsOf(a);
    let h = '<h2>Replay account</h2><p class="small muted">Trades from bar replay only. Your live paper accounts are in the Trade space.</p>';
    if (st.n > 1) {
      const cs = st.curve.map(function (v) { return { o: v, h: v, l: v, c: v }; });
      h += '<div class="fig"><figcaption><b>Account value after each trade</b></figcaption>' + MP.ui.svg({ candles: cs, lineOnly: true, overlays: [{ values: st.curve, color: '#2563eb' }], hlines: [{ price: a.start, text: '', color: '#64748b' }], height: 140, padR: 64, axis: true }) + '</div>';
    }
    h += t.length ? '<div class="tscroll"><table class="tlog"><tr><th>Chart</th><th>Setup</th><th>Side</th><th>Qty</th><th>Entry</th><th>Exit</th><th>Why</th><th>P&amp;L</th><th>R</th></tr>' + t.slice(0, 50).map(function (x) {
      return '<tr><td>' + esc(x.sym) + ' ' + esc(x.tf || '') + '<br><span class="small muted">' + esc(x.inT) + '</span>' + (x.plan ? '<br><span class="small muted">' + esc(x.plan) + '</span>' : '') + '</td><td>' + esc(x.setupName || '–') + ((x.tags || []).length ? '<br><span class="small bad">' + esc(x.tags.join(', ')) + '</span>' : '') + '</td><td>' + (x.side > 0 ? 'Buy' : 'Short') + '</td><td>' + x.qty + '</td><td>' + PR.px(x.entry) + '</td><td>' + PR.px(x.exit) +
        '</td><td>' + esc(x.why) + '</td><td class="' + (x.pnl >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + (x.pnl >= 0 ? '+' : '') + PR.money(x.pnl) + '</td><td>' + (x.r != null ? x.r.toFixed(2) : '–') + '</td></tr>';
    }).join('') + '</table></div>' : '<p class="muted">No trades yet. Your trades and stats from every replay collect here.</p>';
    if (t.length) h += MP.edge.luckHtml(t.map(function (x) { return x.r; }), 'Replay account: skill or luck?');
    return h + '<p><button class="btn ghost small" data-act="reset">Reset account to ₹1,00,000</button></p>';
  }
  function wireHistory(el) {
    const b = MP.ui.$('[data-act=reset]', el);
    if (b) b.onclick = function () {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to clear all replay trades'; return; }
      const a = acct(); saveAcct({ v: 1, start: START_CASH, cash: START_CASH, trades: [], sessions: a.sessions, resets: (a.resets || []).concat([{ day: MP.progress.today(), trades: a.trades.length, pnl: statsOf(a).pnl }]) });
      MP.ui.toast('Replay account reset'); setup(el);
    };
  }

  /* Walk candles from index `from` (filled at its open) with a stop and target; stop counts first on a candle that touches both.
     Returns the exit price (or the close at maxJ). */
  function walk(B, from, side, stop, target, maxJ) {
    for (let q = from; q <= maxJ; q++) {
      const k = B[q];
      if (side > 0) { if (k.l <= stop) return Math.min(stop, k.o); if (k.h >= target) return q > from ? Math.max(target, k.o) : target; }
      else { if (k.h >= stop) return Math.max(stop, k.o); if (k.l <= target) return q > from ? Math.min(target, k.o) : target; }
    }
    return B[maxJ].c;
  }
  /* What-ifs for a finished trade, in R before charges. Uses candles after the trade, so only shown after the replay ends. */
  function postReview(B, t, base) {
    const per = Math.abs(t.entry - t.stop0); if (!per) return null;
    const H = base === '1h' ? 70 : 10, maxJ = Math.min(B.length - 1, t.outJ + Math.max(H, t.bars));
    const R = function (px) { return Math.round((px - t.entry) * t.side / per * 100) / 100; };
    let best = -Infinity, hit = false;
    for (let q = t.outJ + 1; q <= Math.min(B.length - 1, t.outJ + H); q++) {
      best = Math.max(best, t.side > 0 ? B[q].h : -B[q].l);
      if (t.side > 0 ? B[q].h >= t.target0 : B[q].l <= t.target0) hit = true;
    }
    return { keep: R(walk(B, t.inJ, t.side, t.stop0, t.target0, maxJ)), fixed2: R(walk(B, t.inJ, t.side, t.stop0, t.entry + 2 * per * t.side, maxJ)),
      after: isFinite(best) ? R(t.side > 0 ? best : -best) : null, hitTarget: hit };
  }

  /* ================= the replay ================= */
  function play(el, s) {
    const Dd = stamp(MP.market.get(s.sym, '1d').cs);
    const Hh = s.base === '1h' ? stamp(MP.market.get(s.sym, '1h').cs) : null;
    const B = Hh || Dd; /* base candles: the clock */
    const dayIndex = {}; Dd.forEach(function (c, i) { dayIndex[dayOf(c)] = i; });
    let auto = null, showInd = false, chart = null;

    /* Candles of a timeframe up to the clock (the last one may still be forming). */
    function series(tf) {
      const now = B[s.cur];
      if (s.base === '1d') { const d = Dd.slice(0, s.cur + 1); return tf === '1W' ? agg(d, weekOf) : d; }
      if (tf === '1H') return Hh.slice(0, s.cur + 1);
      if (tf === '4H') return agg(Hh.slice(0, s.cur + 1), fourOf);
      /* daily: completed days from the daily file, today's candle from the hourly ones so far */
      const today = dayOf(now);
      let k = dayIndex[today]; if (k == null) { k = Dd.length; while (k > 0 && dayOf(Dd[k - 1]) >= today) k--; }
      const days = Dd.slice(0, k);
      let j = s.cur; while (j > 0 && dayOf(Hh[j - 1]) === today) j--;
      const part = agg(Hh.slice(j, s.cur + 1), dayOf);
      part.forEach(function (c) { c.t = today; c.ts = tsOf(today); });
      const d = days.concat(part);
      return tf === '1W' ? agg(d, weekOf) : d;
    }
    const keyFn = { '1W': weekOf, '1D': dayOf, '4H': fourOf, '1H': function (c) { return c.t; } };
    function tfOk(tf) { return s.base === '1h' || tf === '1D' || tf === '1W'; }

    function equityNow() {
      let eq = statsOf(acct()).eq;
      if (s.pos) eq += (B[s.cur].c - s.pos.entry) * s.pos.qty * s.pos.side;
      return eq;
    }
    /* Market orders fill this much worse (playbook slippage). */
    function slipped(price, side) { const sl = (MP.playbook.get().costs.slip || 0) / 100; return Math.round(price * (1 + side * sl) * 100) / 100; }
    function closeTrade(raw, why, j) {
      const p = s.pos, a = acct(), pb = MP.playbook.get();
      const price = why === 'Target' ? raw : slipped(raw, -p.side);
      const per = Math.abs(p.entry - (p.stop0 != null ? p.stop0 : p.stop)), risk = per * p.qty;
      const gross = (price - p.entry) * p.qty * p.side;
      /* Shorts in the cash market are intraday only in India; hourly trades closed the same day are intraday too. */
      const product = p.side < 0 || (s.base === '1h' && B[p.i].t.slice(0, 10) === B[j].t.slice(0, 10)) ? 'MIS' : 'CNC';
      const costs = pb.costs.on ? MP.playbook.charges(product, p.side, p.qty, p.entry) + MP.playbook.charges(product, -p.side, p.qty, price) : 0;
      const pnl = gross - costs;
      let hi = -Infinity, lo = Infinity;
      for (let q = p.i; q <= j; q++) { hi = Math.max(hi, B[q].h); lo = Math.min(lo, B[q].l); }
      const mfe = per ? Math.max(0, (p.side > 0 ? hi - p.entry : p.entry - lo) / per) : null, mae = per ? Math.max(0, (p.side > 0 ? p.entry - lo : hi - p.entry) / per) : null;
      const tags = [];
      if (!p.setup) tags.push('No setup');
      if (p.total && p.ticked < p.total) tags.push('Skipped rules');
      if (p.widened) tags.push('Widened stop');
      if (p.revenge) tags.push('Revenge trade');
      const tr = { sym: s.sym, tf: s.tf, side: p.side, qty: p.qty, entry: p.entry, exit: price, stop: p.stop, target: p.target, stop0: p.stop0, target0: p.target0 != null ? p.target0 : p.target,
        inT: B[p.i].t, outT: B[j].t, inJ: p.i, outJ: j, base: s.base,
        bars: j - p.i, why: why, gross: Math.round(gross * 100) / 100, costs: Math.round(costs * 100) / 100, slip: Math.round(Math.abs(price - raw) * p.qty * 100) / 100 + (p.slip || 0),
        pnl: Math.round(pnl * 100) / 100, r: risk ? Math.round(pnl / risk * 100) / 100 : null, riskPct: p.riskPct, plan: p.plan || '',
        setup: p.setup || null, setupName: p.setupName || '', ticked: p.ticked || 0, total: p.total || 0, conf: p.conf || null, tags: tags,
        mfe: mfe != null ? Math.round(mfe * 100) / 100 : null, mae: mae != null ? Math.round(mae * 100) / 100 : null, regime: s.regime || null, mood: s.mood || 'any', event: s.event || null };
      a.trades.push(tr); a.cash = statsOf(a).eq; saveAcct(a);
      s.log.push({ j: j, text: (why === 'Target' ? '🎯 ' : why === 'Stop' ? '🛑 ' : '') + why + ' at ' + PR.px(price) + ': ' + (pnl >= 0 ? '+' : '') + PR.money(pnl) + (tr.r != null ? ' (' + tr.r.toFixed(2) + 'R)' : '') + (costs ? ', after ' + PR.money(costs) + ' charges' : '') });
      s.pos = null;
      if (pnl > 0) MP.progress.addXp(5);
      MP.ui.toast((pnl >= 0 ? 'Profit ' : 'Loss ') + PR.money(Math.abs(pnl)) + (tr.r != null ? ' · ' + tr.r.toFixed(2) + 'R' : ''));
      reviewPanel(a.trades.length - 1, tr);
    }
    /* After a trade: MFE/MAE and mistake tags (auto ones pre-ticked). */
    function reviewPanel(idx, tr) {
      const box = MP.ui.$('#rform', el); if (!box) return;
      box.innerHTML = '<div class="rp-review"><b>Trade closed: <span class="' + (tr.pnl >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + (tr.r != null ? (tr.r >= 0 ? '+' : '') + tr.r.toFixed(2) + 'R' : PR.money(tr.pnl)) + '</span></b>' +
        (tr.mfe != null ? ' · best open profit ' + tr.mfe.toFixed(2) + 'R (MFE) · worst open loss ' + tr.mae.toFixed(2) + 'R (MAE)' : '') +
        (tr.costs ? ' · charges ' + PR.money(tr.costs) : '') + (tr.slip ? ' · slippage ' + PR.money(tr.slip) : '') +
        '<p class="small">Be honest: tick any mistake. The process score counts trades with a setup and no mistakes.' + (tr.tags.length ? ' The replay already spotted: <b>' + esc(tr.tags.join(', ')) + '</b>.' : '') + '</p>' +
        MP.playbook.tagBoxes(tr.tags) + '<p><button class="btn ghost small" data-rv="done">Done</button></p></div>';
      box.onchange = function (e) {
        const cb = e.target.closest('[data-tag]'); if (!cb) return;
        const a = acct(), t = a.trades[idx]; if (!t) return;
        t.tags = (t.tags || []).filter(function (g) { return g !== cb.dataset.tag; }); if (cb.checked) t.tags.push(cb.dataset.tag);
        saveAcct(a);
      };
      box.onclick = function (e) { if (e.target.closest('[data-rv]')) { box.innerHTML = ''; box.onchange = box.onclick = null; } };
    }
    /* Trading limits from the playbook. Returns why a new trade is blocked, or ''. */
    function blocked() {
      const g = MP.playbook.get().guard, a = acct();
      const mine = a.trades.slice(s.n0 != null ? s.n0 : a.trades.length);
      if (g.maxTrades && mine.length >= g.maxTrades) return 'You reached your limit of ' + g.maxTrades + ' trades for this replay.';
      const eq0 = s.eq0 || statsOf(a).eq;
      if (g.maxLossPct && (eq0 - equityNow()) / eq0 * 100 >= g.maxLossPct) return 'You are down ' + ((eq0 - equityNow()) / eq0 * 100).toFixed(1) + '% this replay: your daily loss limit is ' + g.maxLossPct + '%. Stop here and review.';
      if (g.cooldown && mine.length >= 2) {
        const l1 = mine[mine.length - 1], l2 = mine[mine.length - 2];
        if (l1.pnl < 0 && l2.pnl < 0 && l1.outJ != null) {
          const wait = l1.outJ + g.cooldown - s.cur;
          if (wait > 0) return 'Two losses in a row: take a breath. New trades open again in ' + MP.ui.plural(wait, 'candle') + '.';
        }
      }
      return '';
    }
    /* One base candle forward: fill a waiting order, then check stop and target. */
    function stepBase() {
      if (s.cur >= s.end) return false;
      s.cur++;
      const k = B[s.cur];
      if (s.order) {
        const o = s.order; s.order = null;
        const entry = slipped(k.o, o.side);
        const bad = o.side > 0 ? (o.stop >= entry || o.target <= entry) : (o.stop <= entry || o.target >= entry);
        if (bad) s.log.push({ j: s.cur, text: 'Order cancelled: price opened at ' + PR.px(entry) + ', past your stop or target.' });
        else {
          const qty = sizeFor(equityNow(), o.riskPct, entry, o.stop);
          if (qty < 1) s.log.push({ j: s.cur, text: 'Order cancelled: the risk is too small for even 1 share.' });
          else { s.pos = { side: o.side, qty: qty, entry: entry, stop: o.stop, stop0: o.stop, target: o.target, target0: o.target, i: s.cur, riskPct: o.riskPct, plan: o.plan,
            setup: o.setup, setupName: o.setupName, ticked: o.ticked, total: o.total, conf: o.conf, revenge: o.revenge, slip: Math.round(Math.abs(entry - k.o) * qty * 100) / 100 }; s.log.push({ j: s.cur, text: (o.side > 0 ? 'Bought ' : 'Shorted ') + qty + ' at ' + PR.px(entry) + ' (next open)' }); }
        }
      }
      if (s.pos) {
        const p = s.pos;
        if (p.side > 0) {
          if (k.o <= p.stop) closeTrade(k.o, 'Stop', s.cur); else if (k.o >= p.target) closeTrade(k.o, 'Target', s.cur);
          else if (k.l <= p.stop) closeTrade(p.stop, 'Stop', s.cur); else if (k.h >= p.target) closeTrade(p.target, 'Target', s.cur);
        } else {
          if (k.o >= p.stop) closeTrade(k.o, 'Stop', s.cur); else if (k.o <= p.target) closeTrade(k.o, 'Target', s.cur);
          else if (k.h >= p.stop) closeTrade(p.stop, 'Stop', s.cur); else if (k.l <= p.target) closeTrade(p.target, 'Target', s.cur);
        }
      }
      return true;
    }
    /* One candle of the chart's timeframe forward (stops early if a trade closes). */
    function stepView() {
      const key = keyFn[s.tf] || keyFn['1D'];
      const had = !!s.pos;
      if (!stepBase()) return false;
      while (s.cur < s.end && key(B[s.cur + 1]) === key(B[s.cur])) { stepBase(); if (had && !s.pos) break; }
      return true;
    }

    /* ---------- build chart data ---------- */
    function chartData() {
      const cs = series(s.tf);
      const cl = cs.map(function (c) { return c.c; });
      const intraday = s.tf === '4H' || s.tf === '1H';
      const d = { candles: cs, intraday: intraday, overlays: [], fills: [], panes: [], legend: [], volume: false, hlines: [], markers: [], drawings: s.draws };
      s.ind.forEach(function (it) {
        const p = it.p;
        if (it.type === 'sma' || it.type === 'ema') { d.overlays.push({ values: MP.ind[it.type](cl, p.n), color: it.color }); d.legend.push({ text: IND[it.type].name + ' ' + p.n, color: it.color }); }
        if (it.type === 'bb') { const b = MP.ind.bollinger(cl, p.n, p.k); d.overlays.push({ values: b.upper, color: it.color, dash: true }, { values: b.mid, color: it.color, width: 1 }, { values: b.lower, color: it.color, dash: true }); d.fills.push({ upper: b.upper, lower: b.lower, color: it.color }); d.legend.push({ text: 'BB ' + p.n + ' ' + p.k, color: it.color }); }
        if (it.type === 'st') {
          const t = MP.ind.supertrend(cs, p.n, p.m);
          d.overlays.push({ values: t.line.map(function (v, i) { return t.dir[i] === 1 ? v : null; }), color: '#16a34a', width: 1.6 }, { values: t.line.map(function (v, i) { return t.dir[i] === -1 ? v : null; }), color: '#e11d48', width: 1.6 });
          d.legend.push({ text: 'SuperTrend ' + p.n + ' ' + p.m, color: it.color });
        }
        if (it.type === 'vwap' && intraday) { d.overlays.push({ values: MP.ind.vwap(cs), color: it.color }); d.legend.push({ text: 'VWAP', color: it.color }); }
        if (it.type === 'rsi') d.panes.push({ type: 'rsi', values: MP.ind.rsi(cl, p.n), lo: p.lo, hi: p.hi, color: it.color, title: 'RSI ' + p.n });
        if (it.type === 'macd') { const m = MP.ind.macd(cl, p.f, p.s, p.g); d.panes.push({ type: 'macd', macd: m.macd, signal: m.signal, hist: m.hist, title: 'MACD ' + p.f + ' ' + p.s + ' ' + p.g }); }
        if (it.type === 'vol') d.volume = true;
      });
      const o = s.pos || s.order;
      if (o) {
        if (s.pos) d.hlines.push({ price: s.pos.entry, color: '#2563eb', text: 'Entry', dash: false });
        d.hlines.push({ price: o.stop, color: '#e11d48', text: 'Stop' }, { price: o.target, color: '#16a34a', text: 'Target' });
      }
      if (s.pos) d.markers.push({ ts: tsOf(B[s.pos.i].t), text: s.pos.side > 0 ? 'B' : 'S', color: '#2563eb', below: s.pos.side > 0 });
      return d;
    }

    /* ---------- page ---------- */
    el.innerHTML = '<div class="rp-top" id="rtop"></div>' +
      '<div class="rp-bar"><div class="seg" id="rtf">' + TFS.map(function (t) { return '<button data-tf="' + t[0] + '" title="' + t[1] + '">' + t[0] + '</button>'; }).join('') + '</div>' +
      '<div class="seg tools" id="rtools">' + [['pan', '✋', 'Move the chart'], ['h', '―', 'Horizontal line (1 tap)'], ['trend', '╱', 'Trendline (2 taps)'], ['fib', 'Fib', 'Fibonacci retracement: tap the start, then the end of the move'], ['rect', '▭', 'Zone (2 corners)'], ['erase', '⌫', 'Erase: tap a drawing']]
        .map(function (t) { return '<button data-tool="' + t[0] + '" title="' + t[2] + '" aria-label="' + t[2] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<button class="btn ghost small" data-act="clear" title="Remove all drawings">Clear drawings</button><button class="btn ghost small" data-act="ind">Indicators</button></div>' +
      '<div id="rind" hidden></div><div class="rp-chart" id="rch"></div><p class="small muted" id="rhint"></p>' +
      '<div class="rp-ctrl" id="rctrl"></div><div id="rpos"></div><div id="rform"></div><div id="rlog"></div>';
    chart = MP.RChart(MP.ui.$('#rch', el), {
      hidden: function () { return s.hidden; },
      onAdd: function (d) { s.draws.push(d); refreshChart(true); drawTop(); save(); },
      onErase: function (k) { s.draws.splice(k, 1); refreshChart(true); drawTop(); save(); }
    });
    function save() { MP.store.set('replay', s); }
    function refreshChart(keep) { chart.setData(chartData(), keep); }

    function drawTop() {
      const k = B[s.cur], eq = equityNow(), left = s.end - s.cur;
      MP.ui.$('#rtop', el).innerHTML = '<span>' + (s.hidden ? 'Hidden chart' : '<b>' + esc(s.sym) + '</b>') + '</span><span>Now <b>' + esc(s.hidden ? k.t.slice(5) : k.t) + '</b></span>' +
        '<span>Price <b>' + PR.px(k.c) + '</b></span><span>Account <b>' + PR.money(eq) + '</b></span><span class="muted">' + left + ' ' + (s.base === '1h' ? 'hours' : 'days') + ' left</span>';
      MP.ui.$$('#rtf button', el).forEach(function (b) { b.classList.toggle('on', b.dataset.tf === s.tf); b.disabled = !tfOk(b.dataset.tf); b.title = tfOk(b.dataset.tf) ? '' : 'Hourly data covers the last 2 years only: start a replay with "Last 2 years" to use it'; });
      MP.ui.$$('#rtools button', el).forEach(function (b) { b.classList.toggle('on', b.dataset.tool === chart.tool()); });
      const tips = { pan: 'Drag to scroll back. Scroll or pinch to zoom. Double-click to return to now. Tap a candle to read it.', h: 'Tap the chart where the line should go.', trend: 'Tap two points.', fib: 'Tap the start of the move, then its end (low then high for a rise). Levels 23.6, 38.2, 50, 61.8 and 78.6%.', rect: 'Tap two opposite corners of the zone.', erase: 'Tap a drawing to remove it.' };
      MP.ui.$('#rhint', el).textContent = tips[chart.tool()] + (s.draws.length ? ' · ' + MP.ui.plural(s.draws.length, 'drawing') : '');
    }
    function drawCtrl() {
      const left = s.end - s.cur, k = B[s.cur], stop = !s.pos && !s.order ? blocked() : '';
      MP.ui.$('#rctrl', el).innerHTML = (left > 0 ? '<button class="btn" data-act="next">Next ' + s.tf + ' ▶</button><button class="btn ghost" data-act="next5">+5 ▶▶</button>' +
        '<button class="btn ghost" data-act="auto">' + (auto ? '⏸ Pause' : '▶ Auto') + '</button><span class="jump"><input type="number" id="rjump" min="1" max="500" value="10" aria-label="Candles to skip"><button class="btn ghost small" data-act="jump">Skip ahead</button></span>' : '') +
        (!s.pos && !s.order && left > 0 ? (stop ? '<span class="rp-block">🛑 ' + esc(stop) + '</span>' : '<button class="btn buy" data-act="buy">Buy</button><button class="btn sell" data-act="sell">Sell short</button>') : '') +
        (s.pos ? '<button class="btn ghost" data-act="exit">Close at ' + PR.px(k.c) + '</button>' : '') +
        '<button class="btn ghost" data-act="end">' + (left > 0 ? 'End replay' : 'See results') + '</button>';
      let h = '';
      if (s.pos) {
        const p = s.pos, open = (k.c - p.entry) * p.qty * p.side, risk = Math.abs(p.entry - (p.stop0 != null ? p.stop0 : p.stop)) * p.qty;
        h = '<div class="rp-pos' + (p.side < 0 ? ' short' : '') + '"><b>' + (p.side > 0 ? 'Long' : 'Short') + ' ' + p.qty + '</b> from ' + PR.px(p.entry) + ' · stop ' + PR.px(p.stop) + ' · target ' + PR.px(p.target) +
          ' · open P&amp;L <span class="' + (open >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + (open >= 0 ? '+' : '') + PR.money(open) + (risk ? ' (' + (open / risk).toFixed(2) + 'R)' : '') + '</span> <button class="btn ghost small" data-act="modify">Move stop/target</button></div>';
      } else if (s.order) {
        h = '<div class="rp-pos' + (s.order.side < 0 ? ' short' : '') + '">Order waiting: ' + (s.order.side > 0 ? 'buy' : 'short') + ' at the next open, stop ' + PR.px(s.order.stop) + ', target ' + PR.px(s.order.target) + '. <button class="btn ghost small" data-act="cancel">Cancel</button></div>';
      }
      MP.ui.$('#rpos', el).innerHTML = h;
      MP.ui.$('#rlog', el).innerHTML = s.log.length ? '<details class="small"' + (s.log.length < 6 ? ' open' : '') + '><summary>Trade log (' + s.log.length + ')</summary><ul>' + s.log.slice().reverse().map(function (l) { return '<li>' + esc(B[l.j].t.slice(5)) + ' · ' + esc(l.text) + '</li>'; }).join('') + '</ul></details>' : '';
    }
    function update(keep) { refreshChart(keep); drawTop(); drawCtrl(); save(); }

    /* ---------- indicator panel ---------- */
    function indPanel() {
      const box = MP.ui.$('#rind', el);
      box.hidden = !showInd;
      if (!showInd) return;
      box.innerHTML = '<div class="indp">' + s.ind.map(function (it, k) {
        const T = IND[it.type];
        return '<div class="indrow" data-k="' + k + '"><b style="color:' + (it.color || 'inherit') + '">' + T.name + '</b>' +
          T.params.map(function (pp) { return '<label>' + pp[1] + ' <input type="number" data-p="' + pp[0] + '" min="' + pp[2] + '" max="' + pp[3] + '" step="' + pp[4] + '" value="' + it.p[pp[0]] + '"></label>'; }).join('') +
          (it.type === 'vwap' ? '<span class="small muted">shows on 4H and 1H</span>' : '') +
          '<button class="btn ghost small" data-del="' + k + '" aria-label="Remove">✕</button></div>';
      }).join('') +
        (s.ind.length < MAX_IND ? '<div class="indrow"><select id="radd"><option value="">+ Add indicator…</option>' + Object.keys(IND).map(function (k) { return '<option value="' + k + '">' + IND[k].name + '</option>'; }).join('') + '</select></div>' : '') +
        '<p class="small muted">Set any value within its range (for example SMA 2 to 250). Up to ' + MAX_IND + ' indicators; they apply on every timeframe.</p></div>';
      box.oninput = function (e) {
        const inp = e.target.closest('[data-p]'); if (!inp) return;
        const k = +inp.closest('.indrow').dataset.k, it = s.ind[k], pp = IND[it.type].params.find(function (q) { return q[0] === inp.dataset.p; });
        let v = parseFloat(inp.value); if (isNaN(v)) return;
        v = Math.max(pp[2], Math.min(pp[3], v));
        it.p[pp[0]] = v; refreshChart(true); save();
      };
      box.onclick = function (e) {
        const d = e.target.closest('[data-del]'); if (!d) return;
        s.ind.splice(+d.dataset.del, 1); indPanel(); refreshChart(true); save();
      };
      box.onchange = function (e) {
        const inp = e.target.closest('[data-p]'); if (!inp) return;
        const it = s.ind[+inp.closest('.indrow').dataset.k];
        if (it && +inp.value !== it.p[inp.dataset.p]) { inp.value = it.p[inp.dataset.p]; MP.ui.toast('Kept within the allowed range'); }
      };
      const add = MP.ui.$('#radd', box);
      if (add) add.onchange = function () {
        const t = add.value; if (!t) return;
        if (t === 'vol' && s.ind.some(function (x) { return x.type === 'vol'; })) { add.value = ''; return; }
        const used = s.ind.map(function (x) { return x.color; });
        s.ind.push({ type: t, p: JSON.parse(JSON.stringify(IND[t].def)), color: PALETTE.find(function (c) { return used.indexOf(c) < 0; }) || PALETTE[0] });
        indPanel(); refreshChart(true); save();
      };
    }

    /* ---------- setup picker for the order form ---------- */
    function rulesHtml(id) {
      const st = MP.playbook.setup(id);
      if (!st) return '<p class="small muted">No setup: the trade will be tagged "No setup". Fine for exploring, but it will not count as a clean trade.</p>';
      return '<p class="small">Tick each rule that is met <b>right now</b>:</p><div class="rp-rules">' + st.rules.map(function (r, k) { return '<label><input type="checkbox" data-rule="' + k + '"> ' + esc(r) + '</label>'; }).join('') + '</div>';
    }
    function setupFields(side) {
      const list = MP.playbook.get().setups.filter(function (x) { return x.side === 'both' || (x.side === 'long') === (side > 0); });
      return '<label>Setup<select id="fsetup">' + list.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>'; }).join('') + '<option value="">No setup</option></select></label>' +
        '<label>Confidence<select id="fconf"><option value="">–</option><option value="low">Low</option><option value="mid">Medium</option><option value="high">High</option></select></label>' +
        '<div class="full" id="frules">' + rulesHtml(list.length ? list[0].id : '') + '</div>' +
        '<p class="full small muted"><a href="#playbook/setups">Edit your setups</a></p>';
    }

    /* ---------- order form ---------- */
    function orderForm(side, modify) {
      const k = B[s.cur], cs = series(s.tf);
      const last3 = cs.slice(-3);
      const swing = side > 0 ? Math.min.apply(null, last3.map(function (c) { return c.l; })) : Math.max.apply(null, last3.map(function (c) { return c.h; }));
      const p = modify ? s.pos : null;
      const stop0 = p ? p.stop : +(side > 0 ? swing * 0.998 : swing * 1.002).toFixed(2);
      const tgt0 = p ? p.target : +(k.c + (k.c - stop0) * 2).toFixed(2);
      const box = MP.ui.$('#rform', el);
      box.innerHTML = '<div class="rp-form"><label>Stop loss<input type="number" step="0.05" id="fsl" value="' + stop0 + '"></label><label>Target<input type="number" step="0.05" id="ftg" value="' + tgt0 + '"></label>' +
        (modify ? '' : '<label>Risk per trade<select id="frisk"><option value="0.5">0.5% of account</option><option value="1" selected>1% of account</option><option value="2">2% of account</option></select></label>' +
          setupFields(side) +
          '<label class="full">Why this trade? (optional, saved with it)<input type="text" id="fplan" maxlength="120" placeholder="e.g. hammer at support on 1D, RSI oversold"></label>') +
        '<div class="full" id="fcalc"></div><div class="full"><button class="btn ' + (side > 0 ? 'buy' : 'sell') + '" id="fgo">' + (modify ? 'Save' : side > 0 ? 'Place buy order' : 'Place short order') + '</button> <button class="btn ghost" id="fx">Cancel</button></div>' +
        (modify ? '' : '<p class="full small muted">The stop starts just past the last 3 candles on this timeframe and the target at 2× the risk. Change them to your own levels.</p>') + '</div>';
      const ref = modify ? s.pos.entry : k.c;
      function calc() {
        const sl = +MP.ui.$('#fsl', box).value, tg = +MP.ui.$('#ftg', box).value, rp = modify ? s.pos.riskPct : +MP.ui.$('#frisk', box).value;
        const cmp = k.c;
        const ok = side > 0 ? sl < cmp && tg > cmp : sl > cmp && tg < cmp;
        const qty = modify ? s.pos.qty : ok ? sizeFor(equityNow(), rp, k.c, sl) : 0;
        const rr = ok ? Math.abs(tg - ref) / Math.abs(ref - sl) : 0;
        MP.ui.$('#fcalc', box).innerHTML = ok ? (modify ? '' : 'About <b>' + qty + '</b> shares (risking ' + PR.money(qty * Math.abs(k.c - sl)) + ', ' + rp + '% of the account) · ') + 'reward to risk <b class="' + (rr >= 1.5 ? 'good' : 'bad') + '">' + rr.toFixed(2) + '</b>' + (rr < 1.5 ? ' (Varsity wants at least 1.5)' : '') :
          '<span class="bad">For a ' + (side > 0 ? 'long, the stop must be below and the target above' : 'short, the stop must be above and the target below') + ' the current price (' + PR.px(cmp) + ').</span>';
        MP.ui.$('#fgo', box).disabled = !ok || qty < 1;
      }
      MP.ui.$$('input,select', box).forEach(function (q) { q.oninput = calc; });
      box.onchange = box.onclick = null;
      const ssel = MP.ui.$('#fsetup', box);
      if (ssel) ssel.onchange = function () { MP.ui.$('#frules', box).innerHTML = rulesHtml(ssel.value); };
      calc();
      MP.ui.$('#fx', box).onclick = function () { box.innerHTML = ''; };
      MP.ui.$('#fgo', box).onclick = function () {
        if (modify) {
          const ns = +MP.ui.$('#fsl', box).value;
          if (s.pos.side > 0 ? ns < s.pos.stop : ns > s.pos.stop) { s.pos.widened = true; MP.ui.toast('Stop moved further away: tagged "Widened stop"'); }
          s.pos.stop = ns; s.pos.target = +MP.ui.$('#ftg', box).value; s.log.push({ j: s.cur, text: 'Moved stop to ' + PR.px(s.pos.stop) + ', target to ' + PR.px(s.pos.target) }); box.innerHTML = ''; update(true); return; }
        const sid = MP.ui.$('#fsetup', box).value, st = MP.playbook.setup(sid), rb = MP.ui.$$('[data-rule]', box);
        const rp = +MP.ui.$('#frisk', box).value, a = acct(), last = a.trades.slice(s.n0 != null ? s.n0 : a.trades.length).pop();
        s.order = { side: side, stop: +MP.ui.$('#fsl', box).value, target: +MP.ui.$('#ftg', box).value, riskPct: rp, plan: MP.ui.$('#fplan', box).value.trim(),
          setup: st ? st.id : null, setupName: st ? st.name : '', total: rb.length, ticked: rb.filter(function (c) { return c.checked; }).length, conf: MP.ui.$('#fconf', box).value || null,
          revenge: !!(last && last.pnl < 0 && last.outJ != null && s.cur - last.outJ <= 3 && rp > (last.riskPct || 0)) };
        box.innerHTML = '';
        stepBase(); update(true);
      };
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function finish() {
      stopAuto();
      if (s.pos) closeTrade(B[s.cur].c, 'Replay ended', s.cur);
      const a = acct(); a.sessions = (a.sessions || 0) + 1;
      MP.store.set('replay', null);
      const mine = a.trades.filter(function (t) { return t.sym === s.sym && t.inT >= B[s.start].t && t.inT <= B[s.cur].t; });
      mine.forEach(function (t) { if (t.inJ != null && B[t.inJ] && B[t.inJ].t === t.inT) t.post = postReview(B, t, s.base); });
      saveAcct(a);
      const pnl = mine.reduce(function (x, t) { return x + t.pnl; }, 0);
      const move = (B[s.cur].c - B[s.start].c) / B[s.start].c * 100;
      if (chart) chart.destroy();
      const di = dayIndex[dayOf(B[s.cur])] != null ? dayIndex[dayOf(B[s.cur])] : Dd.length - 1, d0 = dayIndex[dayOf(B[s.start])] || 0;
      const sp = PR.spec(Dd, Math.max(0, d0 - 40), di, { height: 220, highlight: [[d0, di]] });
      el.innerHTML = '<div class="result"><div class="big">' + (pnl >= 0 ? '+' : '') + PR.money(pnl) + '</div><p>' + MP.ui.plural(mine.length, 'trade') + ' in this replay. Buy and hold over the same time would have moved ' + (move >= 0 ? '+' : '') + move.toFixed(1) + '%.</p></div>' +
        '<div class="svgwrap">' + MP.ui.svg(sp) + '</div>' + PR.reveal(MP.market.get(s.sym, '1d'), Math.max(0, d0 - 40), di) +
        (s.regime ? '<p class="src">Market mood of this stretch: <b>' + esc(MP.regime.name(s.regime === 'event' ? 'event' : s.regime)) + '</b>' + (s.event ? ' (' + esc(s.event) + ')' : '') + '</p>' : '') +
        exitReviewHtml(mine) +
        '<p><button class="btn" data-act="again">New replay</button></p><div class="kpis">' + kpis(statsOf(a)) + '</div>' + historyBlock(a);
      el.onclick = null;
      MP.ui.$('[data-act=again]', el).onclick = function () { setup(el); };
      wireHistory(el);
      MP.progress.addXp(5);
      PR.finish('replay', Math.round(pnl), 0);
      MP.ui.refresh();
    }

    function exitReviewHtml(ts) {
      const rv = ts.filter(function (t) { return t.post; });
      if (!rv.length) return '';
      const f = function (x) { return x == null ? '–' : (x >= 0 ? '+' : '') + x.toFixed(2) + 'R'; };
      return '<h2>Exit review</h2><p class="small muted">Now that the future is visible: what each trade made, against leaving your first stop and target alone and a plain 2R target. "After exit" is the best price reached in the ' + (s.base === '1h' ? '70 hours' : '10 days') + ' after you were out.</p>' +
        '<div class="tscroll"><table class="tlog"><tr><th>Trade</th><th>You got</th><th>MFE / MAE</th><th>Left alone</th><th>Plain 2R</th><th>After exit</th><th>Lesson</th></tr>' + rv.map(function (t) {
          const p = t.post;
          let lesson = '';
          if (t.why === 'Closed by you' && p.keep > t.r + 0.3) lesson = 'Closed early: leaving it alone paid ' + f(p.keep - t.r) + ' more.';
          else if (t.why === 'Closed by you' && p.keep < t.r - 0.3) lesson = 'Good exit: the plan would have done worse.';
          else if (t.why === 'Stop' && p.hitTarget) lesson = 'Stopped, then the target was hit: was the stop inside normal noise?';
          else if (t.mfe >= 1 && t.r < 0) lesson = 'Was +' + t.mfe.toFixed(1) + 'R in profit, then lost: consider a trailing or breakeven stop.';
          else if (t.why === 'Target' && p.after > 2) lesson = 'Target hit, and price kept going: a trailing stop could have caught more.';
          return '<tr><td>' + (t.side > 0 ? 'Long ' : 'Short ') + esc(t.inT.slice(5)) + '<br><span class="small muted">' + esc(t.why) + '</span></td><td class="' + (t.r >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + f(t.r) + '</td><td>' + f(t.mfe) + ' / ' + f(-t.mae) + '</td><td>' + f(p.keep) + '</td><td>' + f(p.fixed2) + '</td><td>' + f(p.after) + '</td><td class="small">' + esc(lesson) + '</td></tr>';
        }).join('') + '</table></div>';
    }
    function stopAuto() { if (auto) { clearInterval(auto); auto = null; } }
    el.onclick = function (e) {
      const tfb = e.target.closest('[data-tf]');
      if (tfb && !tfb.disabled) { s.tf = tfb.dataset.tf; update(false); return; }
      const tb = e.target.closest('[data-tool]');
      if (tb) { chart.setTool(tb.dataset.tool); drawTop(); return; }
      const b = e.target.closest('[data-act]'); if (!b || !el.contains(b)) return;
      const act = b.dataset.act;
      if (act === 'next') { stepView(); update(true); }
      if (act === 'next5' || act === 'jump') {
        const n = act === 'next5' ? 5 : Math.max(1, Math.min(500, +MP.ui.$('#rjump', el).value || 1));
        const had = !!s.pos;
        for (let i = 0; i < n; i++) { if (!stepView() || (had && !s.pos)) break; }
        update(true);
      }
      if (act === 'auto') {
        if (auto) stopAuto();
        else auto = setInterval(function () { if (!PR.here(el)) return stopAuto(); if (!stepView()) stopAuto(); update(true); }, 650);
        drawCtrl();
      }
      if (act === 'buy' || act === 'sell') { stopAuto(); drawCtrl(); orderForm(act === 'buy' ? 1 : -1); }
      if (act === 'modify') orderForm(s.pos.side, true);
      if (act === 'cancel') { s.order = null; update(true); }
      if (act === 'exit') { closeTrade(B[s.cur].c, 'Closed by you', s.cur); update(true); }
      if (act === 'end') finish();
      if (act === 'clear') { if (s.draws.length) { s.draws = []; update(true); } }
      if (act === 'ind') { showInd = !showInd; indPanel(); }
    };
    if (!play.keys) {
      play.keys = true;
      document.addEventListener('keydown', function (e) {
        if (/input|select|textarea/i.test(e.target.tagName || '')) return;
        const pm = document.getElementById('pm'); if (!pm) return;
        if (e.key === 'ArrowRight') { const b = pm.querySelector('[data-act=next]'); if (b) { e.preventDefault(); b.click(); } }
        if (e.key === 'Escape') { const b = pm.querySelector('[data-tool=pan]'); if (b) b.click(); }
      });
    }
    update(false);
  }
})();
