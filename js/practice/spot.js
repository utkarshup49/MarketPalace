/* Pattern spotting (tap the candle) and Speed rounds (name it in 5 seconds).
   Right answers are the candles the lesson rules (scripts/patterns.py) found. */
(function () {
  const PR = MP.practice;
  const esc = function (s) { return MP.ui.esc(s); };
  const DIRS = ['engulfing', 'harami', 'marubozu', 'inside-bar'];
  const ROUNDS = 10;

  /* Plain numbers for one candle, so a wrong tap can be compared with the rules. */
  function candleFacts(cs, i, trend) {
    const k = cs[i], rng = k.h - k.l || 1e-9, body = Math.abs(k.c - k.o);
    const up = k.h - Math.max(k.o, k.c), lo = Math.min(k.o, k.c) - k.l;
    const pr = i >= 8 ? (cs[i - 1].c - cs[i - 8].c) / cs[i - 8].c * 100 : null;
    const xb = function (v) { return body ? (v / body).toFixed(1) + '× the body' : 'body is almost zero'; };
    return 'That candle: body ' + Math.round(body / rng * 100) + '% of its range, upper shadow ' + xb(up) + ', lower shadow ' + xb(lo) +
      (pr != null && trend ? '; the 8 candles before it moved ' + (pr >= 0 ? '+' : '') + pr.toFixed(1) + '% (the rules need a 5% move for a prior trend on daily charts).' : '.');
  }
  function sameKind(a, b) { return a.p === b.p && (DIRS.indexOf(a.p) < 0 || a.d === b.d); }

  PR.register({
    id: 'spot', section: 'read', icon: '👆', name: 'Spot the pattern',
    desc: 'Tap the candle where a named pattern formed on a real chart. The rules check your tap.',
    intro: 'Tap (or click) any candle of the pattern. Remember the context rules: a hammer shape after a rise is not a hammer.',
    statLine: function (s) { return s.total ? Math.round(s.right / s.total * 100) + '% right · best ' + (s.best || 0) + '/' + ROUNDS : 'Not tried yet'; },
    render: function (el) {
      const opts = PR.CANDLE_IDS.map(function (p) { return '<option value="' + p + '">' + esc(PR.topicName(p)) + '</option>'; }).join('');
      el.innerHTML = '<div class="pbar"><label class="small">Pattern <select id="spp"><option value="">Mixed</option>' + opts + '</select></label><span class="pscore"></span></div><div id="sp"></div>';
      const st = { n: 0, right: 0, only: '' };
      const box = MP.ui.$('#sp', el);
      MP.ui.$('#spp', el).onchange = function () { st.only = this.value; st.n = 0; st.right = 0; next(); };
      function score() { MP.ui.$('.pscore', el).textContent = st.n ? st.right + ' / ' + st.n + ' (round of ' + ROUNDS + ')' : ''; }
      function next() {
        score();
        if (st.n >= ROUNDS) {
          const best = PR.finish('spot', st.right, ROUNDS);
          box.innerHTML = '<div class="result"><div class="big">' + st.right + ' / ' + ROUNDS + '</div><p>' + (best ? 'New best! ' : '') + 'Every miss is saved in your mistake journal.</p><button class="btn" data-act="again">Play again</button></div>';
          if (st.right >= 8) MP.ui.celebrate('Sharp eyes: ' + st.right + '/' + ROUNDS);
          MP.ui.$('[data-act=again]', box).onclick = function () { st.n = 0; st.right = 0; next(); };
          return;
        }
        PR.loading(box);
        PR.pickEvent({ tf: '1d', filter: function (ev) { return PR.CANDLE_IDS.indexOf(ev.p) >= 0 && (!st.only || ev.p === st.only); },
          indexFilter: function (p) { return PR.CANDLE_IDS.indexOf(p) >= 0 && (!st.only || p === st.only); }, before: 50, after: 1 })
          .then(function (got) { if (PR.here(box)) round(got); })
          .catch(function (e) { PR.fail(box, e); });
      }
      function round(got) {
        const f = got.file, ev = got.ev, cs = f.cs;
        const b = Math.min(cs.length - 1, ev.e + PR.rand(20)), a = Math.max(0, b - 49);
        const hits = f.events.filter(function (x) { return sameKind(x, ev) && x.s >= a && x.e <= b; });
        const name = PR.evName(ev);
        const q = 'Tap a candle of the <b>' + esc(name) + '</b>.' + (hits.length > 1 ? ' (There is more than one; any of them counts.)' : '');
        const base = PR.spec(cs, a, b, { height: 260 });
        box.innerHTML = '<div class="game pq"><p class="q">' + q + '</p><div class="svgwrap tap">' + MP.ui.svg(base) + '</div><div id="spf"></div></div>';
        const wrap = MP.ui.$('.svgwrap', box);
        wrap.onclick = function (e) {
          const svgEl = MP.ui.$('svg', wrap); if (!svgEl) return;
          const pt = PR.pointer(svgEl, e);
          const i = pt.i + a;
          if (pt.i < 0 || i > b) return;
          wrap.onclick = null; wrap.classList.remove('tap');
          const hit = hits.find(function (x) { return i >= x.s && i <= x.e; });
          const ok = !!hit;
          st.n++; if (ok) st.right++;
          const shown = PR.spec(cs, a, b, { height: 260, highlight: hits.map(function (x) { return [x.s, x.e]; }),
            labels: [{ i: i, text: ok ? '✓ You' : '✗ You', pos: 'below', color: ok ? '#16a34a' : '#e11d48' }] });
          wrap.innerHTML = MP.ui.svg(shown);
          const main = hit || hits[0];
          const explain = (ok ? '' : 'The rules found it in the shaded area. ' + candleFacts(cs, i, ['marubozu', 'inside-bar'].indexOf(ev.p) < 0) + ' ') + 'Rules saw: ' + esc(main.n.split('. ').slice(0, 2).join('. ')) + '.';
          PR.answer('spot', { ok: ok, topic: ev.p, key: 'spot:' + f.sym + ':' + main.e,
            card: { q: q, options: [], correct: 0, chosen: ok ? 0 : 1, explain: explain, spec: shown } });
          MP.ui.$('#spf', box).innerHTML = '<p class="' + (ok ? 'good' : 'bad') + '">' + (ok ? 'Correct. ' : 'Not that one. ') + explain + ' <a href="#' + ev.p + '" target="_blank">Rules</a></p>' +
            PR.reveal(f, a, b) + '<button class="btn" data-act="snext">' + (st.n < ROUNDS ? 'Next chart' : 'See score') + '</button>';
          MP.ui.$('[data-act=snext]', box).onclick = next;
          score(); MP.ui.refresh();
        };
      }
      next();
    }
  });

  /* ---------------- Speed rounds ---------------- */
  const SECS = 5, ROUND_Q = 15;
  PR.register({
    id: 'speed', section: 'drill', icon: '⚡', name: 'Speed rounds',
    desc: 'Name the pattern on a real chart in 5 seconds. 15 charts, beat your best.',
    statLine: function (s) { return s.best != null ? 'Best ' + s.best + '/' + ROUND_Q : 'Not tried yet'; },
    intro: 'Real candle patterns from Nifty 50 charts, shaded. You have 5 seconds for each; running out counts as wrong.',
    render: function (el) {
      el.innerHTML = '<div class="result"><p>15 charts · 5 seconds each</p><button class="btn big" data-act="go">Start</button></div>';
      MP.ui.$('[data-act=go]', el).onclick = start;
      function start() {
        PR.loading(el, 'Loading charts…');
        const syms = MP.ui.shuffle(MP.market.symbols('1d')).slice(0, 4);
        Promise.all(syms.map(function (s) { return MP.market.load(s, '1d'); })).then(function (files) {
          const pool = [];
          files.forEach(function (f) { f.events.forEach(function (ev) { if (PR.CANDLE_IDS.indexOf(ev.p) >= 0 && ev.q === 't' && ev.s >= 25) pool.push({ f: f, ev: ev }); }); });
          /* spread across patterns: at most 2 of the same */
          const per = {}, items = [];
          MP.ui.shuffle(pool).forEach(function (x) { const k = PR.evName(x.ev); if ((per[k] || 0) < 2 && items.length < ROUND_Q) { per[k] = (per[k] || 0) + 1; items.push(x); } });
          if (PR.here(el)) run(items);
        }).catch(function (e) { PR.fail(el, e); });
      }
      function run(items) {
        const st = { i: 0, right: 0, t0: Date.now(), missed: [] };
        let timer = null;
        function q() {
          if (!PR.here(el)) return;
          if (st.i >= items.length) return done();
          const x = items[st.i], cs = x.f.cs, ev = x.ev;
          const a = Math.max(0, ev.s - 20), b = ev.e;
          const sp = PR.spec(cs, a, b, { highlight: [[ev.s, ev.e]], height: 200, padR: 8 }); sp.axis = false;
          const nm = PR.nameOptions(ev, Math.random);
          el.innerHTML = '<div class="game"><div class="game-top"><span>' + (st.i + 1) + ' of ' + items.length + '</span><span>Score ' + st.right + '</span></div>' +
            '<div class="timer"><i></i></div><div class="svgwrap">' + MP.ui.svg(sp) + '</div><div id="spa"></div></div>';
          const bar = MP.ui.$('.timer i', el);
          requestAnimationFrame(function () { bar.style.transitionDuration = SECS + 's'; bar.style.width = '0%'; });
          const answered = function (k, ok) {
            clearTimeout(timer);
            if (ok) st.right++; else st.missed.push({ x: x, name: nm.options[nm.correct] });
            PR.answer('speed', { ok: ok, topic: ev.p, key: 'speed:' + x.f.sym + ':' + ev.e,
              card: { q: 'Which pattern is shaded?', options: nm.options, correct: nm.correct, chosen: k, spec: sp, explain: 'It was a <b>' + esc(PR.evName(ev)) + '</b>. ' + esc(ev.n.split('. ')[0]) + '.' } });
            st.i++;
            setTimeout(q, ok ? 350 : 900);
          };
          PR.choices(MP.ui.$('#spa', el), nm.options, nm.correct, answered);
          timer = setTimeout(function () {
            if (!PR.here(el)) return;
            MP.ui.$$('#spa .ans', el).forEach(function (b) { b.disabled = true; if (+b.dataset.k === nm.correct) b.classList.add('right'); });
            answered(-1, false);
          }, SECS * 1000);
        }
        function done() {
          const secs = Math.round((Date.now() - st.t0) / 1000);
          const best = PR.finish('speed', st.right, items.length);
          if (best && st.right >= 10) MP.ui.celebrate('New best: ' + st.right + '/' + items.length);
          el.innerHTML = '<div class="result"><div class="bigscore">' + st.right + ' / ' + items.length + '</div><p>' + secs + ' seconds' + (best ? ' · new best!' : ' · best ' + PR.stats('speed').best) + '</p><button class="btn" data-act="go">Play again</button></div>' +
            (st.missed.length ? '<h2>Missed</h2><div class="gal">' + st.missed.map(function (m) {
              const cs = m.x.f.cs, ev = m.x.ev;
              return '<figure class="fig"><figcaption><b>' + esc(m.name) + '</b></figcaption>' + MP.ui.svg(PR.spec(cs, Math.max(0, ev.s - 20), Math.min(cs.length - 1, ev.e + 5), { highlight: [[ev.s, ev.e]], height: 170 })) +
                '<p class="cap">' + esc(ev.n.split('. ').slice(0, 2).join('. ')) + '.</p></figure>';
            }).join('') + '</div>' : '');
          MP.ui.$('[data-act=go]', el).onclick = start;
          MP.ui.refresh();
        }
        q();
      }
    }
  });
})();
