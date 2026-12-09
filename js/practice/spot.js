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
  /* Timed: 15 charts at 5, 10 or 20 seconds each, a separate best for each time.
     Practice: no clock, as many charts as you like, the explanation after every answer. */
  const ROUND_Q = 15, TIMES = [5, 10, 20];
  function bestOf(sec) { return PR.stats('speed-' + sec).best; }
  /* A pool of real candle patterns from a few random stocks. */
  function loadPool(nSyms) {
    const syms = MP.ui.shuffle(MP.market.symbols('1d')).slice(0, nSyms || 4);
    return Promise.all(syms.map(function (s) { return MP.market.load(s, '1d'); })).then(function (files) {
      const pool = [];
      files.forEach(function (f) { f.events.forEach(function (ev) { if (PR.CANDLE_IDS.indexOf(ev.p) >= 0 && ev.q === 't' && ev.s >= 25) pool.push({ f: f, ev: ev }); }); });
      return MP.ui.shuffle(pool);
    });
  }
  /* Spread across patterns: at most `cap` of the same name. */
  function spread(pool, n, cap) {
    const per = {}, items = [];
    pool.forEach(function (x) { const k = PR.evName(x.ev); if ((per[k] || 0) < cap && items.length < n) { per[k] = (per[k] || 0) + 1; items.push(x); } });
    return items;
  }
  function qSpec(x) {
    const cs = x.f.cs, ev = x.ev;
    const sp = PR.spec(cs, Math.max(0, ev.s - 20), ev.e, { highlight: [[ev.s, ev.e]], height: 200, padR: 8 }); sp.axis = false;
    return sp;
  }
  function explainOf(x) { return 'It was a <b>' + esc(PR.evName(x.ev)) + '</b>. ' + esc(x.ev.n.split('. ').slice(0, 2).join('. ')) + '. <a href="#' + x.ev.p + '" target="_blank">Rules</a>'; }

  PR.register({
    id: 'speed', section: 'drill', icon: '⚡', name: 'Speed rounds',
    desc: 'Name the pattern on a real chart against the clock (5, 10 or 20 seconds), or practise with no clock.',
    statLine: function () {
      const b = TIMES.map(function (t) { const v = bestOf(t); return t + 's ' + (v != null ? v : '–'); });
      return 'Best: ' + b.join(' · ');
    },
    intro: 'Real candle patterns from Nifty 50 charts, shaded. Timed rounds have 15 charts; running out of time counts as wrong. Each time limit keeps its own best score.',
    render: function (el) {
      function menu() {
        el.innerHTML = '<div class="speedmenu">' + TIMES.map(function (t) {
          const v = bestOf(t);
          return '<button class="pmode" data-sec="' + t + '"><span class="pi">⏱️</span><b>' + t + ' seconds</b><span>15 charts, ' + t + ' seconds each.</span><em>' + (v != null ? 'Best ' + v + '/' + ROUND_Q : 'No best yet') + '</em></button>';
        }).join('') + '<button class="pmode" data-sec="0"><span class="pi">🧘</span><b>Practice, no clock</b><span>Take your time. See the explanation after every chart. Stop whenever you like.</span><em>' +
          (PR.stats('speed-practice').total ? PR.stats('speed-practice').total + ' answered' : 'Not tried yet') + '</em></button></div>';
        MP.ui.$$('[data-sec]', el).forEach(function (b) { b.onclick = function () { const sec = +b.dataset.sec; if (sec) timed(sec); else practice(); }; });
      }

      function timed(SECS) {
        PR.loading(el, 'Loading charts…');
        loadPool(4).then(function (pool) { if (PR.here(el)) run(spread(pool, ROUND_Q, 2)); }).catch(function (e) { PR.fail(el, e); });
        function run(items) {
          const st = { i: 0, right: 0, t0: Date.now(), missed: [] };
          let timer = null;
          function q() {
            if (!PR.here(el)) return;
            if (st.i >= items.length) return done();
            const x = items[st.i], ev = x.ev, sp = qSpec(x);
            const nm = PR.nameOptions(ev, Math.random);
            el.innerHTML = '<div class="game"><div class="game-top"><span>' + SECS + 's · ' + (st.i + 1) + ' of ' + items.length + '</span><span>Score ' + st.right + '</span></div>' +
              '<div class="timer"><i></i></div><div class="svgwrap">' + MP.ui.svg(sp) + '</div><div id="spa"></div></div>';
            const bar = MP.ui.$('.timer i', el);
            requestAnimationFrame(function () { requestAnimationFrame(function () { bar.style.transitionDuration = SECS + 's'; bar.style.width = '0%'; }); });
            const answered = function (k, ok) {
              clearTimeout(timer);
              bar.style.transitionDuration = '0s'; bar.style.width = getComputedStyle(bar).width;
              if (ok) st.right++; else st.missed.push({ x: x, name: nm.options[nm.correct] });
              PR.answer('speed-' + SECS, { ok: ok, topic: ev.p, key: 'speed:' + x.f.sym + ':' + ev.e,
                card: { q: 'Which pattern is shaded?', options: nm.options, correct: nm.correct, chosen: k, spec: sp, explain: explainOf(x) } });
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
            const prev = bestOf(SECS);
            const best = PR.finish('speed-' + SECS, st.right, items.length);
            if (best && st.right >= 10) MP.ui.celebrate('New ' + SECS + '-second best: ' + st.right + '/' + items.length);
            el.innerHTML = '<div class="result"><div class="bigscore">' + st.right + ' / ' + items.length + '</div><p>' + SECS + '-second round · ' + secs + ' seconds in total' +
              (best ? ' · <b>new best!</b>' + (prev != null ? ' (was ' + prev + ')' : '') : ' · best ' + bestOf(SECS)) + '</p>' +
              '<p><button class="btn" data-act="again">Play ' + SECS + 's again</button> <button class="btn ghost" data-act="menu">Change time</button></p></div>' +
              (st.missed.length ? '<h2>Missed</h2><div class="gal">' + st.missed.map(function (m) {
                const cs = m.x.f.cs, ev = m.x.ev;
                return '<figure class="fig"><figcaption><b>' + esc(m.name) + '</b></figcaption>' + MP.ui.svg(PR.spec(cs, Math.max(0, ev.s - 20), Math.min(cs.length - 1, ev.e + 5), { highlight: [[ev.s, ev.e]], height: 170 })) +
                  '<p class="cap">' + esc(ev.n.split('. ').slice(0, 2).join('. ')) + '.</p></figure>';
              }).join('') + '</div>' : '');
            MP.ui.$('[data-act=again]', el).onclick = function () { timed(SECS); };
            MP.ui.$('[data-act=menu]', el).onclick = menu;
            MP.ui.refresh();
          }
          q();
        }
      }

      function practice() {
        const st = { n: 0, right: 0, pool: [], used: {} };
        function more() { return loadPool(3).then(function (p) { st.pool = st.pool.concat(spread(p, 30, 3)); }); }
        function q() {
          if (!PR.here(el)) return;
          if (!st.pool.length) { PR.loading(el, 'Loading more charts…'); more().then(q).catch(function (e) { PR.fail(el, e); }); return; }
          const x = st.pool.shift(), ev = x.ev, sp = qSpec(x);
          const nm = PR.nameOptions(ev, Math.random);
          el.innerHTML = '<div class="game"><div class="game-top"><span>Practice · no clock</span><span>' + st.right + ' / ' + st.n + '</span></div>' +
            '<div class="svgwrap">' + MP.ui.svg(sp) + '</div><div id="spa"></div><div id="spf"></div>' +
            '<p class="small"><button class="btn ghost small" data-act="stop">Finish practice</button></p></div>';
          MP.ui.$('[data-act=stop]', el).onclick = finish;
          PR.choices(MP.ui.$('#spa', el), nm.options, nm.correct, function (k, ok) {
            st.n++; if (ok) st.right++;
            PR.answer('speed-practice', { ok: ok, topic: ev.p, key: 'speed:' + x.f.sym + ':' + ev.e,
              card: { q: 'Which pattern is shaded?', options: nm.options, correct: nm.correct, chosen: k, spec: sp, explain: explainOf(x) } });
            const cs = x.f.cs;
            MP.ui.$('#spf', el).innerHTML = '<p class="' + (ok ? 'good' : 'bad') + '">' + (ok ? 'Correct. ' : 'Not quite. ') + explainOf(x) + '</p>' +
              '<details><summary>What came next</summary>' + MP.ui.svg(PR.spec(cs, Math.max(0, ev.s - 20), Math.min(cs.length - 1, ev.e + 8), { highlight: [[ev.s, ev.e]], height: 170, dim: ev.e + 1 })) + '</details>' +
              '<button class="btn" data-act="pn">Next chart</button>';
            MP.ui.$('[data-act=pn]', el).onclick = q;
            MP.ui.$('.game-top span:last-child', el).textContent = st.right + ' / ' + st.n;
            MP.ui.refresh();
          });
        }
        function finish() {
          if (st.n) PR.finish('speed-practice', st.right, st.n);
          el.innerHTML = '<div class="result"><div class="bigscore">' + st.right + ' / ' + st.n + '</div><p>Practice finished' + (st.n ? ' · ' + Math.round(st.right / st.n * 100) + '% right' : '') + '.</p>' +
            '<p><button class="btn" data-act="menu">Back to speed rounds</button></p></div>';
          MP.ui.$('[data-act=menu]', el).onclick = menu;
          MP.ui.refresh();
        }
        q();
      }
      menu();
    }
  });
})();
