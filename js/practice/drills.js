/* Indicator reading drills, Confluence drill and the Varsity trade-checklist drill.
   Every answer is computed from the real candles with the formulas in
   js/indicators.js (the same maths the lessons teach). No look-ahead: factors
   use only candles up to the pattern's last candle. */
(function () {
  const PR = MP.practice;
  const esc = function (s) { return MP.ui.esc(s); };

  /* ---------------- shared: indicators for a file, context of an event ---------------- */
  function inds(f) {
    if (f._ind) return f._ind;
    const cl = PR.closes(f.cs);
    const bb = MP.ind.bollinger(cl, 20, 2);
    f._ind = { rsi: MP.ind.rsi(cl, 14), macd: MP.ind.macd(cl), bb: bb, bw: bb.mid.map(function (m, i) { return m == null ? null : (bb.upper[i] - bb.lower[i]) / m * 100; }),
      s20: PR.sma(cl, 20), s50: PR.sma(cl, 50), s200: PR.sma(cl, 200), e9: MP.ind.ema(cl, 9), e21: MP.ind.ema(cl, 21),
      vavg: PR.sma(f.cs.map(function (c) { return c.v; }), 10) };
    return f._ind;
  }
  const REVERSALS = ['hammer', 'hanging-man', 'inverted-hammer', 'shooting-star', 'engulfing', 'piercing', 'dark-cloud', 'harami', 'morning-star', 'evening-star',
    'tweezer', 'three-soldiers', 'three-inside', 'three-outside', 'kicker'];

  /* Everything the checklist and confluence drills grade, for event ev. */
  function context(f, ev) {
    const cs = f.cs, I = inds(f), e = ev.e, bull = ev.d > 0;
    const entry = cs[e].c, stop = ev.sl;
    /* swing levels confirmed before the pattern started (5 candles each side), last 120 candles */
    const piv = PR.pivots(cs, Math.max(0, ev.s - 125), ev.s - 1, 5);
    const sup = piv.filter(function (p) { return p.type === (bull ? 'L' : 'H'); });
    const near = sup.map(function (p) { return { p: p, dist: Math.abs(p.p - stop) / stop * 100 }; }).sort(function (a, b) { return a.dist - b.dist; })[0];
    const tgts = piv.filter(function (p) { return p.type === (bull ? 'H' : 'L') && (bull ? p.p > entry * 1.002 : p.p < entry * 0.998); })
      .sort(function (a, b) { return bull ? a.p - b.p : b.p - a.p; });
    const target = tgts[0] ? tgts[0].p : null;
    const rr = target != null ? Math.abs(target - entry) / Math.abs(entry - stop) : null;
    const vavg = (function () { let s = 0, n = 0; for (let j = Math.max(0, e - 10); j < e; j++) { s += cs[j].v; n++; } return n ? s / n : 0; })();
    const rsiLow = Math.min(I.rsi[e], I.rsi[e - 1], I.rsi[e - 2]), rsiHigh = Math.max(I.rsi[e], I.rsi[e - 1], I.rsi[e - 2]);
    const rsiOk = bull ? rsiLow < 30 : rsiHigh > 70;
    const macdOk = bull ? I.macd.macd[e] > I.macd.signal[e] : I.macd.macd[e] < I.macd.signal[e];
    const dow = f.events.filter(function (x) { return PR.CHART_IDS.indexOf(x.p) >= 0 && x.p !== 'support-resistance' && x.d === ev.d && x.e <= e && x.e >= e - 60; })[0];
    return {
      bull: bull, entry: entry, stop: stop, target: target, rr: rr, near: near, vol: cs[e].v, vavg: vavg,
      strong: ev.q === 't', trend: true, volOk: f.info.index ? null : cs[e].v >= vavg,
      srOk: !!near && near.dist <= 4, srTight: !!near && Math.abs(near.p.p - (bull ? Math.min(cs[ev.s].l, cs[e].l) : Math.max(cs[ev.s].h, cs[e].h))) / entry * 100 <= 1.5,
      rrOk: rr != null && rr >= 1.5, dow: dow, rsi: I.rsi[e], rsiOk: rsiOk, macdOk: macdOk,
      above200: I.s200[e] != null ? cs[e].c > I.s200[e] : null, s200: I.s200[e]
    };
  }
  PR.inds = inds; PR.context = context; PR.REVERSALS = REVERSALS;

  function pickReversal(o) {
    const all = (MP.marketIndex || {}).symbols || {};
    return PR.pickEvent({ tf: '1d', before: 140, after: 12, symbols: o && o.stocksOnly ? Object.keys(all).filter(function (s) { return !all[s].index; }) : null,
      indexFilter: function (p) { return REVERSALS.indexOf(p) >= 0; },
      filter: function (ev, f) { return REVERSALS.indexOf(ev.p) >= 0 && ev.sl != null && (!o || !o.stocksOnly || !f.info.index); } });
  }
  function ctxSpec(f, ev, a, b, o) {
    const I = inds(f), sl = function (arr) { return arr.slice(a, b + 1); };
    const sp = PR.spec(f.cs, a, b, Object.assign({ highlight: [[ev.s, ev.e]], height: 230 }, o || {}));
    sp.panes = [{ kind: 'volume', title: 'Volume (dashed: 10-day average)', avg: sl(I.vavg) }, { kind: 'rsi', title: 'RSI 14', values: sl(I.rsi) },
      { kind: 'macd', title: 'MACD 12 26 9', macd: sl(I.macd.macd), signal: sl(I.macd.signal), hist: sl(I.macd.hist) }];
    return sp;
  }

  /* ---------------- Indicator reading drills ---------------- */
  const TYPES = {
    rsi: { name: 'RSI zone', topic: 'rsi', q: 'At the last candle, RSI(14) is…', opts: ['Overbought (above 70)', 'Neutral (30 to 70)', 'Oversold (below 30)'],
      ans: function (I, i) { const v = I.rsi[i]; return v > 70 ? 0 : v < 30 ? 2 : 1; },
      why: function (I, i) { return 'RSI(14) at the last candle is <b>' + I.rsi[i].toFixed(1) + '</b>. Above 70 = overbought, below 30 = oversold (Wilder\'s levels).'; },
      spec: function (sp, I, a, b) { sp.panes = [{ kind: 'rsi', title: 'RSI 14', values: I.rsi.slice(a, b + 1) }]; } },
    macd: { name: 'MACD crossover', topic: 'macd', q: 'In the last 5 candles, the MACD line…', opts: ['Crossed above the signal line', 'Crossed below the signal line', 'Did not cross'],
      ans: function (I, i) {
        let r = 2;
        for (let j = i - 4; j <= i; j++) { const d0 = I.macd.macd[j - 1] - I.macd.signal[j - 1], d1 = I.macd.macd[j] - I.macd.signal[j]; if (d0 <= 0 && d1 > 0) r = 0; if (d0 >= 0 && d1 < 0) r = 1; }
        return r;
      },
      why: function (I, i) { return 'MACD is now ' + I.macd.macd[i].toFixed(2) + ' and the signal line ' + I.macd.signal[i].toFixed(2) + '. MACD crossing above the signal line is the bullish crossover; below is bearish.'; },
      spec: function (sp, I, a, b) { sp.panes = [{ kind: 'macd', title: 'MACD 12 26 9 (blue MACD, orange signal)', macd: I.macd.macd.slice(a, b + 1), signal: I.macd.signal.slice(a, b + 1), hist: I.macd.hist.slice(a, b + 1) }]; } },
    bbpos: { name: 'Bollinger close', topic: 'bollinger', q: 'The last candle closed…', opts: ['Above the upper band', 'Inside the bands', 'Below the lower band'],
      ans: function (I, i, cs) { return cs[i].c > I.bb.upper[i] ? 0 : cs[i].c < I.bb.lower[i] ? 2 : 1; },
      why: function (I, i, cs) { return 'Close ' + PR.px(cs[i].c) + ', upper band ' + PR.px(I.bb.upper[i]) + ', lower band ' + PR.px(I.bb.lower[i]) + ' (20-period SMA ± 2 standard deviations).'; },
      spec: function (sp, I, a, b) { sp.overlays = [{ values: I.bb.upper.slice(a, b + 1), color: '#64748b', dash: true }, { values: I.bb.mid.slice(a, b + 1), color: '#ea580c' }, { values: I.bb.lower.slice(a, b + 1), color: '#64748b', dash: true }]; sp.fill = { upper: I.bb.upper.slice(a, b + 1), lower: I.bb.lower.slice(a, b + 1), color: '#2563eb' }; } },
    squeeze: { name: 'Bollinger squeeze', topic: 'bollinger', q: 'Compared with the last 120 candles, the bands now are…', opts: ['Squeezed (among the narrowest 10%)', 'Normal width', 'Very wide (among the widest 10%)'],
      ans: function (I, i) { const w = I.bw.slice(i - 119, i + 1).filter(function (x) { return x != null; }); const rk = w.filter(function (x) { return x < I.bw[i]; }).length / w.length; return rk <= 0.1 ? 0 : rk >= 0.9 ? 2 : 1; },
      why: function (I, i) { const w = I.bw.slice(i - 119, i + 1).filter(function (x) { return x != null; }); const rk = w.filter(function (x) { return x < I.bw[i]; }).length / w.length;
        return 'Band width is ' + I.bw[i].toFixed(1) + '% of price, narrower than ' + Math.round((1 - rk) * 100) + '% of the last 120 candles. A squeeze often comes before a big move, but it does not tell the direction.'; },
      spec: function (sp, I, a, b) { TYPES.bbpos.spec(sp, I, a, b); } },
    ma: { name: 'Moving-average trend', topic: 'moving-averages', q: 'Price and the 20 and 50 SMAs show…', opts: ['Uptrend: price above both, 20 above 50', 'Downtrend: price below both, 20 below 50', 'Mixed: no clean trend'],
      ans: function (I, i, cs) { const c = cs[i].c; return c > I.s20[i] && c > I.s50[i] && I.s20[i] > I.s50[i] ? 0 : c < I.s20[i] && c < I.s50[i] && I.s20[i] < I.s50[i] ? 1 : 2; },
      why: function (I, i, cs) { return 'Close ' + PR.px(cs[i].c) + ', SMA 20 ' + PR.px(I.s20[i]) + ', SMA 50 ' + PR.px(I.s50[i]) + '.'; },
      spec: function (sp, I, a, b) { sp.overlays = [{ values: I.s20.slice(a, b + 1), color: '#ea580c' }, { values: I.s50.slice(a, b + 1), color: '#7c3aed' }]; } },
    ema: { name: 'EMA crossover', topic: 'moving-averages', q: 'In the last 10 candles, the 9 EMA…', opts: ['Crossed above the 21 EMA (bullish)', 'Crossed below the 21 EMA (bearish)', 'Did not cross the 21 EMA'],
      ans: function (I, i) { let r = 2; for (let j = i - 9; j <= i; j++) { const d0 = I.e9[j - 1] - I.e21[j - 1], d1 = I.e9[j] - I.e21[j]; if (d0 <= 0 && d1 > 0) r = 0; if (d0 >= 0 && d1 < 0) r = 1; } return r; },
      why: function (I, i) { return '9 EMA ' + PR.px(I.e9[i]) + ', 21 EMA ' + PR.px(I.e21[i]) + '. The faster average crossing above the slower one is Varsity\'s bullish crossover signal.'; },
      spec: function (sp, I, a, b) { sp.overlays = [{ values: I.e9.slice(a, b + 1), color: '#ea580c' }, { values: I.e21.slice(a, b + 1), color: '#2563eb' }]; } }
  };

  PR.register({
    id: 'indicator-drill', section: 'drill', icon: '📈', name: 'Indicator reading',
    desc: 'Read RSI, MACD, Bollinger Bands and moving averages on real charts. 10 quick questions.',
    intro: 'Each question looks at the LAST candle on the chart. Values come from the same formulas as the lessons.',
    statLine: function (s) { return s.best != null ? 'Best ' + s.best + '/10' : s.total ? Math.round(s.right / s.total * 100) + '% right' : 'Not tried yet'; },
    render: function (el) {
      el.innerHTML = '<div class="pbar"><div class="seg" data-seg="t">' + [['all', 'Mixed']].concat(Object.keys(TYPES).map(function (k) { return [k, TYPES[k].name]; })).map(function (o, i) {
        return '<button data-v="' + o[0] + '" class="' + (i ? '' : 'on') + '">' + o[1] + '</button>'; }).join('') + '</div><span class="pscore"></span></div><div id="idr"></div>';
      const box = MP.ui.$('#idr', el);
      const st = { type: 'all', i: 0, right: 0 };
      MP.ui.$('.seg', el).onclick = function (e) {
        const b = e.target.closest('button'); if (!b) return;
        st.type = b.dataset.v; MP.ui.$$('.seg button', el).forEach(function (x) { x.classList.toggle('on', x === b); });
        st.i = 0; st.right = 0; q();
      };
      function q() {
        MP.ui.$('.pscore', el).textContent = st.i ? st.right + ' / ' + st.i : '';
        if (st.i >= 10) {
          const best = PR.finish('indicator-drill', st.right, 10);
          box.innerHTML = '<div class="result"><div class="big">' + st.right + ' / 10</div><p>' + (best ? 'New best! ' : '') + '</p><button class="btn" data-act="again">Again</button></div>';
          MP.ui.$('[data-act=again]', box).onclick = function () { st.i = 0; st.right = 0; q(); };
          return;
        }
        const tkey = st.type === 'all' ? Object.keys(TYPES)[PR.rand(Object.keys(TYPES).length)] : st.type;
        const T = TYPES[tkey];
        const LEG = { ma: 'Orange = SMA 20, purple = SMA 50.', ema: 'Orange = EMA 9, blue = EMA 21.', bbpos: 'Dashed = upper and lower band, orange = middle (SMA 20).', squeeze: 'Dashed = upper and lower band, orange = middle (SMA 20).' };
        const tf = Math.random() < 0.75 ? '1d' : '1h';
        const syms = MP.market.symbols(tf);
        PR.loading(box);
        MP.market.load(syms[PR.rand(syms.length)], tf).then(function (f) {
          if (!PR.here(box)) return;
          const I = inds(f), cs = f.cs;
          /* pick a target answer first so every option comes up, then find a candle that has it */
          const want = PR.rand(T.opts.length);
          let i = null;
          for (let tries = 0; tries < 400; tries++) {
            const c = 200 + PR.rand(cs.length - 201);
            if (T.ans(I, c, cs) === want) { i = c; break; }
          }
          if (i == null) i = 200 + PR.rand(cs.length - 201);
          const a = i - 79, correct = T.ans(I, i, cs);
          const sp = PR.spec(cs, a, i, { height: 220, highlight: [i] });
          T.spec(sp, I, a, i);
          box.innerHTML = '<div class="game"><p class="q">' + T.q + '</p><p class="small muted">' + (tf === '1d' ? 'Daily' : 'Hourly') + ' chart. The last candle is shaded. ' + (LEG[tkey] || '') + '</p><div class="svgwrap">' + MP.ui.svg(sp) + '</div><div id="ida"></div><div id="idf"></div></div>';
          PR.choices(MP.ui.$('#ida', box), T.opts, correct, function (k, ok) {
            st.i++; if (ok) st.right++;
            const why = T.why(I, i, cs);
            PR.answer('indicator-drill', { ok: ok, topic: T.topic, key: 'ind:' + tkey + ':' + f.sym + ':' + tf + ':' + i, card: { q: T.q, options: T.opts, correct: correct, chosen: k, explain: why, spec: sp } });
            MP.ui.$('#idf', box).innerHTML = '<p class="' + (ok ? 'good' : 'bad') + '">' + (ok ? 'Correct. ' : 'Not quite. ') + why + '</p>' + PR.reveal(f, a, i) + '<button class="btn" data-act="inext">' + (st.i < 10 ? 'Next' : 'See score') + '</button>';
            MP.ui.$('[data-act=inext]', box).onclick = q;
            MP.ui.$('.pscore', el).textContent = st.right + ' / ' + st.i;
            MP.ui.refresh();
          });
        }).catch(function (e) { PR.fail(box, e); });
      }
      q();
    }
  });

  /* ---------------- yes/no list helper ---------------- */
  function ynList(items) {
    return '<ul class="cl">' + items.map(function (it, k) {
      return '<li data-k="' + k + '"><span>' + it.label + (it.hint ? '<span class="hint">' + it.hint + '</span>' : '') + '</span>' +
        (it.info ? '<span class="small muted">info</span>' : '<span class="yn"><button data-yn="1">Yes</button><button data-yn="0">No</button></span>') + '<span class="cwhy" hidden></span></li>';
    }).join('') + '</ul>';
  }
  function wireYn(box) {
    box.onclick = function (e) {
      const b = e.target.closest('[data-yn]'); if (!b || b.closest('.done')) return;
      MP.ui.$$('button', b.parentNode).forEach(function (x) { x.classList.toggle('on', x === b); });
    };
  }
  function readYn(box, items) {
    return items.map(function (it, k) { if (it.info) return null; const on = MP.ui.$('li[data-k="' + k + '"] .yn .on', box); return on ? on.dataset.yn === '1' : null; });
  }
  function markYn(box, items, answers) {
    let right = 0, n = 0;
    items.forEach(function (it, k) {
      const li = MP.ui.$('li[data-k="' + k + '"]', box);
      const w = MP.ui.$('.cwhy', li); w.hidden = false; w.innerHTML = it.why;
      if (it.info) return;
      n++;
      const ok = answers[k] === it.truth; if (ok) right++;
      li.classList.add(it.truth ? 'ok' : 'no');
      w.innerHTML = (ok ? '✓ ' : '✗ You said ' + (answers[k] == null ? 'nothing' : answers[k] ? 'yes' : 'no') + '. ') + '<b>' + (it.truth ? 'Yes' : 'No') + '.</b> ' + it.why;
    });
    box.classList.add('done');
    return { right: right, n: n };
  }
  function outcomeLine(f, ev, n) {
    const o = PR.outcome(f.cs, ev.e, n || 10, ev);
    const worked = ev.d > 0 ? o.dir === 'up' : o.dir === 'down';
    return '<p><b>What happened next:</b> over 10 days the close moved ' + (o.pct >= 0 ? '+' : '') + o.pct.toFixed(1) + '% (' + (o.dir === 'side' ? 'sideways' : o.dir) + '); the stop was ' +
      (o.stopAt != null ? '<b>hit</b> after ' + MP.ui.plural(o.stopAt - ev.e, 'day') : '<b>not hit</b>') + '. ' + (worked ? 'The trade idea worked.' : 'The trade idea did not work this time.') + '</p>';
  }
  function levelsSpec(f, ev, cx, a, b) {
    const hl = [{ price: cx.stop, text: 'Stop', color: '#e11d48', from: ev.s }];
    if (cx.near) hl.push({ price: cx.near.p.p, text: cx.bull ? 'Support' : 'Resist.', color: '#2563eb', from: cx.near.p.i });
    if (cx.target != null) hl.push({ price: cx.target, text: 'Target', color: '#16a34a', from: ev.e });
    return ctxSpec(f, ev, a, b, { hlines: hl, dim: ev.e + 1 });
  }

  /* ---------------- Confluence drill ---------------- */
  PR.register({
    id: 'confluence', section: 'drill', icon: '🧩', name: 'Confluence',
    desc: 'A real pattern plus support, volume, RSI, MACD and the long-term trend. Which agree, and how strong is the setup?',
    intro: 'More signals pointing the same way = a stronger setup. Tick what agrees with the pattern, then rate it. Strong = 4 or 5 agree, moderate = 2 or 3, weak = 0 or 1.',
    render: function (el) {
      PR.loading(el);
      pickReversal({ stocksOnly: true }).then(function (got) {
        if (!PR.here(el)) return;
        const f = got.file, ev = got.ev, cx = context(f, ev);
        const a = ev.e - 89, b = ev.e;
        const word = cx.bull ? 'bullish' : 'bearish';
        const I = inds(f);
        const items = [
          { label: 'At ' + (cx.bull ? 'support' : 'resistance') + ': a swing ' + (cx.bull ? 'low' : 'high') + ' from before the pattern within 1.5% of the pattern\'s ' + (cx.bull ? 'low' : 'high'), truth: cx.srTight,
            why: cx.near ? 'Nearest swing ' + (cx.bull ? 'low' : 'high') + ' ' + PR.px(cx.near.p.p) + ' (blue line).' : 'No earlier swing level in the last 120 days.' },
          { label: 'Volume on the pattern day at or above its 10-day average', truth: cx.volOk, why: 'Volume ' + Math.round(cx.vol).toLocaleString('en-IN') + ' vs average ' + Math.round(cx.vavg).toLocaleString('en-IN') + '.' },
          { label: 'RSI ' + (cx.bull ? 'oversold (below 30)' : 'overbought (above 70)') + ' in the last 3 days', truth: cx.rsiOk, why: 'RSI now ' + cx.rsi.toFixed(1) + '.' },
          { label: 'MACD line ' + (cx.bull ? 'above' : 'below') + ' its signal line', truth: cx.macdOk, why: 'MACD ' + I.macd.macd[ev.e].toFixed(2) + ', signal ' + I.macd.signal[ev.e].toFixed(2) + '.' },
          { label: 'Long-term trend agrees: close ' + (cx.bull ? 'above' : 'below') + ' the 200-day SMA (a pullback in a bigger trend)', truth: cx.above200 === cx.bull,
            why: '200-day SMA ' + (cx.s200 ? PR.px(cx.s200) : 'n/a') + ', close ' + PR.px(cx.entry) + '.' }
        ];
        const sp = ctxSpec(f, ev, a, b, { overlays: [] });
        sp.overlays = [{ values: I.s200.slice(a, b + 1), color: '#7c3aed', text: 'SMA200' }]; sp.padR = 70;
        el.innerHTML = '<div class="game"><p class="q">The rules found a <b>' + esc(PR.evName(ev)) + '</b> (' + word + ') in the shaded area. Which of these agree with it?</p>' +
          '<div class="svgwrap">' + MP.ui.svg(sp) + '</div>' + ynList(items) + '<p class="q">How strong is this setup?</p><div id="cfr"></div><div id="cff"></div></div>';
        const list = MP.ui.$('.cl', el); wireYn(list);
        const truthN = items.filter(function (x) { return x.truth; }).length;
        const rating = truthN >= 4 ? 0 : truthN >= 2 ? 1 : 2;
        PR.choices(MP.ui.$('#cfr', el), ['Strong (4-5 agree)', 'Moderate (2-3)', 'Weak (0-1)'], rating, function (k, ok) {
          const ans = readYn(list, items), m = markYn(list, items, ans);
          PR.answer('confluence', { ok: ok, topic: ev.p, key: 'conf:' + f.sym + ':' + ev.e,
            card: { q: 'How strong is this ' + PR.evName(ev) + ' setup?', options: ['Strong', 'Moderate', 'Weak'], correct: rating, chosen: k, spec: sp, explain: truthN + ' of 5 factors agreed.' } });
          if (m.right === m.n) MP.progress.addXp(5);
          const full = levelsSpec(f, ev, cx, a, Math.min(f.cs.length - 1, ev.e + 12));
          full.overlays = [{ values: I.s200.slice(a, Math.min(f.cs.length - 1, ev.e + 12) + 1), color: '#7c3aed', text: 'SMA200' }]; full.padR = 70;
          MP.ui.$('#cff', el).innerHTML = '<p class="' + (ok ? 'good' : 'bad') + '">' + truthN + ' of 5 agree, so the setup is <b>' + ['strong', 'moderate', 'weak'][rating] + '</b>. You got ' + m.right + ' of ' + m.n + ' factors right.</p>' +
            '<div class="svgwrap">' + MP.ui.svg(full) + '</div>' + outcomeLine(f, ev) + '<p class="small muted">Strong setups fail too; confluence improves the odds, it does not guarantee them.</p>' +
            PR.reveal(f, a, ev.e + 12) + '<button class="btn" data-act="cnext">Next setup</button>';
          MP.ui.$('[data-act=cnext]', el).onclick = function () { PR.render(MP.ui.$('#main'), PR.modes.find(function (x) { return x.id === 'confluence'; })); };
          MP.ui.refresh();
        });
      }).catch(function (e) { PR.fail(el, e); });
    }
  });

  /* ---------------- Varsity checklist drill ---------------- */
  PR.register({
    id: 'checklist-drill', section: 'drill', icon: '✅', name: 'Trade checklist drill',
    desc: 'Run Varsity\'s 7-point checklist on a real chart, then decide: take it or skip it.',
    intro: 'Varsity ch.19: check points 1 to 5, then the risk-reward. If the nearest support/resistance is more than 4% from the stop loss, stop there. RSI and MACD only confirm: if they agree, you may trade a bigger size. In this drill: <b>take</b> the trade when points 1, 2, 3, 4 and 6 pass; take it <b>bigger</b> if point 7 also passes.',
    render: function (el) {
      PR.loading(el);
      pickReversal({ stocksOnly: true }).then(function (got) {
        if (!PR.here(el)) return;
        const f = got.file, ev = got.ev, cx = context(f, ev);
        const a = ev.e - 89, b = ev.e;
        const bull = cx.bull;
        const items = [
          { label: '1. A strong, recognisable pattern', hint: 'Do the shadows and bodies pass the rules with room to spare?', truth: cx.strong,
            why: cx.strong ? 'It passes every rule cleanly.' : 'It passes, but only just or with a flaw: ' + esc((ev.n.match(/Imperfect: ([^.]*)/) || [, 'it only just passes one of the rules'])[1]) + '.' },
          { label: '2. The right prior trend', hint: bull ? 'A fall before a bullish pattern' : 'A rise before a bearish pattern', truth: true, why: 'The rules only find this pattern after a 5% ' + (bull ? 'fall' : 'rise') + ' over 8 days.' },
          { label: '3. Volume at or above the 10-day average', truth: cx.volOk, why: 'Volume ' + Math.round(cx.vol).toLocaleString('en-IN') + ' vs average ' + Math.round(cx.vavg).toLocaleString('en-IN') + '.' },
          { label: '4. ' + (bull ? 'Support' : 'Resistance') + ' within 4% of the stop loss', hint: 'Stop loss = the pattern\'s ' + (bull ? 'low' : 'high') + ' (' + PR.px(cx.stop) + ')', truth: cx.srOk,
            why: cx.near ? 'Nearest earlier swing ' + (bull ? 'low' : 'high') + ' is ' + PR.px(cx.near.p.p) + ', ' + cx.near.dist.toFixed(1) + '% from the stop.' : 'No earlier swing level in the last 120 days.' },
          { label: '5. Dow theory context', hint: 'A double top/bottom, flag or similar pattern pointing the same way, found by the rules in the last 60 days', truth: !!cx.dow,
            why: cx.dow ? 'Found: ' + esc(PR.topicName(cx.dow.p)) + ' ending ' + (ev.e - cx.dow.e) + ' days earlier.' : 'None found. Varsity treats this as extra context, so it does not decide the trade here.' },
          { label: '6. Reward to risk at least 1.5', hint: 'Entry = close; target = the next swing ' + (bull ? 'high above' : 'low below'), truth: cx.rrOk,
            why: cx.rr != null ? 'Entry ' + PR.px(cx.entry) + ', stop ' + PR.px(cx.stop) + ', target ' + PR.px(cx.target) + ': reward to risk ' + cx.rr.toFixed(2) + '.' : 'No earlier swing level to aim for, so no target: fails.' },
          { label: '7. RSI or MACD confirms', hint: bull ? 'RSI below 30 in the last 3 days, or MACD above its signal' : 'RSI above 70 in the last 3 days, or MACD below its signal', truth: cx.rsiOk || cx.macdOk,
            why: 'RSI ' + cx.rsi.toFixed(1) + '; MACD ' + (cx.macdOk ? (bull ? 'above' : 'below') : (bull ? 'below' : 'above')) + ' its signal.' }
        ];
        const take = cx.strong && cx.volOk && cx.srOk && cx.rrOk;
        const correct = !take ? 0 : (cx.rsiOk || cx.macdOk) ? 2 : 1;
        const sp = ctxSpec(f, ev, a, b);
        el.innerHTML = '<div class="game"><p class="q">The rules found a <b>' + esc(PR.evName(ev)) + '</b> on this real daily chart. Run the checklist.</p>' +
          '<div class="svgwrap">' + MP.ui.svg(sp) + '</div>' + ynList(items) + '<p class="q">Your decision</p><div id="ckd"></div><div id="ckf"></div></div>';
        const list = MP.ui.$('.cl', el); wireYn(list);
        PR.choices(MP.ui.$('#ckd', el), ['Skip it', 'Take it (normal size)', 'Take it bigger (indicators agree)'], correct, function (k, ok) {
          const ans = readYn(list, items), m = markYn(list, items, ans);
          PR.answer('checklist-drill', { ok: ok, topic: 'checklist', key: 'ck:' + f.sym + ':' + ev.e,
            card: { q: 'Checklist decision on a ' + PR.evName(ev), options: ['Skip', 'Take', 'Take bigger'], correct: correct, chosen: k, spec: sp,
              explain: items.map(function (it) { return it.label.split(' ')[0] + (it.truth ? ' pass' : ' fail'); }).join(', ') + '.' } });
          if (m.right === m.n) MP.progress.addXp(5);
          const end = Math.min(f.cs.length - 1, ev.e + 12);
          MP.ui.$('#ckf', el).innerHTML = '<p class="' + (ok ? 'good' : 'bad') + '">The checklist says <b>' + ['skip', 'take it', 'take it, bigger'][correct] + '</b>. You got ' + m.right + ' of ' + m.n + ' points right.</p>' +
            '<div class="svgwrap">' + MP.ui.svg(levelsSpec(f, ev, cx, a, end)) + '</div>' + outcomeLine(f, ev) +
            '<p class="small muted">A good checklist decision can still lose, and a skipped chart can still go your way. Judge the decision, not one result.</p>' +
            PR.reveal(f, a, end) + '<button class="btn" data-act="cknext">Next chart</button>';
          MP.ui.$('[data-act=cknext]', el).onclick = function () { PR.render(MP.ui.$('#main'), PR.modes.find(function (x) { return x.id === 'checklist-drill'; })); };
          MP.ui.refresh();
        });
      }).catch(function (e) { PR.fail(el, e); });
    }
  });
})();
