/* "What happens next?" and the Daily challenge.
   A real chart is cut right after a pattern the lesson rules found. Name the
   pattern, call the next move, then see what really happened. */
(function () {
  const PR = MP.practice;
  const H_CANDLE = 10, H_CHART = 20; /* candles looked at after the cut */
  const MOVE_OPTS = ['Up', 'Sideways', 'Down'];
  const MOVE_IDX = { up: 0, side: 1, down: 2 };

  function levelFilter(level, group) {
    return function (ev) {
      const isCandle = PR.CANDLE_IDS.indexOf(ev.p) >= 0;
      if (ev.p === 'support-resistance') return false;
      if (group === 'candles' && !isCandle) return false;
      if (group === 'charts' && isCandle) return false;
      if (level === 'easy') return ev.k === 't' && (!isCandle || ev.q === 't');
      if (level === 'medium') return isCandle ? ev.q === 'i' && ev.k !== 'f' : ev.k === 'i';
      if (level === 'hard') return ev.k === 'f';
      return true;
    };
  }
  function indexFilter(level, group) {
    return function (p, k) {
      const isCandle = PR.CANDLE_IDS.indexOf(p) >= 0;
      if (p === 'support-resistance' || (group === 'candles' && !isCandle) || (group === 'charts' && isCandle)) return false;
      if (level === 'easy') return k === 't';
      if (level === 'medium') return k !== 'f';
      if (level === 'hard') return k === 'f';
      return true;
    };
  }

  /* Options for "which pattern": the right one plus three of the same kind. */
  /* only (optional): pattern ids to prefer as wrong answers, e.g. the ones the user picked. */
  function nameOptions(ev, r, only) {
    const isCandle = PR.CANDLE_IDS.indexOf(ev.p) >= 0;
    const right = PR.evName(ev);
    const pool = [];
    let ids = isCandle ? PR.CANDLE_IDS : PR.CHART_IDS;
    if (only) {
      /* Wrong answers from the picked patterns first; if too few, top up with the rest of the same kind. */
      const mine = ids.filter(function (p) { return only.indexOf(p) >= 0 && p !== ev.p; });
      const named = mine.reduce(function (n, p) { return n + (PR.twoWay(p) ? 2 : 1); }, PR.twoWay(ev.p) ? 1 : 0);
      if (named >= 3) ids = mine;
    }
    ids.forEach(function (p) {
      if (p === ev.p || p === 'support-resistance') return;
      const dirs = PR.twoWay(p) ? [1, -1] : [0];
      dirs.forEach(function (d) { pool.push(PR.evName({ p: p, d: d })); });
    });
    /* a same-pattern opposite-direction distractor teaches direction too */
    if (PR.twoWay(ev.p)) pool.push(PR.evName({ p: ev.p, d: -ev.d }));
    const picked = [right];
    while (picked.length < 4 && pool.length) {
      const k = Math.floor(r() * pool.length);
      const x = pool.splice(k, 1)[0];
      if (picked.indexOf(x) < 0) picked.push(x);
    }
    for (let i = picked.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = picked[i]; picked[i] = picked[j]; picked[j] = t; }
    return { options: picked, correct: picked.indexOf(right) };
  }

  function theory(ev) {
    if (ev.d > 0) return { idx: 0, text: 'a <b>bullish</b> signal: the rules expect price to go <b>up</b>' };
    if (ev.d < 0) return { idx: 2, text: 'a <b>bearish</b> signal: the rules expect price to go <b>down</b>' };
    return { idx: 1, text: 'an <b>indecision</b> signal: on its own it does not say which way; the rules say wait for the next candles' };
  }

  /* One chart: name it, call it, reveal. opts: {pick: Promise<{file, ev}>, mode, onDone(result)} */
  function playOne(el, got, opts) {
    const f = got.file, ev = got.ev, cs = f.cs;
    const r = opts.rng || Math.random;
    const isCandle = PR.CANDLE_IDS.indexOf(ev.p) >= 0;
    const horizon = isCandle ? H_CANDLE : H_CHART;
    const a = isCandle ? Math.max(0, ev.e - 59) : Math.max(0, Math.min(ev.s - 25, ev.e - 59));
    const a2 = Math.max(a, ev.e - 160);
    const b = ev.e, b2 = Math.min(cs.length - 1, ev.e + horizon + 5);
    const out = PR.outcome(cs, ev.e, horizon, ev);
    const th = theory(ev);
    const nm = nameOptions(ev, r, opts.only);
    const unit = f.tf === '1d' ? 'day' : 'hour';
    const base = { highlight: [[ev.s, ev.e]], volume: true, volAvg: true };
    const qSpec = PR.spec(cs, a2, b, base);
    const res = { pat: null, move: null };

    el.innerHTML = '<div class="game pq"><p class="q">1. Which pattern did the rules find in the shaded area?</p>' +
      '<div class="svgwrap">' + MP.ui.svg(qSpec) + '</div><div id="pq1"></div><div id="pq2"></div><div id="pqr"></div></div>';
    PR.choices(MP.ui.$('#pq1', el), nm.options, nm.correct, function (k, ok) {
      res.pat = ok;
      PR.answer(opts.mode, { ok: ok, topic: ev.p, key: opts.mode + ':' + f.sym + ':' + f.tf + ':' + ev.e + ':name',
        card: { q: 'Which pattern did the rules find in the shaded area?', options: nm.options, correct: nm.correct, chosen: k, spec: qSpec,
          explain: 'It was a <b>' + MP.ui.esc(PR.evName(ev)) + '</b>. ' + MP.ui.esc(ev.n.split('. ')[0]) + '.' } });
      MP.ui.$('#pq1', el).insertAdjacentHTML('beforeend', '<p class="' + (ok ? 'good' : 'bad') + '">' + (ok ? 'Correct: ' : 'It is a ') + '<b>' + MP.ui.esc(PR.evName(ev)) +
        '</b>, ' + th.text + '. <a href="#' + ev.p + '" target="_blank">Rules</a></p>');
      const q2 = MP.ui.$('#pq2', el);
      q2.innerHTML = '<p class="q">2. Your call: where is the close ' + horizon + ' ' + unit + 's from now?</p><p class="small muted">Up or down means more than one average ' + unit +
        '\'s range (ATR 14, about ' + out.atrPct.toFixed(1) + '% here) away from the last close. Anything closer is sideways.</p><div></div>';
      PR.choices(q2.lastChild, MOVE_OPTS, MOVE_IDX[out.dir], function (k2, ok2) {
        res.move = ok2;
        PR.answer(opts.mode, { ok: ok2, topic: 'next-move', key: opts.mode + ':' + f.sym + ':' + f.tf + ':' + ev.e + ':move' });
        reveal(k2);
      });
    });

    function reveal(k2) {
      const ann = { highlight: [[ev.s, ev.e]], volume: true, lines: ev.lines, hlines: (ev.hlines || []).slice(), zones: ev.zones, labels: (ev.labels || []).slice() };
      if (ev.sl != null) ann.hlines.push({ price: ev.sl, text: 'Stop', color: '#e11d48', from: ev.s, to: b2 });
      ann.hlines.push({ price: cs[ev.e].c, text: '', color: '#64748b', from: ev.e, to: Math.min(b2, ev.e + horizon) });
      ann.labels.push({ i: ev.e + horizon <= b2 ? ev.e + horizon : b2, text: out.pct >= 0 ? '+' + out.pct.toFixed(1) + '%' : out.pct.toFixed(1) + '%', pos: out.pct >= 0 ? 'above' : 'below', color: out.pct >= 0 ? '#16a34a' : '#e11d48' });
      ann.labels.push({ i: ev.e, text: 'Cut', pos: ev.d < 0 ? 'below' : 'above', color: '#64748b' });
      const full = PR.spec(cs, a2, b2, ann);
      full.dim = [ev.e + 1 - a2, b2 - a2];
      const real = out.dir === 'up' ? 'went <b>up</b>' : out.dir === 'down' ? 'went <b>down</b>' : 'stayed <b>sideways</b>';
      const agree = th.idx === MOVE_IDX[out.dir];
      let h = '<div class="reveal"><div class="svgwrap">' + MP.ui.svg(full) + '</div>' +
        '<div class="two-ans"><div class="ta"><span>Theory said</span><b>' + MOVE_OPTS[th.idx] + '</b></div><div class="ta"><span>You said</span><b class="' + (res.move ? 'good' : 'bad') + '">' + MOVE_OPTS[k2] + '</b></div>' +
        '<div class="ta"><span>Really</span><b>' + MOVE_OPTS[MOVE_IDX[out.dir]] + '</b></div></div>' +
        '<p>Over the next ' + horizon + ' ' + unit + 's the price ' + real + ' (' + (out.pct >= 0 ? '+' : '') + out.pct.toFixed(1) + '%). ' +
        (ev.sl != null ? (out.stopAt != null ? 'The pattern\'s stop loss was <b>hit</b> after ' + MP.ui.plural(out.stopAt - ev.e, unit) + '. ' : 'The pattern\'s stop loss <b>held</b>. ') : '') +
        (ev.d === 0 ? 'Indecision patterns only warn; the candles after them decide.' : agree ? 'This time the pattern worked as the rules expect.' :
          out.dir === 'side' && out.stopAt == null ? 'The expected move did not come within ' + horizon + ' ' + unit + 's, but the stop held: a slow trade, not a failed one.' :
          '<b>This time the pattern did not work.</b> Patterns are odds, not promises: that is why every trade needs a stop loss.') + '</p>' +
        '<details open><summary>What the rules saw</summary><p class="small">' + MP.ui.esc(ev.n) + '</p></details>' +
        PR.reveal(f, a2, b2) + '<button class="btn" data-act="pnext">' + (opts.nextLabel || 'Next chart') + '</button></div>';
      MP.ui.$('#pqr', el).innerHTML = h;
      if (opts.onResult) opts.onResult(res);
      MP.ui.$('[data-act=pnext]', el).onclick = function () { opts.onDone(res); };
      MP.ui.refresh();
      MP.ui.$('#pqr', el).scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /* ---------------- What happens next ---------------- */
  const prefs = function () { return MP.store.get('practicePrefs', {}) || {}; };
  const setPref = function (k, v) { MP.store.update('practicePrefs', {}, function (d) { d = d || {}; d[k] = v; return d; }); };

  function seg(name, cur, opts) {
    return '<div class="seg" data-seg="' + name + '">' + opts.map(function (o) { return '<button data-v="' + o[0] + '" class="' + (o[0] === cur ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }

  PR.register({
    id: 'whatnext', section: 'read', icon: '🔮', name: 'What happens next?',
    desc: 'A real chart stops right after a pattern. Name it, call the move, see what really happened.',
    intro: 'Easy: textbook patterns that worked. Medium: imperfect real-world versions. Hard: patterns that failed, so you learn why the theory and the market can disagree.',
    render: function (el) {
      const p = prefs();
      const st = { level: p.wnLevel || 'easy', group: p.wnGroup || 'both', tf: p.wnTf || '1d', n: 0, pat: 0, move: 0 };
      el.innerHTML = '<div class="pbar">' + seg('level', st.level, [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]) +
        seg('group', st.group, [['both', 'All patterns'], ['candles', 'Candles'], ['charts', 'Chart patterns']]) +
        seg('tf', st.tf, [['1d', 'Daily'], ['1h', 'Hourly']]) + '<span class="pscore"></span></div><div id="wn"></div>';
      MP.ui.$$('.seg', el).forEach(function (s) {
        s.onclick = function (e) {
          const b = e.target.closest('button'); if (!b) return;
          st[s.dataset.seg] = b.dataset.v; setPref('wn' + s.dataset.seg.charAt(0).toUpperCase() + s.dataset.seg.slice(1), b.dataset.v);
          if (st.tf === '1h' && st.group !== 'candles') { st.group = 'candles'; }
          MP.ui.$$('.seg button', el).forEach(function (x) { x.classList.toggle('on', st[x.parentNode.dataset.seg] === x.dataset.v); });
          next();
        };
      });
      const box = MP.ui.$('#wn', el);
      function score() { MP.ui.$('.pscore', el).textContent = st.n ? 'Pattern ' + st.pat + '/' + st.n + ' · Move ' + st.move + '/' + st.n : ''; }
      function next() {
        if (st.tf === '1h' && st.group !== 'candles') st.group = 'candles';
        PR.loading(box);
        PR.pickEvent({ tf: st.tf, filter: levelFilter(st.level, st.group), indexFilter: indexFilter(st.level, st.group), after: st.group === 'candles' ? H_CANDLE : H_CHART })
          .then(function (got) {
            if (!PR.here(box)) return;
            playOne(box, got, { mode: 'whatnext', onDone: function (res) { st.n++; st.pat += res.pat ? 1 : 0; st.move += res.move ? 1 : 0; score(); next(); } });
          })
          .catch(function (e) { PR.fail(box, e); });
      }
      score(); next();
    }
  });

  /* ---------------- Daily challenge ---------------- */
  function todayDone() { return ((MP.store.get('daily', {}) || {}).days || {})[MP.progress.today()]; }
  function dailyStreak() {
    const days = (MP.store.get('daily', {}) || {}).days || {};
    let n = 0, d = MP.progress.today();
    if (!days[d]) d = MP.progress.addDays(d, -1);
    while (days[d]) { n++; d = MP.progress.addDays(d, -1); }
    return n;
  }
  PR.register({
    id: 'daily', section: 'read', icon: '📅', name: 'Daily challenge',
    desc: 'One real chart a day, the same chart for everyone. Name the pattern and call the move.',
    statLine: function () { const t = todayDone(); return (t ? 'Done today: ' + t.score + '/2' : 'Today\'s chart is waiting') + ' · ' + dailyStreak() + ' day streak'; },
    banner: function () {
      const t = todayDone();
      return '<a class="dailyb' + (t ? ' done' : '') + '" href="#daily"><b>📅 Daily challenge</b><span>' + (t ? 'Done today (' + t.score + '/2). Come back tomorrow for a new chart.' : 'Today\'s chart is ready. Two questions, about a minute.') +
        '</span><em>' + dailyStreak() + ' day streak</em></a>';
    },
    intro: 'Everyone gets the same chart today, picked from real daily NSE charts. One try counts; you can look again after.',
    render: function (el) {
      const day = MP.progress.today();
      const done = todayDone();
      const r = PR.seeded('daily:' + day);
      PR.loading(el, 'Loading today\'s chart…');
      PR.pickEvent({ tf: '1d', rng: r, filter: levelFilter('any', 'both'), indexFilter: indexFilter('any', 'both'), after: H_CHART })
        .then(function (got) {
          if (!PR.here(el)) return;
          if (done) el.insertAdjacentHTML('beforebegin', '<p class="good">You already did today\'s challenge (' + done.score + '/2). Replaying does not change your score.</p>');
          playOne(el, got, { mode: done ? 'daily-replay' : 'daily', rng: PR.seeded('daily-opts:' + day), nextLabel: 'Back to Practice', onDone: function () { location.hash = '#practice'; },
            onResult: done ? null : function (res) {
              MP.store.update('daily', {}, function (d) { d = d || {}; d.days = d.days || {}; d.days[day] = { score: (res.pat ? 1 : 0) + (res.move ? 1 : 0), sym: got.file.sym, e: got.ev.e }; return d; });
              MP.progress.addXp(10);
              MP.ui.celebrate('Daily challenge done: +10 XP · ' + dailyStreak() + ' day streak', !(res.pat && res.move));
            } });
        })
        .catch(function (e) { PR.fail(el, e); });
    }
  });

  PR.playOne = playOne;
  PR.nameOptions = nameOptions;
  PR.levelFilter = levelFilter;
  PR.H_CANDLE = H_CANDLE; PR.H_CHART = H_CHART;
})();
