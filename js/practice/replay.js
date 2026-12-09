/* Bar replay with paper trading.
   A real chart is revealed one candle at a time. Buy, sell short or wait;
   every order has a stop loss and a target. The virtual account starts at
   ₹1,00,000 and is kept in the MP.store doc 'paper'.

   Fill rules (kept simple and stated on the page):
   - Orders fill at the OPEN of the next candle (you decide after a candle closes).
   - Stop and target are checked on every new candle. If the candle opens past a
     level (a gap), the trade exits at that open. If one candle touches both the
     stop and the target, we assume the stop came first (the cautious choice).
   - No brokerage or taxes yet; one open trade at a time; no leverage.
   The paper doc is built to grow: trades carry every field a later report needs. */
(function () {
  const PR = MP.practice;
  const START_CASH = 100000;
  const VIEW = 80;
  const esc = function (s) { return MP.ui.esc(s); };

  function acct() {
    const a = MP.store.get('paper', null);
    return a && a.v === 1 ? a : { v: 1, start: START_CASH, cash: START_CASH, trades: [], sessions: 0, resets: [] };
  }
  function saveAcct(a) { MP.store.set('paper', a); }
  function saveSession(s) { MP.store.set('replay', s ? { sym: s.sym, tf: s.tf, a: s.a, cur: s.cur, end: s.end, pos: s.pos, order: s.order, log: s.log, hidden: s.hidden, ind: s.ind } : null); }

  /* Account stats over closed trades. */
  function statsOf(a) {
    const t = a.trades || [];
    const wins = t.filter(function (x) { return x.pnl > 0; });
    let eq = a.start, peak = a.start, dd = 0;
    const curve = [a.start];
    t.forEach(function (x) { eq += x.pnl; curve.push(eq); peak = Math.max(peak, eq); dd = Math.max(dd, (peak - eq) / peak * 100); });
    const rs = t.filter(function (x) { return x.r != null; }).map(function (x) { return x.r; });
    const gw = wins.reduce(function (s, x) { return s + x.pnl; }, 0), gl = -t.filter(function (x) { return x.pnl < 0; }).reduce(function (s, x) { return s + x.pnl; }, 0);
    return { n: t.length, win: t.length ? wins.length / t.length * 100 : 0, avgR: rs.length ? rs.reduce(function (s, x) { return s + x; }, 0) / rs.length : 0,
      pnl: eq - a.start, eq: eq, dd: dd, pf: gl ? gw / gl : null, curve: curve };
  }

  function sizeFor(equity, riskPct, entry, stop) {
    if (MP.risk && MP.risk.size) {
      try { const r = MP.risk.size({ capital: equity, riskPct: riskPct, entry: entry, stop: stop }); if (r && r.qty != null) return Math.min(r.qty, Math.floor(equity / entry)); } catch (e) { /* fall back */ }
    }
    const per = Math.abs(entry - stop);
    if (!per) return 0;
    return Math.max(0, Math.min(Math.floor(equity * riskPct / 100 / per), Math.floor(equity / entry)));
  }

  PR.register({
    id: 'replay', section: 'trade', icon: '⏯️', name: 'Bar replay and paper trading',
    desc: 'A real chart, one candle at a time. Buy, sell or wait with a stop loss and target, using a virtual ₹1 lakh.',
    statLine: function () { const s = statsOf(acct()); return s.n ? s.n + ' trades · ' + Math.round(s.win) + '% wins · ' + (s.pnl >= 0 ? '+' : '') + PR.money(s.pnl) : 'Virtual ₹1,00,000 ready'; },
    intro: 'You only see candles up to "now". Orders fill at the next candle\'s open. Stop and target are checked every candle; if one candle hits both, the stop counts first. No brokerage yet.',
    render: function (el) {
      const saved = MP.store.get('replay', null);
      if (saved && saved.sym) return resume(el, saved);
      setup(el);
    }
  });

  function setup(el) {
    const syms = MP.market.symbols('1d');
    const a = acct(), st = statsOf(a);
    el.innerHTML = '<div class="kpis">' + kpis(st) + '</div>' +
      '<div class="rp-form"><label>Timeframe<select id="rtf"><option value="1d">Daily</option><option value="1h">Hourly</option></select></label>' +
      '<label>Chart<select id="rsym"><option value="">Random, hidden until the end</option>' + syms.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select></label>' +
      '<label>Length<select id="rlen"><option value="60">60 candles</option><option value="120" selected>120 candles</option><option value="250">250 candles</option></select></label>' +
      '<div class="full"><button class="btn" id="rgo">Start replay</button></div></div>' + historyBlock(a);
    MP.ui.$('#rgo', el).onclick = function () {
      const tf = MP.ui.$('#rtf', el).value, pick = MP.ui.$('#rsym', el).value, len = +MP.ui.$('#rlen', el).value;
      const list = MP.market.symbols(tf);
      const sym = pick || list[PR.rand(list.length)];
      PR.loading(el);
      MP.market.load(sym, tf).then(function (f) {
        const n = f.cs.length;
        const start = 60 + PR.rand(Math.max(1, n - 60 - len - 1));
        play(el, { sym: sym, tf: tf, a: start, cur: start, end: Math.min(n - 1, start + len), pos: null, order: null, log: [], hidden: !pick, ind: { sma: true, vol: true } });
      }).catch(function (e) { PR.fail(el, e); });
    };
    wireHistory(el);
  }

  function resume(el, s) {
    PR.loading(el, 'Resuming your replay…');
    MP.market.load(s.sym, s.tf).then(function () { play(el, s); }).catch(function () { saveSession(null); setup(el); });
  }

  function kpis(st) {
    return [['Account', PR.money(st.eq)], ['Profit / loss', '<span class="' + (st.pnl >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + (st.pnl >= 0 ? '+' : '') + PR.money(st.pnl) + '</span>'],
      ['Trades', st.n], ['Win rate', st.n ? Math.round(st.win) + '%' : '–'], ['Average R', st.n ? st.avgR.toFixed(2) + 'R' : '–'], ['Max drawdown', st.n ? st.dd.toFixed(1) + '%' : '–']]
      .map(function (k) { return '<div class="kpi"><span>' + k[0] + '</span><b>' + k[1] + '</b></div>'; }).join('');
  }

  function historyBlock(a) {
    const t = (a.trades || []).slice().reverse();
    const st = statsOf(a);
    let h = '<h2>Paper account</h2>';
    if (st.n > 1) {
      const cs = st.curve.map(function (v) { return { o: v, h: v, l: v, c: v }; });
      h += '<div class="fig"><figcaption><b>Account value after each trade</b></figcaption>' + MP.ui.svg({ candles: cs, lineOnly: true, overlays: [{ values: st.curve, color: '#2563eb' }], hlines: [{ price: a.start, text: '', color: '#64748b' }], height: 140, padR: 64, axis: true }) + '</div>';
    }
    h += t.length ? '<div class="tscroll"><table class="tlog"><tr><th>Chart</th><th>Side</th><th>Qty</th><th>Entry</th><th>Exit</th><th>Why</th><th>P&amp;L</th><th>R</th></tr>' + t.slice(0, 50).map(function (x) {
      return '<tr><td>' + esc(x.sym) + ' ' + (x.tf === '1d' ? 'D' : 'H') + '<br><span class="small muted">' + esc(x.inT) + '</span></td><td>' + (x.side > 0 ? 'Buy' : 'Short') + '</td><td>' + x.qty + '</td><td>' + PR.px(x.entry) + '</td><td>' + PR.px(x.exit) +
        '</td><td>' + esc(x.why) + '</td><td class="' + (x.pnl >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + (x.pnl >= 0 ? '+' : '') + PR.money(x.pnl) + '</td><td>' + (x.r != null ? x.r.toFixed(2) : '–') + '</td></tr>';
    }).join('') + '</table></div>' : '<p class="muted">No trades yet. Your trades and stats from every replay collect here.</p>';
    h += '<p><button class="btn ghost small" data-act="reset">Reset account to ₹1,00,000</button></p>';
    return h;
  }
  function wireHistory(el) {
    const b = MP.ui.$('[data-act=reset]', el);
    if (b) b.onclick = function () {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to clear all paper trades'; return; }
      const a = acct(); saveAcct({ v: 1, start: START_CASH, cash: START_CASH, trades: [], sessions: a.sessions, resets: (a.resets || []).concat([{ day: MP.progress.today(), trades: a.trades.length, pnl: statsOf(a).pnl }]) });
      MP.ui.toast('Paper account reset'); setup(el);
    };
  }

  function play(el, s) {
    const f = MP.market.get(s.sym, s.tf), cs = f.cs;
    const cl = PR.closes(cs);
    const ind = {
      s20: PR.sma(cl, 20), s50: PR.sma(cl, 50), bb: MP.ind.bollinger(cl, 20, 2), rsi: MP.ind.rsi(cl, 14), macd: MP.ind.macd(cl), vavg: PR.sma(cs.map(function (c) { return c.v; }), 10)
    };
    const unit = s.tf === '1d' ? 'day' : 'hour';
    let auto = null;
    saveSession(s);

    function equityNow() {
      const a = acct(); let eq = statsOf(a).eq;
      if (s.pos) eq += (cs[s.cur].c - s.pos.entry) * s.pos.qty * s.pos.side;
      return eq;
    }
    function closeTrade(price, why, j) {
      const p = s.pos, a = acct();
      const pnl = (price - p.entry) * p.qty * p.side;
      const risk = Math.abs(p.entry - p.stop) * p.qty;
      const tr = { sym: s.sym, tf: s.tf, side: p.side, qty: p.qty, entry: p.entry, exit: price, stop: p.stop, target: p.target, inT: cs[p.i].t, outT: cs[j].t,
        bars: j - p.i, why: why, pnl: Math.round(pnl * 100) / 100, r: risk ? Math.round(pnl / risk * 100) / 100 : null, riskPct: p.riskPct, plan: p.plan || '' };
      a.trades.push(tr); a.cash = statsOf(a).eq; saveAcct(a);
      s.log.push({ j: j, text: (why === 'Target' ? '🎯 ' : why === 'Stop' ? '🛑 ' : '') + why + ' at ' + PR.px(price) + ': ' + (pnl >= 0 ? '+' : '') + PR.money(pnl) + (tr.r != null ? ' (' + tr.r.toFixed(2) + 'R)' : '') });
      s.pos = null;
      if (pnl > 0) MP.progress.addXp(5);
      MP.ui.toast((pnl >= 0 ? 'Profit ' : 'Loss ') + PR.money(Math.abs(pnl)) + (tr.r != null ? ' · ' + tr.r.toFixed(2) + 'R' : ''));
    }
    /* Move forward one candle, filling orders and checking exits. */
    function step() {
      if (s.cur >= s.end) return false;
      s.cur++;
      const k = cs[s.cur];
      if (s.order) {
        const o = s.order; s.order = null;
        const entry = k.o;
        const bad = o.side > 0 ? (o.stop >= entry || o.target <= entry) : (o.stop <= entry || o.target >= entry);
        if (bad) s.log.push({ j: s.cur, text: 'Order cancelled: the candle opened at ' + PR.px(entry) + ', past your stop or target.' });
        else {
          const qty = o.qty || sizeFor(equityNow(), o.riskPct, entry, o.stop);
          if (qty < 1) s.log.push({ j: s.cur, text: 'Order cancelled: the risk is too small for even 1 share at this price.' });
          else {
            s.pos = { side: o.side, qty: qty, entry: entry, stop: o.stop, target: o.target, i: s.cur, riskPct: o.riskPct, plan: o.plan };
            s.log.push({ j: s.cur, text: (o.side > 0 ? 'Bought ' : 'Shorted ') + qty + ' at ' + PR.px(entry) + ' (next open)' });
          }
        }
      }
      if (s.pos) {
        const p = s.pos;
        if (p.side > 0) {
          if (k.o <= p.stop) closeTrade(k.o, 'Stop', s.cur);
          else if (k.o >= p.target) closeTrade(k.o, 'Target', s.cur);
          else if (k.l <= p.stop) closeTrade(p.stop, 'Stop', s.cur);
          else if (k.h >= p.target) closeTrade(p.target, 'Target', s.cur);
        } else {
          if (k.o >= p.stop) closeTrade(k.o, 'Stop', s.cur);
          else if (k.o <= p.target) closeTrade(k.o, 'Target', s.cur);
          else if (k.h >= p.stop) closeTrade(p.stop, 'Stop', s.cur);
          else if (k.l <= p.target) closeTrade(p.target, 'Target', s.cur);
        }
      }
      return true;
    }

    function chartSpec() {
      const a = Math.max(0, s.cur - VIEW + 1), b = s.cur;
      const sp = PR.spec(cs, a, b, { height: 260 });
      const sl = function (arr) { return arr.slice(a, b + 1); };
      sp.overlays = []; sp.panes = [];
      if (s.ind.sma) sp.overlays.push({ values: sl(ind.s20), color: '#ea580c' }, { values: sl(ind.s50), color: '#7c3aed' });
      if (s.ind.bb) { sp.overlays.push({ values: sl(ind.bb.upper), color: '#64748b', dash: true }, { values: sl(ind.bb.lower), color: '#64748b', dash: true }); }
      if (s.ind.vol) sp.panes.push({ kind: 'volume', title: 'Volume', avg: sl(ind.vavg) });
      if (s.ind.rsi) sp.panes.push({ kind: 'rsi', title: 'RSI 14', values: sl(ind.rsi) });
      if (s.ind.macd) sp.panes.push({ kind: 'macd', title: 'MACD 12 26 9', macd: sl(ind.macd.macd), signal: sl(ind.macd.signal), hist: sl(ind.macd.hist) });
      sp.hlines = [];
      const p = s.pos || s.order;
      if (p) {
        if (s.pos) sp.hlines.push({ price: s.pos.entry, text: 'Entry', color: '#2563eb', from: Math.max(0, s.pos.i - a), dash: false });
        sp.hlines.push({ price: p.stop, text: 'Stop', color: '#e11d48' }, { price: p.target, text: 'Target', color: '#16a34a' });
      }
      if (s.pos && s.pos.i >= a) sp.labels = [{ i: s.pos.i - a, text: s.pos.side > 0 ? 'B' : 'S', pos: s.pos.side > 0 ? 'below' : 'above', color: '#2563eb' }];
      return sp;
    }

    function draw() {
      const k = cs[s.cur];
      const left = s.end - s.cur;
      const eq = equityNow();
      let h = '<div class="rp-top"><span>' + (s.hidden ? 'Hidden chart' : '<b>' + esc(s.sym) + '</b>') + ' · ' + (s.tf === '1d' ? 'Daily' : 'Hourly') + '</span><span>Close <b>' + PR.px(k.c) + '</b></span>' +
        '<span>Account <b>' + PR.money(eq) + '</b></span><span class="muted">' + left + ' candles left</span></div>';
      h += '<div class="svgwrap">' + MP.ui.svg(chartSpec()) + '</div>';
      h += '<div class="toggles">' + [['sma', 'SMA <span style="color:#ea580c">20</span>/<span style="color:#7c3aed">50</span>'], ['bb', 'Bollinger'], ['vol', 'Volume'], ['rsi', 'RSI'], ['macd', 'MACD']].map(function (t) {
        return '<label><input type="checkbox" data-ind="' + t[0] + '"' + (s.ind[t[0]] ? ' checked' : '') + '> ' + t[1] + '</label>'; }).join('') + '</div>';
      if (s.pos) {
        const p = s.pos, open = (k.c - p.entry) * p.qty * p.side, risk = Math.abs(p.entry - p.stop) * p.qty;
        h += '<div class="rp-pos' + (p.side < 0 ? ' short' : '') + '"><b>' + (p.side > 0 ? 'Long' : 'Short') + ' ' + p.qty + '</b> from ' + PR.px(p.entry) + ' · stop ' + PR.px(p.stop) + ' · target ' + PR.px(p.target) +
          ' · open P&amp;L <span class="' + (open >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + (open >= 0 ? '+' : '') + PR.money(open) + (risk ? ' (' + (open / risk).toFixed(2) + 'R)' : '') + '</span></div>';
      } else if (s.order) {
        h += '<div class="rp-pos' + (s.order.side < 0 ? ' short' : '') + '">Order waiting: ' + (s.order.side > 0 ? 'buy' : 'short') + ' at the next open, stop ' + PR.px(s.order.stop) + ', target ' + PR.px(s.order.target) + '. <button class="btn ghost small" data-act="cancel">Cancel</button></div>';
      }
      h += '<div class="rp-ctrl">' + (left > 0 ? '<button class="btn" data-act="next">Next ' + unit + ' ▶</button><button class="btn ghost" data-act="next5">+5 ▶▶</button><button class="btn ghost" data-act="auto">' + (auto ? '⏸ Pause' : '▶ Auto') + '</button>' : '') +
        (!s.pos && !s.order && left > 0 ? '<button class="btn buy" data-act="buy">Buy</button><button class="btn sell" data-act="sell">Sell short</button>' : '') +
        (s.pos ? '<button class="btn ghost" data-act="exit">Close at ' + PR.px(k.c) + '</button>' : '') +
        '<button class="btn ghost" data-act="end">' + (left > 0 ? 'End replay' : 'See results') + '</button></div><div id="rform"></div>';
      if (s.log.length) h += '<details class="small"' + (s.log.length < 6 ? ' open' : '') + '><summary>Trade log (' + s.log.length + ')</summary><ul>' + s.log.slice().reverse().map(function (l) { return '<li>' + esc(cs[l.j].t.slice(s.hidden ? 11 : 0) || 'Candle ' + (l.j - s.a)) + ' ' + esc(l.text) + '</li>'; }).join('') + '</ul></details>';
      el.innerHTML = h;
      saveSession(s);
    }

    function orderForm(side) {
      const k = cs[s.cur];
      const lows = cs.slice(Math.max(0, s.cur - 2), s.cur + 1);
      const swing = side > 0 ? Math.min.apply(null, lows.map(function (c) { return c.l; })) : Math.max.apply(null, lows.map(function (c) { return c.h; }));
      const stop0 = +(side > 0 ? swing * 0.998 : swing * 1.002).toFixed(2);
      const tgt0 = +(k.c + (k.c - stop0) * 2).toFixed(2);
      const box = MP.ui.$('#rform', el);
      box.innerHTML = '<div class="rp-form"><label>Stop loss<input type="number" step="0.05" id="fsl" value="' + stop0 + '"></label><label>Target<input type="number" step="0.05" id="ftg" value="' + tgt0 + '"></label>' +
        '<label>Risk per trade<select id="frisk"><option value="0.5">0.5% of account</option><option value="1" selected>1% of account</option><option value="2">2% of account</option></select></label>' +
        '<label class="full">Why this trade? (optional, saved with it)<input type="text" id="fplan" maxlength="120" placeholder="e.g. hammer at support, RSI oversold"></label>' +
        '<div class="full" id="fcalc"></div><div class="full"><button class="btn ' + (side > 0 ? 'buy' : 'sell') + '" id="fgo">' + (side > 0 ? 'Place buy order' : 'Place short order') + '</button> <button class="btn ghost" id="fx">Cancel</button></div></div>';
      function calc() {
        const sl = +MP.ui.$('#fsl', box).value, tg = +MP.ui.$('#ftg', box).value, rp = +MP.ui.$('#frisk', box).value;
        const ok = side > 0 ? sl < k.c && tg > k.c : sl > k.c && tg < k.c;
        const qty = ok ? sizeFor(equityNow(), rp, k.c, sl) : 0;
        const rr = ok ? Math.abs(tg - k.c) / Math.abs(k.c - sl) : 0;
        MP.ui.$('#fcalc', box).innerHTML = ok ? 'About <b>' + qty + '</b> shares (risking ' + PR.money(qty * Math.abs(k.c - sl)) + ', ' + rp + '% of the account) · reward to risk <b class="' + (rr >= 1.5 ? 'good' : 'bad') + '">' + rr.toFixed(2) + '</b>' + (rr < 1.5 ? ' (Varsity wants at least 1.5)' : '') + '. Exact size is set at the fill price.' :
          '<span class="bad">For a ' + (side > 0 ? 'buy, the stop must be below and the target above' : 'short, the stop must be above and the target below') + ' the last close (' + PR.px(k.c) + ').</span>';
        MP.ui.$('#fgo', box).disabled = !ok || qty < 1;
      }
      ['#fsl', '#ftg', '#frisk'].forEach(function (q) { MP.ui.$(q, box).oninput = calc; });
      calc();
      MP.ui.$('#fx', box).onclick = function () { box.innerHTML = ''; };
      MP.ui.$('#fgo', box).onclick = function () {
        s.order = { side: side, stop: +MP.ui.$('#fsl', box).value, target: +MP.ui.$('#ftg', box).value, riskPct: +MP.ui.$('#frisk', box).value, plan: MP.ui.$('#fplan', box).value.trim() };
        step(); draw();
      };
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function finish() {
      if (auto) { clearInterval(auto); auto = null; }
      if (s.pos) closeTrade(cs[s.cur].c, 'Replay ended', s.cur);
      const a = acct(); a.sessions = (a.sessions || 0) + 1; saveAcct(a);
      saveSession(null);
      const mine = a.trades.filter(function (t) { return t.sym === s.sym && t.inT >= cs[s.a].t && t.inT <= cs[s.end].t; });
      const pnl = mine.reduce(function (x, t) { return x + t.pnl; }, 0);
      const move = (cs[s.cur].c - cs[s.a].c) / cs[s.a].c * 100;
      const sp = PR.spec(cs, Math.max(0, s.a - 40), s.cur, { height: 220, hlines: [] });
      sp.highlight = [[Math.min(40, s.a), s.cur - Math.max(0, s.a - 40)]];
      el.innerHTML = '<div class="result"><div class="big">' + (pnl >= 0 ? '+' : '') + PR.money(pnl) + '</div><p>' + MP.ui.plural(mine.length, 'trade') + ' in this replay. Buy and hold over the same candles would have moved ' + (move >= 0 ? '+' : '') + move.toFixed(1) + '%.</p></div>' +
        '<div class="svgwrap">' + MP.ui.svg(sp) + '</div>' + PR.reveal(f, s.a, s.cur) +
        '<p><button class="btn" data-act="again">New replay</button></p><div class="kpis">' + kpis(statsOf(a)) + '</div>' + historyBlock(a);
      MP.ui.$('[data-act=again]', el).onclick = function () { setup(el); };
      wireHistory(el);
      MP.progress.addXp(5);
      PR.finish('replay', Math.round(pnl), 0);
      MP.ui.refresh();
    }

    el.onclick = function (e) {
      const b = e.target.closest('[data-act]'); if (!b || !el.contains(b)) return;
      const act = b.dataset.act;
      if (act === 'next') { step(); draw(); }
      if (act === 'next5') { for (let i = 0; i < 5; i++) { const hadPos = !!s.pos; if (!step()) break; if (hadPos !== !!s.pos) break; } draw(); }
      if (act === 'auto') {
        if (auto) { clearInterval(auto); auto = null; } else auto = setInterval(function () { if (!PR.here(el) || !step()) { clearInterval(auto); auto = null; } if (PR.here(el)) draw(); }, 700);
        draw();
      }
      if (act === 'buy' || act === 'sell') { if (auto) { clearInterval(auto); auto = null; draw(); } orderForm(act === 'buy' ? 1 : -1); }
      if (act === 'cancel') { s.order = null; draw(); }
      if (act === 'exit') { closeTrade(cs[s.cur].c, 'Closed by you', s.cur); draw(); }
      if (act === 'end') finish();
    };
    el.onchange = function (e) {
      const c = e.target.closest('[data-ind]'); if (!c) return;
      s.ind[c.dataset.ind] = c.checked; draw();
    };
    if (!play.keys) {
      play.keys = true;
      document.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' || /input|select|textarea/i.test((e.target.tagName || ''))) return;
        const b = document.querySelector('#pm [data-act=next]'); if (b) { e.preventDefault(); b.click(); }
      });
    }
    draw();
  }
})();
