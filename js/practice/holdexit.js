/* "Hold or exit?": a real trade, paused part-way. Hold to plan, exit now, or move
   the stop to breakeven? Then see what each choice would have made.
   Trade: entry at the open after a pattern the lesson rules found, stop at the
   rules' stop level, target 2R. Paused 2 to 10 candles in, while neither stop
   nor target has been hit. Candles: gaps past a level fill at the open; if a
   candle touches both, the stop counts first. At most 40 candles after the
   pause; still open then = closed at that close. */
(function () {
  const PR = MP.practice;
  const esc = function (s) { return MP.ui.esc(s); };
  const MAXH = 40;

  function walk(cs, from, side, stop, target, maxJ) {
    for (let q = from; q <= maxJ; q++) {
      const k = cs[q];
      if (side > 0) {
        if (k.o <= stop) return [k.o, q]; if (k.o >= target) return [k.o, q];
        if (k.l <= stop) return [stop, q]; if (k.h >= target) return [target, q];
      } else {
        if (k.o >= stop) return [k.o, q]; if (k.o <= target) return [k.o, q];
        if (k.h >= stop) return [stop, q]; if (k.l <= target) return [target, q];
      }
    }
    return [cs[maxJ].c, maxJ];
  }

  /* Build a paused trade from an event, or null if this one does not fit. */
  function build(f, ev, r) {
    const cs = f.cs, d = ev.d, ei = ev.e + 1;
    if (!d || ev.sl == null || ei + 12 >= cs.length) return null;
    const entry = cs[ei].o, per = Math.abs(entry - ev.sl), a = PR.atr(cs, ev.e);
    if ((d > 0 ? ev.sl >= entry : ev.sl <= entry) || per < 0.3 * a || per > 3 * a) return null;
    const target = entry + 2 * per * d;
    const ps = []; for (let p = ei + 2; p <= Math.min(ei + 10, cs.length - 2); p++) ps.push(p);
    ps.sort(function () { return r() - 0.5; });
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      const hit = walk(cs, ei, d, ev.sl, target, p);
      if (hit[1] < p || (hit[1] === p && hit[0] !== cs[p].c)) continue; /* stop or target already hit */
      const open = (cs[p].c - entry) * d / per;
      if (open < -0.8 || open > 1.8) continue;
      const maxJ = Math.min(cs.length - 1, p + MAXH);
      const R = function (x) { return Math.round((x - entry) * d / per * 100) / 100; };
      const hold = walk(cs, p + 1, d, ev.sl, target, maxJ);
      const out = { p: p, ei: ei, entry: entry, stop: ev.sl, target: target, per: per, open: Math.round(open * 100) / 100,
        res: { hold: R(hold[0]), exit: R(cs[p].c) }, endJ: hold[1] };
      if (open > 0.3) { const be = walk(cs, p + 1, d, entry, target, maxJ); out.res.be = R(be[0]); out.endJ = Math.max(out.endJ, be[1]); }
      return out;
    }
    return null;
  }

  function pick(r, tries) {
    tries = tries || 0;
    return PR.pickEvent({ tf: '1d', rng: r, before: 60, after: 14, indexFilter: function (p) { return p !== 'support-resistance'; },
      filter: function (ev) { return ev.d && ev.sl != null && ev.p !== 'support-resistance'; } }).then(function (got) {
      const t = build(got.file, got.ev, r);
      if (t) return { file: got.file, ev: got.ev, t: t };
      if (tries > 10) throw new Error('Could not find a fitting trade. Try again.');
      return pick(r, tries + 1);
    });
  }

  const LABEL = { hold: 'Hold to plan', exit: 'Exit now', be: 'Stop to breakeven' };
  function statsBox() {
    const s = MP.store.get('holdexit', null);
    if (!s || !s.n) return '';
    const f = function (x) { return (x >= 0 ? '+' : '') + (x / s.n).toFixed(2) + 'R'; };
    return '<div class="kpis">' + [['Decisions', s.n], ['Your choices', f(s.mine)], ['Always hold', f(s.hold)], ['Always exit', f(s.exit)]]
      .map(function (k) { return '<div class="kpi"><span>' + k[0] + '</span><b>' + k[1] + '</b></div>'; }).join('') + '</div>' +
      '<p class="small muted">Average R per decision. If "Always hold" beats your choices, your exits are costing you: trust the plan more.</p>';
  }

  PR.register({
    id: 'holdexit', section: 'trade', icon: '✋', name: 'Hold or exit?',
    desc: 'A real trade paused part-way. Hold, exit, or move the stop to breakeven? Learn whether your exits help or hurt.',
    intro: 'You entered at the open after a pattern, with the rules\' stop and a 2R target. Now the trade is a few candles in. Decide, then see what each choice would have made. The stock and date stay hidden.',
    render: function (el) { next(el); }
  });

  function next(el) {
    PR.loading(el);
    pick(Math.random).then(function (g) { if (PR.here(el)) show(el, g); }).catch(function (e) { PR.fail(el, e); });
  }

  function show(el, g) {
    const cs = g.file.cs, t = g.t, ev = g.ev, d = ev.d;
    const a = Math.max(0, t.ei - 50);
    const lines = function (to) { return [{ price: t.entry, text: 'Entry', color: '#2563eb', from: t.ei, to: to }, { price: t.stop, text: 'Stop', color: '#e11d48', from: t.ei, to: to }, { price: t.target, text: 'Target 2R', color: '#16a34a', from: t.ei, to: to }]; };
    const sp = PR.spec(cs, a, t.p, { highlight: [[ev.s, ev.e]], hlines: lines(t.p), labels: [{ i: t.ei, text: d > 0 ? 'B' : 'S', pos: d > 0 ? 'below' : 'above', color: '#2563eb' }] });
    const opts = ['hold', 'exit'].concat(t.res.be != null ? ['be'] : []);
    el.innerHTML = '<div class="game pq"><p class="q">' + (d > 0 ? 'You bought' : 'You shorted') + ' at the open after a <b>' + esc(PR.evName(ev)) + '</b> (shaded). ' + (t.p - t.ei) + ' candles later the trade is at <b class="' + (t.open >= 0 ? 'good' : 'bad') + '">' + (t.open >= 0 ? '+' : '') + t.open.toFixed(2) + 'R</b>. What do you do?</p>' +
      '<div class="svgwrap">' + MP.ui.svg(sp) + '</div><div class="answers" id="hx">' + opts.map(function (o) { return '<button class="ans" data-o="' + o + '">' + LABEL[o] + '</button>'; }).join('') + '</div><div id="hxr"></div></div>' + statsBox();
    MP.ui.$('#hx', el).onclick = function (e) {
      const b = e.target.closest('[data-o]'); if (!b) return;
      const mine = b.dataset.o, best = Math.max.apply(null, opts.map(function (o) { return t.res[o]; }));
      const ok = t.res[mine] >= best - 0.05;
      MP.ui.$$('#hx .ans', el).forEach(function (x) { x.disabled = true; if (t.res[x.dataset.o] >= best - 0.05) x.classList.add('right'); });
      if (!ok) b.classList.add('wrong');
      MP.store.update('holdexit', { n: 0, mine: 0, hold: 0, exit: 0 }, function (s) { s = s || { n: 0, mine: 0, hold: 0, exit: 0 }; s.n++; s.mine += t.res[mine]; s.hold += t.res.hold; s.exit += t.res.exit; return s; });
      PR.answer('holdexit', { ok: ok, topic: 'risk-reward', xp: 3 });
      const end = Math.min(cs.length - 1, t.endJ + 3);
      const sp2 = PR.spec(cs, a, end, { highlight: [[ev.s, ev.e]], hlines: lines(end), dim: t.p + 1, labels: [{ i: t.p, text: 'You decided here', pos: 'above', color: '#7c3aed' }] });
      const f = function (x) { return (x >= 0 ? '+' : '') + x.toFixed(2) + 'R'; };
      const msg = mine === 'exit' && t.res.hold > t.res.exit + 0.3 ? 'Exiting early cost you ' + f(t.res.hold - t.res.exit) + ' here. One trade proves nothing; the stats below show your habit.' :
        mine !== 'exit' && t.res.exit > t.res[mine] + 0.3 ? 'This one turned against you. Holding to plan still wins on average if your setup has an edge: judge by the running totals.' :
        ok ? 'Best choice this time.' : 'Close: the difference was small.';
      MP.ui.$('#hxr', el).innerHTML = '<div class="reveal"><div class="two-ans">' + opts.map(function (o) { return '<div class="ta"><span>' + LABEL[o] + '</span><b class="' + (t.res[o] >= 0 ? 'good' : 'bad') + '">' + f(t.res[o]) + '</b></div>'; }).join('') + '</div>' +
        '<p>' + msg + '</p><div class="svgwrap">' + MP.ui.svg(sp2) + '</div>' + PR.reveal(g.file, a, end) + '<p><button class="btn" id="hxn">Next trade</button></p></div>';
      MP.ui.$('#hxn', el).onclick = function () { next(el); };
    };
  }
})();
