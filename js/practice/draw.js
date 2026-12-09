/* Drawing practice: draw support/resistance, necklines and trendlines on real
   charts, then compare with the line the rules found (scripts/chart_finders.py). */
(function () {
  const PR = MP.practice;
  const esc = function (s) { return MP.ui.esc(s); };
  const AMBER = '#d97706';

  /* Turn a chart event into drawing tasks. Each task: {title, how, kind:'h'|'line', answer, tol} */
  function tasksFor(ev) {
    const T = [];
    if (ev.p === 'support-resistance' && ev.zones) {
      const z = ev.zones[0];
      T.push({ title: 'Draw the support/resistance level', how: 'Tap once at the price where this chart keeps turning.', kind: 'h', answer: { price: (z.lo + z.hi) / 2, lo: z.lo, hi: z.hi }, tol: 1.0 });
    }
    if ((ev.p === 'double-top' || ev.p === 'double-bottom') && ev.hlines) {
      const h = ev.hlines.find(function (x) { return x.text === 'Confirmation'; });
      if (h) T.push({ title: 'Draw the confirmation line of this ' + PR.topicName(ev.p).toLowerCase(), how: 'Tap once at the ' + (ev.p === 'double-top' ? 'low between the two peaks' : 'high between the two lows') + '.', kind: 'h', answer: { price: h.price }, tol: 1.5 });
    }
    if ((ev.p === 'triple-top' || ev.p === 'triple-bottom') && ev.hlines) {
      const h = ev.hlines.find(function (x) { return x.text === 'Confirmation'; });
      if (h) T.push({ title: 'Draw the confirmation line of this ' + PR.topicName(ev.p).toLowerCase(), how: 'Tap once at the ' + (ev.p === 'triple-top' ? 'LOWEST valley between the three peaks' : 'HIGHEST peak between the three lows') + '.', kind: 'h', answer: { price: h.price }, tol: 1.5 });
    }
    if (ev.p === 'cup-handle' && ev.hlines) {
      const h = ev.hlines.find(function (x) { return x.text === 'Breakout level'; });
      if (h) T.push({ title: 'Draw the breakout level of this cup and handle', how: 'Tap once at the right rim: the high where the handle started.', kind: 'h', answer: { price: h.price }, tol: 1.5 });
    }
    if (ev.p === 'rectangle' && ev.zones) {
      const z = ev.zones[0];
      T.push({ title: 'Draw the ceiling of this range', how: 'Tap once at the flat top the highs keep stopping at.', kind: 'h', answer: { price: z.hi }, tol: 1.5 });
      T.push({ title: 'Draw the floor of this range', how: 'Tap once at the flat bottom the lows keep stopping at.', kind: 'h', answer: { price: z.lo }, tol: 1.5 });
    }
    if ((ev.p === 'head-shoulders' || ev.p === 'inverse-head-shoulders') && ev.lines) {
      const l = ev.lines.find(function (x) { return x.text === 'Neckline'; });
      if (l) T.push({ title: 'Draw the neckline', how: 'Tap two points: the two ' + (ev.p === 'head-shoulders' ? 'lows' : 'highs') + ' on either side of the head.', kind: 'line', answer: l, tol: 2.0 });
    }
    if ((ev.p === 'triangles' || ev.p === 'wedges') && ev.lines && ev.lines.length >= 2) {
      const up = ev.lines[0], lo = ev.lines[1];
      const name = (lo.text ? lo.text.toLowerCase() + ' ' : '') + (ev.p === 'wedges' ? 'wedge' : 'triangle');
      T.push({ title: 'Draw the upper trendline of this ' + name, how: 'Tap two swing highs the line should touch.', kind: 'line', answer: up, tol: 2.0 });
      T.push({ title: 'Draw the lower trendline of this ' + name, how: 'Tap two swing lows the line should touch.', kind: 'line', answer: lo, tol: 2.0 });
    }
    return T;
  }
  const IDX = function (p) { return ['support-resistance', 'double-top', 'double-bottom', 'head-shoulders', 'inverse-head-shoulders', 'triangles', 'wedges',
    'triple-top', 'triple-bottom', 'cup-handle', 'rectangle'].indexOf(p) >= 0; };

  /* Price of a line at candle i. */
  function at(l, i) { return l.a[1] + (l.b[1] - l.a[1]) * (i - l.a[0]) / (l.b[0] - l.a[0] || 1); }

  function grade(task, user) {
    if (task.kind === 'h') {
      const ans = task.answer, p = user.price;
      const inZone = ans.lo != null && p >= ans.lo && p <= ans.hi;
      const err = inZone ? 0 : Math.abs(p - ans.price) / ans.price * 100;
      return { err: err, text: 'Your level ' + PR.px(p) + (ans.lo != null ? ' · the zone is ' + PR.px(ans.lo) + ' to ' + PR.px(ans.hi) : ' · the rules\' level ' + PR.px(ans.price)) + (inZone ? ' (inside the zone).' : ' (' + err.toFixed(1) + '% away).') };
    }
    const l = task.answer;
    const e1 = Math.abs(at(user, l.a[0]) - l.a[1]) / l.a[1] * 100, e2 = Math.abs(at(user, l.b[0]) - l.b[1]) / l.b[1] * 100;
    const err = Math.max(e1, e2);
    return { err: err, text: 'At the start of the rules\' line your line is ' + e1.toFixed(1) + '% away, at the end ' + e2.toFixed(1) + '% away.' };
  }

  PR.register({
    id: 'draw', section: 'read', icon: '✏️', name: 'Drawing practice',
    desc: 'Draw support and resistance, necklines and triangle trendlines on real charts. See how close you got.',
    intro: 'Tap the chart to draw (one tap for a level, two taps for a sloping line). Then compare with the line the rules found. "Great" is within the tolerance shown, "close" within twice that.',
    render: function (el) {
      const st = { n: 0, great: 0 };
      el.innerHTML = '<div class="pbar"><span class="pscore"></span></div><div id="dw"></div>';
      const box = MP.ui.$('#dw', el);
      function next() {
        MP.ui.$('.pscore', el).textContent = st.n ? st.great + ' great out of ' + st.n : '';
        PR.loading(box);
        PR.pickEvent({ tf: '1d', before: 30, after: 0, indexFilter: function (p, k) { return IDX(p) && k !== 'f'; }, filter: function (ev) { return IDX(ev.p) && ev.k !== 'f' && tasksFor(ev).length; } })
          .then(function (got) { if (PR.here(box)) task(got, tasksFor(got.ev), 0); })
          .catch(function (e) { PR.fail(box, e); });
      }
      function task(got, tasks, ti) {
        const f = got.file, ev = got.ev, cs = f.cs, T = tasks[ti];
        const a = Math.max(0, ev.s - 25), b = Math.min(cs.length - 1, ev.e + 3);
        const pts = [];
        const base = { height: 280 };
        box.innerHTML = '<div class="game"><p class="q">' + esc(T.title) + '</p><p class="small muted">' + esc(T.how) + ' Tolerance: ' + T.tol + '%.</p>' +
          '<div class="svgwrap tap">' + MP.ui.svg(PR.spec(cs, a, b, base)) + '</div><div class="rp-ctrl"><button class="btn ghost small" data-act="undo">Undo</button></div><div id="dwf"></div></div>';
        const wrap = MP.ui.$('.svgwrap', box);
        function userShape() {
          if (T.kind === 'h') return { price: pts[0].price };
          return { a: [pts[0].i + a, pts[0].price], b: [pts[1].i + a, pts[1].price] };
        }
        function dot(pt) {
          const svgEl = MP.ui.$('svg', wrap);
          const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y); c.setAttribute('r', 5); c.setAttribute('fill', AMBER); c.setAttribute('class', 'udot');
          svgEl.appendChild(c);
        }
        wrap.onclick = function (e) {
          const svgEl = MP.ui.$('svg', wrap);
          const pt = PR.pointer(svgEl, e);
          if (pt.i < 0 || pt.i > b - a) return;
          if (T.kind === 'line' && pts.length === 1 && pt.i === pts[0].i) return; /* two different candles */
          pts.push(pt); dot(pt);
          if ((T.kind === 'h' && pts.length === 1) || pts.length === 2) done();
        };
        MP.ui.$('[data-act=undo]', box).onclick = function () {
          if (!pts.length || !wrap.onclick) return;
          pts.pop(); const d = MP.ui.$$('.udot', wrap); if (d.length) d[d.length - 1].remove();
        };
        function done() {
          wrap.onclick = null; wrap.classList.remove('tap');
          const u = userShape(), g = grade(T, u);
          const level = g.err <= T.tol ? 'great' : g.err <= 2 * T.tol ? 'close' : 'off';
          st.n++; if (level === 'great') st.great++;
          const ann = { height: 280, labels: ev.labels, hlines: [], lines: [], zones: [] };
          if (T.kind === 'h') {
            if (T.answer.lo != null) ann.zones.push({ lo: T.answer.lo, hi: T.answer.hi, text: 'Rules', color: '#2563eb', from: a });
            else ann.hlines.push({ price: T.answer.price, text: 'Rules', color: '#2563eb', from: a, dash: false });
            ann.hlines.push({ price: u.price, text: 'You', color: AMBER, from: a });
          } else {
            ann.lines.push({ a: T.answer.a, b: T.answer.b, text: 'Rules', color: '#2563eb' });
            ann.lines.push({ a: u.a, b: [T.answer.b[0], at(u, T.answer.b[0])], text: 'You', color: AMBER, dash: true });
          }
          const sp = PR.spec(cs, a, b, ann);
          wrap.innerHTML = MP.ui.svg(sp);
          PR.answer('draw', { ok: level !== 'off', xp: level === 'great' ? 5 : 2, topic: ev.p, key: 'draw:' + f.sym + ':' + ev.e + ':' + ti,
            card: { q: T.title, options: [], correct: 0, chosen: level === 'off' ? 1 : 0, spec: sp, explain: g.text } });
          const more = ti + 1 < tasks.length;
          MP.ui.$('#dwf', box).innerHTML = '<p class="' + (level === 'off' ? 'bad' : 'good') + '"><b>' + { great: 'Great!', close: 'Close.', off: 'Off.' }[level] + '</b> ' + esc(g.text) + '</p>' +
            '<details><summary>What the rules found</summary><p class="small">' + esc(ev.n) + '</p></details>' + PR.reveal(f, a, b) +
            '<button class="btn" data-act="dnext">' + (more ? 'Next line on this chart' : 'Next chart') + '</button>';
          MP.ui.$('[data-act=dnext]', box).onclick = function () { if (more) task(got, tasks, ti + 1); else next(); };
          MP.ui.$('.pscore', el).textContent = st.great + ' great out of ' + st.n;
          MP.ui.refresh();
        }
      }
      next();
    }
  });
})();
