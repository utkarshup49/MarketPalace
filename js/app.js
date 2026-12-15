/* MarketPractice learning section.
   Routes: # (dashboard), #<topic-id>, #practice.
   Every topic is open at all times; nothing is locked. */
(function () {
  const GROUPS = [
    { id: 'basics', name: 'Start here' },
    { id: 'single', name: 'Single-candle patterns' },
    { id: 'multi', name: 'Multi-candle patterns' },
    { id: 'chart', name: 'Chart patterns and levels' },
    { id: 'indicators', name: 'Indicators' },
    { id: 'levels', name: 'Volume, levels and trend tools' },
    { id: 'risk', name: 'Risk and money management' }
  ];
  const P = MP.progress;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  const esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  const shuffle = function (a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
  const byId = {};
  MP.topics.forEach(function (t) { byId[t.id] = t; });
  const ui = { step: {}, quiz: {}, drill: {} };

  /* ---------- helpers ---------- */
  function list(items, ordered) {
    if (!items || !items.length) return '';
    const tag = ordered ? 'ol' : 'ul';
    return '<' + tag + ' class="ticks">' + items.map(function (i) { return '<li>' + i + '</li>'; }).join('') + '</' + tag + '>';
  }
  /* Same chart with the answers (labels, levels, text) removed. */
  function bare(spec, keepLines) {
    const s = { candles: spec.candles, highlight: spec.highlight, height: spec.height, panes: spec.panes, overlays: spec.overlays, fill: spec.fill };
    if (keepLines && spec.lines) s.lines = spec.lines.map(function (l) { return { a: l.a, b: l.b, extend: l.extend, color: '#94a3b8' }; });
    if (s.panes) s.panes = s.panes.map(function (p) { const q = {}; for (const k in p) if (k !== 'marks') q[k] = p[k]; return q; });
    if (s.overlays) s.overlays = s.overlays.map(function (o) { return { values: o.values, color: o.color, dash: o.dash, text: o.text }; });
    return s;
  }
  function svg(spec) {
    try { return MP.chart(spec); } catch (e) { console.error(e); return '<p class="err">Diagram error</p>'; }
  }
  function nice(day) {
    const p = day.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function revLine(id) {
    const s = P.status(id);
    if (!s.count) return 'Not revised yet';
    return 'Revised ' + s.count + '× · ' + (s.due ? '<b class="due-txt">due</b>' : plural(s.dueIn, 'day') + ' to go');
  }
  /* The revision panel on a topic page. */
  function revPanel(t) {
    const s = P.status(t.id);
    const gaps = P.INTERVALS;
    let h = '<div class="rev' + (s.due ? ' due' : '') + '">';
    h += '<div class="rev-main">';
    if (!s.count) {
      h += '<div class="rev-big">Not revised yet</div><div class="small">Tick once when you finish learning this. Then come back after 1 day, 3 days, 7 days, and then at least every ' + P.MAX_GAP + ' days.</div>';
    } else {
      const since = s.since === 0 ? 'Revised today' : plural(s.since, 'day') + ' since you last revised this';
      const togo = s.due ? (s.overdue > 0 ? 'Due ' + plural(s.overdue, 'day') + ' ago' : 'Due today') : plural(s.dueIn, 'more day') + ' to go';
      h += '<div class="rev-big">' + since + ' · <span class="' + (s.due ? 'due-txt' : '') + '">' + togo + '</span></div>' +
        '<div class="rev-facts"><span><b>' + s.count + '×</b> revised</span><span>Last tick <b>' + nice(s.last) + '</b></span><span>Next <b>' + nice(s.next) + '</b></span></div>';
    }
    const idx = s.count ? Math.min(s.count - 1, gaps.length - 1) : -1;
    h += '<div class="sched" title="Revision gaps">' + gaps.map(function (g, i) {
      return '<span class="' + (i === idx ? 'on' : i < idx ? 'past' : '') + '">' + g + 'd</span>';
    }).join('<i></i>') + '<em>then every ' + P.MAX_GAP + 'd</em></div>';
    if (s.revs.length) h += '<div class="history">' + s.revs.slice(-12).map(function (r) { return '<span title="' + r + '">' + nice(r) + '</span>'; }).join('') + '</div>';
    h += '</div>';
    h += s.today ? '<button class="btn ghost" data-act="unrevise">✓ Ticked today (undo)</button>' : '<button class="btn big" data-act="revise">✓ I revised this today</button>';
    return h + '</div>';
  }
  function starRow(n) {
    let h = '<span class="stars" title="' + n + ' of 3 mastery stars">';
    for (let i = 0; i < 3; i++) h += '<svg viewBox="0 0 20 20" class="' + (i < n ? 'on' : '') + '"><path d="M10 1.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L10 15l-5.2 2.7 1-5.9L1.5 7.7l5.9-.8z"/></svg>';
    return h + '</span>';
  }
  function starsOf(t) {
    const st = stepsOf(t);
    return P.stars(t.id, st.length, !!(t.variants && t.variants.length), !!MP.QUIZ[t.id]);
  }

  /* ---------- steps of a topic ---------- */
  function stepsOf(t) {
    const st = [{ id: 'see', label: 'See it' }];
    if (t.sections) t.sections.forEach(function (s, i) { st.push({ id: 'sec' + i, label: s.h.replace(/\s*\(.*\)$/, ''), section: s }); });
    if (t.context) st.push({ id: 'before', label: 'What comes before' });
    if (t.rules) st.push({ id: 'shape', label: t.rulesLabel || (t.group === 'indicators' ? 'Rules' : 'Shape rules') });
    if (t.confirm || t.entry) st.push({ id: 'trade', label: 'Trade it' });
    if (t.fails) st.push({ id: 'fails', label: 'When it fails' });
    if (t.variants && t.variants.length) st.push({ id: 'drill', label: 'Spot the variations' });
    if (MP.QUIZ[t.id]) st.push({ id: 'quiz', label: 'Checkpoint quiz' });
    if (t.examples) st.push({ id: 'examples', label: 'Real examples' });
    return st;
  }
  function card(title, items, cls) {
    if (!items || !items.length) return '';
    return '<section class="rule ' + cls + '"><h3>' + title + '</h3>' + list(items) + '</section>';
  }
  function stepBody(t, s) {
    let h = '';
    if (s.id === 'see') {
      h += '<p class="lead">' + t.summary + '</p>';
      if (t.why) h += '<p class="why"><b>What it means:</b> ' + t.why + '</p>';
      (t.diagrams || []).forEach(function (d, i) {
        h += '<figure class="fig"><figcaption><b>' + esc(d.title) + '</b>' +
          '<button class="chip" data-act="testme" data-i="' + i + '">Hide the labels and test me</button></figcaption>' +
          '<div class="svgwrap zoomable">' + svg(d.spec()) + '</div><p class="cap testcap" hidden>Labels hidden. Find the pattern, where the stop loss goes and what confirms it, then show the labels to check.</p></figure>';
      });
    } else if (s.section) {
      h += list(s.section.list, s.section.ordered);
    } else if (s.id === 'before') {
      h += card('Before you even look at the shape, check:', t.context, 'c1');
    } else if (s.id === 'shape') {
      h += card('The rules', t.rules, 'c2');
      if (t.notes && t.notes.length) h += '<section class="note"><h3>Where sources differ</h3>' + list(t.notes) + '</section>';
    } else if (s.id === 'trade') {
      h += '<div class="rules">' + card('Confirmation', t.confirm, 'c3') + card('Entry', t.entry, 'c4') + card('Stop loss', t.stop, 'c5') + card('Target', t.target, 'c6') + '</div>';
    } else if (s.id === 'fails') {
      h += card('When it fails, or when not to trade it', t.fails, 'c7');
    } else if (s.id === 'drill') {
      h += '<p class="muted">Real charts rarely look like the textbook. For each chart, decide: does it still count, does it count but make a weak (or no) trade, or is it a look-alike that does not count?</p><div id="drill"></div>';
    } else if (s.id === 'quiz') {
      h += '<div id="quiz"></div>';
    } else if (s.id === 'examples') {
      h += examplesBlock(t);
    }
    return h;
  }
  function examplesBlock(t) {
    const ex = (window.MP_EXAMPLES || {})[t.examples] || [];
    if (!ex.length) {
      return '<div class="empty"><b>No real examples yet.</b> This slot fills from real NSE price data with <code>scripts/find_examples.py</code>, ' +
        'using the same rules taught here. Each example will show the stock, date and timeframe and link to TradingView, ' +
        'marked unchecked until someone confirms it on a real chart.</div>';
    }
    let html = '<p class="muted">' + ex.length + ' example' + (ex.length > 1 ? 's' : '') + '. Each shows the stock, timeframe and dates: open it on TradingView and go to that date to compare. Shaded = the pattern; dashed lines = confirmation level and measured target.</p><div class="ex-grid' + (ex[0].lines || ex[0].zones || ex[0].hlines || ex[0].overlays || ex[0].panes ? ' wide' : '') + '">';
    ex.forEach(function (e, ei) {
      if (ei === 3) html += '</div><details class="more"><summary>Show ' + (ex.length - 3) + ' more examples</summary><div class="ex-grid' + (ex[0].lines || ex[0].zones || ex[0].hlines || ex[0].overlays || ex[0].panes ? ' wide' : '') + '">';
      const cs = e.candles.map(function (r) { return MP.C(r[1], r[2], r[3], r[4], r[5]); });
      const tv = 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(e.tv || (e.exchange + ':' + e.symbol));
      const nul = function (v) { return v == null ? undefined : v; };
      const spec = { candles: cs, highlight: [[e.patternStart, e.patternEnd]], height: (e.lines || e.zones || e.hlines) ? 220 : 200,
        lines: (e.lines || []).map(function (l) { return { a: l.a, b: l.b, text: l.text, color: l.color }; }),
        hlines: (e.hlines || []).map(function (h) { return { price: h.price, text: h.text, color: h.color, from: nul(h.from), to: nul(h.to), dash: h.dash }; }),
        zones: (e.zones || []).map(function (z) { return { lo: z.lo, hi: z.hi, text: z.text, color: z.color, from: nul(z.from), to: nul(z.to) }; }),
        labels: e.labels || [] };
      if (e.volume) spec.panes = [{ kind: 'volume', title: 'Volume' }];
      if (e.panes) spec.panes = e.panes;
      if (e.overlays) spec.overlays = e.overlays;
      if (e.highlight) spec.highlight = e.highlight;
      html += '<figure class="fig ex"><figcaption><b>' + esc(e.symbol) + '</b> · ' + esc(e.exchange) + ' · ' + esc(e.timeframe) + ' · ' + (e.startDate ? esc(e.startDate) + ' to ' : '') + esc(e.date) +
        '<span class="badge ' + (e.verified ? 'ok' : 'warn') + '">' + (e.verified ? 'Checked' : 'Auto-found, unchecked') + '</span>' +
        (e.kind && e.kind !== 'textbook' ? '<span class="badge info">' + esc(e.kind) + '</span>' : '') + '</figcaption>' +
        '<div class="zoomable">' + svg(spec) + '</div>' +
        '<p class="cap">' + esc(e.note || '') + ' <a href="' + tv + '" target="_blank" rel="noopener">Open on TradingView</a></p></figure>';
    });
    return html + '</div>' + (ex.length > 3 ? '</details>' : '');
  }

  /* ---------- multiple-choice chart game (drills and practice) ---------- */
  function runGame(el, makeItems, opts) {
    opts = opts || {};
    /* opts.state: keep progress in an outside object so a page re-draw resumes the game. */
    const st = opts.state || { i: 0, score: 0 };
    if (!st.items) { st.items = makeItems(); st.i = 0; st.score = 0; st.chosen = null; st.saved = false; }
    function feedback(it, k) {
      const right = k === it.correct;
      $$('.ans', el).forEach(function (x) { x.disabled = true; if (+x.dataset.k === it.correct) x.classList.add('right'); if (+x.dataset.k === k && !right) x.classList.add('wrong'); });
      $('.fb', el).innerHTML = '<p class="' + (right ? 'good' : 'bad') + '">' + (right ? 'Correct. ' : 'Not quite. ') + it.explain + '</p>' +
        (it.full ? '<details><summary>Show the chart with labels</summary>' + svg(it.full) + '</details>' : '') +
        '<button class="btn" data-act="gnext">' + (st.i + 1 < st.items.length ? 'Next' : 'See score') + '</button>';
      $('[data-act=gnext]', el).onclick = function () { st.i++; st.chosen = null; draw(); refreshChrome(); };
    }
    function draw() {
      if (st.i >= st.items.length) {
        el.innerHTML = '<div class="result"><div class="big">' + st.score + ' / ' + st.items.length + '</div><p>' +
          (st.score === st.items.length ? 'Perfect score.' : 'Look back at the ones you missed; each explanation names the rule that decides it.') +
          '</p><button class="btn" data-act="again">Play again</button></div>';
        $('[data-act=again]', el).onclick = function () { st.i = 0; st.score = 0; st.chosen = null; st.saved = false; st.items = makeItems(); draw(); };
        if (!st.saved) { st.saved = true; if (opts.done) opts.done(st.score, st.items.length); }
        return;
      }
      const it = st.items[st.i];
      el.innerHTML = '<div class="game"><div class="game-top"><span>' + (st.i + 1) + ' of ' + st.items.length + '</span><span>Score ' + st.score + '</span></div>' +
        '<p class="q">' + it.q + '</p>' + (it.spec ? '<div class="svgwrap">' + svg(it.spec) + '</div>' : '') +
        '<div class="answers' + (!it.spec ? ' col' : it.options.length > 3 ? ' grid' : '') + '">' + it.options.map(function (o, k) { return '<button class="ans" data-k="' + k + '">' + esc(o) + '</button>'; }).join('') + '</div><div class="fb"></div></div>';
      if (st.chosen != null) { feedback(it, st.chosen); return; }
      $$('.ans', el).forEach(function (b) {
        b.onclick = function () {
          if (st.chosen != null) return;
          const right = +b.dataset.k === it.correct;
          st.chosen = +b.dataset.k;
          if (right) st.score++;
          feedback(it, st.chosen);
          if (right) P.addXp(3);
          if (opts.onAnswer) opts.onAnswer(it, right, +b.dataset.k);
          else if (it.topic) MP.track.answer({ topic: it.topic, ok: right, source: opts.source || 'practice', key: it.key,
            card: { q: it.q, options: it.options, correct: it.correct, explain: it.explain, chosen: +b.dataset.k, ref: it.ref, spec: it.ref ? undefined : it.spec, full: it.ref ? undefined : it.full } });
        };
      });
    }
    draw();
  }
  const KIND_OPTS = ['Still valid', 'Counts, but weak or no trade', 'Does not count'];
  const KIND_IDX = { valid: 0, weak: 1, invalid: 2 };
  function variantItems(t) {
    return t.variants.map(function (v, vi) {
      const spec = v.spec();
      return { topic: t.id, key: 'variant:' + t.id + ':' + vi, ref: { type: 'variant', topic: t.id, i: vi }, q: t.drillQ || 'Does this count as a <b>' + esc(t.name) + '</b>?', spec: t.drillSpec ? t.drillSpec(v) : bare(spec, true), full: spec, options: KIND_OPTS, correct: KIND_IDX[v.kind],
        explain: '<b>' + esc(v.title) + ':</b> ' + v.caption };
    });
  }
  /* Rebuild a built-in question from a saved reference (mistake journal). */
  function itemFromRef(ref) {
    const t = ref && byId[ref.topic];
    if (!t) return null;
    if (ref.type === 'quiz') {
      const q = (MP.QUIZ[t.id] || [])[ref.i];
      return q ? { q: q.q, options: q.a, correct: q.c, explain: q.why } : null;
    }
    if (ref.type === 'variant') {
      const v = (t.variants || [])[ref.i];
      if (!v) return null;
      const spec = v.spec();
      return { q: t.drillQ || 'Does this count as a <b>' + esc(t.name) + '</b>?', spec: t.drillSpec ? t.drillSpec(v) : bare(spec, true), full: spec, options: KIND_OPTS, correct: KIND_IDX[v.kind], explain: '<b>' + esc(v.title) + ':</b> ' + v.caption };
    }
    return null;
  }
  function quizItems(t) {
    return MP.QUIZ[t.id].map(function (q) { return q; });
  }

  /* ---------- quiz ---------- */
  /* Quiz state lives in ui.quiz (not inside the function) so a re-draw of the
     page (sync, a tick, coming back to the topic) resumes where you were and a
     finished score stays on screen until "Try again". */
  function runQuiz(el, t) {
    const qs = quizItems(t);
    const st = ui.quiz[t.id] || (ui.quiz[t.id] = { i: 0, score: 0, chosen: null, saved: false });
    function feedback(q, k) {
      const right = k === q.c;
      $$('.ans', el).forEach(function (x) { x.disabled = true; if (+x.dataset.k === q.c) x.classList.add('right'); if (+x.dataset.k === k && !right) x.classList.add('wrong'); });
      $('.fb', el).innerHTML = '<p class="' + (right ? 'good' : 'bad') + '">' + (right ? 'Correct. ' : 'Not quite. ') + q.why + '</p><button class="btn" data-act="qnext">' + (st.i + 1 < qs.length ? 'Next question' : 'See score') + '</button>';
      $('[data-act=qnext]', el).onclick = function () { st.i++; st.chosen = null; draw(); refreshChrome(); };
    }
    function draw() {
      if (st.i >= qs.length) {
        if (!st.saved) {
          st.saved = true;
          P.saveScore(t.id, 'quiz', st.score, qs.length);
          if (st.score === qs.length) celebrate('Checkpoint passed! +20 XP the first time.');
        }
        el.innerHTML = '<div class="result"><div class="big">' + st.score + ' / ' + qs.length + '</div><p>' +
          (st.score === qs.length ? 'Checkpoint passed.' : 'Read the explanations, then try again whenever you like.') + '</p><button class="btn" data-act="again">Try again</button></div>';
        $('[data-act=again]', el).onclick = function () { ui.quiz[t.id] = null; runQuiz(el, t); };
        return;
      }
      const q = qs[st.i];
      el.innerHTML = '<div class="game"><div class="game-top"><span>Question ' + (st.i + 1) + ' of ' + qs.length + '</span><span>Score ' + st.score + '</span></div><p class="q">' + q.q + '</p>' +
        '<div class="answers col">' + q.a.map(function (o, k) { return '<button class="ans" data-k="' + k + '">' + esc(o) + '</button>'; }).join('') + '</div><div class="fb"></div></div>';
      if (st.chosen != null) { feedback(q, st.chosen); return; }
      $$('.ans', el).forEach(function (b) {
        b.onclick = function () {
          if (st.chosen != null) return;
          const k = +b.dataset.k, right = k === q.c;
          st.chosen = k;
          if (right) st.score++;
          feedback(q, k);
          if (right) P.addXp(3);
          MP.track.answer({ topic: t.id, ok: right, source: 'quiz', key: 'quiz:' + t.id + ':' + st.i,
            card: { q: q.q, options: q.a, correct: q.c, explain: q.why, chosen: k, ref: { type: 'quiz', topic: t.id, i: st.i } } });
        };
      });
    }
    draw();
  }

  /* ---------- chapter navigation (top and bottom of every lesson) ---------- */
  function nextTopic(t) { return MP.topics[MP.topics.indexOf(t) + 1]; }
  function chapNav(t, slim) {
    const ti = MP.topics.indexOf(t), prev = MP.topics[ti - 1], next = MP.topics[ti + 1];
    const link = function (x, cls, dir) {
      if (!x) return '<span class="cn-' + cls + ' cn-none"></span>';
      return '<a class="cn-' + cls + '" href="#' + x.id + '"><small>' + (dir < 0 ? '← Previous chapter' : 'Next chapter →') + '</small><b>' + esc(x.name) + '</b></a>';
    };
    return '<nav class="chapnav' + (slim ? ' slim' : '') + '" aria-label="Chapters">' + link(prev, 'prev', -1) +
      '<a class="cn-home" href="#"><small>All chapters</small><b>Back to lessons</b></a>' + link(next, 'next', 1) + '</nav>';
  }

  /* ---------- topic page ---------- */
  function topicPage(t) {
    const steps = stepsOf(t);
    const prog = P.topic(t.id);
    if (!ui.step[t.id]) {
      const firstOpen = steps.find(function (s) { return !prog.steps[s.id]; });
      ui.step[t.id] = (firstOpen || steps[0]).id;
    }
    const cur = steps.find(function (s) { return s.id === ui.step[t.id]; }) || steps[0];
    const idx = steps.indexOf(cur);
    const done = steps.filter(function (s) { return prog.steps[s.id]; }).length;
    const s = P.status(t.id);

    let h = '<article class="topic">';
    h += '<div class="crumb">' + esc((GROUPS.find(function (g) { return g.id === t.group; }) || {}).name || '') + '</div>';
    h += '<h1>' + esc(t.name) + '</h1>';
    const meta = [];
    if (t.bias) meta.push('<span class="pill">' + esc(t.bias) + '</span>');
    if (t.candles) meta.push('<span class="pill grey">' + esc(t.candles) + (typeof t.candles === 'number' ? ' candle' + (t.candles > 1 ? 's' : '') : '') + '</span>');
    if (prog.quizTotal) meta.push('<span class="pill ' + (prog.quizBest === prog.quizTotal ? 'green' : 'grey') + '">Quiz best ' + prog.quizBest + '/' + prog.quizTotal + '</span>');
    h += '<div class="meta">' + meta.join('') + '</div>';
    h += chapNav(t, true);

    h += '<div class="tprog"><div class="bar"><span style="width:' + Math.round(done / steps.length * 100) + '%"></span></div><span class="small">' + done + ' of ' + steps.length + ' steps</span>' + starRow(starsOf(t)) + '</div>';
    h += revPanel(t);
    h += '<div class="steps scroll">' + steps.map(function (st, k) {
      return '<button class="step' + (st === cur ? ' on' : '') + (prog.steps[st.id] ? ' done' : '') + '" data-step="' + st.id + '"><span class="n">' + (prog.steps[st.id] ? '✓' : k + 1) + '</span>' + esc(st.label) + '</button>';
    }).join('') + '</div>';

    h += '<section class="stepcard"><h2>' + (idx + 1) + '. ' + esc(cur.label) + '</h2>' + stepBody(t, cur) +
      '<div class="stepnav">' + (idx > 0 ? '<button class="btn ghost" data-step="' + steps[idx - 1].id + '">← Back</button>' : '<span></span>') +
      '<label class="tick"><input type="checkbox" data-act="tick" ' + (prog.steps[cur.id] ? 'checked' : '') + '> Got it</label>' +
      (idx < steps.length - 1 ? '<button class="btn" data-act="next" data-step="' + steps[idx + 1].id + '">Got it, next →</button>' : nextTopic(t) ? '<a class="btn" data-act="nextchap" href="#' + nextTopic(t).id + '">Got it, next chapter →</a>' : '<span></span>') + '</div></section>';

    if (t.sources && t.sources.length) {
      h += '<section class="sources"><h3>Sources</h3><ul>' + t.sources.map(function (k) {
        const src = MP.SRC[k]; if (!src) return '';
        return '<li>' + (src[1] ? '<a href="' + src[1] + '" target="_blank" rel="noopener">' + esc(src[0]) + '</a>' : esc(src[0])) + '</li>';
      }).join('') + '</ul></section>';
    }
    h += chapNav(t, false);
    return h + '</article>';
  }

  function wireTopic(t) {
    const main = $('#main');
    main.onclick = function (e) {
      const b = e.target.closest('[data-step],[data-act]');
      if (!b || b.dataset.act === 'tick' || b.closest('#drill,#quiz')) return;
      const act = b.dataset.act;
      if (act === 'next') P.tickStep(t.id, ui.step[t.id], true);
      if (act === 'nextchap') { P.tickStep(t.id, ui.step[t.id], true); return; }
      if (b.dataset.step) { ui.step[t.id] = b.dataset.step; render(); const st = $('.steps'); if (st && st.getBoundingClientRect().top < 0) st.scrollIntoView(); return; }
      if (act === 'revise') { P.revise(t.id); render(); const st = P.status(t.id); celebrate('+15 XP · revised ' + st.count + '×. See you in ' + plural(st.gap, 'day') + ' (' + nice(st.next) + ').', true); }
      if (act === 'unrevise') { P.undoRevise(t.id); render(); }
      if (act === 'testme') {
        const fig = b.closest('.fig'), d = t.diagrams[+b.dataset.i];
        const hidden = fig.classList.toggle('testing');
        $('.svgwrap', fig).innerHTML = svg(hidden ? bare(d.spec(), false) : d.spec());
        $('.testcap', fig).hidden = !hidden;
        b.textContent = hidden ? 'Show the labels' : 'Hide the labels and test me';
      }
    };
    const tick = $('[data-act=tick]', main);
    if (tick) tick.onchange = function () { P.tickStep(t.id, ui.step[t.id], tick.checked); render(); };
    const drill = $('#drill');
    if (drill) runGame(drill, function () { return shuffle(variantItems(t)); }, {
      source: 'drill', state: ui.drill[t.id] || (ui.drill[t.id] = {}),
      done: function (sc, n) { P.saveScore(t.id, 'drill', sc, n); if (sc === n) celebrate('Perfect drill! +20 XP the first time.'); refreshChrome(); }
    });
    const quiz = $('#quiz');
    if (quiz) runQuiz(quiz, t);
  }

  /* ---------- practice ---------- */
  function practicePool(mode) {
    const pats = MP.topics.filter(function (t) { return ['single', 'multi', 'chart'].indexOf(t.group) >= 0 && t.diagrams; });
    const pool = [];
    if (mode === 'name') {
      pats.forEach(function (t) {
        const fns = t.diagrams.map(function (d) { return d.spec; }).concat((t.variants || []).filter(function (v) { return v.kind === 'valid'; }).map(function (v) { return v.spec; }));
        fns.forEach(function (fn, k) { pool.push({ t: t, fn: fn, k: k }); });
      });
      return shuffle(pool).slice(0, 10).map(function (p) {
        const others = shuffle(pats.filter(function (o) { return o !== p.t && o.group === p.t.group; })).slice(0, 3);
        const opts = shuffle([p.t].concat(others));
        const spec = p.fn();
        return { topic: p.t.id, key: 'name:' + p.t.id + ':' + p.k, q: 'Which pattern is this?', spec: bare(spec, true), full: spec, options: opts.map(function (o) { return o.name; }), correct: opts.indexOf(p.t),
          explain: 'It is the <b>' + esc(p.t.name) + '</b>. <a href="#' + p.t.id + '">Open its rules</a>.' };
      });
    }
    pats.forEach(function (t) { if (t.variants) pool.push.apply(pool, variantItems(t)); });
    return shuffle(pool).slice(0, 10);
  }
  function practicePage() {
    const d = P.all();
    return '<article class="topic"><h1>Practice</h1>' + (MP.practice ? MP.practice.hubHtml() : '') +
      '<h2>Quick games on the lesson diagrams</h2><p class="muted">Ten drawn charts from every pattern topic. Pick a game.' + (d.bestGame ? ' Your best so far: ' + d.bestGame + '/10.' : '') + '</p>' +
      '<div class="modes"><button class="mode" data-mode="name"><b>Name that pattern</b><span>See a chart, pick the pattern.</span></button>' +
      '<button class="mode" data-mode="count"><b>Does it count?</b><span>Real pattern or look-alike? Decide with the rules.</span></button></div><div id="game"></div></article>';
  }
  function wirePractice() {
    $$('[data-mode]').forEach(function (m) {
      m.onclick = function () {
        $$('.mode').forEach(function (x) { x.classList.toggle('on', x === m); });
        runGame($('#game'), function () { return practicePool(m.dataset.mode); }, {
          source: 'practice',
          done: function (sc, n) {
            const d = P.all();
            P.set('games', (d.games || 0) + 1);
            if (sc > (d.bestGame || 0)) P.set('bestGame', sc);
            if (sc >= 8) celebrate(sc === n ? 'Flawless round!' : 'Great round: ' + sc + '/' + n);
            refreshChrome();
          }
        });
      };
    });
  }

  /* ---------- badges ---------- */
  function startedIn(group) {
    return MP.topics.filter(function (t) { return t.group === group; }).every(function (t) { const p = P.topic(t.id); return Object.keys(p.steps).length || p.revs.length; });
  }
  function countTopics(fn) { return MP.topics.filter(function (t) { return fn(P.topic(t.id), t); }).length; }
  const BADGES = [
    { id: 'first-step', name: 'First step', how: 'Tick any lesson step', test: function () { return countTopics(function (p) { return Object.keys(p.steps).length; }) > 0; } },
    { id: 'first-rev', name: 'Came back', how: 'Tick "I revised this today" once', test: function () { return countTopics(function (p) { return p.revs.length; }) > 0; } },
    { id: 'quiz-ace', name: 'Quiz ace', how: 'Get a perfect checkpoint quiz', test: function () { return countTopics(function (p) { return p.quizTotal && p.quizBest === p.quizTotal; }) > 0; } },
    { id: 'quiz-10', name: 'Ten for ten', how: 'Perfect quizzes on 10 topics', test: function () { return countTopics(function (p) { return p.quizTotal && p.quizBest === p.quizTotal; }) >= 10; } },
    { id: 'drill-ace', name: 'Sharp eye', how: 'Get every variation right in a drill', test: function () { return countTopics(function (p) { return p.drillTotal && p.drillBest === p.drillTotal; }) > 0; } },
    { id: 'candles', name: 'Candle collector', how: 'Start every single and multi-candle topic', test: function () { return startedIn('single') && startedIn('multi'); } },
    { id: 'charts', name: 'Shape shifter', how: 'Start every chart pattern topic', test: function () { return startedIn('chart'); } },
    { id: 'inds', name: 'Indicator insider', how: 'Start every indicator topic', test: function () { return startedIn('indicators'); } },
    { id: 'star3', name: 'Mastered', how: 'Earn 3 stars on any topic', test: function () { return MP.topics.some(function (t) { return starsOf(t) === 3; }); } },
    { id: 'streak3', name: 'On a roll', how: 'Earn XP 3 days in a row', test: function () { return P.streak() >= 3; } },
    { id: 'streak7', name: 'Week warrior', how: 'Earn XP 7 days in a row', test: function () { return P.streak() >= 7; } },
    { id: 'rev25', name: 'Memory builder', how: 'Revise 25 times in total', test: function () { let n = 0; MP.topics.forEach(function (t) { n += P.topic(t.id).revs.length; }); return n >= 25; } },
    { id: 'goal', name: 'Goal getter', how: 'Hit the daily XP goal', test: function () { return P.todayXp() >= P.DAILY_GOAL || (P.all().goalDays || 0) > 0; } },
    { id: 'practice8', name: 'Chart reader', how: 'Score 8/10 or more in Practice', test: function () { return (P.all().bestGame || 0) >= 8; } }
  ];
  function checkBadges() {
    const d = P.all();
    const have = d.badges || [];
    const fresh = BADGES.filter(function (b) { return have.indexOf(b.id) < 0 && b.test(); });
    if (P.todayXp() >= P.DAILY_GOAL && d.goalLast !== P.today()) { P.set('goalLast', P.today()); P.set('goalDays', (d.goalDays || 0) + 1); toast('Daily goal reached: ' + P.DAILY_GOAL + ' XP today!'); }
    if (fresh.length) {
      P.set('badges', have.concat(fresh.map(function (b) { return b.id; })));
      setTimeout(function () { celebrate('Badge unlocked: ' + fresh.map(function (b) { return b.name; }).join(', ')); }, 400);
    }
  }

  /* ---------- dashboard ---------- */
  function dueList() {
    return MP.topics.filter(function (t) { return P.status(t.id).due; }).sort(function (a, b) { return P.status(b.id).overdue - P.status(a.id).overdue; });
  }
  function soonList() {
    return MP.topics.filter(function (t) { const s = P.status(t.id); return s.count && !s.due; }).sort(function (a, b) { return P.status(a.id).dueIn - P.status(b.id).dueIn; }).slice(0, 5);
  }
  function ring(pct, label, sub) {
    const r = 34, c = 2 * Math.PI * r, off = c * (1 - Math.min(1, pct));
    return '<div class="ring"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="' + r + '" class="trk"/><circle cx="40" cy="40" r="' + r + '" class="val" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/></svg><div><b>' + label + '</b><span>' + sub + '</span></div></div>';
  }
  function home() {
    const d = P.all();
    const lv = P.level();
    const due = dueList(), soon = soonList();
    const started = countTopics(function (p) { return Object.keys(p.steps).length || p.revs.length; });
    const stars = MP.topics.reduce(function (n, t) { return n + starsOf(t); }, 0);
    const tx = P.todayXp();
    const wk = P.week(), wmax = Math.max(P.DAILY_GOAL, Math.max.apply(null, wk.map(function (w) { return w.xp; })));
    const nextUp = MP.topics.find(function (t) { const p = P.topic(t.id); return !Object.keys(p.steps).length && !p.revs.length; });

    let h = '<article class="topic home">';
    h += '<section class="hero"><div class="hero-l"><div class="lv">Level ' + lv.n + '</div><h1>' + esc(lv.name) + '</h1>' +
      '<div class="bar xpbar"><span style="width:' + lv.pct + '%"></span></div><div class="small">' + lv.xp + ' XP' + (lv.to ? ' · ' + (lv.to - lv.xp) + ' XP to ' + esc(lv.nextName) : ' · top level') + '</div>' +
      '<div class="hero-btns">' + (due.length ? '<a class="btn" href="#' + due[0].id + '">Revise ' + esc(due[0].name) + '</a>' : nextUp ? '<a class="btn" href="#' + nextUp.id + '">' + (started ? 'Next: ' : 'Start: ') + esc(nextUp.name) + '</a>' : '') +
      '<a class="btn ghost" href="#practice">Practice</a></div></div>' +
      '<div class="hero-r">' + ring(tx / P.DAILY_GOAL, tx + '/' + P.DAILY_GOAL, 'XP today') +
      '<div class="week">' + wk.map(function (w) { return '<div title="' + w.day + ': ' + w.xp + ' XP"><span style="height:' + Math.max(4, Math.round(w.xp / wmax * 100)) + '%" class="' + (w.xp >= P.DAILY_GOAL ? 'hit' : '') + '"></span><i>' + w.label + '</i></div>'; }).join('') + '</div>' +
      '<div class="mini"><span><b>' + P.streak() + '</b> day streak</span><span><b>' + stars + '</b>/' + MP.topics.length * 3 + ' stars</span><span><b>' + started + '</b>/' + MP.topics.length + ' started</span></div></div></section>';

    h += '<div class="two">';
    const md = MP.track.dueMistakes().length;
    h += '<section class="panel"><h3>Due for revision' + (due.length + (md ? 1 : 0) ? ' <span class="count">' + (due.length + (md ? 1 : 0)) + '</span>' : '') + '</h3>' +
      (md ? '<a class="row due" href="#mistakes"><b>Mistake journal</b><span>' + plural(md, 'past mistake') + ' to review today</span></a>' : '') +
      (due.length || md ? due.map(function (t) {
        const s = P.status(t.id);
        return '<a class="row due" href="#' + t.id + '"><b>' + esc(t.name) + '</b><span>' + plural(s.since, 'day') + ' since last revision · ' + (s.overdue > 0 ? 'due ' + plural(s.overdue, 'day') + ' ago' : 'due today') + ' · ' + s.count + '×</span></a>';
      }).join('') : '<p class="muted">Nothing due. Topics you tick as revised show up here when it is time to look again.</p>') + '</section>';
    h += '<section class="panel"><h3>Coming up</h3>' + (soon.length ? soon.map(function (t) {
      const s = P.status(t.id);
      return '<a class="row" href="#' + t.id + '"><b>' + esc(t.name) + '</b><span>' + (s.since === 0 ? 'Revised today' : plural(s.since, 'day') + ' since last revision') + ' · ' + plural(s.dueIn, 'more day') + ' to go</span></a>';
    }).join('') : '<p class="muted">Finish a topic and tick "I revised this today" to start its revision clock: 1, 3, 7, then every 15 days.</p>') + '</section>';
    h += '</div>';

    GROUPS.forEach(function (g) {
      const items = MP.topics.filter(function (t) { return t.group === g.id; });
      h += '<h2>' + g.name + '</h2><div class="cards">' + items.map(function (t) {
        const steps = stepsOf(t), p = P.topic(t.id), s = P.status(t.id);
        const done = steps.filter(function (x) { return p.steps[x.id]; }).length;
        return '<a class="card' + (s.due ? ' due' : '') + '" href="#' + t.id + '"><div class="card-top"><b>' + esc(t.name) + '</b>' + starRow(starsOf(t)) + '</div>' + (t.bias ? '<span>' + esc(t.bias) + '</span>' : '') +
          '<div class="bar"><span style="width:' + Math.round(done / steps.length * 100) + '%"></span></div>' +
          '<small>' + (s.count ? revLine(t.id) : done ? done + '/' + steps.length + ' steps' : 'Not started') + '</small></a>';
      }).join('') + '</div>';
    });
    h += '<h2>Badges <span class="count">' + (d.badges || []).length + '/' + BADGES.length + '</span></h2><div class="badges">' + BADGES.map(function (b) {
      const got = (d.badges || []).indexOf(b.id) >= 0;
      return '<div class="bdg' + (got ? ' got' : '') + '"><div class="medal">' + (got ? '★' : '?') + '</div><b>' + esc(b.name) + '</b><span>' + esc(b.how) + '</span></div>';
    }).join('') + '</div>';

    h += '<div class="legend"><b>How it works</b><ul>' +
      '<li>Any topic, any order. Nothing is locked.</li>' +
      '<li>Stars: one for ticking every step, one for perfect quiz and drill scores, one for revising the topic 3 times.</li>' +
      '<li>Revision: after your first tick, come back in 1 day, then 3, then 7, then at least every 15 days. Revising early simply restarts the clock from that day.</li>' +
      '<li>In the diagrams, the yellow band marks the pattern. Red dashed line: stop loss. Green: target. Blue: key level.</li>' +
      '<li>Progress is saved in this browser only.</li></ul></div>';
    return h + '</article>';
  }

  /* ---------- chrome: nav, header, popup, celebration ---------- */
  function nav(active) {
    const tools = Object.keys(MP.pages).map(function (k) { return MP.pages[k]; }).filter(function (pg) { return pg.nav; })
      .sort(function (a, b) { return (a.order || 50) - (b.order || 50); });
    return '<a href="#" class="navhome' + (!active ? ' active' : '') + '">Dashboard</a><a href="#practice" class="navhome' + (active === 'practice' ? ' active' : '') + '">Practice</a>' +
      tools.map(function (pg) { const b = pg.badge ? pg.badge() : ''; return '<a href="#' + pg.id + '" class="navhome' + (active === pg.id ? ' active' : '') + '">' + esc(pg.nav) + (b ? '<span class="nb due">' + esc(b) + '</span>' : '') + '</a>'; }).join('') +
      GROUPS.map(function (g) {
        const items = MP.topics.filter(function (t) { return t.group === g.id; });
        return '<div class="nav-group"><div class="nav-title">' + g.name + '</div>' + items.map(function (t) {
          const s = P.status(t.id);
          const badge = s.count ? '<span class="nb' + (s.due ? ' due' : '') + '">' + (s.due ? 'due' : s.count + '×') + '</span>' : '';
          return '<a href="#' + t.id + '" class="' + (t.id === active ? 'active' : '') + '">' + esc(t.name) + badge + '</a>';
        }).join('') + '</div>';
      }).join('');
  }
  function refreshChrome() {
    const lv = P.level();
    $('#xp').innerHTML = '<span class="lvl">Lv ' + lv.n + '</span><span class="hx">' + lv.xp + ' XP</span><span class="hs">' + P.streak() + 'd streak</span><span class="hg"><i style="width:' + Math.min(100, Math.round(P.todayXp() / P.DAILY_GOAL * 100)) + '%"></i></span>';
    const m = location.hash.slice(1);
    const pid = m.split('/')[0];
    /* Another space (labpicks.html) can bring its own side menu. */
    $('#nav').innerHTML = MP.navOverride ? MP.navOverride(m) : nav(byId[m] ? m : m === 'practice' ? 'practice' : MP.pages[pid] ? pid : null);
    checkBadges();
  }
  function toast(msg) {
    const el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 3200);
  }
  function celebrate(msg, small) {
    toast(msg);
    if (small || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = document.createElement('div'); box.className = 'confetti';
    const cols = ['#16a34a', '#2563eb', '#f59e0b', '#e11d48', '#7c3aed'];
    for (let i = 0; i < 60; i++) {
      const p = document.createElement('i');
      p.style.left = Math.random() * 100 + '%'; p.style.background = cols[i % cols.length];
      p.style.animationDelay = (Math.random() * 0.4) + 's'; p.style.transform = 'rotate(' + Math.random() * 360 + 'deg)';
      box.appendChild(p);
    }
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 2200);
  }
  function popup() {
    const due = dueList(), md = MP.track.dueMistakes().length;
    if ((!due.length && !md) || P.all().dismissed === P.today()) return;
    const el = $('#popup');
    el.innerHTML = '<div class="pop" role="dialog" aria-label="Revision reminder"><h3>Time to revise</h3><p class="small">Looking again now is what moves these into long-term memory.</p>' +
      (md ? '<a href="#mistakes" data-close><b>Mistake journal</b><span>' + plural(md, 'question') + ' you got wrong before ' + (md === 1 ? 'is' : 'are') + ' due for another try.</span></a>' : '') + due.slice(0, 6).map(function (t) {
      const s = P.status(t.id);
      return '<a href="#' + t.id + '" data-close><b>' + esc(t.name) + '</b><span>It has been ' + plural(s.since, 'day') + ' since you last revised this (planned gap: ' + plural(s.gap, 'day') + ', revised ' + s.count + '×).</span></a>';
    }).join('') + (due.length > 6 ? '<p class="small">And ' + (due.length - 6) + ' more on the dashboard.</p>' : '') +
      '<button class="btn ghost" data-later>Remind me tomorrow</button></div>';
    el.hidden = false;
    el.onclick = function (e) {
      if (e.target === el || e.target.closest('[data-later]') || e.target.closest('[data-close]')) { P.set('dismissed', P.today()); el.hidden = true; }
    };
  }

  function render() {
    checkBadges();
    const m = location.hash.slice(1);
    const t = byId[m];
    const main = $('#main');
    main.onclick = null;
    const pg = MP.pages[m.split('/')[0]];
    if (t) { main.innerHTML = topicPage(t); wireTopic(t); }
    else if (m === 'practice') { main.innerHTML = practicePage(); wirePractice(); }
    else if (pg) { main.innerHTML = ''; pg.render(main, m.split('/').slice(1)); }
    else main.innerHTML = home();
    document.title = (t ? t.name + ' · ' : m === 'practice' ? 'Practice · ' : pg ? pg.title + ' · ' : '') + 'MarketPractice: ' + (MP.spaceName || 'Learn');
    refreshChrome();
  }

  /* Shared helpers for pages that live in their own files (js/pages/*.js). */
  MP.ui = { esc: esc, svg: svg, bare: bare, list: list, shuffle: shuffle, plural: plural, nice: nice, byId: byId, groups: GROUPS, stepsOf: stepsOf,
    runGame: runGame, itemFromRef: itemFromRef, celebrate: celebrate, toast: toast, refresh: refreshChrome, render: render, $: $, $$: $$,
    topicName: function (id) { return byId[id] ? byId[id].name : String(id || 'Other').replace(/[-_]/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }); } };

  /* Re-draw when data changes in another tab or arrives from sync. */
  MP.store.onChange(function (name, value, source) {
    if (source === 'local') return;
    /* Lesson pages resume their quiz and drill after a re-draw. Other pages'
       games do not, so while one is on screen only the header and menu update. */
    if (!byId[location.hash.slice(1)] && $('#main .game')) { refreshChrome(); return; }
    render();
  });

  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); document.body.classList.remove('nav-open'); });
  document.addEventListener('DOMContentLoaded', function () {
    $('#menu').addEventListener('click', function () { document.body.classList.toggle('nav-open'); });
    render();
    if (!MP.navOverride) popup();
  });
})();
