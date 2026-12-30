/* Order ticket: #order/<accountId>[/<positionKey>/<x|add>]
   Pick a market and instrument, see the delayed price, and place the order.
   The fill price of a market order is always editable: the delayed price is a
   starting point, and you type the price you really saw. */
(function () {
  const R = MP.tr.rules, E = MP.tr.engine, D = MP.tr.data, F = MP.tr.feeds;
  let U;
  const STRATS = ['Breakout', 'Pullback to support', 'Trend following', 'Reversal pattern', 'Range trade', 'Momentum', 'News', 'Option selling', 'Hedge'];

  /* pre (optional, from the screener): { m: 'NSE', sym, side: 1|-1, stop, tgt } fills the ticket in. */
  MP.tr.ticket = function (main, id, pkArg, mode, pre) {
    U = MP.tr.ui;
    const $ = U.$, esc = U.esc;
    const a = D.account(id);
    if (!a) { main.innerHTML = '<div class="tp"><p>Account not found. <a href="#">Back</a></p></div>'; return; }
    const kind = a.kind, markets = R.KINDS[kind].markets;
    const T = { market: markets[0], inst: null, side: 1, prod: null, lev: 10, ot: 'MKT', lots: 1, qty: null, px: null, trg: null, stop: null, tgt: null,
      autoStop: true, autoTgt: true, riskPct: (MP.store.get('ptradeRisk', 1) || 1), amt: null, strat: '', why: '', mpct: null, quote: null, pxTouched: false, nfo: { und: 'NIFTY', stock: '', type: 'CE', expiry: '', strike: '', lot: '' }, mcx: { sym: 'GOLDM', expiry: '' } };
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
      '<div class="form" id="t-mk"></div><div class="form" id="t-inst"></div><div id="t-quote"></div><div id="t-chart"></div><div class="form" id="t-ord"></div><div id="t-sum"></div></div>';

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
        const ph = m === 'NSE' ? 'Search, e.g. REL, hdfc bank, infosys' : m === 'US' ? 'Search, e.g. AAPL, tesla, SPY' : 'Search, e.g. BTC, ETH, SOL';
        h += '<div class="srch"><input id="t-q" type="search" role="combobox" aria-expanded="false" aria-controls="t-res" aria-label="Search symbol or company" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" placeholder="' + ph + '" value="' + esc(T.inst ? T.inst.sym : '') + '"><div id="t-res" role="listbox"></div></div>';
        const rec = recent(m), quick = m === 'CRYPTO' || m === 'PERP' ? ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT'] : m === 'NSE' ? ['RELIANCE', 'HDFCBANK', 'TCS', 'INFY', 'ICICIBANK', 'SBIN'] : ['AAPL', 'NVDA', 'TSLA', 'MSFT', 'SPY', 'QQQ'];
        const chips = rec.concat(quick.filter(function (x) { return rec.indexOf(x) < 0; })).slice(0, 8);
        h += '<div class="chips"><span class="mut">' + (rec.length ? 'Recent and popular' : 'Popular') + ':</span>' + chips.map(function (c) { return '<button data-pick="' + esc(c) + '"' + (T.inst && T.inst.sym === c ? ' class="on"' : '') + '>' + esc(c.replace(/USDT$/, '')) + '</button>'; }).join('') + '</div>';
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
      } else if (m === 'CMDTY') {
        const cats = {}; Object.keys(R.CMDTY).forEach(function (k) { const c = R.CMDTY[k]; (cats[c.cat] = cats[c.cat] || []).push(k); });
        h += '<p class="mut" style="font-size:13px;margin:0 0 6px">No expiry or lot to pick: buy or sell any quantity. Prices follow the nearest US futures contract (delayed), so they can jump on the day the contract rolls to the next month.</p>' +
          Object.keys(cats).map(function (cat) { return '<div class="chips"><span class="mut">' + cat + ':</span>' + cats[cat].map(function (k) { return '<button data-cpick="' + k + '"' + (T.inst && T.inst.sym === k ? ' class="on"' : '') + '>' + esc(R.CMDTY[k].name) + '</button>'; }).join('') + '</div>'; }).join('') +
          (T.inst ? '<p class="mut" style="font-size:12.5px;margin:6px 0 0">Price in ' + esc(R.cmdtyUnit(T.inst.sym, T.inst.cur)) + '.</p>' : '');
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
      const i = T.inst, st = F.status(i.m), ch = q.prev ? q.price - q.prev : null;
      const name = i.name || q.name || (MP.tr.search && MP.tr.search.nameOf(i.m, i.sym)) || '';
      let h = '<div class="qcard"><div class="qtop"><div><b class="qsym">' + U.esc(R.label(i)) + '</b> <span class="pill2">' + U.esc(R.MARKETS[i.m]) + '</span>' +
        (name ? '<div class="mut qname">' + U.esc(name) + '</div>' : '') + '</div>' +
        '<span class="mstat ' + (st.open ? 'open' : '') + '">' + U.esc(st.text) + '</span></div>';
      h += '<div class="qmid"><div><b class="qpx num">' + U.px(q.price) + '</b>' +
        (ch != null ? ' <span class="num ' + (ch >= 0 ? 'up' : 'dn') + '">' + (ch >= 0 ? '+' : '') + U.px(ch) + ' (' + (ch >= 0 ? '+' : '') + (ch / q.prev * 100).toFixed(2) + '%)</span>' : '') +
        '<div class="src">' + (q.delayed ? 'Delayed' : 'Live') + ' · ' + U.esc(q.src) + ' · price time ' + U.when(q.ts) + ' (' + U.ago(q.ts) + ')</div></div><div id="q-spark" class="qspark"></div></div>';
      const rows = [];
      if (q.low != null && q.high != null) rows.push(range((q.rangeLabel || 'Day') + ' range', q.low, q.high, q.price));
      if (q.l52 != null && q.h52 != null) rows.push(range('52-week range', q.l52, q.h52, q.price));
      const facts = [];
      if (q.prev) facts.push([q.rangeLabel === '24h' ? 'Price 24h ago' : 'Prev. close', U.px(q.prev)]);
      if (q.vol) facts.push([q.rangeLabel === '24h' ? '24h volume' : 'Volume', compact(q.vol) + (q.rangeLabel === '24h' ? ' USDT' : '')]);
      if (q.mark) facts.push(['Mark price', U.px(q.mark)]);
      if (q.funding != null && !isNaN(q.funding)) facts.push(['Funding / 8h', (q.funding * 100).toFixed(4) + '%' + (q.nextFunding ? ' · next ' + new Date(q.nextFunding).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '')]);
      if (q.und) facts.push(['Underlying', U.px(q.und)]);
      h += rows.join('') + (facts.length ? '<div class="qfacts">' + facts.map(function (f) { return '<div><span>' + f[0] + '</span><b class="num">' + f[1] + '</b></div>'; }).join('') + '</div>' : '');
      h += '<div class="btnrow" style="margin:6px 0 0"><button class="tbtn sm" data-rq>Refresh price</button><button class="tbtn sm" data-usepx>Use this price</button></div></div>';
      $('#t-quote', main).innerHTML = h;
      const sp = q.spark && q.spark.length > 2 ? Promise.resolve(q.spark) : F.spark(i);
      sp.then(function (pts) { const el = $('#q-spark', main); if (el && pts && pts.length > 2 && T.inst === i) el.innerHTML = sparkSvg(pts, q.prev); }).catch(function () {});
    }
    function range(label, lo, hi, v) {
      const pct = hi > lo ? Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)) : 50;
      return '<div class="qrange"><span class="mut">' + label + '</span><div class="rbar"><span class="num">' + U.px(lo) + '</span><i><b style="left:' + pct.toFixed(1) + '%"></b></i><span class="num">' + U.px(hi) + '</span></div></div>';
    }
    function compact(v) {
      if (kind === 'india') return v >= 1e7 ? (v / 1e7).toFixed(2) + ' Cr' : v >= 1e5 ? (v / 1e5).toFixed(2) + ' L' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : String(Math.round(v));
      return v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : String(Math.round(v));
    }
    function sparkSvg(pts, prev) {
      const W = 160, H = 48, vs = pts.map(function (p) { return p[1]; });
      let lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
      if (prev) { lo = Math.min(lo, prev); hi = Math.max(hi, prev); }
      if (hi === lo) { hi += 1; lo -= 1; }
      const X = function (k) { return (k / (pts.length - 1) * (W - 2) + 1).toFixed(1); }, Y = function (v) { return (H - 2 - (v - lo) / (hi - lo) * (H - 4)).toFixed(1); };
      const up = vs[vs.length - 1] >= (prev || vs[0]);
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Price over the ' + (pts.length > 300 ? 'day' : 'last 24 hours') + ', ' + (up ? 'up' : 'down') + '">' +
        (prev ? '<line x1="0" x2="' + W + '" y1="' + Y(prev) + '" y2="' + Y(prev) + '" stroke="var(--line2)" stroke-dasharray="3 3"/>' : '') +
        '<polyline fill="none" stroke="' + (up ? 'var(--green)' : 'var(--red)') + '" stroke-width="1.6" points="' + pts.map(function (p, k) { return X(k) + ',' + Y(p[1]); }).join(' ') + '"/></svg>';
    }
    /* recently traded symbols, per market (newest first) */
    function recent(m) { return ((MP.store.get('ptradeRecent', {}) || {})[m] || []).slice(0, 6); }
    function remember(inst) {
      if (inst.m === 'NFO' || inst.m === 'MCX' || inst.m === 'CMDTY') return;
      MP.store.update('ptradeRecent', {}, function (r) { r = r || {}; const l = (r[inst.m] || []).filter(function (x) { return x !== inst.sym; }); l.unshift(inst.sym); r[inst.m] = l.slice(0, 8); return r; });
    }
    /* ---- order form ---- */
    function drawOrder() {
      const box = $('#t-ord', main);
      if (!T.inst) { box.innerHTML = '<p class="mut" style="margin:0">Pick an instrument first.</p>'; return; }
      const i = T.inst, lot = i.lot > 1, perp = i.m === 'PERP', fo = i.m === 'NFO' || i.m === 'MCX', cm = i.m === 'CMDTY';
      const spec = perp ? R.perpSpec(i.sym) : null;
      if (T.mpct == null && (fo || cm)) T.mpct = R.defaultMarginPct(i);
      const prods = R.PRODUCTS[i.m];
      let h = '<h3>Order</h3><div class="seg bs" style="margin-bottom:12px"><button data-side="1" class="' + (T.side > 0 ? 'on' : '') + '"' + (exitPos ? ' disabled' : '') + '>Buy' + (perp ? ' / Long' : '') + '</button><button data-side="-1" class="' + (T.side < 0 ? 'on' : '') + '"' + (exitPos ? ' disabled' : '') + '>Sell' + (perp ? ' / Short' : '') + '</button></div>';
      h += '<div class="grid2">';
      h += '<label class="f">Product<select id="o-prod"' + (exitPos ? ' disabled' : '') + '>' + prods.map(function (p) { return '<option value="' + p[0] + '"' + (p[0] === T.prod ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select><small>' + prodHelp(i, T.prod) + '</small></label>';
      if (perp) h += '<label class="f">Leverage (max ' + spec.max + 'x)<input id="o-lev" type="number" min="1" max="' + spec.max + '" step="1" value="' + T.lev + '"><small>Margin = position value ÷ leverage</small></label>';
      h += lot ? '<label class="f">Lots<input id="o-lots" type="number" min="1" step="1" inputmode="numeric" value="' + T.lots + '"><small>1 lot = ' + i.lot + (i.m === 'MCX' ? ' units (' + R.MCX[i.sym].size + ')' : ' qty') + '</small></label>'
        : '<label class="f">Quantity<input id="o-qty" type="number" min="0" step="any" inputmode="decimal" value="' + (T.qty == null ? '' : T.qty) + '"><small>' + (i.m === 'CRYPTO' || i.m === 'PERP' ? 'In coins, e.g. 0.01 BTC' : cm ? 'In ' + esc(R.CMDTY[i.sym].q) + ', any amount' : i.m === 'US' ? 'Shares (fractions allowed)' : 'Shares') + '</small></label>';
      h += '<label class="f">Order type<select id="o-ot">' + [['MKT', 'Market'], ['LMT', 'Limit'], ['SLM', 'Stop (SL-M)'], ['SL', 'Stop-limit (SL)']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === T.ot ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>';
      if (T.ot === 'SL' || T.ot === 'SLM') h += '<label class="f">Trigger price<input id="o-trg" type="number" step="any" inputmode="decimal" value="' + (T.trg == null ? '' : T.trg) + '"></label>';
      if (T.ot !== 'SLM') h += '<label class="f">' + (T.ot === 'MKT' ? 'Fill price' : 'Limit price') + '<input id="o-px" type="number" step="any" inputmode="decimal" value="' + (T.px == null ? '' : T.px) + '"><small>' + (T.ot === 'MKT' ? 'Filled from the delayed price. Change it to the price you really got.' : 'Fills when real candles reach it') + '</small></label>';
      if (T.ot === 'MKT') h += '<label class="f">Date and time<input id="o-when" type="datetime-local" value="' + localIso(T.when || Date.now()) + '" max="' + localIso(Date.now() + 60000) + '"><small>' + (T.when ? 'Back-dated. <a href="#" data-now>Use now</a>' : 'Now. Change it only for a trade you took earlier.') + '</small></label>';
      if (cm && T.prod === 'MARGIN') h += '<label class="f">Margin %<input id="o-mpct" type="number" min="1" max="100" step="0.5" value="' + T.mpct + '"><small>' + (100 / T.mpct).toFixed(1).replace(/\.0$/, '') + 'x leverage. Futures exchange margins are roughly 5-15%.</small></label>';
      if (fo && (!R.isOption(i) || T.side < 0)) h += '<label class="f">Margin % of contract value<input id="o-mpct" type="number" min="1" max="100" step="0.5" value="' + T.mpct + '"><small>Estimate of SPAN + exposure. Check your broker\'s margin calculator.</small></label>';
      h += '</div>';
      if (!exitPos) {
        h += '<div class="sizer"><span class="mut">Size it:</span><label>Risk <input id="o-riskp" type="number" min="0.1" max="10" step="0.1" value="' + T.riskPct + '">% of account</label><button class="tbtn sm" data-size="risk">By risk</button>' +
          '<label>or amount <input id="o-amt" type="number" min="0" step="any" inputmode="decimal" placeholder="' + U.esc(R.KINDS[kind].sym) + '" value="' + (T.amt || '') + '"></label><button class="tbtn sm" data-size="amt">By amount</button><button class="tbtn sm" data-size="max">Max</button></div>' +
          '<p class="mut" id="o-sizehint" style="font-size:12.5px;margin:4px 0 0"></p>';
        h += '<h3 style="margin-top:14px">Plan <span class="mut" style="font-weight:400;font-size:13px">(all optional; a stop lets your stats measure the trade in R)</span></h3><div class="grid2">' +
          '<label class="f">Stop loss<input id="o-stop" type="number" step="any" inputmode="decimal" value="' + (T.stop == null ? '' : T.stop) + '"><span class="pchips">' + [0.5, 1, 2, 3, 5].map(function (p) { return '<button type="button" data-stoppct="' + p + '">' + p + '%</button>'; }).join('') + '</span><small id="o-stopinfo"></small></label>' +
          '<label class="f">Target<input id="o-tgt" type="number" step="any" inputmode="decimal" value="' + (T.tgt == null ? '' : T.tgt) + '"><span class="pchips">' + [1, 1.5, 2, 3].map(function (r) { return '<button type="button" data-tgtr="' + r + '">' + r + 'R</button>'; }).join('') + '</span><small id="o-tgtinfo"></small></label>' +
          '<label class="f">Strategy<input id="o-strat" list="o-strats" value="' + U.esc(T.strat) + '" placeholder="e.g. Breakout"><datalist id="o-strats">' + pastStrats.map(function (s) { return '<option value="' + U.esc(s) + '">'; }).join('') + '</datalist></label></div>' +
          '<label class="f" style="margin-top:10px">Why this trade?<textarea id="o-why" placeholder="Setup, confirmation, what would prove you wrong">' + U.esc(T.why) + '</textarea></label>' +
          '<div class="tags" style="margin-top:10px"><label><input type="checkbox" id="o-as"' + (T.autoStop ? ' checked' : '') + '> Place the stop-loss order</label><label><input type="checkbox" id="o-at"' + (T.autoTgt ? ' checked' : '') + '> Place the target order</label></div>' +
          '<p class="mut" style="font-size:12.5px;margin:6px 0 0">Stop and target are exit orders that cancel each other. They are checked against real candles (crypto, and NSE/US stocks and no-expiry commodities with the price proxy). If one candle touches both, the stop counts.</p>';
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
      if (i.m === 'CMDTY') return p === 'CASH' ? 'Pay the full value, buy only, hold as long as you like.' : 'Only the margin % is blocked; you can short. No overnight financing is charged here.';
      return 'Pay in full. Fee 0.1%.';
    }
    function order() {
      const i = T.inst; if (!i) return null;
      const q = i.lot > 1 ? T.lots * i.lot : T.qty;
      const price = T.ot === 'SLM' ? T.trg : T.px;
      return { inst: i, side: T.side, qty: q, ot: T.ot, px: price, trg: T.trg, prod: T.prod, lev: i.m === 'PERP' ? T.lev : undefined, mpct: T.mpct == null ? undefined : T.mpct };
    }
    /* ---- summary ---- */
    /* ---- chart (same library as Bar Replay) ---- */
    let CH = null, chartKey = null;
    function syncChart() {
      if (!MP.tr.chart) return;
      if (!CH) CH = MP.tr.chart.mount($('#t-chart', main), { onPick: function (k, v) {
        v = roundPx(v);
        if (k === 'stop') { T.stop = v; setField('#o-stop', v); }
        else if (k === 'tgt') { T.tgt = v; setField('#o-tgt', v); }
        else if (T.ot === 'SL' || T.ot === 'SLM') { T.trg = v; setField('#o-trg', v); }
        else { if (T.ot === 'MKT') T.ot = 'LMT'; T.px = v; T.pxTouched = true; drawOrder(); }
        U.toast((k === 'stop' ? 'Stop loss' : k === 'tgt' ? 'Target' : T.ot === 'LMT' ? 'Limit price' : 'Trigger') + ' set to ' + U.px(v));
        update();
      } });
      const k = T.inst ? R.key(T.inst) : null;
      if (k !== chartKey) { chartKey = k; CH.load(T.inst); }
      if (!T.inst) return;
      const stopOt = T.ot === 'SL' || T.ot === 'SLM';
      CH.lines(exitPos ? { entry: exitPos.avg, entryLabel: 'Your entry', trg: stopOt ? T.trg : null }
        : { entry: T.ot === 'SLM' ? null : T.px, entryLabel: T.ot === 'MKT' ? 'Fill' : 'Limit', trg: stopOt ? T.trg : null, stop: T.stop, tgt: T.tgt });
    }
    function update() {
      try { syncChart(); } catch (e) { /* the chart must never block an order */ }
      const box = $('#t-sum', main);
      const o = order();
      if (!o) { box.innerHTML = ''; return; }
      const s = D.state(id);
      const pv = E.preview(s, o, U.quotes);
      const tp = timeProblem(o, T.ot === 'MKT' && T.when ? T.when : Date.now());
      if (pv.ok && tp) { pv.ok = false; pv.reason = tp; }
      const m = E.mark(s, U.quotes);
      sizeHint(o, s, m);
      planInfo(o);
      let h = '<div class="sum"><h3 style="margin:0 0 4px">Order summary</h3>';
      h += kv('Order value', U.money(pv.value, kind) + (o.qty > 0 ? ' <small class="mut">' + U.qty(o.qty) + ' × ' + U.px(o.px) + '</small>' : ''));
      if (pv.reducing) h += kv('Closes', 'existing position' + (pv.cost ? ' and opens the rest' : ''));
      if (pv.cost) h += kv(pv.margin ? 'Margin needed' : 'Cost', U.money(pv.cost, kind) + (pv.margin && pv.value ? ' <small class="mut">' + (pv.value / pv.margin).toFixed(1) + 'x leverage</small>' : ''));
      const chParts = Object.keys(pv.charges.parts);
      h += '<details class="kvd"><summary class="kv"><span>Charges (estimate) ▸</span><b>' + U.money(pv.charges.total, kind) + '</b></summary>' +
        (chParts.length ? chParts.map(function (k) { return '<div class="kv sub"><span>' + k + '</span><b>' + U.money(pv.charges.parts[k], kind, 2) + '</b></div>'; }).join('') : '<div class="kv sub"><span>No charges on this account</span><b></b></div>') + '</details>';
      const total = (pv.cost || 0) + pv.charges.total;
      if (!pv.reducing) h += kv('Total needed', '<b>' + U.money(total, kind) + '</b>');
      h += kv('Available now → after', U.money(pv.available, kind) + ' → <span class="' + (pv.available - total < 0 ? 'dn' : '') + '">' + U.money(pv.available - total, kind) + '</span>');
      if (!pv.reducing && o.qty > 0 && o.px > 0 && s.acct.charges !== false) {
        const exitCh = R.charges(kind, o.inst, o.prod, -o.side, o.qty, o.px, {}).total;
        const be = o.px + o.side * (pv.charges.total + exitCh) / o.qty;
        h += kv('Break-even price', U.px(be) + ' <small class="mut">after charges both ways</small>');
      }
      if (R.isOption(o.inst) && !pv.reducing) h += o.side > 0 ? kv('Most you can lose', U.money(pv.value + pv.charges.total, kind) + ' <small class="mut">the premium</small>') : '<div class="alert">Option selling: the most you can lose is not limited. Keep a stop.</div>';
      if (o.inst.m === 'PERP' && T.quote && T.quote.funding != null && !isNaN(T.quote.funding) && !pv.reducing) {
        const f = -o.side * pv.value * T.quote.funding;
        h += kv('Funding every 8h (now)', (f >= 0 ? '<span class="up">you receive ' : '<span class="dn">you pay ') + U.money(Math.abs(f), kind, 2) + '</span>');
      }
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
          const gain = Math.abs(T.tgt - o.px) * o.qty - pv.charges.total * 2;
          h += kv('Profit at target (after charges)', '<b class="up">' + U.money(gain, kind) + '</b>');
          h += kv('Reward : risk', '<b class="' + (r >= 1.5 ? 'up' : 'dn') + '">' + r.toFixed(2) + '</b>' + (r < 1.5 ? ' <small class="mut">below 1.5</small>' : '') + ' <small class="mut">win ' + Math.round(100 / (1 + r)) + '% of such trades to break even</small>');
        }
      } else if (!exitPos) h += '<p class="mut" style="font-size:13px;margin:8px 0 0">No stop loss set. That is fine; the trade just won\'t be measured in R.</p>';
      if (!pv.ok) h += '<div class="alert bad">' + U.esc(pv.reason) + '</div>';
      h += '<div class="btnrow" style="margin-top:12px"><button class="tbtn ' + (T.side > 0 ? 'buy' : 'sell') + '" id="o-go"' + (pv.ok ? '' : ' disabled') + '>' + (T.side > 0 ? 'Buy' : 'Sell') + ' ' + U.qty(o.qty || 0) + ' ' + U.esc(R.label(o.inst)) + (T.ot === 'MKT' ? ' at ' + U.px(o.px) : '') + '</button></div></div>';
      box.innerHTML = h;
    }
    /* entry price used for sizing and plan maths */
    function entryPx() { const o = order(); return o && o.px > 0 ? o.px : T.quote ? T.quote.price : null; }
    function lotsOrQty(q) {
      const i = T.inst;
      if (i.lot > 1) { T.lots = Math.max(0, Math.floor(q / i.lot + 1e-9)); return T.lots * i.lot; }
      const frac = i.m === 'CRYPTO' || i.m === 'PERP' || i.m === 'US' || i.m === 'CMDTY';
      T.qty = frac ? Math.floor(q * 1e6) / 1e6 : Math.floor(q + 1e-9);
      return T.qty;
    }
    function sizeHint(o, s, m) {
      const el = $('#o-sizehint', main); if (!el) return;
      const px = entryPx(); if (!px) { el.textContent = ''; return; }
      const per = R.margin(o.inst, o.prod, 1, px, { lev: o.lev, marginPct: o.mpct });
      const cls = R.posClass(o.inst, o.prod, o.side), unit = cls === 'paid' ? px : per;
      const max = unit > 0 ? m.available / unit / 1.003 : 0;
      const u = o.inst.lot > 1 ? Math.floor(max / o.inst.lot) + ' lots' : (o.inst.m === 'CRYPTO' || o.inst.m === 'PERP' ? (Math.floor(max * 1e4) / 1e4) : Math.floor(max)) + '';
      el.textContent = 'You can afford up to ' + u + ' with ' + U.money(m.available, kind) + ' available.';
    }
    function planInfo(o) {
      const px = entryPx(), si = $('#o-stopinfo', main), ti = $('#o-tgtinfo', main);
      if (!si || !px) return;
      si.textContent = T.stop > 0 ? ((T.stop / px - 1) * 100).toFixed(2) + '% from entry' : 'Optional';
      ti.textContent = T.tgt > 0 ? ((T.tgt / px - 1) * 100 > 0 ? '+' : '') + ((T.tgt / px - 1) * 100).toFixed(2) + '% from entry' : 'Optional';
    }
    function setField(sel, v) { const el = $(sel, main); if (el) el.value = v == null ? '' : v; }
    /* Indian exchanges trade in steps of 0.05; others: sensible decimals */
    function roundPx(v) {
      if (T.inst && (T.inst.m === 'NSE' || T.inst.m === 'NFO' || T.inst.m === 'MCX')) return Math.round(v * 20) / 20;
      const d = v >= 100 ? 2 : v >= 1 ? 3 : 6; return Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
    }
    function kv(k, v) { return '<div class="kv"><span>' + k + '</span><b>' + v + '</b></div>'; }

    function setInst(inst) {
      T.inst = inst; T.quote = null; T.pxTouched = false; T.px = null; T.stop = null; T.tgt = null;
      if (inst && T.qty == null && inst.lot <= 1) T.qty = inst.m === 'CRYPTO' || inst.m === 'PERP' ? null : 1;
      drawInst(); drawOrder(); loadQuote(); update();
      const qf = $(inst && inst.lot > 1 ? '#o-lots' : '#o-qty', main);
      if (qf && window.matchMedia('(min-width: 761px)').matches) qf.focus();
    }

    /* ---- submit ---- */
    function submit() {
      const o = order(), s = D.state(id), pv = E.preview(s, o, U.quotes);
      const now = T.ot === 'MKT' && T.when ? T.when : Date.now();
      const tp = timeProblem(o, now);
      if (!(o.qty > 0)) { U.toast('Enter a quantity.'); return; }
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
      remember(o.inst);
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
          const asked = v;
          const crypto = T.market === 'CRYPTO' || T.market === 'PERP';
          MP.tr.search.find(T.market, v).then(function (list) {
            if ($('#t-q', main).value !== asked) return;
            const hl = function (str) { const q = asked.trim(); const k = str.toUpperCase().indexOf(q.toUpperCase()); return k < 0 || !q ? U.esc(str) : U.esc(str.slice(0, k)) + '<mark>' + U.esc(str.slice(k, k + q.length)) + '</mark>' + U.esc(str.slice(k + q.length)); };
            const tag = T.market === 'NSE' ? 'NSE' : T.market === 'US' ? 'US' : T.market === 'PERP' ? 'PERP' : 'SPOT';
            res.innerHTML = '<div class="results">' + list.map(function (x, k) {
              return '<button role="option" data-pick="' + U.esc(x.sym) + '" data-name="' + U.esc(x.name) + '"' + (k === 0 ? ' class="hl"' : '') + '><span><b>' + hl(crypto ? x.sym.replace(/USDT$/, '/USDT') : x.sym) + '</b> <small>' + hl(x.name) + '</small></span>' +
                '<span class="rtag">' + (x.tag ? '<i>' + U.esc(x.tag) + '</i>' : '') + tag + '</span></button>';
            }).join('') +
              (list.some(function (x) { return x.sym === manual; }) ? '' : '<button role="option" data-pick="' + U.esc(manual) + '"' + (list.length ? '' : ' class="hl"') + '><span>Use <b>' + U.esc(manual) + '</b> as typed</span></button>') + '</div>';
            $('#t-q', main).setAttribute('aria-expanded', 'true');
          });
        }, 120);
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
      if (t.id === 'o-mpct') { T.mpct = num > 0 ? num : null; }
      if (t.id === 'o-stop') T.stop = isNaN(num) ? null : num;
      if (t.id === 'o-tgt') T.tgt = isNaN(num) ? null : num;
      if (t.id === 'o-strat') T.strat = v;
      if (t.id === 'o-why') { T.why = v; return; }
      if (t.id === 'o-when') { const ms = v ? new Date(v).getTime() : null; T.when = ms && isFinite(ms) && Math.abs(ms - Date.now()) > 120000 ? ms : null; }
      if (t.id === 'o-riskp') { T.riskPct = num > 0 ? num : 1; MP.store.set('ptradeRisk', T.riskPct); return; }
      if (t.id === 'o-amt') { T.amt = num > 0 ? num : null; return; }
      if (t.id === 'o-as') T.autoStop = t.checked;
      if (t.id === 'o-at') T.autoTgt = t.checked;
      update();
    };
    main.onkeydown = function (e) {
      if (e.target.id !== 't-q') return;
      const opts = U.$$('#t-res [data-pick]', main); if (!opts.length) return;
      let k = opts.findIndex(function (b) { return b.classList.contains('hl'); });
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        k = (k + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
        opts.forEach(function (b, j) { b.classList.toggle('hl', j === k); });
        opts[k].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') { e.preventDefault(); (opts[k] || opts[0]).click(); }
      else if (e.key === 'Escape') { $('#t-res', main).innerHTML = ''; }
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
      if (mk && !exitPos) { if (MP.tr.search) MP.tr.search.load(mk.dataset.mk); T.market = mk.dataset.mk; T.prod = R.PRODUCTS[T.market][0][0]; T.inst = null; T.qty = null; T.lots = 1; T.mpct = null; drawMarket(); drawInst(); drawOrder(); $('#t-quote', main).innerHTML = ''; update(); if (T.market === 'NFO') tryNfo(); return; }
      const cp = t.closest('[data-cpick]');
      if (cp && !exitPos) { T.mpct = null; setInst({ m: 'CMDTY', sym: cp.dataset.cpick, type: 'SPOT', lot: 1, cur: R.KINDS[kind].cur, name: R.CMDTY[cp.dataset.cpick].name }); return; }
      const pk = t.closest('[data-pick]');
      if (pk) {
        const sym = pk.dataset.pick;
        const res = $('#t-res', main); if (res) res.innerHTML = '';
        setInst({ m: T.market, sym: sym, type: T.market === 'PERP' ? 'PERP' : T.market === 'CRYPTO' ? 'SPOT' : 'EQ', lot: 1, name: pk.dataset.name || '' });
        return;
      }
      const nt = t.closest('[data-ntype]'); if (nt) { T.nfo.type = nt.dataset.ntype; drawInst(); tryNfo(); return; }
      const sk = t.closest('[data-strike]'); if (sk) { T.nfo.strike = sk.dataset.strike; const el = $('#n-strike', main); if (el) el.value = sk.dataset.strike; tryNfo(); return; }
      const sd = t.closest('[data-side]'); if (sd && !exitPos) { T.side = +sd.dataset.side; drawOrder(); update(); return; }
      if (t.closest('[data-rq]')) { F.clear(); T.pxTouched = false; loadQuote(); return; }
      if (t.closest('[data-usepx]') && T.quote) { T.px = T.quote.price; T.pxTouched = false; setField('#o-px', T.px); update(); return; }
      if (t.closest('[data-now]')) { e.preventDefault(); T.when = null; drawOrder(); update(); return; }
      const sp = t.closest('[data-stoppct]');
      if (sp) { const px = entryPx(); if (!px) return; T.stop = roundPx(px * (1 - T.side * +sp.dataset.stoppct / 100)); setField('#o-stop', T.stop); update(); return; }
      const tr = t.closest('[data-tgtr]');
      if (tr) {
        const px = entryPx(); if (!px) return;
        if (!(T.stop > 0)) { U.toast('Set a stop first: targets in R are multiples of the stop distance.'); return; }
        T.tgt = roundPx(px + T.side * Math.abs(px - T.stop) * +tr.dataset.tgtr); setField('#o-tgt', T.tgt); update(); return;
      }
      const sz = t.closest('[data-size]');
      if (sz) {
        const o = order(), px = entryPx(); if (!o || !px) { U.toast('Wait for a price, or type one.'); return; }
        const st = D.state(id), m = E.mark(st, U.quotes);
        const per = R.posClass(o.inst, o.prod, o.side) === 'paid' ? px : R.margin(o.inst, o.prod, 1, px, { lev: o.lev, marginPct: o.mpct });
        let q;
        if (sz.dataset.size === 'risk') {
          if (!(T.stop > 0) || T.stop === px) { U.toast('Set a stop loss first: risk sizing needs it.'); return; }
          q = m.equity * T.riskPct / 100 / Math.abs(px - T.stop);
          q = Math.min(q, m.available / per / 1.003);
        } else if (sz.dataset.size === 'amt') {
          if (!(T.amt > 0)) { U.toast('Enter an amount.'); return; }
          q = T.amt / px;
        } else q = m.available / per / 1.003;
        lotsOrQty(q);
        setField(o.inst.lot > 1 ? '#o-lots' : '#o-qty', o.inst.lot > 1 ? T.lots : T.qty);
        update(); return;
      }
      if (t.id === 'o-go') submit();
    };

    if (pre && !pkArg && markets.indexOf(pre.m) >= 0) {
      T.market = pre.m; T.prod = R.PRODUCTS[T.market][0][0]; T.side = pre.side > 0 ? 1 : -1;
      T.strat = 'Screener pick';
    }
    if (MP.tr.search) MP.tr.search.load(T.market);
    drawMarket(); drawInst(); drawOrder();
    if (pre && !pkArg && T.market === pre.m && pre.sym) {
      setInst({ m: T.market, sym: pre.sym, type: 'EQ', lot: 1, name: '' });
      if (pre.stop > 0) T.stop = roundPx(pre.stop);
      if (pre.tgt > 0) T.tgt = roundPx(pre.tgt);
      drawOrder(); update();
      return;
    }
    if (T.inst) loadQuote(); else if (T.market === 'NFO') tryNfo();
    update();
  };
})();
