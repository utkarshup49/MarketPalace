/* Lesson progress, saved as the 'progress' doc in MP.store. Shape:
   { topics: { <id>: { steps: {<stepId>: true}, revs: ['YYYY-MM-DD', ...], quizBest, quizTotal, drillBest, drillTotal } },
     xp, daily: { 'YYYY-MM-DD': xp }, dev: { <deviceId>: { xp, daily, v } }, badges: [ids], bestGame, games, dismissed } */
window.MP = window.MP || {};
(function () {
  /* All saving goes through MP.store (js/store.js) so sync can plug in. */
  /* Each browser gets its own id (device-local, never synced). XP is also
     kept per device in d.dev so that two devices used offline merge by
     adding their XP instead of one overwriting the other (js/sync.js). */
  let DEV = 'local';
  try {
    DEV = localStorage.getItem('marketpractice-device') || ('d' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    localStorage.setItem('marketpractice-device', DEV);
  } catch (e) { /* memory only */ }
  function migrate(d) {
    if (!d.dev) d.dev = {};
    if (!Object.keys(d.dev).length && (d.xp || d.daily)) d.dev[DEV] = { xp: d.xp || 0, daily: Object.assign({}, d.daily || {}), v: 1 };
    return d;
  }
  function load() { return migrate(MP.store.get('progress', {}) || {}); }
  function save(d) { MP.store.set('progress', d); }
  function fmt(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today() { return fmt(new Date()); }
  function daysBetween(a, b) {
    const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
    return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
  }
  function addDays(s, n) { const p = s.split('-').map(Number); const d = new Date(p[0], p[1] - 1, p[2] + n); return fmt(d); }
  function gain(d, n) {
    d.xp = Math.max(0, (d.xp || 0) + n);
    d.daily = d.daily || {};
    const t = today();
    d.daily[t] = Math.max(0, (d.daily[t] || 0) + n);
    migrate(d);
    const me = d.dev[DEV] = d.dev[DEV] || { xp: 0, daily: {}, v: 0 };
    me.daily = me.daily || {};
    me.xp = (me.xp || 0) + n;
    me.daily[t] = (me.daily[t] || 0) + n;
    me.v = (me.v || 0) + 1;
  }

  /* Spaced repetition: after your 1st revision come back in 1 day, then 3, 7,
     then every 15 days at most. The clock always restarts from your last tick,
     even if you revise early, and the gap never grows past MAX_GAP. */
  const INTERVALS = [1, 3, 7, 15];
  const MAX_GAP = 15;

  /* Levels by total XP. */
  const LEVELS = [
    [0, 'Chart rookie'], [60, 'Candle reader'], [150, 'Pattern spotter'], [300, 'Trend tracker'],
    [500, 'Setup hunter'], [800, 'Swing analyst'], [1200, 'Chart technician'], [1800, 'Market strategist']
  ];
  const DAILY_GOAL = 30;

  MP.progress = {
    INTERVALS: INTERVALS, MAX_GAP: MAX_GAP, DAILY_GOAL: DAILY_GOAL,
    today: today, addDays: addDays, daysBetween: daysBetween,
    all: load,
    topic: function (id) {
      const t = (load().topics || {})[id] || {};
      return { steps: t.steps || {}, revs: t.revs || [], quizBest: t.quizBest, quizTotal: t.quizTotal, drillBest: t.drillBest, drillTotal: t.drillTotal };
    },
    update: function (id, fn) {
      const d = load(); d.topics = d.topics || {};
      const t = d.topics[id] || { steps: {}, revs: [] };
      t.steps = t.steps || {}; t.revs = t.revs || [];
      fn(t, d, gain);
      d.topics[id] = t; save(d);
    },
    addXp: function (n) { const d = load(); gain(d, n); save(d); },
    set: function (k, v) { const d = load(); d[k] = v; save(d); },
    tickStep: function (id, step, on) {
      this.update(id, function (t, d) {
        if (on && !t.steps[step]) { t.steps[step] = true; gain(d, 5); }
        if (!on && t.steps[step]) { delete t.steps[step]; gain(d, -5); }
      });
    },
    saveScore: function (id, kind, score, total) {
      this.update(id, function (t, d) {
        const prev = t[kind + 'Best'] || 0;
        if (score === total && prev < total) gain(d, 20); /* first perfect score bonus */
        t[kind + 'Best'] = Math.max(prev, score); t[kind + 'Total'] = total;
      });
    },
    revise: function (id) {
      const day = today();
      this.update(id, function (t, d) { if (t.revs[t.revs.length - 1] !== day) { t.revs.push(day); gain(d, 15); } });
    },
    undoRevise: function (id) {
      const day = today();
      this.update(id, function (t, d) { if (t.revs[t.revs.length - 1] === day) { t.revs.pop(); gain(d, -15); } });
    },
    /* Revision status for a topic. */
    status: function (id) {
      const t = this.topic(id);
      const n = t.revs.length;
      if (!n) return { count: 0, since: null, gap: INTERVALS[0], dueIn: null, due: false, today: false, revs: [] };
      const last = t.revs[n - 1];
      const since = daysBetween(last, today());
      const gap = Math.min(INTERVALS[Math.min(n - 1, INTERVALS.length - 1)], MAX_GAP);
      return { count: n, last: last, since: since, gap: gap, dueIn: gap - since, due: since >= gap, overdue: since - gap,
        today: since === 0, next: addDays(last, gap), revs: t.revs };
    },
    /* Mastery stars 0-3: all steps ticked; quiz (and drill if any) perfect; revised 3+ times. */
    stars: function (id, stepCount, hasDrill, hasQuiz) {
      const t = this.topic(id);
      let s = 0;
      if (Object.keys(t.steps).length >= stepCount) s++;
      const quizOk = !hasQuiz || (t.quizTotal && t.quizBest === t.quizTotal);
      const drillOk = !hasDrill || (t.drillTotal && t.drillBest === t.drillTotal);
      if (quizOk && drillOk && (hasQuiz || hasDrill)) s++;
      if (t.revs.length >= 3) s++;
      return s;
    },
    level: function () {
      const xp = load().xp || 0;
      let i = 0; while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++;
      const cur = LEVELS[i], nxt = LEVELS[i + 1];
      return { n: i + 1, name: cur[1], xp: xp, from: cur[0], to: nxt ? nxt[0] : null, nextName: nxt ? nxt[1] : null,
        pct: nxt ? Math.round((xp - cur[0]) / (nxt[0] - cur[0]) * 100) : 100 };
    },
    todayXp: function () { return (load().daily || {})[today()] || 0; },
    /* Days in a row (ending today or yesterday) with any XP earned. */
    streak: function () {
      const daily = load().daily || {};
      let n = 0; const d = new Date();
      if (!daily[fmt(d)]) d.setDate(d.getDate() - 1);
      while (daily[fmt(d)]) { n++; d.setDate(d.getDate() - 1); }
      return n;
    },
    /* Last 7 days of XP, oldest first. */
    week: function () {
      const daily = load().daily || {}; const out = [];
      for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); out.push({ day: fmt(d), xp: daily[fmt(d)] || 0, label: 'SMTWTFS'[d.getDay()] }); }
      return out;
    }
  };
})();
