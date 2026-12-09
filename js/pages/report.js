/* Weekly report (#report, #report/<weeks back>). Accuracy by pattern from the
   answer log MP.track keeps, compared with the week before, plus XP,
   revisions and mistakes. Weeks run Monday to Sunday. */
(function () {
  const P = MP.progress;
  function monday(offset) {
    const d = new Date(); const wd = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - wd - 7 * offset);
    return fmt(d);
  }
  function fmt(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function days(start) { const out = []; for (let i = 0; i < 7; i++) out.push(P.addDays(start, i)); return out; }
  /* { topic: [right, total] } over a list of days; '@source' keys kept apart. */
  function tally(ans, ds) {
    const t = {}, src = {};
    ds.forEach(function (d) {
      const day = ans[d] || {};
      Object.keys(day).forEach(function (k) {
        const box = k[0] === '@' ? src : t, key = k[0] === '@' ? k.slice(1) : k;
        const r = box[key] || [0, 0]; r[0] += day[k][0]; r[1] += day[k][1]; box[key] = r;
      });
    });
    return { topics: t, sources: src };
  }
  function sum(t) { let r = 0, n = 0; Object.keys(t).forEach(function (k) { r += t[k][0]; n += t[k][1]; }); return [r, n]; }
  function pct(r) { return r && r[1] ? Math.round(r[0] / r[1] * 100) : null; }
  function band(p) { return p == null ? '' : p >= 80 ? 'hi' : p >= 60 ? 'mid' : 'lo'; }
  function delta(now, before, unit) {
    if (now == null || before == null) return '';
    const d = now - before;
    if (!d) return '<em class="dl">same as last week</em>';
    return '<em class="dl ' + (d > 0 ? 'up' : 'dn') + '">' + (d > 0 ? '▲ ' : '▼ ') + Math.abs(d) + (unit || '') + ' vs last week</em>';
  }
  const SRC = { quiz: 'Checkpoint quizzes', drill: 'Variation drills', practice: 'Practice games', review: 'Mistake reviews' };

  function render(main, args) {
    const U = MP.ui, esc = U.esc;
    const back = Math.max(0, parseInt(args[0], 10) || 0);
    const start = monday(back), prevStart = monday(back + 1);
    const ds = days(start), pds = days(prevStart);
    const ans = MP.track.answers();
    const cur = tally(ans, ds), prev = tally(ans, pds);
    const tot = sum(cur.topics), ptot = sum(prev.topics);
    const daily = P.all().daily || {};
    const xp = ds.reduce(function (n, d) { return n + (daily[d] || 0); }, 0), pxp = pds.reduce(function (n, d) { return n + (daily[d] || 0); }, 0);
    let revs = 0; MP.topics.forEach(function (t) { P.topic(t.id).revs.forEach(function (r) { if (r >= ds[0] && r <= ds[6]) revs++; }); });
    const ms = MP.track.mistakes();
    const newM = ms.filter(function (m) { return m.first >= ds[0] && m.first <= ds[6]; }).length;
    const fixedM = ms.filter(function (m) { return m.fixedOn && m.fixedOn >= ds[0] && m.fixedOn <= ds[6]; }).length;
    const end = ds[6] > P.today() ? P.today() : ds[6];

    let h = '<article class="topic"><h1>Weekly report</h1>' +
      '<div class="weeknav"><a class="btn ghost" href="#report/' + (back + 1) + '">← Earlier</a><b>' + (back === 0 ? 'This week' : back === 1 ? 'Last week' : U.plural(back, 'week') + ' ago') + ' · ' + U.nice(ds[0]) + ' to ' + U.nice(ds[6]) + '</b>' +
      (back ? '<a class="btn ghost" href="#report' + (back > 1 ? '/' + (back - 1) : '') + '">Later →</a>' : '<span></span>') + '</div>';
    h += '<div class="stats">' +
      '<div><b>' + (tot[1] ? pct(tot) + '%' : '–') + '</b><span>accuracy (' + tot[0] + '/' + tot[1] + ')</span>' + delta(pct(tot), pct(ptot), ' pts') + '</div>' +
      '<div><b>' + tot[1] + '</b><span>questions answered</span>' + delta(tot[1], ptot[1]) + '</div>' +
      '<div><b>' + xp + '</b><span>XP earned</span>' + delta(xp, pxp) + '</div>' +
      '<div><b>' + revs + '</b><span>topic revisions</span></div></div>';
    h += '<p class="muted">Mistakes: ' + newM + ' new this week, ' + fixedM + ' fixed. ' + (MP.track.dueMistakes().length ? '<a href="#mistakes">' + U.plural(MP.track.dueMistakes().length, 'mistake') + ' due for review now</a>.' : '') + ' Week shown up to ' + U.nice(end) + '.</p>';

    /* Daily activity strip. */
    const dmax = Math.max(1, Math.max.apply(null, ds.map(function (d) { const s = sum((tally(ans, [d])).topics); return s[1]; })));
    h += '<div class="days">' + ds.map(function (d) {
      const s = sum(tally(ans, [d]).topics), p = pct(s);
      return '<div title="' + d + ': ' + s[0] + '/' + s[1] + ' right"><span class="' + band(p) + '" style="height:' + Math.max(3, Math.round(s[1] / dmax * 100)) + '%"></span><i>' + 'MTWTFSS'[ds.indexOf(d)] + '</i><small>' + (s[1] ? p + '%' : '') + '</small></div>';
    }).join('') + '</div>';

    /* Accuracy by pattern, worst first. */
    const rows = Object.keys(cur.topics).map(function (k) { return { k: k, r: cur.topics[k], p: pct(cur.topics[k]), pp: pct(prev.topics[k]) }; })
      .sort(function (a, b) { return a.p - b.p || b.r[1] - a.r[1]; });
    h += '<h2>Accuracy by pattern</h2>';
    if (!rows.length) h += '<p class="muted">No answers ' + (back ? 'that week' : 'yet this week') + '. Quizzes, drills, Practice games and mistake reviews all count here.</p>';
    else h += '<p class="muted">Worst first. Green is 80% or more, amber 60 to 79%, red below 60%.</p><div class="acc">' + rows.map(function (x) {
      const link = U.byId[x.k] ? '<a href="#' + x.k + '">' + esc(U.topicName(x.k)) + '</a>' : esc(U.topicName(x.k));
      return '<div class="accrow"><div class="accname">' + link + '<span>' + x.r[0] + '/' + x.r[1] + ' right' + (x.pp != null ? ' · last week ' + x.pp + '%' : '') + '</span></div>' +
        '<div class="accbar"><span class="' + band(x.p) + '" style="width:' + Math.max(2, x.p) + '%"></span></div><b class="' + band(x.p) + '-t">' + x.p + '%</b></div>';
    }).join('') + '</div>';

    /* Weak spots over the last 4 weeks. */
    const four = []; for (let w = back; w < back + 4; w++) four.push.apply(four, days(monday(w)));
    const t4 = tally(ans, four).topics;
    const weak = Object.keys(t4).filter(function (k) { return t4[k][1] >= 3 && pct(t4[k]) < 60; }).sort(function (a, b) { return pct(t4[a]) - pct(t4[b]); });
    h += '<h2>Keep getting wrong</h2>' + (weak.length ? '<p class="muted">Patterns below 60% over the last 4 weeks (at least 3 answers).</p>' + weak.map(function (k) {
      const nm = MP.track.mistakes().filter(function (m) { return m.topic === k && !m.fixed; }).length;
      return '<div class="row due"><b>' + esc(U.topicName(k)) + ' · ' + pct(t4[k]) + '% (' + t4[k][0] + '/' + t4[k][1] + ')</b><span>' +
        (U.byId[k] ? '<a href="#' + k + '">Re-read the rules</a>' : '') + (nm ? ' · <a href="#mistakes">' + U.plural(nm, 'saved mistake') + '</a>' : '') + '</span></div>';
    }).join('') : '<p class="muted">Nothing below 60% over the last 4 weeks' + (Object.keys(t4).length ? '. Nice.' : ' yet.') + '</p>');

    /* Where the answers came from. */
    const srcs = Object.keys(cur.sources);
    if (srcs.length) h += '<h2>By activity</h2><div class="acc">' + srcs.map(function (k) {
      const r = cur.sources[k], p = pct(r);
      return '<div class="accrow"><div class="accname">' + esc(SRC[k] || U.topicName(k)) + '<span>' + r[0] + '/' + r[1] + ' right</span></div><div class="accbar"><span class="' + band(p) + '" style="width:' + Math.max(2, p) + '%"></span></div><b class="' + band(p) + '-t">' + p + '%</b></div>';
    }).join('') + '</div>';
    main.innerHTML = h + '</article>';
  }

  MP.page({ id: 'report', title: 'Weekly report', nav: 'Weekly report', order: 30, render: render });
})();
