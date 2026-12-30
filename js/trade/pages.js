/* Paper trading: trade detail + journal, journal list, stats, settings, help. */
(function () {
  const R = MP.tr.rules, D = MP.tr.data, F = MP.tr.feeds, S = MP.tr.stats;
  const MISTAKES = ['Followed my plan', 'No stop loss', 'Moved my stop', 'Exited too early', 'Held a loser too long', 'Chased the entry', 'Position too big', 'Revenge trade', 'FOMO', 'Ignored the trend', 'Traded against my checklist'];
  const U = function () { return MP.tr.ui; };

  /* ---------- one trade ---------- */
  /* ---------- trade report (the user's blueprint), plain text to copy ---------- */
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function istDay(ts) { const p = R.istParts(ts); return p.d + ' ' + MON[p.mo] + ' ' + p.y; }
  function istTime(ts) { const p = R.istParts(ts); return String(Math.floor(p.min / 60)).padStart(2, '0') + ':' + String(p.min % 60).padStart(2, '0'); }
  function num(v) { if (v == null || !isFinite(v)) return ''; const a = Math.abs(v); return (Math.round(v * (a >= 100 ? 100 : a >= 1 ? 100 : 1e6)) / (a >= 100 ? 100 : a >= 1 ? 100 : 1e6)).toLocaleString('en-US', { maximumFractionDigits: a >= 1 ? 2 : 6 }); }
  function signed(v) { return v == null || !isFinite(v) ? '' : (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v)); }
  function report(t, s, acct, isOpen, f) {
    const u = U(), k = acct.kind, inst = t.inst;
    const m = function (v) { return v == null || !isFinite(v) ? '' : u.money(v, k).replace('−', '-'); };
    const sm = function (v) { return v == null || !isFinite(v) ? '' : (v > 0 ? '+' : '') + m(v); };
    const all = s ? s.trades.concat(Object.keys(s.open).map(function (pk) { return s.open[pk]; })).sort(function (a, b) { return a.opened - b.opened; }) : [];
    const no = all.findIndex(function (x) { return x.id === t.id; }) + 1;
    const ords = s ? s.orders : {};
    const first = t.fills[0] || {};
    const ot = first.oid && ords[first.oid] ? ords[first.oid].ot : null;
    const otName = { MKT: 'Market', LMT: 'Limit', SL: 'Stop (SL)', SLM: 'Stop (SL-M)' }[ot] || '';
    const entry = t.entry || (t.inQ ? t.inV / t.inQ : first.px);
    const q = t.maxQ || t.inQ;
    const coins = inst.m === 'CRYPTO' || inst.m === 'PERP';
    const qtyTxt = inst.lot > 1 ? (q / inst.lot) + ' lot' + (q / inst.lot === 1 ? '' : 's') + ' × ' + inst.lot + ' = ' + u.qty(q) : u.qty(q) + (coins ? ' ' + (inst.und || inst.sym.replace(/USDT$/, '')) : inst.m === 'CMDTY' ? ' ' + (R.CMDTY[inst.sym] || {}).q : inst.type === 'EQ' ? ' shares' : '');
    const away = function (lvl) {
      if (!lvl || !entry) return '';
      const d = Math.abs(lvl - entry);
      return num(lvl) + ' (' + num(d) + ' points, ' + (d / entry * 100).toFixed(2) + '% away)';
    };
    const risk = t.stop && entry ? Math.abs(entry - t.stop) * q : null;
    const reward = t.tgt && entry ? Math.abs(t.tgt - entry) * q : null;
    let exitReason = '';
    if (!isOpen) {
      const lf = t.fills[t.fills.length - 1] || {}, lo = lf.oid && ords[lf.oid];
      if (t.exitBy === 'trigger') exitReason = lo && (lo.ot === 'SL' || lo.ot === 'SLM') ? 'Stop' : lo && lo.ot === 'LMT' && t.tgt ? 'Target' : 'Pending order filled';
      else exitReason = { you: 'Manual', sq: 'Square-off (broker auto)', liq: 'Liquidation', exp: 'Expiry' }[t.exitBy] || '';
    }
    const tags = f.mistakes || [];
    const broke = tags.filter(function (x) { return x !== 'Followed my plan'; });
    const rules = broke.length ? 'N: ' + broke.join(', ') : tags.length ? 'Y' : '';
    const pts = !isOpen && entry ? (t.exit - entry) * t.side : null;
    const why = f.why || t.why || '';
    const after = [f.exit, f.lesson ? 'Lesson: ' + f.lesson : ''].filter(Boolean).join(' ');
    const L = [
      'Trade #: ' + (no ? no + ' (' + acct.name + ')' : ''),
      'Date: ' + istDay(t.opened),
      'Entry time (IST): ' + istTime(t.opened),
      'Market + instrument: ' + R.MARKETS[inst.m] + ', ' + R.label(inst) + (inst.m === 'PERP' ? ' (' + t.lev + 'x)' : '') + (t.prod && (inst.m === 'NSE' || inst.m === 'NFO' || inst.m === 'MCX') ? ' [' + u.prodName(inst.m, t.prod) + ']' : ''),
      'Long or short: ' + (t.side > 0 ? 'Long' : 'Short'),
      'Order type: ' + otName,
      'Entry price: ' + num(entry),
      'Quantity: ' + qtyTxt,
      'Stop loss: ' + away(t.stop),
      'Take profit: ' + away(t.tgt),
      'Planned risk: ' + m(risk),
      'Planned reward: ' + m(reward) + (risk && reward ? ' → R:R = 1:' + (reward / risk).toFixed(2) : ''),
      'Exit price + time: ' + (isOpen ? '' : num(t.exit) + ' at ' + istTime(t.closed) + ' IST' + (R.istDate(t.closed) !== R.istDate(t.opened) ? ' on ' + istDay(t.closed) : '')),
      'Exit reason: ' + exitReason,
      'P&L (±): ' + (isOpen ? '' : signed(pts) + ' points, ' + sm(t.net) + ' net (gross ' + sm(t.gross) + ', charges ' + m(t.charges) + (t.funding ? ', funding ' + sm(t.funding) : '') + ')' + (t.R != null && isFinite(t.R) ? ', ' + u.rr(t.R) : '')),
      'Rules followed? Y/N: ' + rules,
      '',
      'Why I took it (written BEFORE entry):',
      why ? why : '- Setup: \n- Context: \n- What would prove me wrong: ',
      '',
      'After: ' + after
    ];
    return L.join('\n');
  }
  function copyText(ta) {
    const done = function () { U().toast('Copied'); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ta.value).then(done, fallback); else fallback();
    function fallback() { ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); try { document.execCommand('copy'); done(); } catch (e) { U().toast('Select the text and copy it'); } }
  }

  MP.tr.tradePage = function (main, tid) {
    const u = U(), esc = u.esc;
    let found = null, acct = null, isOpen = false, st0 = null;
    u.states().forEach(function (s) {
      s.trades.forEach(function (t) { if (t.id === tid) { found = t; acct = s.acct; st0 = s; } });
      Object.keys(s.open).forEach(function (pk) { if (s.open[pk].id === tid) { found = s.open[pk]; acct = s.acct; isOpen = true; st0 = s; } });
    });
    if (!found) { main.innerHTML = '<div class="tp"><p>Trade not found. <a href="#journal">Journal</a></p></div>'; return; }
    const t = u.withNote(found, acct), n = t.note, k = acct.kind;
    let h = '<div class="tp"><p><a href="#a/' + acct.id + '">← ' + esc(acct.name) + '</a> · <a href="#journal">Journal</a></p>' +
      '<h1>' + u.sideTag(t.side) + ' ' + esc(R.label(t.inst)) + '</h1><p class="sub">' + esc(u.prodName(t.inst.m, t.prod)) + (t.inst.m === 'PERP' ? ' · ' + t.lev + 'x' : '') + ' · opened ' + u.when(t.opened) + (isOpen ? ' · <b>still open</b>' : ' · closed ' + u.when(t.closed) + ' (' + u.dur(t.closed - t.opened) + ')') + '</p>';
    if (!isOpen) {
      h += u.tiles([
        ['Net P&L', u.sMoney(t.net, k), 'after charges' + (t.funding ? ' and funding' : '')],
        ['R multiple', u.rr(t.R), t.risk ? 'risked ' + u.money(t.risk, k) : 'no planned stop'],
        ['Entry → exit', u.px(t.entry) + ' → ' + u.px(t.exit)],
        ['Gross P&L', u.sMoney(t.gross, k)], ['Charges', u.money(t.charges, k)]
      ].concat(t.funding ? [['Funding', u.sMoney(t.funding, k)]] : []));
    }
    h += '<p>Planned stop <b>' + (t.stop ? u.px(t.stop) : 'none') + '</b> · target <b>' + (t.tgt ? u.px(t.tgt) : 'none') + '</b>' + (t.exitBy && !isOpen ? ' · exit: <b>' + ({ you: 'by you', trigger: 'stop/target/limit order', sq: 'broker square-off', liq: 'liquidation', exp: 'expiry' }[t.exitBy] || t.exitBy) + '</b>' : '') + '</p>';
    h += '<div class="twrap"><table class="ttbl"><thead><tr><th>When</th><th>Side</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Charges</th><th>How</th></tr></thead><tbody>' +
      t.fills.map(function (f) { return '<tr><td>' + u.when(f.t) + '</td><td>' + (f.side > 0 ? 'Buy' : 'Sell') + '</td><td class="r num">' + u.qty(f.qty) + '</td><td class="r num">' + u.px(f.px) + '</td><td class="r num">' + u.money(f.ch, k, 2) + '</td><td><small>' + esc({ you: 'you', quote: 'delayed price', trigger: 'order triggered by real candle', sq: 'auto square-off', liq: 'liquidation', exp: 'expiry' }[f.src] || f.src) + '</small></td></tr>'; }).join('') + '</tbody></table></div>';
    h += '<h2>Journal</h2><div class="form"><div class="grid2"><label class="f">Strategy<input id="j-strat" value="' + esc(t.strat) + '"></label></div>' +
      '<label class="f" style="margin-top:10px">Why I took it<textarea id="j-why">' + esc(t.why) + '</textarea></label>' +
      '<label class="f" style="margin-top:10px">What happened / why I exited<textarea id="j-exit">' + esc(n.exit || '') + '</textarea></label>' +
      '<p style="margin:12px 0 6px;font-size:13.5px">Tags</p><div class="tags">' + MISTAKES.map(function (m) { return '<label><input type="checkbox" data-tag="' + esc(m) + '"' + ((n.mistakes || []).indexOf(m) >= 0 ? ' checked' : '') + '> ' + esc(m) + '</label>'; }).join('') + '</div>' +
      '<p style="margin:12px 0 4px;font-size:13.5px">How well did I follow my plan?</p><div class="stars5">' + [1, 2, 3, 4, 5].map(function (i) { return '<button data-star="' + i + '" class="' + ((n.rating || 0) >= i ? 'on' : '') + '" aria-label="' + i + ' of 5">★</button>'; }).join('') + '</div>' +
      '<label class="f" style="margin-top:10px">Lesson for next time<textarea id="j-lesson">' + esc(n.lesson || '') + '</textarea></label>' +
      '<div class="btnrow"><button class="tbtn pri" id="j-save">Save journal</button></div></div>' +
      '<h2>Trade report</h2><p class="sub" style="margin-top:-4px">Filled from this trade and your journal. Type anywhere in it, it saves on its own. <span id="j-rstate">' + (n.report ? 'You have edited this report.' : '') + '</span></p>' +
      '<div class="form"><textarea id="j-report" class="report" spellcheck="false" rows="24"></textarea>' +
      '<div class="btnrow"><button class="tbtn pri" id="j-copy">Copy all</button><button class="tbtn" id="j-refill">Refill from trade data</button></div></div></div>';
    main.innerHTML = h;
    const rep = u.$('#j-report', main);
    let edited = !!n.report, refillArm = false, saveT = null;
    const formNote = function () {
      return { why: u.$('#j-why', main).value.trim(), exit: u.$('#j-exit', main).value.trim(), lesson: u.$('#j-lesson', main).value.trim(),
        mistakes: u.$$('[data-tag]', main).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.tag; }) };
    };
    const fill = function () { rep.value = report(t, st0, acct, isOpen, formNote()); };
    if (edited) rep.value = n.report; else fill();
    rep.oninput = function () {
      edited = true; u.$('#j-rstate', main).textContent = 'You have edited this report.';
      clearTimeout(saveT);
      saveT = setTimeout(function () { D.saveNote(tid, Object.assign({}, D.note(tid), { report: rep.value })); }, 500);
    };
    main.oninput = function (e) { if (e.target !== rep && !edited) fill(); };
    main.onchange = function (e) { if (e.target.dataset && e.target.dataset.tag != null && !edited) fill(); };
    let rating = n.rating || 0;
    main.onclick = function (e) {
      const st = e.target.closest('[data-star]');
      if (st) { rating = +st.dataset.star; u.$$('[data-star]', main).forEach(function (b) { b.classList.toggle('on', +b.dataset.star <= rating); }); }
      if (e.target.id === 'j-copy') { copyText(rep); return; }
      if (e.target.id === 'j-refill') {
        if (edited && !refillArm) { refillArm = true; e.target.textContent = 'Tap again to replace your edits'; setTimeout(function () { refillArm = false; e.target.textContent = 'Refill from trade data'; }, 4000); return; }
        refillArm = false; e.target.textContent = 'Refill from trade data';
        edited = false; fill(); u.$('#j-rstate', main).textContent = '';
        const cur = Object.assign({}, D.note(tid)); delete cur.report; D.saveNote(tid, cur);
        u.toast('Report refilled'); return;
      }
      if (e.target.id === 'j-save') {
        clearTimeout(saveT);
        D.saveNote(tid, { report: edited ? rep.value : undefined, strat: u.$('#j-strat', main).value.trim(), why: u.$('#j-why', main).value.trim(), exit: u.$('#j-exit', main).value.trim(), lesson: u.$('#j-lesson', main).value.trim(), rating: rating,
          mistakes: u.$$('[data-tag]', main).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.tag; }) });
        if (!edited) fill();
        u.toast('Journal saved');
      }
    };
  };

  /* ---------- journal list ---------- */
  MP.tr.journal = function (main) {
    const u = U();
    const ts = u.allTrades().sort(function (a, b) { return b.closed - a.closed; });
    const open = [];
    u.states().forEach(function (s) { Object.keys(s.open).forEach(function (pk) { open.push(u.withNote(s.open[pk], s.acct)); }); });
    main.innerHTML = '<div class="tp"><h1>Trade journal</h1><p class="sub">Every closed trade from all accounts. Tap one to write what happened and what you learned.</p>' +
      (open.length ? '<h3>Open now</h3><ul>' + open.map(function (t) { return '<li><a href="#trade/' + t.id + '">' + u.esc(R.label(t.inst)) + '</a> <small class="mut">' + u.esc(t.acctName) + ', since ' + u.when(t.opened) + '</small></li>'; }).join('') + '</ul>' : '') +
      '<h3>Closed</h3>' + u.tradesTable(ts, true) + '</div>';
    main.onclick = function (e) { const r = e.target.closest('tr[data-href]'); if (r) location.hash = r.dataset.href; };
  };

  /* ---------- stats ---------- */
  MP.tr.statsPage = function (main) {
    const u = U(), esc = u.esc;
    const f = MP.store.get('ptradeStatsFilter', {}) || {};
    const accts = D.accounts();
    let ts = u.allTrades();
    const strats = {}; ts.forEach(function (t) { if (t.strat) strats[t.strat] = 1; });
    if (f.a) ts = ts.filter(function (t) { return t.a === f.a; });
    if (f.m) ts = ts.filter(function (t) { return t.inst.m === f.m; });
    if (f.s) ts = ts.filter(function (t) { return t.strat === f.s; });
    if (f.p) { const since = Date.now() - (+f.p) * 86400000; ts = ts.filter(function (t) { return t.closed >= since; }); }
    const kinds = {}; ts.forEach(function (t) { kinds[t.kind] = 1; });
    const oneCur = Object.keys(kinds).length <= 1, kind = Object.keys(kinds)[0] || 'india';
    const sel = function (id, label, opts, v) { return '<select data-f="' + id + '" aria-label="' + label + '"><option value="">' + label + '</option>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(v || '') === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; };
    let h = '<div class="tp"><h1>Stats</h1><p class="sub">How good is your trading? Everything here is after charges, from closed trades only.</p>' +
      '<div class="filters">' + sel('a', 'All accounts', accts.map(function (a) { return [a.id, a.name]; }), f.a) + sel('m', 'All markets', Object.keys(R.MARKETS).map(function (m) { return [m, R.MARKETS[m]]; }), f.m) +
      sel('s', 'All strategies', Object.keys(strats).map(function (s) { return [s, s]; }), f.s) + sel('p', 'All time', [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last year']], f.p) + '</div>';
    if (!ts.length) { main.innerHTML = h + '<p class="mut">No closed trades match. Close a few trades and come back.</p></div>'; wire(); return; }
    const x = S.summary(ts);
    const m = function (v) { return oneCur ? u.money(v, kind) : '–'; };
    const sm = function (v) { return oneCur ? u.sMoney(v, kind) : '–'; };
    h += u.tiles([
      ['Trades', x.n, x.wins + ' won · ' + x.losses + ' lost' + (x.flat ? ' · ' + x.flat + ' flat' : '')],
      ['Hit ratio', u.pct(x.hit), x.needHit != null ? 'break-even at ' + u.pct(x.needHit) + ' for your payoff' : ''],
      ['Net P&L', sm(x.net), oneCur ? 'charges ' + u.money(x.charges, kind) : 'mixed currencies: see R'],
      ['Average R', u.rr(x.avgR), x.withR + ' of ' + x.n + ' trades had a stop'],
      ['Expectancy per trade', sm(x.expectancy), x.avgR != null ? u.rr(x.avgR) + ' per trade' : ''],
      ['Average win', m(x.avgWin)], ['Average loss', m(x.avgLoss)],
      ['Payoff ratio', x.payoff == null ? '–' : x.payoff.toFixed(2), 'avg win ÷ avg loss'],
      ['Profit factor', x.pf == null ? '–' : x.pf === Infinity ? '∞' : x.pf.toFixed(2), 'total won ÷ total lost'],
      ['Longest streaks', x.winStreak + ' W / ' + x.lossStreak + ' L'],
      ['Average holding', x.avgHoldMs != null ? u.dur(x.avgHoldMs) : '–'],
      ['Trades with a stop', u.pct(x.stopPct)]
    ]);
    h += verdict(x);
    if (MP.edge && x.rs.length) {
      h += MP.edge.luckHtml(x.rs, 'Skill or luck? (trades with a stop, in R)');
      const o = MP.edge.rStats(x.rs);
      h += '<details class="edge-det"><summary>Losing streaks to expect</summary>' + MP.edge.simHtml(o.n >= 10 ? { win: o.win, avgWin: Math.max(0.1, o.avgWin), avgLoss: Math.max(0.1, o.avgLoss) } : null) + '</details>';
    }
    /* equity curve */
    const useR = !oneCur;
    const pts = S.curve(ts, useR ? 'R' : 'net');
    const startBal = !useR && f.a ? (D.account(f.a) || {}).start || 0 : 0;
    const dd = S.drawdown(pts, startBal);
    h += '<h2>' + (useR ? 'Cumulative R' : 'Cumulative net P&L') + '</h2>' + curveSvg(pts, useR, kind) +
      '<p class="mut" style="font-size:13.5px">Max drawdown: <b>' + (useR ? dd.dd.toFixed(2) + 'R' : u.money(dd.dd, kind)) + '</b>' + (startBal ? ' (' + u.pct(dd.pct, 1) + ' of the peak balance)' : '') + '. Deposits and withdrawals are left out.</p>';
    /* breakdowns */
    h += breakdown('By market', S.groupBy(ts, function (t) { return R.MARKETS[t.inst.m]; }), oneCur, kind);
    h += breakdown('By strategy', S.groupBy(ts, function (t) { return t.strat; }), oneCur, kind);
    h += breakdown('Long vs short', S.groupBy(ts, function (t) { return t.side > 0 ? 'Long' : 'Short'; }), oneCur, kind);
    h += breakdown('By product', S.groupBy(ts, function (t) { return u.prodName(t.inst.m, t.prod); }), oneCur, kind);
    h += breakdown('By instrument', S.groupBy(ts, function (t) { return t.inst.und || t.inst.sym; }).slice(0, 15), oneCur, kind);
    h += breakdown('By weekday (entry)', S.groupBy(ts, function (t) { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(t.opened).getDay()]; }), oneCur, kind);
    const tagged = []; ts.forEach(function (t) { (t.note.mistakes || []).forEach(function (mk) { tagged.push(Object.assign({}, t, { tag: mk })); }); });
    if (tagged.length) h += breakdown('By journal tag', S.groupBy(tagged, function (t) { return t.tag; }), oneCur, kind);
    main.innerHTML = h + '</div>';
    if (MP.edge) MP.edge.wireSim(main);
    wire();
    function wire() {
      main.onchange = function (e) {
        const s = e.target.closest('[data-f]'); if (!s) return;
        const nf = Object.assign({}, f); nf[s.dataset.f] = s.value; MP.store.set('ptradeStatsFilter', nf); MP.tr.statsPage(main);
      };
    }
  };
  function verdict(x) {
    if (x.n < 20) return '<div class="alert info">' + x.n + ' trade' + (x.n === 1 ? '' : 's') + ' so far. Stats start to mean something after about 20-30 trades, so keep logging.</div>';
    if (x.expectancy > 0 && x.hit < 0.5) return '<div class="alert ok">You lose more trades than you win, but your winners are big enough: positive expectancy. This is what good risk-reward looks like.</div>';
    if (x.expectancy > 0) return '<div class="alert ok">Positive expectancy over ' + x.n + ' trades. Keep the same risk per trade and see if it holds.</div>';
    if (x.hit >= 0.5) return '<div class="alert">You win often, but the losses are bigger than the wins. Look at stop placement and exiting winners too early.</div>';
    return '<div class="alert">Negative expectancy so far. Check the journal tags and strategies below for where the losses come from.</div>';
  }
  function breakdown(title, groups, oneCur, kind) {
    const u = U();
    if (groups.length < 2 && title !== 'By journal tag') return '';
    return '<h3>' + title + '</h3><div class="twrap"><table class="ttbl"><thead><tr><th></th><th class="r">Trades</th><th class="r">Hit ratio</th><th class="r">Avg R</th><th class="r">Net P&amp;L</th><th class="r">Profit factor</th></tr></thead><tbody>' +
      groups.map(function (g) {
        const s = g.s;
        return '<tr><td>' + u.esc(g.key) + '</td><td class="r">' + s.n + '</td><td class="r">' + u.pct(s.hit) + '</td><td class="r num">' + u.rr(s.avgR) + '</td><td class="r">' + (oneCur ? u.sMoney(s.net, kind) : '–') + '</td><td class="r">' + (s.pf == null ? '–' : s.pf === Infinity ? '∞' : s.pf.toFixed(2)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function curveSvg(pts, useR, kind) {
    const u = U();
    if (pts.length < 2) return '<p class="mut">Needs at least two closed trades.</p>';
    const W = 720, H = 220, L = 58, Rr = 10, T = 12, B = 26;
    const vals = [0].concat(pts.map(function (p) { return p.v; }));
    let lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (hi === lo) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const X = function (i) { return L + (W - L - Rr) * i / pts.length; };
    const Y = function (v) { return T + (H - T - B) * (hi - v) / (hi - lo); };
    let d = 'M' + X(0) + ' ' + Y(0);
    pts.forEach(function (p, i) { d += ' L' + X(i + 1).toFixed(1) + ' ' + Y(p.v).toFixed(1); });
    const last = pts[pts.length - 1].v, col = last >= 0 ? 'var(--green)' : 'var(--red)';
    const lab = function (v) { return useR ? v.toFixed(1) + 'R' : u.money(v, kind, 0); };
    let g = '';
    [hi - pad, (hi + lo) / 2, lo + pad].forEach(function (v) { g += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="var(--line)"/><text x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + lab(v) + '</text>'; });
    g += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="var(--line2)" stroke-dasharray="4 4"/>';
    g += '<text x="' + L + '" y="' + (H - 6) + '">trade 1</text><text x="' + (W - Rr) + '" y="' + (H - 6) + '" text-anchor="end">trade ' + pts.length + '</text>';
    return '<svg class="curve" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Cumulative result after each trade, now ' + lab(last) + '">' + g + '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2.5" stroke-linejoin="round"/></svg>';
  }

  /* ---------- settings ---------- */
  MP.tr.settingsPage = function (main) {
    const u = U(), s = D.settings();
    main.innerHTML = '<div class="tp"><h1>Prices and backup</h1>' +
      '<div class="form"><h3>Price proxy (for NSE and US prices)</h3><p class="mut" style="margin-top:0;font-size:14px">Browsers are not allowed to read Yahoo Finance or NSE directly, so a tiny free Cloudflare Worker fetches the prices for you. ' +
      'Crypto prices do not need it. Setup takes about 5 minutes and is mostly automatic: follow <a href="https://github.com/utkarshup49/MarketPalace/blob/main/docs/price-proxy-setup.md" target="_blank" rel="noopener">the step-by-step guide</a>.</p>' +
      (MP.tr.PROXY_DEFAULT ? '<div class="alert ok">Set up: using the price proxy deployed from GitHub (' + u.esc(MP.tr.PROXY_DEFAULT) + '). Nothing to do here. <button class="tbtn sm" id="s-test">Test it</button></div>' : '') +
      '<label class="f">' + (MP.tr.PROXY_DEFAULT ? 'Use a different worker URL (optional)' : 'Worker URL') + '<input id="s-proxy" placeholder="https://mp-prices.yourname.workers.dev" value="' + u.esc(s.proxy || '') + '"></label>' +
      '<div class="btnrow"><button class="tbtn pri" id="s-save">Save and test</button></div><div id="s-msg"></div></div>' +
      '<div class="form"><h3>Backup</h3><p class="mut" style="margin-top:0;font-size:14px">Signed in with Google, your accounts and trades sync to every device. You can also keep a file copy.</p>' +
      '<div class="btnrow"><button class="tbtn" id="s-exp">Download backup (.json)</button><label class="tbtn" style="display:inline-flex;align-items:center">Restore from file<input type="file" id="s-imp" accept=".json,application/json" hidden></label></div></div></div>';
    main.onclick = function (e) {
      if (e.target.id === 's-test') {
        u.$('#s-msg', main).innerHTML = '<div class="alert info">Testing…</div>';
        F.testProxy(MP.tr.PROXY_DEFAULT).then(function (m) { u.$('#s-msg', main).innerHTML = '<div class="alert ok">' + u.esc(m) + '</div>'; }, function (err) { u.$('#s-msg', main).innerHTML = '<div class="alert bad">The test failed: ' + u.esc(err.message) + '. A brand-new worker can take a few minutes to start answering.</div>'; });
      }
      if (e.target.id === 's-save') {
        const v = u.$('#s-proxy', main).value.trim().replace(/\/+$/, '');
        if (v && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(v)) { u.$('#s-msg', main).innerHTML = '<div class="alert bad">The URL must start with https://</div>'; return; }
        D.saveSettings(Object.assign({}, D.settings(), { proxy: v })); F.clear();
        if (!v) { u.$('#s-msg', main).innerHTML = '<div class="alert info">Proxy removed.</div>'; return; }
        u.$('#s-msg', main).innerHTML = '<div class="alert info">Testing…</div>';
        F.testProxy(v).then(function (m) { u.$('#s-msg', main).innerHTML = '<div class="alert ok">' + u.esc(m) + '</div>'; }, function (err) { u.$('#s-msg', main).innerHTML = '<div class="alert bad">Saved, but the test failed: ' + u.esc(err.message) + '. Check the URL and that the worker is deployed.</div>'; });
      }
      if (e.target.id === 's-exp') {
        const blob = new Blob([JSON.stringify(D.doc(), null, 1)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'paper-trading-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      }
    };
    main.onchange = function (e) {
      if (e.target.id !== 's-imp' || !e.target.files[0]) return;
      const r = new FileReader();
      r.onload = function () { try { D.importDoc(JSON.parse(r.result)); u.toast('Backup restored and merged'); MP.tr.render(); } catch (err) { u.toast(err.message); } };
      r.readAsText(e.target.files[0]);
    };
  };

  /* ---------- help ---------- */
  MP.tr.helpPage = function (main) {
    const idx = Object.keys(R.INDEX).map(function (k) { return k + ' ' + R.INDEX[k].lot; }).join(', ');
    const mcx = Object.keys(R.MCX).map(function (k) { return k + ' ' + R.MCX[k].size; }).join(', ');
    main.innerHTML = '<div class="tp topic"><h1>Rules and data sources</h1>' +
      '<h2>Market rules followed</h2><ul>' +
      '<li><b>NSE cash.</b> Delivery (CNC): pay in full, and you can only sell what you hold. Intraday (MIS): 5x leverage (20% margin, SEBI\'s rule), short selling allowed, squared off at 3:20 PM IST at the real 3:20 PM price, plus the broker\'s ₹50 + GST fee.</li>' +
      '<li><b>NSE F&amp;O.</b> Lot sizes: ' + idx + ' (NSE revision from the January 2026 series). NIFTY has weekly options; the others are monthly. Expiry is Tuesday (the last Tuesday for monthly); a holiday moves it a day earlier, which you can set with "Other date". Option buyers pay the premium; option sellers and futures block margin. Expired contracts settle at the index close (options at intrinsic value).</li>' +
      '<li><b>MCX.</b> ' + mcx + '. Margin is an editable % of contract value.</li>' +
      '<li><b>Commodities (no expiry)</b>, in India and US accounts: energy, metals, grains, softs (cotton, sugar, coffee, cocoa, orange juice, lumber) and livestock. Any quantity, buy in full or on margin (short allowed). The price is Yahoo\'s nearest US futures contract, delayed, and converted at USD/INR in an India account. It is not a true spot price and it can jump on the day the contract rolls, which moves an open position\'s P&amp;L; check the contract named on the quote. Exchange quotes in cents (grains, softs, livestock) are kept as they are and 1 unit = 100 lb or 100 bushels. Fee: 0.05% a side, an estimate of a broker\'s spread.</li>' +
      '<li><b>Crypto.</b> Spot fee 0.1%. Perpetuals: isolated or cross margin, up to 125x on BTC (100x ETH, 50x others), Binance\'s liquidation formula with tier-1 maintenance margin, funding every 8 hours from Binance\'s real history, fees 0.05% market / 0.02% limit.</li>' +
      '<li><b>US.</b> Cash account: long only. Margin account: short selling with 50% margin. Zero commission; SEC fee 0.00206% on sells.</li>' +
      '<li><b>Charges (India).</b> From zerodha.com/charges, Dec 2026: brokerage ₹0 delivery, else ₹20 or 0.03%; STT 0.1% delivery, 0.025% intraday sell, 0.05% futures sell, 0.15% options sell (premium); exchange, SEBI and stamp charges; 18% GST; DP ₹15.34 per stock sold from delivery per day.</li></ul>' +
      '<h2>Where prices come from</h2><ul><li>Crypto: Binance, live, straight from your browser.</li><li>NSE stocks and indices, US stocks: Yahoo Finance through your price proxy. NSE is usually a few minutes behind, US 15 minutes.</li>' +
      '<li>NSE futures and options: NSE\'s own website through the proxy, when NSE allows it. It often blocks cloud servers; then type the price from your broker app.</li><li>MCX: no free source. Type the price.</li></ul>' +
      '<p>Every price shows its source and time. A market order always lets you type the real price you got.</p>' +
      '<h2>Known limits</h2><ul><li>F&amp;O margin is a % estimate, not exact SPAN. Option selling margin uses the strike as the contract value.</li>' +
      '<li>Pending orders on F&amp;O and MCX are not filled automatically (no free candles). Mark them filled yourself on the Orders tab.</li>' +
      '<li>Stock options settle in cash here; in reality ITM stock options are physically settled.</li>' +
      '<li>Exchange holidays are not known to the app. Crypto liquidation uses the position as it is now; very old positions with lots of added margin may differ slightly.</li>' +
      '<li>Orders fill in full at one price; no partial fills or slippage beyond the price you type.</li></ul></div>';
  };
})();
