/* Mistake journal (#mistakes). Every wrong answer anywhere on the site is saved
   by MP.track and comes back here for review: 1 day, 3 days, 7 days, 15 days.
   Three right reviews in a row mark it fixed. A wrong review restarts it. */
(function () {
  const T = MP.track;
  const SOURCES = { quiz: 'Checkpoint quiz', drill: 'Variation drill', practice: 'Practice', review: 'Review' };

  function item(m) {
    const U = MP.ui;
    const built = m.card && m.card.ref ? U.itemFromRef(m.card.ref) : null;
    const c = built || m.card || {};
    if (!c.options) return null;
    return { key: m.key, topic: m.topic, q: c.q, spec: c.spec, full: c.full, options: c.options, correct: c.correct,
      explain: (c.explain || '') + (MP.ui.byId[m.topic] ? ' <a href="#' + m.topic + '">Open the lesson</a>.' : '') };
  }
  function dots(m) {
    let h = '<span class="dots" title="' + (m.box || 0) + ' of ' + T.FIXED_AFTER + ' right reviews in a row">';
    for (let i = 0; i < T.FIXED_AFTER; i++) h += '<i class="' + (i < (m.box || 0) ? 'on' : '') + '"></i>';
    return h + '</span>';
  }
  function when(day) {
    if (!day) return '';
    const d = MP.progress.daysBetween(MP.progress.today(), day);
    return d <= 0 ? (d === 0 ? 'today' : MP.ui.plural(-d, 'day') + ' overdue') : 'in ' + MP.ui.plural(d, 'day');
  }

  function render(main, args) {
    const U = MP.ui, esc = U.esc;
    const all = T.mistakes(), due = T.dueMistakes();
    const active = all.filter(function (m) { return !m.fixed; }), fixed = all.filter(function (m) { return m.fixed; });
    const view = args[0] === 'fixed' ? 'fixed' : 'active';

    let h = '<article class="topic"><h1>Mistake journal</h1>' +
      '<p class="lead">Every question you get wrong is saved here and comes back for review after 1 day, 3 days, 7 days and 15 days. Get it right ' + T.FIXED_AFTER + ' reviews in a row and it is fixed. Get it wrong and it starts again from 1 day.</p>' +
      '<div class="stats"><div><b>' + due.length + '</b><span>due now</span></div><div><b>' + active.length + '</b><span>still learning</span></div>' +
      '<div><b>' + fixed.length + '</b><span>fixed</span></div><div><b>' + all.reduce(function (n, m) { return n + m.times; }, 0) + '</b><span>times wrong in total</span></div></div>';
    h += due.length ? '<button class="btn big" data-act="review">Review ' + U.plural(due.length, 'due mistake') + '</button>'
      : '<p class="muted">' + (active.length ? 'Nothing due right now. The next one comes back ' + when(active.map(function (m) { return m.next; }).sort()[0]) + '.' : 'No mistakes saved yet. Wrong answers in quizzes, drills and practice games land here automatically.') + '</p>';
    h += '<div id="mreview"></div>';

    if (all.length) {
      h += '<div class="tabs"><a href="#mistakes" class="' + (view === 'active' ? 'on' : '') + '">Still learning (' + active.length + ')</a><a href="#mistakes/fixed" class="' + (view === 'fixed' ? 'on' : '') + '">Fixed (' + fixed.length + ')</a></div>';
      const list = view === 'fixed' ? fixed : active;
      /* Group by topic, worst first. */
      const groups = {};
      list.forEach(function (m) { (groups[m.topic] = groups[m.topic] || []).push(m); });
      Object.keys(groups).sort(function (a, b) { return groups[b].length - groups[a].length; }).forEach(function (tp) {
        h += '<section class="panel mgroup"><h3>' + (U.byId[tp] ? '<a href="#' + tp + '">' + esc(U.topicName(tp)) + '</a>' : esc(U.topicName(tp))) + ' <span class="count">' + groups[tp].length + '</span></h3>';
        groups[tp].forEach(function (m) {
          const c = m.card || {};
          const qtext = String(c.q || '').replace(/<[^>]+>/g, '');
          const chosen = c.options && c.chosen != null ? c.options[c.chosen] : null;
          const right = c.options && c.correct != null ? c.options[c.correct] : null;
          h += '<div class="mrow"><div class="mq"><b>' + esc(qtext) + '</b>' +
            (chosen != null ? '<span>You said <em class="bad-t">' + esc(chosen) + '</em> · answer <em class="good-t">' + esc(right) + '</em></span>' : '') +
            '<span>' + esc(SOURCES[m.source] || m.source || '') + ' · wrong ' + m.times + '× · first ' + U.nice(m.first) +
            (m.fixed ? ' · fixed ' + U.nice(m.fixedOn) : ' · next review ' + when(m.next)) + '</span></div>' + dots(m) +
            '<button class="chip" data-del="' + esc(m.key) + '" title="Remove from the journal">Remove</button></div>';
        });
        h += '</section>';
      });
    }
    main.innerHTML = h + '</article>';

    main.onclick = function (e) {
      const del = e.target.closest('[data-del]');
      if (del) { T.remove(del.dataset.del); render(main, args); U.refresh(); return; }
      if (e.target.closest('[data-act=review]')) startReview(main);
    };
  }

  function startReview(main) {
    const U = MP.ui;
    const el = U.$('#mreview', main);
    U.$('[data-act=review]', main).hidden = true;
    let fixedNow = 0;
    U.runGame(el, function () {
      return U.shuffle(T.dueMistakes()).map(item).filter(Boolean);
    }, {
      onAnswer: function (it, right) {
        const m = T.review(it.key, right);
        if (right) MP.progress.addXp(2);
        if (m && m.fixed) { fixedNow++; U.toast('Fixed! You got this one right ' + T.FIXED_AFTER + ' times in a row.'); }
      },
      done: function (sc, n) {
        if (sc === n && n) U.celebrate('All ' + n + ' reviewed correctly' + (fixedNow ? ', ' + U.plural(fixedNow, 'mistake') + ' fixed' : '') + '.');
        U.refresh();
        const again = U.$('[data-act=again]', el);
        if (again) { again.textContent = 'Back to the journal'; again.onclick = function () { render(main, []); }; }
      }
    });
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  MP.page({ id: 'mistakes', title: 'Mistake journal', nav: 'Mistake journal', order: 20,
    badge: function () { const n = T.dueMistakes().length; return n ? n + ' due' : ''; }, render: render });
})();
