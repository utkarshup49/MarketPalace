/* Order ticket: #order/<accountId>[/<positionKey>/<x|add>]
   Pick a market and instrument, see the delayed price, and place the order.
   The fill price of a market order is always editable: the delayed price is a
   starting point, and you type the price you really saw. */
(function () {
  const R = MP.tr.rules, E = MP.tr.engine, D = MP.tr.data, F = MP.tr.feeds;
  let U;
  const STRATS = ['Breakout', 'Pullback to support', 'Trend following', 'Reversal pattern', 'Range trade', 'Momentum', 'News', 'Option selling', 'Hedge'];

  MP.tr.ticket = function (main, id, pkArg, mode) {
    U = MP.tr.ui;
    const $ = U.$, esc = U.esc;
    const a = D.account(id);
    if (!a) { main.innerHTML = '<div class="tp"><p>Account not found. <a href="#">Back</a></p></div>'; return; }
    const kind = a.kind, markets = R.KINDS[kind].markets;
    const T = { market: markets[0], inst: null, side: 1, prod: null, lev: 10, ot: 'MKT', lots: 1, qty: null, px: null, trg: null, stop: null, tgt: null,
      autoStop: true, autoTgt: true, strat: '', why: '', mpct: null, quote: null, pxTouched: false, nfo: { und: 'NIFTY', stock: '', type: 'CE', expiry: '', strike: '', lot: '' }, mcx: { sym: 'GOLDM', expiry: '' } };
    let exitPos = null;
    if (pkArg) {
      const s0 = D.state(id), p = s0.pos[pkArg];
      if (p) {
        T.market = p.inst.m; T.inst = p.inst; T.prod = p.prod; T.lev = p.lev; T.mpct = p.mpct;
        if (mode === 'x') { exitPos = p; T.side = -Math.sign(p.qty); T.qty = Math.abs(p.qty); T.autoStop = T.autoTgt = false; }
        else { T.side = Math.sign(p.qty); }
        if (p.inst.lot > 1) T.lots = (T.qty || p.inst.lot) / p.inst.lot;
      }
    }
    if (!T.prod) T.prod = R.PRODUCTS[T.market][0][0];
    const pastStrats = (function () { const set = {}; STRATS.forEach(function (x) { set[x] = 1; }); U.allTrades().forEach(function (t) { if (t.strat) set[t.strat] = 1; }); return Object.keys(set); })();

    main.innerHTML = '<div class="tp"><p><a href="#a/' + id + '">← ' + esc(a.name) + '</a></p><h1>' + (exitPos ? 'Exit position' : 'New order') + '</h1>' +
      '<div class="form" id="t-mk"></div><div class="form" id="t-inst"></div><div id="t-quote"></div><div class="form" id="t-ord"></div><div id="t-sum"></div></div>';

    /* ---- market ---- */
    function drawMarket() {
      $('#t-mk', main).innerHTML = '<h3>Market</h3><div class="seg">' + markets.map(function (m) { return '<button data-mk="' + m + '" class="' + (m === T.market ? 'on' : '') + '"' + (exitPos ? ' disabled' : '') + '>' + R.MARKETS[m] + '</button>'; }).join('') + '</div>';
    }
    /* ---- instrument ---- */
    function drawInst() {
      const box = $('#t-inst', main);
      if (exitPos) { box.innerHTML = '<h3>Instrument</h3><b>' + esc(R.label(T.inst)) + '</b> · ' + esc(U.prodName(T.inst.m, T.prod)); return; }
      const m = T.market;
      let h = '<h3>Instrument</h3>';
      if (m === 'NSE' || m === 'US' || m === 'CRYPTO' || m === 'PERP') {
        const ph = m === 'NSE' ? 'Search NSE stock, e.g. RELIANCE, HDFC BANK' : m === 'US' ? 'Search, e.g. AAPL, Tesla, SPY' : 'e.g. BTC, ETH, SOL';
        h += '<label class="f">Symbol<input id="t-q" autocomplete="off" placeholder="' + ph + '" value="' + esc(T.inst ? T.inst.sym : '') + '"></label><div id="t-res"></div>';
        if (m === 'CRYPTO' || m === 'PERP') h += '<div class="seg" style="margin-top:8px">' + ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE'].map(function (c) { return '<button data-pick="' + c + 'USDT">' + c + '</button>'; }).join('') + '</div>';
        if (T.inst) h += '<p style="margin:8px 0 0">Selected: <b>' + esc(R.label(T.inst)) + '</b>' + (T.inst.name ? ' <span class="mut">' + esc(T.inst.name) + '</span>' : '') + '</p>';
      } else if (m === 'NFO') {
        const n = T.nfo, isIdx = !!R.INDEX[n.und];
        const exps = R.expiries(isIdx ? n.und : 'STOCK', n.type);
        if (!n.expiry || (exps.indexOf(n.expiry) < 0 && !n.customExp)) n.expiry = exps[0];
        h += '<div class="grid2"><label class="f">Underlying<select id="n-und">' + Object.keys(R.INDEX).map(function (k) { return '<option value="' + k + '"' + (n.und === k ? ' selected' : '') + '>' + k + ' (lot ' + R.INDEX[k].lot + ')</option>'; }).join('') +
          '<option value="STOCK"' + (!isIdx ? ' selected' : '') + '>A stock…</option></select></label>' +
          (!isIdx ? '<label class="f">Stock symbol<input id="n-stock" value="' + esc(n.stock) + '" placeholder="e.g. RELIANCE" autocapitalize="characters"></label><label class="f">Lot size<input id="n-lot" type="number" min="1" value="' + esc(n.lot) + '"><small>From NSE when it answers; otherwise check nseindia.com</small></label>' : '') +
          '<label class="f">Contract<span class="seg">' + ['FUT', 'CE', 'PE'].map(function (t) { return '<button data-ntype="' + t + '" class="' + (n.type === t ? 'on' : '') + '">' + (t === 'FUT' ? 'Future' : t === 'CE' ? 'Call (CE)' : 'Put (PE)') + '</button>'; }).join('') + '</span></label>' +
          '<label class="f">Expiry<select id="n-exp">' + exps.map(function (d) { return '<option value="' + d + '"' + (d === n.expiry ? ' selected' : '') + '>' + R.shortDate(d) + (isMonthly(d) ? ' (monthly)' : ' (weekly)') + '</option>'; }).join('') + '<option value="other"' + (n.customExp ? ' selected' : '') + '>Other date…</option></select>' +
          (n.customExp ? '<input id="n-cexp" type="date" value="' + esc(n.expiry) + '">' : '') + '<small>Tuesdays; a holiday moves it a day earlier</small></label>' +
          (n.type !== 'FUT' ? '<label class="f">Strike<input id="n-strike" type="number" step="any" value="' + esc(n.strike) + '"><small id="n-atm"></small></label>' : '') + '</div><div id="n-chain"></div>';
      } else if (m === 'MCX') {
        const c = T.mcx, spec = R.MCX[c.sym];
        h += '<div class="grid2"><label class="f">Commodity<select id="c-sym">' + Object.keys(R.MCX).map(function (k) { return '<option value="' + k + '"' + (c.sym === k ? ' selected' : '') + '>' + R.MCX[k].name + ' (' + k + ', ' + R.MCX[k].size + ')</option>'; }).join('') + '</select><small>Price in ' + spec.unit + '</small></label>' +
          '<label class="f">Expiry date<input id="c-exp" type="date" value="' + esc(c.expiry) + '"><small>From the MCX contract list in your broker app</small></label></div>';
      }
      box.innerHTML = h;
      if (m === 'NFO') nfoHints();
    }
    function isMonthly(d) { const x = new Date(d + 'T00:00:00Z'); return new Date(x.getTime() + 7 * 86400000).getUTCMonth() !== x.getUTCMonth(); }
    function nfoInst() {
      const n = T.nfo, isIdx = !!R.INDEX[n.und], und = isIdx ? n.und : (n.stock || '').toUpperCase().trim();
      if (!und || !n.expiry) return null;
      const lot = isIdx ? R.INDEX[n.und].lot : parseInt(n.lot, 10);
      if (n.type !== 'FUT' && !(parseFloat(n.strike) > 0)) return null;
      if (!(lot > 0)) return null;
      return { m: 'NFO', sym: und, und: und, type: n.type, expiry: n.expiry, strike: n.type === 'FUT' ? 0 : parseFloat(n.strike), lot: lot };
    }
    function nfoHints() {
      const n = T.nfo, und = R.INDEX[n.und] ? n.und : (n.stock || '').toUpperCase().trim();
      if (!und) return;
      F.underlying(und).then(function (q) {
        const el = $('#n-atm', main); if (el) el.textContent = und + ' is ' + U.px(q.price) + ' (' + U.ago(q.ts) + ')';
      }).catch(function () {});
      F.nseChain(und).then(function (c) {
        const box = $('#n-chain', main); if (!box) return;
        if (!R.INDEX[n.und]) { const lr = c.rows.filter(function (r) { return r.lot; })[0]; if (lr && !n.lot) { n.lot = lr.lot; const li = $('#n-lot', main); if (li) li.value = lr.lot; update(); } }
        if (n.type === 'FUT') return;
        const rows = c.rows.filter(function (r) { return r.type === n.type && r.expiry === n.expiry; }).sort(function (x, y) { return Math.abs(x.strike - c.und) - Math.abs(y.strike - c.und); }).slice(0, 12).sort(function (x, y) { return x.strike - y.strike; });
        if (rows.length) box.innerHTML = '<p class="mut" style="font-size:13px;margin:8px 0 4px">Strikes near ' + U.px(c.und) + ' (NSE, delayed). Tap one:</p><div class="seg">' + rows.map(function (r) { return '<button data-strike="' + r.strike + '">' + r.strike + ' · ' + U.px(r.price) + '</button>'; }).join('') + '</div>';
      }).catch(function () {});
    }
    /* ---- quote ---- */
    function loadQuote() {
      const box = $('#t-quote', main);
      if (!T.inst) { box.innerHTML = ''; return; }
      box.innerHTML = '<div class="quote"><span class="mut">Getting price…</span></div>';
      const inst = T.inst;
      F.quote(inst).then(function (q) {
        if (T.inst !== inst) return;
        T.quote = q; U.quotes[R.key(inst)] = q;
        if (q.lot && inst.m === 'NFO' && !R.INDEX[inst.und] && !inst.lot) inst.lot = q.lot;
        if (!T.pxTouched) { T.px = q.price; const el = $('#o-px', main); if (el) el.value = q.price; }
        drawQuote(); update();
      }, function (e) {
        if (T.inst !== inst) return;
        T.quote = null;
        box.innerHTML = '<div class="alert">' + U.esc(e.message) + '</div>';
        update();
      });
    }
    function drawQuote() {
      const q = T.quote; if (!q) return;
      const delay = q.delayed ? 'delayed' : 'live';
      $('#t-quote', main).innerHTML = '<div class="quote"><span>' + U.esc(R.label(T.inst)) + '</span><b class="num">' + U.px(q.price) + '</b>' +
        (q.mark ? '<span class="num">mark ' + U.px(q.mark) + ' · funding ' + (q.funding * 100).toFixed(4) + '% / 8h</span>' : '') +
        '<span class="src">' + U.esc(q.src) + ', ' + delay + ', price time ' + U.when(q.ts) + ' (' + U.ago(q.ts) + ')</span><button class="tbtn sm" data-rq>Refresh</button></div>';
    }
    /* ---- order form ---- */
    function drawOrder() {
      const box = $('#t-ord', main);
      if (!T.inst) { box.innerHTML = '<p class="mut" style="margin:0">Pick an instrument first.</p>'; return; }
      const i = T.inst, lot = i.lot > 1, perp = i.m === 'PERP', fo = i.m === 'NFO' || i.m === 'MCX';
      const spec = perp ? R.perpSpec(i.sym) : null;
      if (T.mpct == null && fo) T.mpct = R.defaultMarginPct(i);
      const prods = R.PRODUCTS[i.m];
      let h = '<h3>Order</h3><div class="seg bs" style="margin-bottom:12px"><button data-side="1" class="' + (T.side > 0 ? 'on' : '') + '"' + (exitPos ? ' disabled' : '') + '>Buy' + (perp ? ' / Long' : '') + '</button><button data-side="-1" class="' + (T.side < 0 ? 'on' : '') + '"' + (exitPos ? ' disabled' : '') + '>Sell' + (perp ? ' / Short' : '') + '</button></div>';
      h += '<div class="grid2">';
      h += '<label class="f">Product<select id="o-prod"' + (exitPos ? ' disabled' : '') + '>' + prods.map(function (p) { return '<option value="' + p[0] + '"' + (p[0] === T.prod ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select><small>' + prodHelp(i, T.prod) + '</small></label>';
      if (perp) h += '<label class="f">Leverage (max ' + spec.max + 'x)<input id="o-lev" type="number" min="1" max="' + spec.max + '" step="1" value="' + T.lev + '"><small>Margin = position value ÷ leverage</small></label>';
      h += lot ? '<label class="f">Lots<input id="o-lots" type="number" min="1" step="1" inputmode="numeric" value="' + T.lots + '"><small>1 lot = ' + i.lot + (i.m === 'MCX' ? ' units (' + R.MCX[i.sym].size + ')' : ' qty') + '</small></label>'
        : '<label class="f">Quantity<input id="o-qty" type="number" min="0" step="any" inputmode="decimal" value="' + (T.qty == null ? '' : T.qty) + '"><small>' + (i.m === 'CRYPTO' || i.m === 'PERP' ? 'In coins, e.g. 0.01 BTC' : i.m === 'US' ? 'Shares (fractions allowed)' : 'Shares') + '</small></label>';
      h += '<label class="f">Order type<select id="o-ot">' + [['MKT', 'Market'], ['LMT', 'Limit'], ['SLM', 'Stop (SL-M)'], ['SL', 'Stop-limit (SL)']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === T.ot ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>';
      if (T.ot === 'SL' || T.ot === 'SLM') h += '<label class="f">Trigger price<input id="o-trg" type="number" step="any" inputmode="decimal" value="' + (T.trg == null ? '' : T.trg) + '"></label>';
      if (T.ot !== 'SLM') h += '<label class="f">' + (T.ot === 'MKT' ? 'Fill price' : 'Limit price') + '<input id="o-px" type="number" step="any" inputmode="decimal" value="' + (T.px == null ? '' : T.px) + '"><small>' + (T.ot === 'MKT' ? 'Filled from the delayed price. Change it to the price you really got.' : 'Fills when real candles reach it') + '</small></label>';
      if (T.ot === 'MKT') h += '<label class="f">When (if not now)<input id="o-when" type="datetime-local" value="' + (T.when ? localIso(T.when) : '') + '" max="' + localIso(Date.now()) + '"><small>For a trade you already took. Leave empty for now.</small></label>';
      if (fo && (!R.isOption(i) || T.side < 0)) h += '<label class="f">Margin % of contract value<input id="o-mpct" type="number" min="1" max="100" step="0.5" value="' + T.mpct + '"><small>Estimate of SPAN + exposure. Check your broker\'s margin calculator.</small></label>';
      h += '</div>';
      if (!exitPos) {
        h += '<h3 style="margin-top:14px">Plan (this is what your stats are built on)</h3><div class="grid2">' +
          '<label class="f">Stop loss<input id="o-stop" type="number" step="any" inputmode="decimal" value="' + (T.stop == null ? '' : T.stop) + '"><small>Needed to measure the trade in R</small></label>' +
          '<label class="f">Target<input id="o-tgt" type="number" step="any" inputmode="decimal" value="' + (T.tgt == null ? '' : T.tgt) + '"></label>' +
          '<label class="f">Strategy<input id="o-strat" list="o-strats" value="' + U.esc(T.strat) + '" placeholder="e.g. Breakout"><datalist id="o-strats">' + pastStrats.map(function (s) { return '<option value="' + U.esc(s) + '">'; }).join('') + '</datalist></label></div>' +
          '<label class="f" style="margin-top:10px">Why this trade?<textarea id="o-why" placeholder="Setup, confirmation, what would prove you wrong">' + U.esc(T.why) + '</textarea></label>' +
          '<div class="tags" style="margin-top:10px"><label><input type="checkbox" id="o-as"' + (T.autoStop ? ' checked' : '') + '> Place the stop-loss order</label><label><input type="checkbox" id="o-at"' + (T.autoTgt ? ' checked' : '') + '> Place the target order</label></div>' +
          '<p class="mut" style="font-size:12.5px;margin:6px 0 0">Stop and target are exit orders that cancel each other. They are checked against real candles (crypto, and NSE/US stocks with the price proxy). If one candle touches both, the stop counts.</p>';
      }
      box.innerHTML = h;
    }
    function localIso(ms) { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); }
    /* Intraday orders are only accepted during market hours (IST), like a real broker. */
    function timeProblem(o, t) {
      if (t > Date.now() + 60000) return 'The time cannot be in the future.';
      if (exitPos && t < exitPos.opened) return 'An exit cannot be before the position was opened (' + U.when(exitPos.opened) + ').';
      if (o.prod !== 'MIS' || exitPos) return '';
      const p = R.istParts(t), open = o.inst.m === 'MCX' ? 9 * 60 : 9 * 60 + 15, cut = R.SQUARE_OFF[o.inst.m];
      if (p.wd === 0 || p.wd === 6) return 'Markets are closed at weekends. Intraday (MIS) needs a weekday time.';
      if (p.min < open || p.min >= cut) return 'Intraday (MIS) orders are only accepted between ' + MP.tr.auto.hm(open) + ' and ' + MP.tr.auto.hm(cut) + ' IST. Use the "When" field for a trade you took earlier, or choose ' + (o.inst.m === 'NSE' ? 'Delivery (CNC)' : 'Overnight (NRML)') + '.';
      return '';
    }
    function prodHelp(i, p) {
      if (i.m === 'NSE') return p === 'CNC' ? 'Pay in full, hold as long as you like. No short selling.' : '5x leverage (20% margin). Short selling allowed. Squared off at 3:20 PM.';
      if (i.m === 'NFO' || i.m === 'MCX') return p === 'MIS' ? 'Intraday: squared off at ' + MP.tr.auto.hm(R.SQUARE_OFF[i.m]) + '. Same margin as overnight.' : 'Carry until you exit or the contract expires.';
      if (i.m === 'PERP') return p === 'ISO' ? 'Only this position\'s margin can be lost.' : 'The whole USDT balance backs every cross position.';
      if (i.m === 'US') return p === 'CASH' ? 'Long only, pay in full.' : 'Short selling allowed (50% margin).';
      return 'Pay in full. Fee 0.1%.';
    }
    function order() {
      const i = T.inst; if (!i) return null;
      const q = i.lot > 1 ? T.lots * i.lot : T.qty;
      const price = T.ot === 'SLM' ? T.trg : T.px;
      return { inst: i, side: T.side, qty: q, ot: T.ot, px: price, trg: T.trg, prod: T.prod, lev: i.m === 'PERP' ? T.lev : undefined, mpct: T.mpct == null ? undefined : T.mpct };
    }
    /* ---- summary ---- */
    function update() {
      const box = $('#t-sum', main);
      const o = order();
      if (!o) { box.innerHTML = ''; return; }
      const s = D.state(id);
      const pv = E.preview(s, o, U.quotes);
      const tp = timeProblem(o, T.ot === 'MKT' && T.when ? T.when : Date.now());
      if (pv.ok && tp) { pv.ok = false; pv.reason = tp; }
      const m = E.mark(s, U.quotes);
      let h = '<div class="sum">';
      h += kv('Order value', U.money(pv.value, kind));
      if (pv.reducing) h += kv('Closes', 'existing position' + (pv.cost ? ' and opens the rest' : ''));
      if (pv.cost) h += kv(pv.margin ? 'Margin blocked' : 'Cost', U.money(pv.cost, kind));
      h += kv('Charges (estimate)', U.money(pv.charges.total, kind) + (Object.keys(pv.charges.parts).length ? '<br><small class="mut">' + Object.keys(pv.charges.parts).map(function (k) { return k + ' ' + U.money(pv.charges.parts[k], kind, 2); }).join(' · ') + '</small>' : ''));
      h += kv('Available now', U.money(pv.available, kind));
      if (o.inst.m === 'PERP' && o.px > 0 && o.qty > 0 && !pv.reducing) {
        const spec = R.perpSpec(o.inst.sym);
        const wb = o.prod === 'ISO' ? o.qty * o.px / o.lev : m.available + o.qty * o.px / o.lev;
        const lp = R.liqPrice(o.side, o.qty, o.px, wb, spec.mmr);
        h += kv('Liquidation price (approx.)', '<b class="dn">' + U.px(lp) + '</b> <small class="mut">' + (lp ? ((lp / o.px - 1) * 100).toFixed(2) + '% away' : '') + '</small>');
      }
      if (!exitPos && T.stop > 0 && o.px > 0 && o.qty > 0) {
        const risk = Math.abs(o.px - T.stop) * o.qty + pv.charges.total * 2;
        const wrong = o.side > 0 ? T.stop >= o.px : T.stop <= o.px;
        h += kv('Loss if the stop is hit (incl. charges)', '<b class="dn">' + U.money(risk, kind) + '</b> <small class="mut">' + (m.equity > 0 ? (risk / m.equity * 100).toFixed(2) + '% of account' : '') + '</small>');
        if (wrong) h += '<div class="alert bad">The stop is on the wrong side of the entry for a ' + (o.side > 0 ? 'buy' : 'sell') + '.</div>';
        else if (m.equity > 0 && risk / m.equity > 0.02) h += '<div class="alert">This risks more than 2% of the account. The usual rule is 1-2% per trade.</div>';
        if (T.tgt > 0 && !wrong) {
          const r = Math.abs(T.tgt - o.px) / Math.abs(o.px - T.stop);
          h += kv('Reward : risk', '<b class="' + (r >= 1.5 ? 'up' : 'dn') + '">' + r.toFixed(2) + '</b>' + (r < 1.5 ? ' <small class="mut">below 1.5</small>' : ''));
        }
      } else if (!exitPos) h += '<div class="alert info">No stop loss: this trade will count in hit ratio and P&amp;L, but not in R.</div>';
      if (!pv.ok) h += '<div class="alert bad">' + U.esc(pv.reason) + '</div>';
      h += '<div class="btnrow" style="margin-top:12px"><button class="tbtn ' + (T.side > 0 ? 'buy' : 'sell') + '" id="o-go"' + (pv.ok ? '' : ' disabled') + '>' + (T.side > 0 ? 'Buy' : 'Sell') + ' ' + U.qty(o.qty || 0) + ' ' + U.esc(R.label(o.inst)) + (T.ot === 'MKT' ? ' at ' + U.px(o.px) : '') + '</button></div></div>';
      box.innerHTML = h;
    }
    function kv(k, v) { return '<div class="kv"><span>' + k + '</span><b>' + v + '</b></div>'; }

    function setInst(inst) {
      T.inst = inst; T.quote = null; T.pxTouched = false; T.px = null;
      if (inst && T.qty == null && inst.lot <= 1) T.qty = inst.m === 'CRYPTO' || inst.m === 'PERP' ? null : 1;
      drawInst(); drawOrder(); loadQuote(); update();
    }

    /* ---- submit ---- */
    function submit() {
      const o = order(), s = D.state(id), pv = E.preview(s, o, U.quotes);
      const now = T.ot === 'MKT' && T.when ? T.when : Date.now();
      const tp = timeProblem(o, now);
      if (!pv.ok || tp) { U.toast(pv.ok ? tp : pv.reason); return; }
      if (T.ot === 'LMT' && !(T.px > 0)) { U.toast('Enter a limit price.'); return; }
      if ((T.ot === 'SL' || T.ot === 'SLM') && !(T.trg > 0)) { U.toast('Enter a trigger price.'); return; }
      const oid = D.uid('o'), evs = [];
      const ord = { id: D.uid('e'), a: id, t: now, k: 'ord', oid: oid, inst: o.inst, side: o.side, qty: o.qty, ot: o.ot, px: o.px, prod: o.prod };
      if (o.trg != null && (o.ot === 'SL' || o.ot === 'SLM')) ord.trg = o.trg;
      if (o.lev) ord.lev = o.lev; if (o.mpct != null) ord.mpct = o.mpct;
      if (!exitPos) { if (T.stop > 0) ord.stop = T.stop; if (T.tgt > 0) ord.tgt = T.tgt; if (T.strat) ord.strat = T.strat.trim(); if (T.why) ord.why = T.why.trim(); }
      if (exitPos) ord.ro = true;
      evs.push(ord);
      if (o.ot === 'MKT') evs.push({ id: D.uid('e'), a: id, t: now + 1, k: 'fill', oid: oid, px: o.px, src: T.quote && Math.abs(T.quote.price - o.px) < 1e-9 ? 'quote' : 'you' });
      if (!exitPos && !pv.reducing) {
        const g = D.uid('g');
        const base = { a: id, t: now + 2, k: 'ord', inst: o.inst, side: -o.side, qty: o.qty, prod: o.prod, ro: true, oco: g, parent: oid };
        if (o.lev) base.lev = o.lev; if (o.mpct != null) base.mpct = o.mpct;
        if (T.autoStop && T.stop > 0) evs.push(Object.assign({ id: D.uid('e'), oid: D.uid('o'), ot: 'SLM', trg: T.stop, px: T.stop }, base));
        if (T.autoTgt && T.tgt > 0) evs.push(Object.assign({ id: D.uid('e'), oid: D.uid('o'), ot: 'LMT', px: T.tgt }, base));
      }
      D.add(evs);
      U.toast(o.ot === 'MKT' ? 'Order filled at ' + U.px(o.px) : 'Order placed. It fills when real prices reach it.');
      location.hash = 'a/' + id + '/' + (o.ot === 'MKT' ? 'positions' : 'orders');
    }

    /* ---- events ---- */
    let searchTimer = null;
    main.oninput = function (e) {
      const t = e.target, v = t.value, num = parseFloat(v);
      if (t.id === 't-q') {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          const res = $('#t-res', main);
          if (!v.trim()) { res.innerHTML = ''; return; }
          const typed = v.trim().toUpperCase().replace(/\s+/g, '');
          const manual = T.market === 'CRYPTO' || T.market === 'PERP' ? (/USDT$/.test(typed) ? typed : typed + 'USDT') : typed;
          F.search(T.market, v).then(function (list) {
            res.innerHTML = '<div class="results">' + list.map(function (x) { return '<button data-pick="' + U.esc(x.sym) + '" data-name="' + U.esc(x.name) + '"><b>' + U.esc(x.sym) + '</b> <small>' + U.esc(x.name) + '</small></button>'; }).join('') +
              (list.some(function (x) { return x.sym === manual; }) ? '' : '<button data-pick="' + U.esc(manual) + '">Use <b>' + U.esc(manual) + '</b> as typed</button>') + '</div>';
          }, function (err) {
            res.innerHTML = '<div class="results"><button data-pick="' + U.esc(manual) + '">Use <b>' + U.esc(manual) + '</b></button></div><small class="mut">' + U.esc(err.message) + '</small>';
          });
        }, 300);
        return;
      }
      if (t.id === 'n-stock') { T.nfo.stock = v; T.nfo.lot = ''; tryNfo(); return; }
      if (t.id === 'n-lot') { T.nfo.lot = v; tryNfo(); return; }
      if (t.id === 'n-strike') { T.nfo.strike = v; tryNfo(); return; }
      if (t.id === 'o-qty') T.qty = isNaN(num) ? null : num;
      if (t.id === 'o-lots') T.lots = isNaN(num) ? 0 : Math.max(0, Math.round(num));
      if (t.id === 'o-px') { T.px = isNaN(num) ? null : num; T.pxTouched = true; }
      if (t.id === 'o-trg') T.trg = isNaN(num) ? null : num;
      if (t.id === 'o-lev') T.lev = Math.max(1, Math.round(num) || 1);
      if (t.id === 'o-mpct') T.mpct = num > 0 ? num : null;
      if (t.id === 'o-stop') T.stop = isNaN(num) ? null : num;
      if (t.id === 'o-tgt') T.tgt = isNaN(num) ? null : num;
      if (t.id === 'o-strat') T.strat = v;
      if (t.id === 'o-why') { T.why = v; return; }
      if (t.id === 'o-when') { const ms = v ? new Date(v).getTime() : null; T.when = ms && isFinite(ms) ? ms : null; }
      if (t.id === 'o-as') T.autoStop = t.checked;
      if (t.id === 'o-at') T.autoTgt = t.checked;
      update();
    };
    let nfoTimer = null;
    function tryNfo() {
      clearTimeout(nfoTimer);
      nfoTimer = setTimeout(function () {
        const inst = nfoInst();
        if (!inst) { T.inst = null; drawOrder(); $('#t-quote', main).innerHTML = ''; update(); return; }
        if (T.inst && R.key(T.inst) === R.key(inst) && T.inst.lot === inst.lot) return;
        T.inst = inst; T.quote = null; T.pxTouched = false; T.px = null; T.mpct = null;
        drawOrder(); loadQuote(); update();
      }, 350);
    }
    main.onchange = function (e) {
      const t = e.target, v = t.value;
      if (t.id === 'n-und') { T.nfo.und = v === 'STOCK' ? 'STOCK' : v; T.nfo.strike = ''; T.nfo.customExp = false; T.nfo.expiry = ''; T.inst = null; drawInst(); tryNfo(); }
      else if (t.id === 'n-exp') { if (v === 'other') { T.nfo.customExp = true; } else { T.nfo.customExp = false; T.nfo.expiry = v; } drawInst(); tryNfo(); }
      else if (t.id === 'n-cexp') { T.nfo.expiry = v; tryNfo(); }
      else if (t.id === 'c-sym' || t.id === 'c-exp') {
        if (t.id === 'c-sym') T.mcx.sym = v; else T.mcx.expiry = v;
        if (t.id === 'c-sym') drawInst();
        const c = T.mcx;
        if (c.expiry) setInst({ m: 'MCX', sym: c.sym, type: 'FUT', expiry: c.expiry, lot: R.MCX[c.sym].lot }); else { T.inst = null; drawOrder(); update(); }
      }
      else if (t.id === 'o-prod') { T.prod = v; drawOrder(); update(); }
      else if (t.id === 'o-ot') {
        T.ot = v;
        if ((v === 'SL' || v === 'SLM') && T.trg == null && T.quote) T.trg = T.quote.price;
        drawOrder(); update();
      }
      else if (t.id === 'o-as' || t.id === 'o-at') main.oninput(e);
    };
    main.onclick = function (e) {
      const t = e.target;
      const mk = t.closest('[data-mk]');
      if (mk && !exitPos) { T.market = mk.dataset.mk; T.prod = R.PRODUCTS[T.market][0][0]; T.inst = null; T.qty = null; T.lots = 1; T.mpct = null; drawMarket(); drawInst(); drawOrder(); $('#t-quote', main).innerHTML = ''; update(); if (T.market === 'NFO') tryNfo(); return; }
      const pk = t.closest('[data-pick]');
      if (pk) {
        const sym = pk.dataset.pick;
        setInst({ m: T.market, sym: sym, type: T.market === 'PERP' ? 'PERP' : T.market === 'CRYPTO' ? 'SPOT' : 'EQ', lot: 1, name: pk.dataset.name || '' });
        return;
      }
      const nt = t.closest('[data-ntype]'); if (nt) { T.nfo.type = nt.dataset.ntype; drawInst(); tryNfo(); return; }
      const sk = t.closest('[data-strike]'); if (sk) { T.nfo.strike = sk.dataset.strike; const el = $('#n-strike', main); if (el) el.value = sk.dataset.strike; tryNfo(); return; }
      const sd = t.closest('[data-side]'); if (sd && !exitPos) { T.side = +sd.dataset.side; drawOrder(); update(); return; }
      if (t.closest('[data-rq]')) { F.clear(); loadQuote(); return; }
      if (t.id === 'o-go') submit();
    };

    drawMarket(); drawInst(); drawOrder();
    if (T.inst) loadQuote(); else if (T.market === 'NFO') tryNfo();
    update();
  };
})();
