/* MP.track: one call for every answered question, anywhere on the site.

     MP.track.answer({
       topic:  'hammer',           topic id it tests (MP.topics id), or a free tag
       ok:     true | false,
       source: 'quiz' | 'drill' | 'practice' | 'replay' | ... (where it was asked)
       key:    'quiz:hammer:3',    stable id of the question, so repeats merge
       card:   { q, options, correct, explain, spec, chosen }   (needed when ok is false)
     })

   It does two things:
   1. Adds the result to the answer log (store doc 'answers'):
        { 'YYYY-MM-DD': { <topic>: [right, total] } }
      which feeds the weekly accuracy report.
   2. If the answer was wrong, saves the question in the mistake journal
      (store doc 'mistakes'), where it comes back for review on a spaced
      schedule: 1 day, 3 days, 7 days, 15 days. Getting it right 3 reviews in
      a row marks it fixed; a wrong review starts it again from 1 day.

   card.spec must be plain JSON (a chart spec with candle objects), or leave it
   out and give card.ref = {type:'quiz'|'variant', topic, i} so the site can
   rebuild a built-in question. */
window.MP = window.MP || {};
(function () {
  const S = MP.store;
  const GAPS = [1, 3, 7, 15];
  const FIXED_AFTER = 3;
  const MAX_MISTAKES = 150;
  const KEEP_DAYS = 400;

  function fmt(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today() { return fmt(new Date()); }
  function addDays(s, n) { const p = s.split('-').map(Number); return fmt(new Date(p[0], p[1] - 1, p[2] + n)); }

  function logAnswer(topic, ok, source) {
    const day = today();
    S.update('answers', {}, function (a) {
      a[day] = a[day] || {};
      const k = topic || 'other';
      const r = a[day][k] || [0, 0];
      r[0] += ok ? 1 : 0; r[1] += 1;
      a[day][k] = r;
      if (source) { const sk = '@' + source; const s = a[day][sk] || [0, 0]; s[0] += ok ? 1 : 0; s[1] += 1; a[day][sk] = s; }
      const cut = addDays(day, -KEEP_DAYS);
      Object.keys(a).forEach(function (d) { if (d < cut) delete a[d]; });
      return a;
    });
  }

  function addMistake(o) {
    const day = today();
    const key = o.key || (o.source + ':' + o.topic + ':' + String((o.card && o.card.q) || '').slice(0, 80));
    S.update('mistakes', [], function (list) {
      let m = list.find(function (x) { return x.key === key; });
      if (!m) {
        m = { key: key, topic: o.topic, source: o.source, first: day, times: 0, reviews: [] };
        list.unshift(m);
      }
      m.card = o.card || m.card;
      m.times += 1; m.last = day; m.box = 0; m.next = addDays(day, GAPS[0]); m.fixed = false;
      /* Keep the newest; drop the oldest fixed ones first. */
      while (list.length > MAX_MISTAKES) {
        let i = -1; for (let k = list.length - 1; k >= 0; k--) if (list[k].fixed) { i = k; break; }
        list.splice(i >= 0 ? i : list.length - 1, 1);
      }
      return list;
    });
  }

  MP.track = {
    GAPS: GAPS, FIXED_AFTER: FIXED_AFTER,
    answer: function (o) {
      logAnswer(o.topic, !!o.ok, o.source);
      if (!o.ok && !o.noJournal) addMistake(o);
    },
    /* Result of reviewing a journal entry. */
    review: function (key, ok) {
      const day = today();
      let out = null;
      S.update('mistakes', [], function (list) {
        const m = list.find(function (x) { return x.key === key; });
        if (!m) return list;
        m.reviews.push({ day: day, ok: !!ok });
        if (m.reviews.length > 20) m.reviews = m.reviews.slice(-20);
        if (ok) {
          m.box = (m.box || 0) + 1;
          if (m.box >= FIXED_AFTER) { m.fixed = true; m.fixedOn = day; m.next = null; }
          else m.next = addDays(day, GAPS[Math.min(m.box, GAPS.length - 1)]);
        } else {
          m.box = 0; m.times += 1; m.last = day; m.next = addDays(day, GAPS[0]);
        }
        out = m;
        return list;
      });
      const mm = out; if (mm) logAnswer(mm.topic, ok, 'review');
      return out;
    },
    remove: function (key) { S.update('mistakes', [], function (l) { return l.filter(function (x) { return x.key !== key; }); }); },
    mistakes: function () { return S.get('mistakes', []); },
    dueMistakes: function () { const d = today(); return this.mistakes().filter(function (m) { return !m.fixed && m.next && m.next <= d; }); },
    answers: function () { return S.get('answers', {}); }
  };
})();
