/* "My patterns test": the What-happens-next game on real charts, but only with
   the patterns the user ticks. The picker has select all / none, whole
   categories, smart groups (bullish, reversal, Varsity core...), "up to here"
   in course order, and "lessons I have finished / started" from progress.
   The choice is saved in the 'practicePrefs' doc (myPicks, myLevel, myTf). */
(function () {
  const PR = MP.practice;
  const esc = function (s) { return MP.ui.esc(s); };

  /* Tags per pattern: dir = bull | bear | both | neutral; n = candles; extra = beyond Varsity; kind for chart patterns. */
  const TAGS = {
    'marubozu': { dir: 'both' }, 'spinning-top': { dir: 'neutral' }, 'doji': { dir: 'neutral' },
    'hammer': { dir: 'bull' }, 'hanging-man': { dir: 'bear' }, 'inverted-hammer': { dir: 'bull' }, 'shooting-star': { dir: 'bear' },
    'engulfing': { dir: 'both', n: 2 }, 'piercing': { dir: 'bull', n: 2 }, 'dark-cloud': { dir: 'bear', n: 2 }, 'harami': { dir: 'both', n: 2 },
    'morning-star': { dir: 'bull', n: 3 }, 'evening-star': { dir: 'bear', n: 3 }, 'inside-bar': { dir: 'both', n: 2 },
    'tweezer': { dir: 'both', n: 2, extra: 1 }, 'three-soldiers': { dir: 'both', n: 3, extra: 1 }, 'three-inside': { dir: 'both', n: 3, extra: 1 },
    'three-outside': { dir: 'both', n: 3, extra: 1 }, 'kicker': { dir: 'both', n: 2, extra: 1 }, 'three-methods': { dir: 'both', n: 5, extra: 1 },
    'flag-pole': { kind: 'cont', dir: 'both' }, 'head-shoulders': { kind: 'rev', dir: 'bear' }, 'inverse-head-shoulders': { kind: 'rev', dir: 'bull' },
    'double-top': { kind: 'rev', dir: 'bear' }, 'double-bottom': { kind: 'rev', dir: 'bull' }, 'triangles': { kind: 'cont', dir: 'both' },
    'wedges': { kind: 'rev', dir: 'both' }, 'cup-handle': { kind: 'cont', dir: 'bull', extra: 1 }, 'triple-top': { kind: 'rev', dir: 'bear', extra: 1 },
    'triple-bottom': { kind: 'rev', dir: 'bull', extra: 1 }, 'rectangle': { kind: 'break', dir: 'both', extra: 1 }
  };
  const tg = function (id) { return TAGS[id] || {}; };
  const isBull = function (id) { const d = tg(id).dir; return d === 'bull' || d === 'both'; };
  const isBear = function (id) { const d = tg(id).dir; return d === 'bear' || d === 'both'; };

  /* Categories in course order (the order of the lessons). */
  function cats() {
    const inCourse = function (g, list) {
      return MP.topics.filter(function (t) { return t.group === g && list.indexOf(t.id) >= 0 && t.id !== 'support-resistance'; }).map(function (t) { return t.id; });
    };
    const single = inCourse('single', PR.CANDLE_IDS), multi = inCourse('multi', PR.CANDLE_IDS), chart = inCourse('chart', PR.CHART_IDS);
    const f = function (ids, fn) { return ids.filter(fn); };
    return [
      { id: 'single', name: 'Single-candle patterns', ids: single, chips: [
        ['Bullish', f(single, isBull)], ['Bearish', f(single, isBear)],
        ['Reversal candles', f(single, function (id) { return tg(id).dir === 'bull' || tg(id).dir === 'bear'; })],
        ['Indecision', f(single, function (id) { return tg(id).dir === 'neutral'; })]] },
      { id: 'multi', name: 'Multi-candle patterns', ids: multi, chips: [
        ['Varsity core', f(multi, function (id) { return !tg(id).extra; })], ['Extra patterns', f(multi, function (id) { return tg(id).extra; })],
        ['2 candles', f(multi, function (id) { return tg(id).n === 2; })], ['3+ candles', f(multi, function (id) { return tg(id).n >= 3; })],
        ['Bullish', f(multi, isBull)], ['Bearish', f(multi, isBear)]] },
      { id: 'chart', name: 'Chart patterns', ids: chart, chips: [
        ['Varsity core', f(chart, function (id) { return !tg(id).extra; })], ['Extra patterns', f(chart, function (id) { return tg(id).extra; })],
        ['Reversal', f(chart, function (id) { return tg(id).kind === 'rev'; })], ['Continuation', f(chart, function (id) { return tg(id).kind === 'cont'; })],
        ['Breakout', f(chart, function (id) { return tg(id).kind === 'break'; })]] }
    ].map(function (c) { c.chips = c.chips.filter(function (x) { return x[1].length; }); return c; });
  }
  function allIds() { return cats().reduce(function (a, c) { return a.concat(c.ids); }, []); }

  /* Lesson progress: finished = every step ticked; started = any step ticked or any revision. */
  function lesson(id) {
    const t = MP.ui.byId[id], p = MP.progress.topic(id), n = Object.keys(p.steps).length;
    if (t && MP.ui.stepsOf && n >= MP.ui.stepsOf(t).length) return 'done';
    return n || p.revs.length ? 'started' : '';
  }

  /* Real charts available for a pattern at this timeframe and level (from the data index, no file loads). */
  function levelKind(level) {
    return function (k) { return level === 'easy' ? k === 't' : level === 'medium' ? k !== 'f' : level === 'hard' ? k === 'f' : true; };
  }
  function available(id, tf, level) {
    const lk = levelKind(level);
    return MP.market.symbols(tf).reduce(function (n, s) { return n + MP.market.count(s, tf, function (p, k) { return p === id && lk(k); }); }, 0);
  }

  const prefs = function () { return MP.store.get('practicePrefs', {}) || {}; };
  const setPrefs = function (o) { MP.store.update('practicePrefs', {}, function (d) { d = d || {}; Object.assign(d, o); return d; }); };

  function defaultPicks() {
    const ids = allIds(), mine = ids.filter(function (id) { return lesson(id); });
    return mine.length ? mine : ids;
  }

  function seg(name, cur, opts) {
    return '<div class="seg" data-seg="' + name + '">' + opts.map(function (o) { return '<button data-v="' + o[0] + '" class="' + (o[0] === cur ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }

  /* ---------------- the picker ---------------- */
  /* Draws the checklist into el. st.picks is an array of ids (course order); onApply() starts the test, onChange() runs after every change. */
  function picker(el, st, onApply, onChange) {
    const C = cats(), ALL = allIds();
    const has = function (id) { return st.picks.indexOf(id) >= 0; };
    const setAll = function (ids, on) {
      ids.forEach(function (id) { const i = st.picks.indexOf(id); if (on && i < 0) st.picks.push(id); if (!on && i >= 0) st.picks.splice(i, 1); });
      st.picks = ALL.filter(has); /* keep course order */
      setPrefs({ myPicks: st.picks.slice() });
      draw();
      if (onChange) onChange();
    };
    const done = ALL.filter(function (id) { return lesson(id) === 'done'; });
    const started = ALL.filter(function (id) { return lesson(id); });

    function draw() {
      const open = {};
      MP.ui.$$('details.pkcat', el).forEach(function (d) { open[d.dataset.cat] = d.open; });
      let h = '<div class="pkquick"><span class="small muted">Quick pick:</span>' +
        '<button class="chip" data-q="all">All (' + ALL.length + ')</button><button class="chip" data-q="none">None</button>' +
        '<button class="chip" data-q="done"' + (done.length ? '' : ' disabled') + ' title="Lessons where you ticked every step">✓ Lessons I finished (' + done.length + ')</button>' +
        '<button class="chip" data-q="started"' + (started.length ? '' : ' disabled') + ' title="Lessons you opened and ticked at least one step, or revised">Lessons I started (' + started.length + ')</button></div>' +
        '<p class="small muted pkhint">Tip: tap <b>↑ up to here</b> on a pattern to pick it and every pattern before it in the course, the quickest way to say "I have done the first 7".</p>';
      C.forEach(function (c) {
        const n = c.ids.filter(has).length;
        const isOpen = open[c.id] != null ? open[c.id] : (n > 0 || !st.picks.length); /* start with untouched categories folded, so the list stays short on phones */
        h += '<details class="pkcat" data-cat="' + c.id + '"' + (isOpen ? ' open' : '') + '><summary><label class="pkall" onclick="event.stopPropagation()"><input type="checkbox" data-cat="' + c.id + '"' +
          (n === c.ids.length ? ' checked' : '') + '> <b>' + esc(c.name) + '</b></label><span class="pkn">' + n + ' / ' + c.ids.length + '</span></summary>' +
          '<div class="pkchips">' + c.chips.map(function (x, k) {
            const on = x[1].every(has);
            return '<button class="chip' + (on ? ' on' : '') + '" data-cat="' + c.id + '" data-chip="' + k + '" title="' + esc(x[1].map(MP.ui.topicName).join(', ')) + '">' + (on ? '✓ ' : '+ ') + esc(x[0]) + ' (' + x[1].length + ')</button>';
          }).join('') + '</div><div class="pkrows">' + c.ids.map(function (id) {
            const ls = lesson(id), av = available(id, st.tf, st.level);
            return '<div class="pkrow' + (av ? '' : ' none') + '"><label><input type="checkbox" data-id="' + id + '"' + (has(id) ? ' checked' : '') + '> <span class="pkname">' + esc(MP.ui.topicName(id)) + '</span>' +
              (ls === 'done' ? '<span class="pkst done">✓ finished</span>' : ls ? '<span class="pkst">started</span>' : '') + '</label>' +
              '<span class="pkav" title="Real charts with this pattern at the timeframe and level above">' + (av ? av + ' charts' : 'none here') + '</span>' +
              '<button class="pkup" data-up="' + id + '" title="Pick this and every pattern before it in the course">↑ up to here</button></div>';
          }).join('') + '</div></details>';
      });
      const usable = st.picks.filter(function (id) { return available(id, st.tf, st.level); });
      h += '<p class="small muted">Indicator lessons are not in this test: the real charts are tagged by candle and chart patterns only.</p>' +
        '<div class="pkfoot"><span>' + (st.picks.length ? '<b>' + st.picks.length + '</b> picked' + (usable.length < st.picks.length ? ' · ' + usable.length + ' have charts at this timeframe and level' : '') : 'Pick at least one pattern') + '</span>' +
        '<button class="btn" data-act="apply"' + (usable.length ? '' : ' disabled') + '>Start test with ' + MP.ui.plural(usable.length, 'pattern') + '</button></div>';
      el.innerHTML = h;

      MP.ui.$$('[data-q]', el).forEach(function (b) {
        b.onclick = function () {
          const q = b.dataset.q;
          if (q === 'all') setAll(ALL, true);
          else { st.picks = []; setAll(q === 'done' ? done : q === 'started' ? started : [], true); }
        };
      });
      MP.ui.$$('input[data-cat]', el).forEach(function (x) {
        const c = C.find(function (c) { return c.id === x.dataset.cat; }), n = c.ids.filter(has).length;
        x.indeterminate = n > 0 && n < c.ids.length;
        x.onchange = function () { setAll(c.ids, x.checked); };
      });
      MP.ui.$$('[data-chip]', el).forEach(function (b) {
        b.onclick = function () { const ids = C.find(function (c) { return c.id === b.dataset.cat; }).chips[+b.dataset.chip][1]; setAll(ids, !ids.every(has)); };
      });
      MP.ui.$$('input[data-id]', el).forEach(function (x) { x.onchange = function () { setAll([x.dataset.id], x.checked); }; });
      MP.ui.$$('[data-up]', el).forEach(function (b) { b.onclick = function () { st.picks = []; setAll(ALL.slice(0, ALL.indexOf(b.dataset.up) + 1), true); }; });
      MP.ui.$('[data-act=apply]', el).onclick = onApply;
    }
    st.redrawPicker = draw;
    draw();
  }

  /* ---------------- the test ---------------- */
  PR.register({
    id: 'mytest', section: 'read', icon: '🎯', name: 'My patterns test',
    desc: 'Same as What happens next, but you choose which patterns can come up: tick only the ones you have studied.',
    statLine: function (s) {
      const n = (prefs().myPicks || []).length;
      return (s.total ? Math.round(s.right / s.total * 100) + '% right · ' + s.total + ' answered' : 'Not tried yet') + (n ? ' · ' + n + ' patterns picked' : '');
    },
    intro: 'Tick the patterns you have learned. Every chart is a real NSE chart cut right after one of them: name the pattern, call the next move, then see what really happened. Wrong answers are picked from your list too, so you are not tested on names you have not met yet.',
    render: function (el) {
      const p = prefs();
      const first = !p.myPicks;
      const st = { picks: (p.myPicks || defaultPicks()).filter(function (id) { return allIds().indexOf(id) >= 0; }), level: p.myLevel || 'any', tf: p.myTf || '1d',
        n: 0, pat: 0, move: 0, last: null, dead: {} };
      if (first) setPrefs({ myPicks: st.picks.slice() });
      el.innerHTML = '<div class="pbar">' + seg('level', st.level, [['any', 'Mixed'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]) +
        seg('tf', st.tf, [['1d', 'Daily'], ['1h', 'Hourly']]) + '<span class="pscore"></span></div>' +
        '<details class="mpick"' + (first ? ' open' : '') + '><summary><b>🎯 Patterns in this test</b> <span class="mpsum"></span> <span class="mpedit">Change</span></summary><div class="mpbody"></div></details><div id="mt"></div>';
      const box = MP.ui.$('#mt', el), det = MP.ui.$('.mpick', el);
      function usable() { return st.picks.filter(function (id) { return !st.dead[id] && available(id, st.tf, st.level); }); }
      function summary() {
        const u = usable();
        const names = st.picks.slice(0, 4).map(MP.ui.topicName).join(', ') + (st.picks.length > 4 ? ' +' + (st.picks.length - 4) + ' more' : '');
        MP.ui.$('.mpsum', el).textContent = st.picks.length ? '(' + u.length + (u.length < st.picks.length ? ' of ' + st.picks.length : '') + '): ' + names : '(none picked)';
      }
      function score() { MP.ui.$('.pscore', el).textContent = st.n ? 'Pattern ' + st.pat + '/' + st.n + ' · Move ' + st.move + '/' + st.n : ''; }
      picker(MP.ui.$('.mpbody', el), st, function () { det.open = false; st.dead = {}; summary(); next(); det.scrollIntoView({ block: 'nearest' }); }, summary);
      det.addEventListener('toggle', function () { if (!det.open) summary(); });
      MP.ui.$$('.seg', el).forEach(function (s) {
        s.onclick = function (e) {
          const b = e.target.closest('button'); if (!b) return;
          st[s.dataset.seg] = b.dataset.v; st.dead = {};
          setPrefs(s.dataset.seg === 'level' ? { myLevel: b.dataset.v } : { myTf: b.dataset.v });
          MP.ui.$$('.seg button', el).forEach(function (x) { x.classList.toggle('on', st[x.parentNode.dataset.seg] === x.dataset.v); });
          st.redrawPicker(); summary(); next();
        };
      });

      function next() {
        summary();
        let u = usable();
        if (!u.length) {
          box.innerHTML = '<div class="empty">' + (st.picks.length ? 'None of your picked patterns has a real chart at this timeframe and level. Try Daily, the Mixed level, or pick more patterns.' :
            'Pick at least one pattern above to start.') + '</div>';
          det.open = true;
          return;
        }
        /* Every picked pattern equally likely (not weighted by how common it is), and not the same one twice in a row. */
        if (u.length > 1 && st.last) u = u.filter(function (id) { return id !== st.last; });
        const id = u[PR.rand(u.length)];
        const isCandle = PR.CANDLE_IDS.indexOf(id) >= 0;
        const lf = PR.levelFilter(st.level, 'both'), lk = levelKind(st.level);
        PR.loading(box);
        PR.pickEvent({ tf: st.tf, filter: function (ev) { return ev.p === id && lf(ev); }, indexFilter: function (p, k) { return p === id && lk(k); },
          after: isCandle ? PR.H_CANDLE : PR.H_CHART })
          .then(function (got) {
            if (!PR.here(box)) return;
            st.last = id;
            PR.playOne(box, got, { mode: 'mytest', only: st.picks, onDone: function (res) { st.n++; st.pat += res.pat ? 1 : 0; st.move += res.move ? 1 : 0; score(); next(); } });
          })
          .catch(function (e) {
            /* No chart passes the stricter rules for this one (e.g. Easy needs a textbook candle): skip it this session. */
            console.warn('mytest: skipping ' + id, e);
            st.dead[id] = true; if (PR.here(box)) next();
          });
      }
      score();
      if (first) { summary(); box.innerHTML = '<div class="empty">' + (st.picks.length === allIds().length ? 'Everything is ticked for now.' : 'We ticked the lessons you have started.') + ' Change the list above, then press <b>Start test</b>.</div>'; }
      else next();
    }
  });
})();
