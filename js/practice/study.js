/* Failed pattern gallery and Multi-timeframe drill. */
(function () {
  const PR = MP.practice;
  const esc = function (s) { return MP.ui.esc(s); };

  /* ---------------- Failed pattern gallery ---------------- */
  /* Checklist points that were already missing ON the pattern day (no hindsight). */
  function warnings(f, ev) {
    if (PR.REVERSALS.indexOf(ev.p) < 0 || ev.sl == null || !PR.context) return [];
    const cx = PR.context(f, ev), w = [];
    if (!cx.strong) w.push('The pattern itself was imperfect (it only just passed a rule).');
    if (cx.volOk === false) w.push('Volume was below the 10-day average.');
    if (!cx.srOk) w.push('No ' + (cx.bull ? 'support' : 'resistance') + ' within 4% of the stop loss.');
    if (!cx.rrOk) w.push(cx.rr == null ? 'No earlier swing level to aim for, so no clear target.' : 'Reward to risk was only ' + cx.rr.toFixed(2) + ' (needs 1.5).');
    if (cx.above200 != null && cx.above200 !== cx.bull) w.push('It went against the long-term trend (close ' + (cx.bull ? 'below' : 'above') + ' the 200-day SMA).');
    if (!cx.rsiOk && !cx.macdOk) w.push('Neither RSI nor MACD confirmed it.');
    return w;
  }

  PR.register({
    id: 'failed', section: 'study', icon: '🧯', name: 'Failed pattern gallery',
    desc: 'Real patterns that did not work, what happened, and which warning signs were already there.',
    intro: 'Every pattern fails sometimes. Here a pattern "failed" when the next candle did not confirm it, or the stop loss was hit within 8 candles, or (chart patterns) price closed back through the stop. The warning signs use only what was visible on the pattern day.',
    render: function (el) {
      const opts = PR.CANDLE_IDS.concat(PR.CHART_IDS).filter(function (p) { return p !== 'support-resistance'; }).map(function (p) { return '<option value="' + p + '">' + esc(PR.topicName(p)) + '</option>'; }).join('');
      el.innerHTML = '<div class="pbar"><label class="small">Pattern <select id="gp"><option value="">All</option>' + opts + '</select></label>' +
        '<label class="small"><input type="checkbox" id="gt" checked> Only ones that looked textbook</label></div><div id="gal" class="gal"></div><p><button class="btn ghost" data-act="more">Show more</button></p>';
      const grid = MP.ui.$('#gal', el);
      let seen = {};
      function more() {
        const only = MP.ui.$('#gp', el).value, tb = MP.ui.$('#gt', el).checked;
        const all = MP.market.symbols('1d');
        const syms = MP.ui.shuffle(all.filter(function (s) { return !only || MP.market.count(s, '1d', function (p, k) { return p === only && k === 'f'; }); })).slice(0, 3);
        const btn = MP.ui.$('[data-act=more]', el); btn.disabled = true; btn.textContent = 'Loading…';
        Promise.all(syms.map(function (s) { return MP.market.load(s, '1d'); })).then(function (files) {
          if (!PR.here(grid)) return;
          const cards = [];
          files.forEach(function (f) {
            const list = f.events.filter(function (ev) {
              return ev.k === 'f' && (!only ? ev.p !== 'support-resistance' && ev.p !== 'doji' && ev.p !== 'spinning-top' : ev.p === only) && (!tb || ev.q !== 'i') && ev.s > 140 && ev.e + 15 < f.cs.length && !seen[f.sym + ev.e + ev.p];
            });
            /* variety: at most one card per pattern per stock */
            const used = {};
            MP.ui.shuffle(list).filter(function (ev) { if (used[ev.p]) return false; used[ev.p] = 1; return true; })
              .sort(function (x, y) { return (x.p === 'marubozu') - (y.p === 'marubozu'); }).slice(0, 2)
              .forEach(function (ev) { seen[f.sym + ev.e + ev.p] = 1; cards.push(card(f, ev)); });
          });
          grid.insertAdjacentHTML('beforeend', cards.join('') || '<p class="muted">Nothing new in these charts. Tap "Show more" again.</p>');
          btn.disabled = false; btn.textContent = 'Show more';
        }).catch(function (e) { PR.fail(grid, e); });
      }
      function card(f, ev) {
        const cs = f.cs, isChart = PR.CHART_IDS.indexOf(ev.p) >= 0;
        const a = isChart ? Math.max(0, ev.s - 20) : Math.max(0, ev.s - 30), b = Math.min(cs.length - 1, ev.e + (isChart ? 25 : 12));
        const ann = { highlight: [[ev.s, ev.e]], height: 200, lines: ev.lines, hlines: (ev.hlines || []).slice(), zones: ev.zones, labels: ev.labels, dim: ev.e + 1 };
        if (ev.sl != null) ann.hlines.push({ price: ev.sl, text: 'Stop', color: '#e11d48', from: ev.s });
        const w = warnings(f, ev);
        const tv = 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(f.info.tv || 'NSE:' + f.sym);
        return '<figure class="fig"><figcaption><b>' + esc(PR.evName(ev)) + '</b> · ' + esc(f.sym) + ' · ' + cs[ev.e].t + (ev.q === 'i' ? '<span class="badge info">imperfect</span>' : '') + '<span class="badge bad">failed</span></figcaption>' +
          MP.ui.svg(PR.spec(cs, a, b, ann)) + '<p class="cap">' + esc(ev.n) + ' <a href="' + tv + '" target="_blank" rel="noopener">Open on TradingView</a></p>' +
          (w.length ? '<div class="miss"><b>Warning signs on the day:</b><ul>' + w.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' :
            PR.REVERSALS.indexOf(ev.p) >= 0 ? '<div class="miss"><b>No warning signs:</b> the checklist passed. Even good setups fail; the stop loss is what keeps this a small loss.</div>' : '') + '</figure>';
      }
      MP.ui.$('[data-act=more]', el).onclick = more;
      MP.ui.$('#gp', el).onchange = MP.ui.$('#gt', el).onchange = function () { grid.innerHTML = ''; seen = {}; more(); };
      more();
    }
  });

  /* ---------------- Multi-timeframe drill ---------------- */
  /* Trend rule used in this drill: up = close above SMA 50 and SMA 20 above SMA 50; down = the mirror; else sideways. */
  function trendAt(cs, s20, s50, i) {
    const c = cs[i].c;
    if (s20[i] == null || s50[i] == null) return 1;
    return c > s50[i] && s20[i] > s50[i] ? 0 : c < s50[i] && s20[i] < s50[i] ? 2 : 1;
  }
  const TR = ['Uptrend', 'Sideways / mixed', 'Downtrend'];
  const ACT = ['Look for buys', 'Stay out and wait', 'Look for short sells'];
  function action(d, h) { return d === 0 && h === 0 ? 0 : d === 2 && h === 2 ? 2 : 1; }

  PR.register({
    id: 'mtf', section: 'read', icon: '🔭', name: 'Multi-timeframe',
    desc: 'The same stock on daily and hourly charts at the same moment. Do they agree, and what should you do?',
    intro: 'In this drill: <b>uptrend</b> = close above the 50 SMA and the 20 SMA above the 50; <b>downtrend</b> = the mirror; anything else is sideways. A common rule: trade in the direction of the bigger (daily) trend, and only when the smaller (hourly) chart agrees.',
    render: function (el) {
      PR.loading(el);
      const syms = MP.market.symbols('1h').filter(function (s) { return !MP.marketIndex.symbols[s].index || Math.random() < 0.5; });
      const sym = syms[PR.rand(syms.length)];
      Promise.all([MP.market.load(sym, '1d'), MP.market.load(sym, '1h')]).then(function (ff) {
        if (!PR.here(el)) return;
        const D = ff[0], H = ff[1];
        const dc = PR.closes(D.cs), hc = PR.closes(H.cs);
        const d20 = PR.sma(dc, 20), d50 = PR.sma(dc, 50), h20 = PR.sma(hc, 20), h50 = PR.sma(hc, 50);
        /* daily index = last COMPLETED day before the hourly candle's day (no look-ahead) */
        const dayIdx = {}; D.cs.forEach(function (c, i) { dayIdx[c.t] = i; });
        function dailyBefore(h) { const day = H.cs[h].t.slice(0, 10); let i = dayIdx[day]; if (i == null) { i = D.cs.length - 1; while (i > 0 && D.cs[i].t >= day) i--; } else i--; return i; }
        const want = PR.rand(3);
        let h = null, d = null;
        for (let tries = 0; tries < 500; tries++) {
          const hh = 120 + PR.rand(H.cs.length - 160), dd = dailyBefore(hh);
          if (dd < 100 || dd + 10 >= D.cs.length) continue;
          if (action(trendAt(D.cs, d20, d50, dd), trendAt(H.cs, h20, h50, hh)) === want || tries > 450) { h = hh; d = dd; break; }
        }
        if (h == null) throw new Error('Could not find a chart. Tap reload.');
        const dT = trendAt(D.cs, d20, d50, d), hT = trendAt(H.cs, h20, h50, h), act = action(dT, hT);
        const ov = function (s20, s50, a, b) { return [{ values: s20.slice(a, b + 1), color: '#ea580c' }, { values: s50.slice(a, b + 1), color: '#7c3aed' }]; };
        const da = d - 99, ha = h - 99;
        const dSpec = PR.spec(D.cs, da, d, { height: 200 }); dSpec.overlays = ov(d20, d50, da, d);
        const hSpec = PR.spec(H.cs, ha, h, { height: 200 }); hSpec.overlays = ov(h20, h50, ha, h);
        el.innerHTML = '<p class="small muted">Orange = SMA 20, purple = SMA 50. Both charts end at the same moment: the hourly chart ends ' + (H.cs[h].t.slice(11) === '15:15' ? 'at the close' : 'during the day') + ', the daily chart at the previous day\'s close.</p>' +
          '<div class="mtf"><figure class="fig"><figcaption><b>Daily</b></figcaption>' + MP.ui.svg(dSpec) + '</figure><figure class="fig"><figcaption><b>Hourly</b></figcaption>' + MP.ui.svg(hSpec) + '</figure></div>' +
          '<div class="game"><p class="q">1. Daily trend?</p><div id="m1"></div><div id="m2"></div><div id="m3"></div><div id="mf"></div></div>';
        const res = [];
        function ask(sel, q, opts, correct, topic, then) {
          const box = MP.ui.$(sel, el);
          if (q) box.innerHTML = '<p class="q">' + q + '</p><div></div>';
          PR.choices(q ? box.lastChild : box, opts, correct, function (k, ok) {
            res.push(ok);
            PR.answer('mtf', { ok: ok, topic: topic, key: 'mtf:' + sym + ':' + h + ':' + sel, card: { q: q || 'Daily trend?', options: opts, correct: correct, chosen: k, spec: sel === '#m2' ? hSpec : dSpec,
              explain: 'Daily: ' + TR[dT] + '. Hourly: ' + TR[hT] + '. So: ' + ACT[act] + '.' } });
            then();
          });
        }
        ask('#m1', null, TR, dT, 'moving-averages', function () {
          ask('#m2', '2. Hourly trend?', TR, hT, 'moving-averages', function () {
            ask('#m3', '3. So, for a swing trade?', ACT, act, 'multi-timeframe', reveal);
          });
        });
        function reveal() {
          const de = Math.min(D.cs.length - 1, d + 10), he = Math.min(H.cs.length - 1, h + 35);
          const d2 = PR.spec(D.cs, da, de, { height: 200, dim: d + 1 }); d2.overlays = ov(d20, d50, da, de);
          const h2 = PR.spec(H.cs, ha, he, { height: 200, dim: h + 1 }); h2.overlays = ov(h20, h50, ha, he);
          const mv = (D.cs[de].c - H.cs[h].c) / H.cs[h].c * 100;
          MP.ui.$('#mf', el).innerHTML = '<p>Daily: <b>' + TR[dT] + '</b>. Hourly: <b>' + TR[hT] + '</b>. ' + (act === 1 ? 'They do not line up, so the rule says wait.' : 'Both agree, so the rule says ' + ACT[act].toLowerCase() + '.') +
            ' Over the next 10 days the price moved ' + (mv >= 0 ? '+' : '') + mv.toFixed(1) + '%.</p><div class="mtf"><figure class="fig"><figcaption><b>Daily, then 10 more days</b></figcaption>' + MP.ui.svg(d2) + '</figure>' +
            '<figure class="fig"><figcaption><b>Hourly, then 35 more hours</b></figcaption>' + MP.ui.svg(h2) + '</figure></div>' + PR.reveal(H, ha, h) +
            '<button class="btn" data-act="mnext">Next stock</button>';
          MP.ui.$('[data-act=mnext]', el).onclick = function () { PR.render(MP.ui.$('#main'), PR.modes.find(function (x) { return x.id === 'mtf'; })); };
          if (res.every(Boolean)) MP.progress.addXp(5);
          MP.ui.refresh();
        }
      }).catch(function (e) { PR.fail(el, e); });
    }
  });
})();
