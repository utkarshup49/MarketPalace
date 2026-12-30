/* Paper trading screens (trade.html). Routes:
     #            overview of all accounts
     #new         create an account
     #a/<id>[/tab]  one account: positions | orders | trades | ledger | manage
     #order/<id>[/<pk>/<side>]  order ticket (optionally to exit or add to a position)
     #trade/<tradeId>  one closed or open trade, with its journal
     #journal     all closed trades
     #stats       hit ratio, R, expectancy, drawdown, breakdowns
     #settings    price proxy, backup
     #help        rules, data sources and limits */
(function () {
  const R = MP.tr.rules, E = MP.tr.engine, D = MP.tr.data, F = MP.tr.feeds, S = MP.tr.stats;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  const quotes = {};   /* inst key -> quote */
  let timer = null, autoBusy = false, manualTodo = {};

  /* ---------- formatting ---------- */
  function cur(kind) { return (R.KINDS[kind] || R.KINDS.india); }
  function money(v, kind, dp) {
    if (v == null || !isFinite(v)) return '–';
    const k = cur(kind), d = dp != null ? dp : 2;
    const s = Math.abs(v).toLocaleString(k.cur === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    return (v < 0 ? '−' : '') + k.sym + s;
  }
  function sMoney(v, kind) { return '<span class="num ' + (v > 0 ? 'up' : v < 0 ? 'dn' : '') + '">' + (v > 0 ? '+' : '') + money(v, kind) + '</span>'; }
  function px(v) {
    if (v == null || !isFinite(v)) return '–';
    const d = Math.abs(v) >= 1000 ? 2 : Math.abs(v) >= 1 ? 2 : Math.abs(v) >= 0.01 ? 4 : 8;
    return v.toLocaleString('en-US', { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
  }
  function pct(v, d) { return v == null || !isFinite(v) ? '–' : (v * 100).toFixed(d == null ? 0 : d) + '%'; }
  function rr(v) { return v == null || !isFinite(v) ? '–' : (v > 0 ? '+' : '') + v.toFixed(2) + 'R'; }
  function qty(q) { return String(Math.round(q * 1e8) / 1e8); }
  function when(t) {
    if (!t) return '–';
    const d = new Date(t);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  }
  function ago(t) {
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 90) return s + 's ago'; if (s < 5400) return Math.round(s / 60) + ' min ago';
    if (s < 172800) return Math.round(s / 3600) + ' h ago'; return Math.round(s / 86400) + ' days ago';
  }
  function dur(ms) { const m = ms / 60000; return m < 60 ? Math.round(m) + ' min' : m < 2880 ? (m / 60).toFixed(1) + ' h' : (m / 1440).toFixed(1) + ' days'; }
  function toast(msg) {
    const el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 3500);
  }
  MP.ui = MP.ui || { toast: toast, esc: esc };

  function sideTag(q) { return q > 0 ? '<span class="pill2 l">LONG</span>' : '<span class="pill2 s">SHORT</span>'; }
  function prodName(m, p) { const x = (R.PRODUCTS[m] || []).filter(function (a) { return a[0] === p; })[0]; return x ? x[1] : p; }
  function states() { return D.accounts().map(function (a) { return D.state(a.id); }); }
  function allTrades() { const out = []; states().forEach(function (s) { s.trades.forEach(function (t) { out.push(withNote(t, s.acct)); }); }); return out; }
  function withNote(t, a) {
    const n = D.note(t.id);
    return Object.assign({}, t, { acctName: a.name, kind: a.kind, strat: n.strat != null && n.strat !== '' ? n.strat : t.strat, why: n.why != null && n.why !== '' ? n.why : t.why, note: n });
  }

  /* ---------- quotes ---------- */
  function refreshQuotes(insts) {
    const seen = {};
    return Promise.all(insts.filter(function (i) { const k = R.key(i); if (seen[k]) return false; seen[k] = 1; return true; }).map(function (i) {
      return F.quote(i).then(function (q) { quotes[R.key(i)] = q; }, function (e) { quotes[R.key(i)] = Object.assign({}, quotes[R.key(i)] || {}, { err: e.message }); });
    }));
  }

  /* ---------- nav ---------- */
  function nav(active) {
    const accts = D.accounts();
    const link = function (h, label, extra) { return '<a href="#' + h + '" class="navhome' + (active === h ? ' active' : '') + '">' + label + (extra || '') + '</a>'; };
    return link('', 'Overview') +
      '<div class="nav-group"><div class="nav-title">Accounts</div>' +
      accts.map(function (a) { return link('a/' + a.id, esc(a.name), ' <small class="mut">' + cur(a.kind).cur + '</small>'); }).join('') +
      link('new', '+ New account') + '</div>' +
      '<div class="nav-group"><div class="nav-title">Review</div>' + link('journal', 'Trade journal') + link('stats', 'Stats and hit ratio') + '</div>' +
      '<div class="nav-group"><div class="nav-title">Setup</div>' + link('settings', 'Prices and backup') + link('help', 'Rules and data sources') + '</div>';
  }

  /* ---------- overview ---------- */
  function overview() {
    const sts = states();
    let h = '<div class="tp"><h1>Paper trading</h1><p class="sub">Fake money, real market rules. Every trade is kept so you can see your real hit ratio, average R and drawdown.</p>';
    if (!F.hasProxy()) h += '<div class="alert info">Crypto prices work now. For NSE and US prices, set up the free price proxy in <a href="#settings">Prices and backup</a> (about 5 minutes). Until then, type prices yourself.</div>';
    h += '<div class="acards">' + sts.map(function (s) {
      const m = E.mark(s, quotes), a = s.acct;
      return '<a class="acard" href="#a/' + a.id + '"><h3>' + esc(a.name) + '</h3><div class="k">' + esc(cur(a.kind).name) + '</div>' +
        '<div class="eq">' + money(m.equity, a.kind) + '</div><div>' + sMoney(m.pnl, a.kind) + ' <span class="mut">since start</span></div>' +
        '<div class="mut" style="font-size:13px">' + Object.keys(s.pos).length + ' open · ' + s.trades.length + ' closed trades</div></a>';
    }).join('') + '<a class="acard new" href="#new">+ New account</a></div>';
    const ts = allTrades();
    if (ts.length) {
      const x = S.summary(ts);
      h += '<h2>All accounts at a glance</h2>' + tiles([
        ['Trades', x.n], ['Hit ratio', pct(x.hit), x.wins + ' won, ' + x.losses + ' lost'], ['Average R', rr(x.avgR), x.withR + ' trades with a stop'],
        ['Payoff (avg win ÷ avg loss)', x.payoff == null ? '–' : x.payoff.toFixed(2)], ['Profit factor', x.pf == null ? '–' : x.pf === Infinity ? '∞' : x.pf.toFixed(2)]
      ]) + '<p><a href="#stats">Full stats →</a></p>';
    }
    return h + '</div>';
  }
  function tiles(arr) {
    return '<div class="tiles">' + arr.map(function (t) { return '<div class="tile"><span>' + t[0] + '</span><b>' + t[1] + '</b>' + (t[2] ? '<small>' + t[2] + '</small>' : '') + '</div>'; }).join('') + '</div>';
  }

  /* ---------- new account ---------- */
  const PRESETS = { india: [100000, 500000, 1000000, 2500000, 10000000], crypto: [1000, 5000, 10000, 100000], us: [1000, 5000, 10000, 100000] };
  function newAccount(main) {
    main.innerHTML = '<div class="tp"><h1>New paper trading account</h1><p class="sub">Like a real broker account: each one has one currency and the markets that broker offers. Make as many as you like.</p>' +
      '<div class="form"><div class="grid2">' +
      '<label class="f">Account name<input id="na-name" maxlength="40" placeholder="e.g. Swing trades"></label>' +
      '<label class="f">Type<select id="na-kind">' + Object.keys(R.KINDS).map(function (k) { return '<option value="' + k + '">' + R.KINDS[k].name + ' · ' + R.KINDS[k].cur + '</option>'; }).join('') + '</select></label>' +
      '<label class="f">Starting balance<input id="na-bal" type="number" inputmode="decimal" min="1" step="any" value="100000"><small id="na-pre"></small></label>' +
      '</div><label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="na-ch" checked> Include real charges (brokerage, taxes, exchange fees)</label>' +
      '<button class="tbtn pri" id="na-go">Create account</button></div></div>';
    const kind = $('#na-kind', main), bal = $('#na-bal', main);
    function presets() {
      const k = kind.value;
      $('#na-pre', main).innerHTML = PRESETS[k].map(function (v) { return '<button type="button" class="tbtn sm" data-v="' + v + '">' + money(v, k, 0) + '</button>'; }).join(' ');
      if (!$('#na-name', main).value) $('#na-name', main).placeholder = k === 'india' ? 'e.g. Nifty options' : k === 'crypto' ? 'e.g. BTC futures' : 'e.g. US swing';
    }
    kind.onchange = function () { bal.value = PRESETS[kind.value][kind.value === 'india' ? 0 : 2]; presets(); };
    main.onclick = function (e) {
      const b = e.target.closest('[data-v]'); if (b) bal.value = b.dataset.v;
      if (e.target.id === 'na-go') {
        const v = parseFloat(bal.value);
        if (!(v > 0)) { toast('Enter a starting balance above zero.'); return; }
        const a = D.saveAccount({ id: D.uid('a'), name: ($('#na-name', main).value || '').trim() || R.KINDS[kind.value].name, kind: kind.value, start: v, created: Date.now(), charges: $('#na-ch', main).checked });
        location.hash = 'a/' + a.id;
      }
    };
    presets();
  }

  /* ---------- account page ---------- */
  function accountPage(main, id, tab) {
    const a = D.account(id);
    if (!a) { main.innerHTML = '<div class="tp"><h1>Account not found</h1><p><a href="#">Back to overview</a></p></div>'; return; }
    tab = tab || 'positions';
    const s = D.state(id), m = E.mark(s, quotes);
    const openOrders = Object.keys(s.orders).map(function (k) { return s.orders[k]; }).filter(function (o) { return o.status === 'open'; });
    let h = '<div class="tp"><h1>' + esc(a.name) + '</h1><p class="sub">' + esc(cur(a.kind).name) + ' · started with ' + money(a.start, a.kind) + (a.charges === false ? ' · charges off' : '') + '</p>';
    h += tiles([
      ['Account value', money(m.equity, a.kind)],
      ['P&L since start', sMoney(m.pnl, a.kind), s.deposits ? 'excludes ' + money(s.deposits, a.kind) + ' added/withdrawn' : ''],
      ['Available to trade', money(m.available, a.kind)],
      ['Margin used', money(m.used, a.kind)],
      ['Open P&L', sMoney(m.unreal + m.rows.filter(function (r) { return r.p.cls === 'paid'; }).reduce(function (x, r) { return x + r.u; }, 0), a.kind)],
      ['Charges paid', money(s.charges, a.kind)]
    ]);
    h += '<div class="btnrow"><a class="tbtn buy" href="#order/' + id + '">New order</a><button class="tbtn" data-refresh>Refresh prices</button></div>';
    h += '<div id="manual"></div>';
    if (s.issues.length) h += '<div class="alert bad">' + s.issues.length + ' event(s) could not be applied: ' + esc(s.issues[0].msg) + '</div>';
    const tabs = [['positions', 'Positions (' + m.rows.length + ')'], ['orders', 'Orders (' + openOrders.length + ')'], ['trades', 'Closed trades (' + s.trades.length + ')'], ['ledger', 'Ledger'], ['manage', 'Funds and settings']];
    h += '<nav class="ttabs">' + tabs.map(function (t) { return '<a href="#a/' + id + '/' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</nav>';
    if (tab === 'positions') h += positionsTable(s, m);
    else if (tab === 'orders') h += ordersTable(s);
    else if (tab === 'trades') h += tradesTable(s.trades.slice().reverse().map(function (t) { return withNote(t, a); }), false);
    else if (tab === 'ledger') h += ledgerTable(s);
    else if (tab === 'manage') h += manage(a);
    main.innerHTML = h + '</div>';
    drawManual(main, id);

    main.onclick = function (e) {
      const t = e.target;
      if (t.closest('[data-refresh]')) { F.clear(); tick(id, true); }
      const row = t.closest('tr[data-href]'); if (row && !t.closest('button,input,a')) location.hash = row.dataset.href;
      const c = t.closest('[data-cancel]'); if (c) { D.add({ id: D.uid('e'), a: id, t: Date.now(), k: 'cxl', oid: c.dataset.cancel }); toast('Order cancelled'); render(); }
      const mf = t.closest('[data-mfill]');
      if (mf) {
        const inp = $('#mf-' + mf.dataset.mfill, main), v = parseFloat(inp && inp.value);
        if (!(v > 0)) { toast('Type the price it filled at.'); return; }
        D.add({ id: D.uid('e'), a: id, t: Date.now(), k: 'fill', oid: mf.dataset.mfill, px: v, src: 'you' }); toast('Marked as filled'); render();
      }
      const fd = t.closest('[data-funds]');
      if (fd) {
        const v = parseFloat($('#fd-amt', main).value);
        if (!(v > 0)) { toast('Enter an amount.'); return; }
        const amt = fd.dataset.funds === 'out' ? -v : v;
        if (amt < 0 && -amt > m.available + 1e-6) { toast('You can withdraw at most ' + money(Math.max(0, m.available), a.kind) + ' (the rest is in margin or holdings).'); return; }
        D.add({ id: D.uid('e'), a: id, t: Date.now(), k: 'dep', amt: amt }); toast(amt > 0 ? 'Funds added' : 'Funds withdrawn'); render();
      }
      if (t.closest('[data-rename]')) { const v = ($('#mg-name', main).value || '').trim(); if (v) { a.name = v; D.saveAccount(a); toast('Renamed'); render(); } }
      if (t.closest('[data-charges]')) { a.charges = !(a.charges !== false); D.saveAccount(a); toast(a.charges ? 'Charges on' : 'Charges off'); render(); }
      if (t.closest('[data-reset]') && confirm('Reset "' + a.name + '"? Open positions and orders are dropped and the balance goes back to ' + money(a.start, a.kind) + '. Closed trades stay in your journal and stats.')) {
        D.add({ id: D.uid('e'), a: id, t: Date.now(), k: 'reset' }); toast('Account reset'); render();
      }
      if (t.closest('[data-delete]') && confirm('Delete "' + a.name + '" and hide all its trades from your stats? This cannot be undone from the app.')) {
        a.deleted = true; D.saveAccount(a); location.hash = '';
      }
      const st = t.closest('[data-setstop]');
      if (st) setStopTarget(id, st.dataset.setstop, main);
    };
  }

  function positionsTable(s, m) {
    if (!m.rows.length) return '<p class="mut">No open positions. <a href="#order/' + s.acct.id + '">Place an order</a>.</p>';
    const k = s.acct.kind;
    return '<div class="twrap"><table class="ttbl"><thead><tr><th>Instrument</th><th class="r">Qty</th><th class="r">Avg</th><th class="r">Price</th><th class="r">P&amp;L</th><th class="r">Stop / target</th><th></th></tr></thead><tbody>' +
      m.rows.map(function (r) {
        const p = r.p, q = quotes[R.key(p.inst)] || {};
        const lots = p.inst.lot > 1 ? ' <small>(' + qty(Math.abs(p.qty) / p.inst.lot) + ' lot)</small>' : '';
        const so = Object.keys(s.orders).map(function (k2) { return s.orders[k2]; }).filter(function (o) { return o.status === 'open' && o.ro && E.pkey(o.inst, o.prod) === p.pk; });
        const stopO = so.filter(function (o) { return o.ot !== 'LMT'; })[0], tgtO = so.filter(function (o) { return o.ot === 'LMT'; })[0];
        return '<tr class="click" data-href="trade/' + (r.tr ? r.tr.id : '') + '"><td>' + sideTag(p.qty) + ' <b>' + esc(R.label(p.inst)) + '</b><br><small>' + esc(prodName(p.inst.m, p.prod)) + (p.inst.m === 'PERP' ? ' · ' + p.lev + 'x' : '') +
          (r.liq ? ' · liq ' + px(r.liq) : '') + (p.margin ? ' · margin ' + money(p.margin, k) : '') + '</small></td>' +
          '<td class="r num">' + qty(Math.abs(p.qty)) + lots + '</td><td class="r num">' + px(p.avg) + '</td>' +
          '<td class="r num">' + (r.ltp != null ? px(r.ltp) + '<br><small>' + (q.ts ? ago(q.ts) : '') + '</small>' : '<small>' + (q.err ? 'no price' : '…') + '</small>') + '</td>' +
          '<td class="r">' + (r.ltp != null ? sMoney(r.u, k) + '<br><small>' + r.pct.toFixed(2) + '%</small>' : '–') + '</td>' +
          '<td class="r num"><small>' + (stopO ? 'SL ' + px(stopO.trg) : p.stop ? 'plan ' + px(p.stop) : 'no stop') + '<br>' + (tgtO ? 'TG ' + px(tgtO.px) : p.tgt ? 'plan ' + px(p.tgt) : '') + '</small></td>' +
          '<td><a class="tbtn sm" href="#order/' + s.acct.id + '/' + encodeURIComponent(p.pk) + '/x">Exit</a> <a class="tbtn sm" href="#order/' + s.acct.id + '/' + encodeURIComponent(p.pk) + '/add">Add</a> <button class="tbtn sm" data-setstop="' + esc(p.pk) + '">Stop/target</button></td></tr>';
      }).join('') + '</tbody></table></div><p class="mut" style="font-size:13px">Prices are delayed (see the time under each price). Tap a row for the trade and its journal.</p>';
  }
  function setStopTarget(id, pk, main) {
    const s = D.state(id), p = s.pos[pk]; if (!p) return;
    const so = Object.keys(s.orders).map(function (k) { return s.orders[k]; }).filter(function (o) { return o.status === 'open' && o.ro && E.pkey(o.inst, o.prod) === pk; });
    const stopO = so.filter(function (o) { return o.ot !== 'LMT'; })[0], tgtO = so.filter(function (o) { return o.ot === 'LMT'; })[0];
    const box = document.createElement('div'); box.className = 'form';
    box.innerHTML = '<h3>Stop-loss and target orders for ' + esc(R.label(p.inst)) + '</h3><div class="grid2"><label class="f">Stop-loss trigger<input type="number" step="any" id="st-s" value="' + (stopO ? stopO.trg : p.stop || '') + '"><small>Leave empty for none</small></label>' +
      '<label class="f">Target (limit)<input type="number" step="any" id="st-t" value="' + (tgtO ? tgtO.px : p.tgt || '') + '"></label></div><div class="btnrow"><button class="tbtn pri" id="st-go">Save</button></div>';
    $('#manual', main).before(box); box.scrollIntoView({ behavior: 'smooth' });
    $('#st-go', box).onclick = function () {
      const sv = parseFloat($('#st-s', box).value), tv = parseFloat($('#st-t', box).value), now = Date.now(), evs = [], g = D.uid('g');
      so.forEach(function (o) { evs.push({ id: D.uid('e'), a: id, t: now, k: 'cxl', oid: o.oid }); });
      const base = { a: id, t: now + 1, k: 'ord', inst: p.inst, side: -Math.sign(p.qty), qty: Math.abs(p.qty), prod: p.prod, lev: p.lev, mpct: p.mpct, ro: true, oco: g };
      if (sv > 0) { const oid = D.uid('o'); evs.push(Object.assign({ id: D.uid('e'), oid: oid, ot: 'SLM', trg: sv, px: sv }, base)); }
      if (tv > 0) { const oid = D.uid('o'); evs.push(Object.assign({ id: D.uid('e'), oid: oid, ot: 'LMT', px: tv }, base)); }
      D.add(evs); toast('Stop and target saved'); render();
    };
  }
  function ordersTable(s) {
    const all = Object.keys(s.orders).map(function (k) { return s.orders[k]; }).sort(function (x, y) { return y.placed - x.placed; });
    const open = all.filter(function (o) { return o.status === 'open'; }), done = all.filter(function (o) { return o.status !== 'open'; }).slice(0, 60);
    const noCandles = function (o) { return o.inst.m === 'NFO' || o.inst.m === 'MCX' || ((o.inst.m === 'NSE' || o.inst.m === 'US' || o.inst.m === 'CMDTY') && !F.hasProxy()); };
    const row = function (o, live) {
      const typ = o.ot === 'MKT' ? 'Market' : o.ot === 'LMT' ? 'Limit ' + px(o.px) : o.ot === 'SLM' ? 'SL-M at ' + px(o.trg) : 'SL ' + px(o.trg) + ' → ' + px(o.px);
      return '<tr><td>' + (o.side > 0 ? '<span class="pill2 l">BUY</span>' : '<span class="pill2 s">SELL</span>') + ' <b>' + esc(R.label(o.inst)) + '</b><br><small>' + esc(prodName(o.inst.m, o.prod)) + (o.ro ? ' · exit order' : '') + (o.parent ? ' · waits for entry' : '') + '</small></td>' +
        '<td class="r num">' + qty(o.qty) + '</td><td>' + typ + '</td><td><small>' + when(o.placed) + '</small></td><td>' +
        (live ? (noCandles(o) ? '<small>No free candles for this market, so check it yourself:</small><br><input id="mf-' + o.oid + '" type="number" step="any" placeholder="fill price" style="width:110px"> <button class="tbtn sm" data-mfill="' + o.oid + '">Filled</button> ' : '<small>Checked against real candles</small><br>') + '<button class="tbtn sm" data-cancel="' + o.oid + '">Cancel</button>'
          : esc(o.status) + (o.fillPx != null ? ' @ ' + px(o.fillPx) : '') + (o.src && o.src !== 'you' ? ' <small>(' + esc(o.src) + ')</small>' : '')) + '</td></tr>';
    };
    const head = '<div class="twrap"><table class="ttbl"><thead><tr><th>Order</th><th class="r">Qty</th><th>Type</th><th>Placed</th><th>Status</th></tr></thead><tbody>';
    return '<h3>Open orders</h3>' + (open.length ? head + open.map(function (o) { return row(o, true); }).join('') + '</tbody></table></div>' : '<p class="mut">None.</p>') +
      '<h3>Order history</h3>' + (done.length ? head + done.map(function (o) { return row(o, false); }).join('') + '</tbody></table></div>' : '<p class="mut">None yet.</p>');
  }
  function tradesTable(ts, showAcct) {
    if (!ts.length) return '<p class="mut">No closed trades yet.</p>';
    return '<div class="twrap"><table class="ttbl"><thead><tr><th>Trade</th>' + (showAcct ? '<th>Account</th>' : '') + '<th>Opened → closed</th><th class="r">Entry → exit</th><th class="r">Net P&amp;L</th><th class="r">R</th><th>Strategy</th></tr></thead><tbody>' +
      ts.map(function (t) {
        return '<tr class="click" data-href="trade/' + t.id + '"><td>' + sideTag(t.side) + ' <b>' + esc(R.label(t.inst)) + '</b><br><small>' + esc(prodName(t.inst.m, t.prod)) + (t.exitBy !== 'you' && t.exitBy !== 'trigger' ? ' · ' + ({ sq: 'auto square-off', liq: 'LIQUIDATED', exp: 'expired' }[t.exitBy] || t.exitBy) : '') + '</small></td>' +
          (showAcct ? '<td><small>' + esc(t.acctName) + '</small></td>' : '') +
          '<td><small>' + when(t.opened) + '<br>' + when(t.closed) + '</small></td><td class="r num">' + px(t.entry) + '<br>' + px(t.exit) + '</td>' +
          '<td class="r">' + sMoney(t.net, t.kind) + '</td><td class="r num">' + rr(t.R) + '</td><td><small>' + esc(t.strat || '') + '</small></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function ledgerTable(s) {
    const k = s.acct.kind;
    return '<div class="twrap"><table class="ttbl"><thead><tr><th>When</th><th>What</th><th class="r">Charges</th><th class="r">Cash change</th><th class="r">Cash after</th></tr></thead><tbody>' +
      '<tr><td><small>' + when(s.acct.created) + '</small></td><td>Starting balance</td><td></td><td class="r num">' + money(s.acct.start, k) + '</td><td></td></tr>' +
      s.ledger.slice().reverse().slice(0, 300).reverse().map(function (l) {
        return '<tr><td><small>' + when(l.t) + '</small></td><td>' + esc(l.what) + (l.pnl != null ? ' <small>(P&amp;L ' + money(l.pnl, k) + ')</small>' : '') + '</td><td class="r num">' + (l.charges ? money(l.charges, k) : '') + '</td><td class="r">' + sMoney(l.amt, k) + '</td><td class="r num">' + money(l.cash, k) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function manage(a) {
    return '<div class="form"><h3>Add or withdraw funds</h3><p class="mut" style="margin-top:0;font-size:14px">Added money is not counted as profit: P&amp;L and stats exclude it.</p><div class="grid2"><label class="f">Amount (' + cur(a.kind).cur + ')<input id="fd-amt" type="number" inputmode="decimal" min="0" step="any"></label></div>' +
      '<div class="btnrow"><button class="tbtn buy" data-funds="in">Add funds</button><button class="tbtn" data-funds="out">Withdraw</button></div></div>' +
      '<div class="form"><h3>Account</h3><div class="grid2"><label class="f">Name<input id="mg-name" value="' + esc(a.name) + '" maxlength="40"></label></div>' +
      '<div class="btnrow"><button class="tbtn" data-rename>Rename</button><button class="tbtn" data-charges>' + (a.charges === false ? 'Turn charges on' : 'Turn charges off') + '</button>' +
      '<button class="tbtn" data-reset>Reset account</button><button class="tbtn sell" data-delete>Delete account</button></div></div>';
  }

  /* Things only you can price (no free data): MCX/F&O square-off and expiry. */
  function drawManual(main, id) {
    const box = $('#manual', main); if (!box) return;
    const items = manualTodo[id] || [];
    box.innerHTML = items.map(function (m) {
      return '<div class="alert"><b>' + esc(m.label) + '</b>: ' + esc(m.why) + '<div class="btnrow"><input type="number" step="any" id="mm-' + esc(m.id) + '" placeholder="' + (m.opt ? 'underlying close' : 'price') + '" style="max-width:160px;font-size:16px;padding:6px 8px">' +
        '<button class="tbtn sm pri" data-manual="' + esc(m.id) + '">Settle</button></div></div>';
    }).join('');
    box.onclick = function (e) {
      const b = e.target.closest('[data-manual]'); if (!b) return;
      const m = items.filter(function (x) { return x.id === b.dataset.manual; })[0];
      const v = parseFloat($('#mm-' + m.id.replace(/[:.]/g, '\\$&'), box).value);
      if (!(v >= 0)) { toast('Enter a price.'); return; }
      const s = D.state(id), p = s.pos[m.pk];
      if (!p) return;
      const pxv = m.kind === 'exp' && m.opt ? R.intrinsic(p.inst, v) : v;
      D.add({ id: m.id, a: id, t: m.t, k: m.kind, pk: m.pk, px: R.round2(pxv), und: m.opt ? v : undefined });
      manualTodo[id] = items.filter(function (x) { return x !== m; });
      toast('Settled'); render();
    };
  }

  /* Refresh prices and run automation for an account, then redraw. */
  function tick(id, force) {
    const s = D.state(id); if (!s) return;
    const insts = Object.keys(s.pos).map(function (k) { return s.pos[k].inst; });
    refreshQuotes(insts).then(function () {
      if (autoBusy) return;
      autoBusy = true;
      return MP.tr.auto.run(id).then(function (r) {
        autoBusy = false;
        manualTodo[id] = r.manual;
        if (r.added) toast(r.added + ' order(s) or event(s) updated from real prices');
      }, function () { autoBusy = false; });
    }).then(function () { if (currentAccount() === id) render(true); });
  }
  function currentAccount() { const m = /^a\/([^/]+)/.exec(location.hash.slice(1)); return m ? m[1] : null; }

  MP.tr.ui = { $: $, $$: $$, esc: esc, money: money, sMoney: sMoney, px: px, pct: pct, rr: rr, qty: qty, when: when, ago: ago, dur: dur, toast: toast, tiles: tiles,
    sideTag: sideTag, prodName: prodName, quotes: quotes, refreshQuotes: refreshQuotes, allTrades: allTrades, withNote: withNote, tradesTable: tradesTable, cur: cur, states: states };

  /* ---------- router ---------- */
  let lastHash = null;
  function render(soft) {
    const h = location.hash.slice(1), parts = h.split('/').map(decodeURIComponent);
    const main = $('#main');
    if (soft && h !== lastHash) return;
    /* a soft redraw (prices) must not wipe a form you are typing in */
    if (soft && main.querySelector('input:focus, textarea:focus, select:focus')) return;
    const keepY = soft ? window.scrollY : null;
    lastHash = h;
    main.onclick = null; main.oninput = null; main.onchange = null;
    $('#nav').innerHTML = nav(parts[0] === 'a' ? 'a/' + parts[1] : parts[0] === 'order' || parts[0] === 'trade' ? '' : h);
    if (!h) { main.innerHTML = overview(); main.onclick = function (e) { }; }
    else if (h === 'new') newAccount(main);
    else if (parts[0] === 'a') accountPage(main, parts[1], parts[2]);
    else if (parts[0] === 'order') MP.tr.ticket(main, parts[1], parts[2], parts[3]);
    else if (parts[0] === 'pick') pickRoute(main, parts);
    else if (parts[0] === 'trade') MP.tr.tradePage(main, parts[1]);
    else if (h === 'journal') MP.tr.journal(main);
    else if (h === 'stats') MP.tr.statsPage(main);
    else if (h === 'settings') MP.tr.settingsPage(main);
    else if (h === 'help') MP.tr.helpPage(main);
    else main.innerHTML = overview();
    document.title = 'Paper trading · MarketPractice';
    if (keepY != null) window.scrollTo(0, keepY);
  }
  MP.tr.render = render;

  /* #pick/<SYM>/<buy|sell>[/<stop>/<target>][/<accountId>]: from the screener (Learn > Today's picks).
     Opens the order ticket on an India account with the stock, side, stop and target filled in. */
  function pickRoute(main, parts) {
    const sym = parts[1], side = parts[2] === 'sell' ? -1 : 1;
    const nums = parts.slice(3).filter(function (x) { return /^[\d.]+$/.test(x); }).map(Number);
    const acctId = parts.slice(3).filter(function (x) { return !/^[\d.]+$/.test(x); })[0];
    const pre = { m: 'NSE', sym: sym, side: side, stop: nums[0] || null, tgt: nums[1] || null };
    const india = D.accounts().filter(function (a) { return a.kind === 'india'; });
    const pick = acctId ? india.find(function (a) { return a.id === acctId; }) : india.length === 1 ? india[0] : null;
    if (pick) { MP.tr.ticket(main, pick.id, null, null, pre); return; }
    const base = '#pick/' + parts.slice(1, 3).concat(nums.length >= 2 ? nums.slice(0, 2) : []).map(encodeURIComponent).join('/');
    main.innerHTML = '<div class="tp"><h1>' + esc(sym) + ': ' + (side > 0 ? 'buy' : 'sell') + '</h1>' +
      (india.length ? '<p>Which account should this paper trade go in?</p><div class="acards">' + india.map(function (a) {
        return '<a class="acard" href="' + base + '/' + encodeURIComponent(a.id) + '"><h3>' + esc(a.name) + '</h3><div class="k">' + esc(cur(a.kind).name) + '</div></a>'; }).join('') + '</div>'
        : '<p>NSE stocks trade in an India (₹) account, and you have none yet.</p><p><a class="tbtn buy" href="#new">Create an India account</a> then open the pick again from Today\'s picks.</p>') +
      '<p class="mut"><a href="index.html#picks">← Back to Today\'s picks</a></p></div>';
  }

  function loop() {
    clearInterval(timer);
    timer = setInterval(function () {
      if (document.hidden) return;
      const id = currentAccount();
      if (id) tick(id);
      else if (!location.hash.slice(1)) {
        const insts = []; states().forEach(function (s) { Object.keys(s.pos).forEach(function (k) { insts.push(s.pos[k].inst); }); });
        refreshQuotes(insts).then(function () { render(true); });
      }
    }, 30000);
  }
  window.addEventListener('hashchange', function () {
    render(); window.scrollTo(0, 0); document.body.classList.remove('nav-open');
    const id = currentAccount(); if (id) tick(id);
  });
  MP.store.onChange(function (name, v, source) { if (name === 'ptrade' && source !== 'local') render(true); });
  document.addEventListener('DOMContentLoaded', function () {
    $('#menu').addEventListener('click', function () { document.body.classList.toggle('nav-open'); });
    render(); loop();
    const id = currentAccount(); if (id) tick(id);
    else { const insts = []; states().forEach(function (s) { Object.keys(s.pos).forEach(function (k) { insts.push(s.pos[k].inst); }); }); refreshQuotes(insts).then(function () { render(true); }); }
  });
})();
