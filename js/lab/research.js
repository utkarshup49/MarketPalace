/* Research tab of the Lab (lab.html#research...). Shows the technical-only study of the screener in
   data/research/study.js (built by scripts/research/). Nothing here changes the screener itself.
   Routes:
     #research             summary: the answers in plain words
     #research/signals     how the current screener's four lists did, point by point
     #research/factors     which chart facts went with take-profit hits (and which did not)
     #research/checklist   the proposed checklist, tested on years it never saw
     #research/how         method and limits */
window.MP = window.MP || {};
(function () {
  const X = MP.research;
  const esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  const R = function (v) { return v == null ? '–' : '<span class="num ' + (v > 0.005 ? 'up' : v < -0.005 ? 'dn' : '') + '">' + (v > 0 ? '+' : '') + v.toFixed(2) + 'R</span>'; };
  const Pc = function (v, d) { return v == null ? '–' : '<span class="num ' + (v > 0.005 ? 'up' : v < -0.005 ? 'dn' : '') + '">' + (v > 0 ? '+' : '') + v.toFixed(d == null ? 2 : d) + '%</span>'; };
  const W = function (v) { return v == null ? '–' : '<span class="num">' + (v * 100).toFixed(1) + '%</span>'; };
  const N = function (v) { return v == null ? '–' : '<span class="num">' + Number(v).toLocaleString('en-IN') + '</span>'; };
  const NAMES = { buyBounce: 'Buy: bounce at support', buyBreak: 'Buy: breakout', sellBounce: 'Sell: rejected at resistance', sellBreak: 'Sell: breakdown' };
  const LISTS = ['buyBounce', 'buyBreak', 'sellBounce', 'sellBreak'];
  const PNAME = { pattern: 'Candle pattern', trend: 'Trend before', volume: 'Volume', rsi: 'RSI zone', macd: 'MACD agrees', ema: 'EMA agrees', rr: 'Reward to risk ≥ 1.5', big: 'Long-term average' };

  function sub(active) {
    const t = [['research', 'Summary'], ['research/signals', 'Current signals'], ['research/factors', 'What predicts'], ['research/checklist', 'New checklist'], ['research/how', 'Method']];
    return '<div class="lseg rseg">' + t.map(function (x) { return '<a href="#' + x[0] + '" class="' + (x[0] === active ? 'on' : '') + '">' + x[1] + '</a>'; }).join('') + '</div>';
  }
  function head(active, title, lead) {
    return '<div class="tp lab research"><div class="crumb">Lab · Research</div><h1>' + title + '</h1>' + (lead ? '<p class="sub">' + lead + '</p>' : '') + sub(active);
  }
  function cmp(name) { return X.compare.filter(function (c) { return c.name === name; })[0]; }
  /* heat cell: blue = better than the average stock, orange = worse (same colours as the settings heatmaps) */
  function heat(v, scale) {
    if (v == null) return '<td class="hx few"></td>';
    const a = Math.min(1, Math.abs(v) / (scale || 0.1));
    const bg = v >= 0 ? 'rgba(37,99,235,' + (0.08 + 0.72 * a).toFixed(2) + ')' : 'rgba(234,88,12,' + (0.08 + 0.72 * a).toFixed(2) + ')';
    return '<td class="hx' + (a > 0.6 ? ' dark' : '') + '" style="background:' + bg + '" title="' + (v > 0 ? '+' : '') + v.toFixed(3) + 'R vs the average stock that day">' + (v > 0 ? '+' : '') + v.toFixed(2) + '</td>';
  }

  /* ---------- summary ---------- */
  function summary(main) {
    const M = X.meta, nb = cmp('New buy checklist'), ns = cmp('New sell checklist'), cb = cmp('Current: Buy: breakout'), cbo = cmp('Current: Buy: bounce at support'), any = cmp('Any liquid stock (buy)');
    const rb = X.real.buyBreak || {}, rbo = X.real.buyBounce || {}, rsb = X.real.sellBreak || {};
    const exNew = (X.exits.new || {}).test || [], exAll = (X.exits.all || {}).test || [], exBrk = (X.exits.buyBreak || {}).test || [];
    const ex = function (arr, s, t) { const r = arr.filter(function (x) { return x[0] === s && x[1] === t; })[0]; return r ? r[2] : null; };
    let h = head('research', 'Does the screener\'s checklist work?',
      'A technical-only study (no news) of every liquid NSE stock on every trading day from ' + esc(M.from) + ' to ' + esc(M.to) + ': ' + N(M.rows) + ' stock-days, ' + N(M.stocks) + ' stocks. Each signal is followed for ' + M.horizon + ' sessions after it, bought or sold at the next day\'s open, with ' + M.cost.toFixed(2) + '% charges and slippage per trade. Rules were chosen on 2019–2023 and then tested on 2024–2026, which the rule search never used.');
    h += '<div class="tiles">' +
      '<div class="tile"><span>Current "Buy: breakout" list, 2024–26</span><b>' + R(cb.test.R) + '</b><span>' + W(cb.test.up) + ' were higher after 15 sessions</span></div>' +
      '<div class="tile"><span>Current "Buy: bounce" list, 2024–26</span><b>' + R(cbo.test.R) + '</b><span>' + W(cbo.test.up) + ' were higher after 15 sessions</span></div>' +
      '<div class="tile"><span>Any liquid stock, same rules</span><b>' + R(any.test.R) + '</b><span>' + W(any.test.up) + ' higher after 15 sessions</span></div>' +
      '<div class="tile"><span>Proposed buy checklist, 2024–26</span><b>' + R(nb.test.R) + '</b><span>' + R(nb.test.x) + ' better than the average stock</span></div>' +
      '</div><p class="small muted">R = profit or loss per trade as a multiple of the money risked, with a target 2 ATR above the entry and a stop 1 ATR below (ATR = the stock\'s average daily range), exit after 15 sessions if neither is hit. Same exits for every row, so only the stock choice differs.</p>';
    h += '<h2>What the study found</h2><ol class="finds">' +
      '<li><b>You are right: the current checklist has no edge.</b> Its two buy lists did worse than buying any liquid stock on the same days, in the older years and in 2024–26. In the real picks of the last three months, ' + W(rb.up15) + ' of breakout picks and ' + W(rbo.up15) + ' of bounce picks were higher 15 sessions later; ' + W(rsb.up15) + ' of the breakdown (sell) picks had fallen as hoped. <a href="#research/signals">Details</a></li>' +
      '<li><b>Why breakouts fail: they buy the spike day.</b> A breakout pick is usually a big up day on heavy volume, closing near the high, with RSI above 60. Across all stocks, that kind of day was followed by a give-back over the next 2–3 weeks more often than by a follow-through. The points that make a breakout "score high" (volume, RSI, MACD) made it worse, so the highest-scoring picks did worst in 2019–23 and no better in 2024–26. <a href="#research/signals">Points table</a></li>' +
      '<li><b>What did go with take-profit hits: strong stocks that are resting.</b> The facts that helped in both periods were long-term strength (big gains over 3–12 months, close to the 52-week high, above the 200-day average) together with a quiet last week (no big up day, volume below average). For sell trades: badly broken stocks (25%+ below the 52-week high, downtrend) right after a sharp relief rally on heavy volume. <a href="#research/factors">Factor tables</a></li>' +
      '<li><b>There is no "guaranteed take profit".</b> How often the target is hit is mostly set by how far the target and stop are, not by the stock. The best checklist raised the take-profit rate from ' + W(any.test.tp) + ' to ' + W(nb.test.tp) + ' on 2024–26 at 2 ATR target and 1 ATR stop. Small, but the checklist beat the average stock in every single year from 2019 to 2026. <a href="#research/checklist">Year by year</a></li>' +
      '<li><b>Tight stops cost the most.</b> A 1 ATR stop gets hit by normal noise within 15 sessions about 6 times in 10. On the proposed buy checklist, a 3 ATR stop with a 3 ATR target made ' + Pc(ex(exNew, 3, 3)) + ' per trade on 2024–26, against ' + Pc(ex(exNew, 1, 2)) + ' with 1 ATR stop / 2 ATR target. The same 3/3 exit on any stock made ' + Pc(ex(exAll, 3, 3)) + ', and on the current breakout picks ' + Pc(ex(exBrk, 3, 3)) + '. <a href="#research/checklist">Exit table</a></li>' +
      '<li><b>2024–26 was hard for every swing buyer.</b> The average liquid stock lost money with any stop and target in those years. The proposed checklist lost much less than the current lists, but it did not turn a profit with tight stops. Treat it as a better filter, not a money machine.</li>' +
      '<li><b>A warning about luck.</b> When the same search was run on 2019–2021 only, it picked different facts (quiet, beaten-down stocks) and those failed in 2022–2023. The momentum facts used here are ones that finance research has documented for decades in many markets, India included, which is why they are trusted more than the first search. <a href="#research/how">Method and limits</a></li>' +
      '</ol>';
    h += '<h2>The proposed checklists</h2><div class="lgrid2">' + ruleCard('Buy: strong stock, resting', X.newL, 'L', nb) + ruleCard('Sell: relief rally in a broken stock', X.newS, 'S', ns) + '</div>' +
      '<p class="small muted">The sell checklist is weaker and needs futures to hold a short overnight in India (cash-market shorts must close the same day). A screener built on these rules can come next if you want it.</p>';
    main.innerHTML = h + '</div>';
  }
  function ruleCard(title, C, side, c) {
    return '<div class="vcard ok"><div class="big"><b>' + esc(title) + '</b></div><ol class="rlist">' + C.rules.map(function (r) { return '<li>' + esc(r[1]) + '</li>'; }).join('') + '</ol>' +
      '<p class="small">2024–26 (unseen): ' + N(c.test.n) + ' signals, take profit ' + W(c.test.tp) + ', ' + R(c.test.R) + ' per trade, ' + R(c.test.x) + ' vs the average stock. 2019–23: ' + R(c.train.R) + ', ' + R(c.train.x) + ' vs average.</p></div>';
  }

  /* ---------- current signals ---------- */
  function signals(main) {
    const yrs = Object.keys(X.signals.buyBreak).filter(function (k) { return /^\d{4}$/.test(k); });
    let h = head('research/signals', 'How the current screener\'s lists did',
      'The daily checklist was replayed on every past day exactly as the screener runs it (top 10 per list, score 5+ of 9, RSI point required), using only the candles up to that day. A stock that stays on a list for days counts once. Weekly lists are not part of this study.');
    h += '<h2>Your real picks, last three months</h2><p class="small">Daily picks the screener actually saved from ' + esc(X.realMeta.from) + ' to ' + esc(X.realMeta.to) + ' (most from its backfill), followed from the pick-day close. "Right way" = up for a buy, down for a sell. Target and stop are the ones shown on the pick card.</p>' +
      '<div class="tblw"><table class="ltbl"><tr><th>List</th><th>Picks</th><th>Right way after 10 sessions</th><th>Avg move, 10</th><th>Right way after 15</th><th>Avg move, 15</th><th>Target hit first</th><th>Stop hit first</th></tr>' +
      LISTS.map(function (k) { const r = X.real[k] || {}; return '<tr><th>' + NAMES[k] + '</th><td class="num">' + N(r.n) + '</td><td>' + W(r.up10) + '</td><td>' + Pc(r.m10) + '</td><td>' + W(r.up15) + '</td><td>' + Pc(r.m15) + '</td><td>' + W(r.tp) + '</td><td>' + W(r.sl) + '</td></tr>'; }).join('') +
      '</table></div><p class="small muted">Avg move is in the trade\'s direction, before charges. Three months is a short window: the eight-year replay below is the better guide.</p>';
    h += '<h2>Eight years of replayed picks</h2><p class="small">Same exits for everything: entry next open, target 2 ATR, stop 1 ATR, out after 15 sessions. "Own levels" uses the stop and target the screener printed instead. "Any stock" = every liquid stock on the same days, same direction.</p>';
    LISTS.forEach(function (k) {
      const S = X.signals[k];
      h += '<h3>' + NAMES[k] + ' <small class="muted">(' + (S.perDay || 0).toFixed(1) + ' new picks a day)</small></h3><div class="tblw"><table class="ltbl"><tr><th>Years</th><th>Picks</th><th>Right way after 15</th><th>Avg move</th><th>Take profit</th><th>Avg R</th><th class="sep">Own levels: TP</th><th>Own levels: avg R</th><th class="sep">Any stock: avg R</th><th>Any stock: move</th></tr>' +
        ['train', 'test'].concat(yrs).map(function (p) {
          const s = S[p]; if (!s) return '';
          const lab = p === 'train' ? '<b>2019–23 (fit years)</b>' : p === 'test' ? '<b>2024–26 (unseen)</b>' : p;
          return '<tr' + (p === 'test' ? ' class="first"' : '') + '><th>' + lab + '</th><td class="num">' + N(s.n) + '</td><td>' + W(s.up) + '</td><td>' + Pc(s.mv) + '</td><td>' + W(s.tp) + '</td><td>' + R(s.R) + '</td><td class="sep">' + W(s.otp) + '</td><td>' + R(s.oR) + '</td><td class="sep">' + R(s.base.R) + '</td><td>' + Pc(s.base.mv) + '</td></tr>';
        }).join('') + '</table></div>';
    });
    h += '<h2>Do the checklist points help?</h2><p class="small">Every stock in a setup\'s zone (before the top-10 cut), split by whether a point passed. Numbers are R versus the average stock on the same day: blue = better, orange = worse. A point that helps should be bluer with it than without it, in both periods.</p>';
    LISTS.forEach(function (k) {
      const P = X.points[k];
      h += '<h3>' + NAMES[k] + '</h3><div class="tblw"><table class="ltbl heatt"><tr><th>Point</th><th>Passes</th><th colspan="2">With the point</th><th colspan="2" class="sep">Without</th></tr><tr><th></th><th></th><th>2019–23</th><th>2024–26</th><th class="sep">2019–23</th><th>2024–26</th></tr>' +
        P.pts.map(function (r) { return '<tr><th>' + esc(PNAME[r[0]] || r[0]) + '</th><td class="num">' + W(r[1]) + '</td>' + heat(r[2], 0.08) + heat(r[3], 0.08) + heat(r[4], 0.08).replace('<td class="hx', '<td class="sep hx') + heat(r[5], 0.08) + '</tr>'; }).join('') + '</table></div>';
      const sc = Object.keys(P.score.train).sort(function (a, b) { return a - b; });
      h += '<div class="tblw"><table class="ltbl heatt"><tr><th>Score (of 9)</th>' + sc.map(function (s) { return '<th>' + s + '</th>'; }).join('') + '</tr>' +
        ['train', 'test'].map(function (p) { return '<tr><th>' + (p === 'train' ? '2019–23' : '2024–26') + '</th>' + sc.map(function (s) { const v = P.score[p][s]; return v && v[0] >= 200 ? heat(v[1], 0.15) : '<td class="hx few" title="' + (v ? v[0] : 0) + ' signals: too few">' + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
    });
    h += '<p class="small muted">The screener\'s chart-pattern bonus (double bottoms, flags) is not replayed here: those finders are too slow to run on 8 years of every stock. Only candle patterns count for the pattern point.</p>';
    main.innerHTML = h + '</div>';
  }

  /* ---------- factors ---------- */
  function factors(main) {
    let h = head('research/factors', 'What predicts a take-profit hit?',
      'Every liquid stock on every day, sorted into five equal groups by one chart fact (group edges set on 2019–23). Each cell is the average R of a buy (or sell) with target 2 ATR and stop 1 ATR, minus the average of all stocks that day. So the market\'s mood is taken out: only the stock choice counts.');
    h += '<p class="small"><span class="sw pos"></span> better than the average stock <span class="sw neg"></span> worse. A fact is useful when its colours line up the same way in both periods. The verdict compares the top two groups with the bottom two. Hover a cell for the exact number.</p>';
    const verdict = function (f, s) {
      const a = f.train[s], b = f.test[s];
      const tilt = function (x) { return (x[3] + x[4]) / 2 - (x[0] + x[1]) / 2; };   /* top two groups minus bottom two */
      const sa = tilt(a), sb = tilt(b);
      if (Math.abs(sa) >= 0.02 && Math.abs(sb) >= 0.02 && sa * sb > 0) return ['ok', sa > 0 ? 'Higher is better, both' : 'Lower is better, both'];
      if (Math.abs(sa) >= 0.02 && Math.abs(sb) >= 0.02) return ['bad', 'Flipped'];
      return ['grey', 'Weak'];
    };
    const fmt = function (f, v) { return f.unit === 'pct' ? (v * 100).toFixed(1) + '%' : f.unit === 'x' ? v.toFixed(2) + 'x' : v.toFixed(2); };
    ['L', 'S'].forEach(function (s) {
      h += '<h2>' + (s === 'L' ? 'For buy trades' : 'For sell (short) trades') + '</h2><div class="tblw"><table class="ltbl heatt"><tr><th>Fact (group edges)</th><th colspan="5">2019–23 (lowest → highest group)</th><th colspan="5" class="sep">2024–26</th><th class="sep">Verdict</th></tr>' +
        X.factors.map(function (f) {
          const v = verdict(f, s);
          return '<tr><th>' + esc(f.name) + '<br><small class="muted">' + f.q.map(function (q) { return fmt(f, q); }).join(' · ') + '</small></th>' + f.train[s].map(function (x) { return heat(x, 0.1); }).join('') +
            f.test[s].map(function (x, i) { return i ? heat(x, 0.1) : heat(x, 0.1).replace('<td class="hx', '<td class="sep hx'); }).join('') + '<td class="sep"><span class="lchip ' + v[0] + '">' + v[1] + '</span></td></tr>';
        }).join('') + '</table></div>';
    });
    h += '<h2>Yes/no facts (buy trades)</h2><div class="tblw"><table class="ltbl"><tr><th>Fact</th><th colspan="2">2019–23: avg R (vs average)</th><th colspan="2" class="sep">2024–26</th></tr><tr><th></th><th>Yes</th><th>No</th><th class="sep">Yes</th><th>No</th></tr>' +
      X.factorsBool.map(function (b) { const c = function (x) { return R(x[0]) + ' <small>(' + (x[1] > 0 ? '+' : '') + (x[1] || 0).toFixed(2) + ')</small>'; };
        return '<tr><th>' + esc(b.name) + '</th><td>' + c(b.train.yes) + '</td><td>' + c(b.train.no) + '</td><td class="sep">' + c(b.test.yes) + '</td><td>' + c(b.test.no) + '</td></tr>'; }).join('') +
      '</table></div><p class="small muted">Nifty above its 200-day average did not help buys in a steady way (it even flipped in 2024–26), so the proposed checklist has no market filter.</p>';
    h += '<h2>How to read it</h2><ul class="small"><li><b>Short-term spikes</b> (big last day, 1-week gain, far above the 20-day average, heavy volume, close at the day\'s high): worst group for buys in 2019–23, neutral to bad in 2024–26. These are exactly the breakout days.</li>' +
      '<li><b>Long-term strength</b> (3, 6 and 12-month gains, distance to the 52-week high): the top groups beat the bottom groups in both periods. The edge was larger in 2024–26.</li>' +
      '<li><b>RSI on its own</b> told little: the middle groups did best in 2019–23, the top ones in 2024–26.</li>' +
      '<li>Differences are small, a few hundredths of R per trade. Picking stocks by chart facts nudges the odds; it does not make a trade safe.</li></ul>';
    main.innerHTML = h + '</div>';
  }

  /* ---------- new checklist ---------- */
  function checklist(main) {
    const nb = cmp('New buy checklist');
    let h = head('research/checklist', 'A better checklist, tested on unseen years',
      'Rules were picked on 2019–23 only, by adding one fact at a time that raised the average result in every year, then rounded to plain numbers. 2024–26 was used once, to grade them. A stock that keeps qualifying counts once per two weeks.');
    [['Buy: strong stock, resting', X.newL, 'L'], ['Sell: relief rally in a broken stock', X.newS, 'S']].forEach(function (z) {
      const C = z[1], base = C.base;
      h += '<h2>' + esc(z[0]) + '</h2><p class="small">Each row adds one rule to the rows above it. "vs avg" = R minus the average liquid stock on the same days.</p><div class="tblw"><table class="ltbl"><tr><th>Rule added</th><th colspan="5">2019–23 (fit)</th><th colspan="5" class="sep">2024–26 (unseen)</th></tr>' +
        '<tr><th></th><th>Per day</th><th>Signals</th><th>Take profit</th><th>Avg R</th><th>vs avg</th><th class="sep">Per day</th><th>Signals</th><th>Take profit</th><th>Avg R</th><th>vs avg</th></tr>' +
        '<tr class="bh"><th>Any liquid stock</th><td></td><td></td><td>' + W(base.train.tp) + '</td><td>' + R(base.train.R) + '</td><td></td><td class="sep"></td><td></td><td>' + W(base.test.tp) + '</td><td>' + R(base.test.R) + '</td><td></td></tr>' +
        C.steps.map(function (s, i) { return '<tr' + (i === C.steps.length - 1 ? ' class="first"' : '') + '><th>' + (i + 1) + '. ' + esc(C.rules[i][1]) + '</th>' + ['train', 'test'].map(function (p, j) { const x = s[p]; return '<td class="num' + (j ? ' sep' : '') + '">' + (x.perDay || 0).toFixed(1) + '</td><td class="num">' + N(x.n) + '</td><td>' + W(x.tp) + '</td><td>' + R(x.R) + '</td><td>' + R(x.x) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '</table></div><p class="small">Per day = stocks meeting the rules on an average day (before counting a repeat once).</p>' +
        '<h3>Does every rule pull its weight?</h3><p class="small">All rules but one, on 2024–26. If dropping a rule makes the result better, that rule is not helping.</p><div class="tblw"><table class="ltbl"><tr><th>Without</th><th>Signals</th><th>Take profit</th><th>Avg R</th><th>vs avg</th></tr>' +
        C.loo.map(function (s, i) { return '<tr><th>' + esc(C.rules[i][1]) + '</th><td class="num">' + N(s.test.n) + '</td><td>' + W(s.test.tp) + '</td><td>' + R(s.test.R) + '</td><td>' + R(s.test.x) + '</td></tr>'; }).join('') +
        '<tr class="first"><th>All rules</th><td class="num">' + N(C.steps[C.steps.length - 1].test.n) + '</td><td>' + W(C.steps[C.steps.length - 1].test.tp) + '</td><td>' + R(C.steps[C.steps.length - 1].test.R) + '</td><td>' + R(C.steps[C.steps.length - 1].test.x) + '</td></tr></table></div>';
    });
    /* year chart */
    h += '<h2>Year by year: buy lists</h2><p class="small">Average R per trade (target 2 ATR, stop 1 ATR, 15 sessions). The dashed line is the average liquid stock on the same days the new checklist fired, so the gap between it and the blue bar is the checklist\'s own effect. 2019–23 are the years the rules were picked on; 2024–26 were never seen.</p>' + yearChart();
    /* comparison */
    h += '<h2>All lists side by side</h2><div class="tblw"><table class="ltbl"><tr><th>List</th><th colspan="4">2019–23</th><th colspan="5" class="sep">2024–26 (unseen)</th></tr><tr><th></th><th>Signals</th><th>Right way</th><th>Take profit</th><th>Avg R</th><th class="sep">Signals</th><th>Right way</th><th>Avg move</th><th>Take profit</th><th>Avg R</th></tr>' +
      X.compare.map(function (c) { return '<tr class="' + (c.kind === 'new' ? 'first' : c.kind === 'base' ? 'bh' : '') + '"><th>' + esc(c.name) + '</th><td class="num">' + N(c.train.n) + '</td><td>' + W(c.train.up) + '</td><td>' + W(c.train.tp) + '</td><td>' + R(c.train.R) + '</td><td class="num sep">' + N(c.test.n) + '</td><td>' + W(c.test.up) + '</td><td>' + Pc(c.test.mv) + '</td><td>' + W(c.test.tp) + '</td><td>' + R(c.test.R) + '</td></tr>'; }).join('') +
      '</table></div><p class="small muted">Right way = the stock moved in the trade\'s direction 15 sessions later, after charges. Avg move = that 15-session move, after charges.</p>';
    h += '<p class="small">For comparison, a machine-learning model (gradient boosting on the same facts, fit on 2019–23) picking its top 10 stocks a day reached ' + R(X.ml.L.x) + ' vs average for buys and ' + R(X.ml.S.x) + ' for sells on 2024–26. The simple buy checklist gets close to that, so a black box would add little on the buy side.</p>';
    /* exits */
    const grid = function (nm) { return (X.exits[nm] || {}).test || []; };
    const tr = function (nm) { return (X.exits[nm] || {}).train || []; };
    h += '<h2>Where to put the stop and target</h2><p class="small">Average result per trade in % of the entry price, after charges, for every stop/target pair (in ATRs), exit after 15 sessions. In brackets: how often the target was hit first. Buy checklist here counts every day a stock qualified.</p><div class="tblw"><table class="ltbl"><tr><th>Stop / target</th><th colspan="2">New buy checklist</th><th colspan="2" class="sep">Current breakout</th><th colspan="2" class="sep">Current bounce</th><th colspan="2" class="sep">Any stock</th></tr><tr><th></th><th>2019–23</th><th>2024–26</th><th class="sep">2019–23</th><th>2024–26</th><th class="sep">2019–23</th><th>2024–26</th><th class="sep">2019–23</th><th>2024–26</th></tr>' +
      grid('new').map(function (g, i) { const lab = g[1] === 99 ? g[0] + ' ATR stop, no target' : g[0] + ' / ' + g[1];
        const cell = function (arr, sep) { const x = arr[i]; return '<td class="' + (sep ? 'sep' : '') + '">' + Pc(x[2]) + ' <small class="muted">(' + (g[1] === 99 ? '–' : Math.round(x[3] * 100) + '%') + ')</small></td>'; };
        return '<tr><th>' + lab + '</th>' + cell(tr('new')) + cell(grid('new')) + cell(tr('buyBreak'), 1) + cell(grid('buyBreak')) + cell(tr('buyBounce'), 1) + cell(grid('buyBounce')) + cell(tr('all'), 1) + cell(grid('all')) + '</tr>'; }).join('') +
      '</table></div><p class="small">Wider stops did better in both periods. Close targets raise the hit rate but cut the average: hitting the target more often is not the same as making more money.</p>';
    main.innerHTML = h + '</div>';
    void nb;
  }
  function yearChart() {
    const yrs = Object.keys(X.newL.years);
    const ser = [
      { name: 'New buy checklist', c: '#2563eb', v: yrs.map(function (y) { return X.newL.years[y].R; }) },
      { name: 'Current: breakout', c: '#ea580c', v: yrs.map(function (y) { return (X.signals.buyBreak[y] || {}).R; }) }
    ];
    const base = yrs.map(function (y) { const v = X.newL.years[y]; return v.R - v.x; });
    const all = ser.reduce(function (a, s) { return a.concat(s.v); }, base).filter(function (v) { return v != null; });
    const lo = Math.min(-0.3, Math.min.apply(null, all)), hi = Math.max(0.3, Math.max.apply(null, all));
    const Wd = 640, Ht = 240, L = 44, T = 10, B = 26, cw = (Wd - L - 8) / yrs.length, bw = Math.min(22, cw / 3.2);
    const y = function (v) { return T + (hi - v) / (hi - lo) * (Ht - T - B); };
    let s = '<svg viewBox="0 0 ' + Wd + ' ' + Ht + '" class="rchart" role="img" aria-label="Average R per year for the new buy checklist, the current breakout list and any stock">';
    [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3].forEach(function (g) { if (g < lo || g > hi) return; s += '<line x1="' + L + '" x2="' + (Wd - 8) + '" y1="' + y(g) + '" y2="' + y(g) + '" class="' + (g === 0 ? 'zero' : 'grid') + '"/><text x="' + (L - 6) + '" y="' + (y(g) + 4) + '" class="ax" text-anchor="end">' + (g > 0 ? '+' : '') + g.toFixed(1) + '</text>'; });
    yrs.forEach(function (yr, i) {
      const x0 = L + i * cw + cw / 2;
      if (i === 5) s += '<line x1="' + (L + i * cw) + '" x2="' + (L + i * cw) + '" y1="' + T + '" y2="' + (Ht - B) + '" class="split"/><text x="' + (L + i * cw + 4) + '" y="' + (T + 10) + '" class="ax">unseen →</text>';
      ser.forEach(function (sr, k) {
        const v = sr.v[i]; if (v == null) return;
        const x = x0 + (k === 0 ? -bw - 1 : 1), y1 = y(Math.max(0, v)), y2 = y(Math.min(0, v));
        s += '<rect x="' + x + '" y="' + y1 + '" width="' + bw + '" height="' + Math.max(1, y2 - y1) + '" rx="3" fill="' + sr.c + '"><title>' + yr + ' · ' + sr.name + ': ' + (v > 0 ? '+' : '') + v.toFixed(2) + 'R</title></rect>';
      });
      s += '<line x1="' + (x0 - bw - 6) + '" x2="' + (x0 + bw + 6) + '" y1="' + y(base[i]) + '" y2="' + y(base[i]) + '" class="base"><title>' + yr + ' · Average stock on the same days: ' + (base[i] > 0 ? '+' : '') + base[i].toFixed(2) + 'R</title></line>';
      s += '<text x="' + x0 + '" y="' + (Ht - 8) + '" class="ax" text-anchor="middle">' + yr + '</text>';
    });
    s += '</svg>';
    const leg = '<div class="rleg">' + ser.map(function (sr) { return '<span><i style="background:' + sr.c + '"></i>' + esc(sr.name) + '</span>'; }).join('') + '<span><i class="dash"></i>Average stock, same days</span></div>';
    const tbl = '<details class="small"><summary>Show as a table</summary><div class="tblw"><table class="ltbl"><tr><th>Year</th>' + ser.map(function (sr) { return '<th>' + esc(sr.name) + '</th>'; }).join('') + '<th>Current: bounce</th><th>Average stock, same days</th><th>New checklist take profit</th><th>Any stock take profit</th></tr>' +
      yrs.map(function (yr, i) { return '<tr><th>' + yr + '</th>' + ser.map(function (sr) { return '<td>' + R(sr.v[i]) + '</td>'; }).join('') + '<td>' + R((X.signals.buyBounce[yr] || {}).R) + '</td><td>' + R(base[i]) + '</td><td>' + W(X.newL.years[yr].tp) + '</td><td>' + W(X.newL.base[yr].tp) + '</td></tr>'; }).join('') + '</table></div></details>';
    return '<div class="fig">' + leg + s + tbl + '</div>';
  }

  /* ---------- method ---------- */
  function how(main) {
    const M = X.meta;
    let h = head('research/how', 'Method and limits', '');
    h += '<h2>Data</h2><ul><li>Daily candles for all ' + N(M.stocks) + ' NSE stocks that met the liquidity rule at some point, from Yahoo Finance, adjusted for splits and dividends. Signals from ' + esc(M.from) + ' to ' + esc(M.to) + ' (later days do not yet have 15 sessions after them).</li>' +
      '<li>Liquid means the same as the screener: price ₹20 or more, 20-day average traded value ₹5 crore or more, at least 260 days of history. About ' + Math.round(M.perDay) + ' stocks a day on average.</li>' +
      '<li>Technical only: no news, results or fundamentals, so the rules can apply to any stock.</li></ul>' +
      '<h2>How a trade is graded</h2><ul><li>Entry at the next day\'s open (the screener runs after the close). Target and stop are set from that price in ATR(14).</li>' +
      '<li>Followed for ' + M.horizon + ' sessions. If the stop and target are both inside one day\'s range, the stop counts (we cannot see the order inside a daily candle). A gap through the stop exits at the open.</li>' +
      '<li>Charges and slippage: ' + M.cost.toFixed(2) + '% of the price per round trip.</li>' +
      '<li>"vs the average stock" subtracts the average result of every liquid stock on the same day, so a good or bad market does not flatter or hide a rule.</li></ul>' +
      '<h2>How the rules were chosen</h2><ul><li>Fit years 2019–2023 (' + N(M.trainDays) + ' trading days); unseen years 2024 to ' + esc(M.to) + ' (' + N(M.testDays) + ' days).</li>' +
      '<li>About 180 simple conditions (each fact above or below its 20/40/60/80% mark, plus yes/no facts) were tried. One was added at a time, keeping the one that raised the average of the yearly results most while punishing years that disagreed, until nothing helped. Then the thresholds were rounded to plain numbers.</li>' +
      '<li>The same search run on 2019–21 picked ' + esc(X.wf.picked.join(', ')) + ': ' + R(X.wf.trainX) + ' vs average on its fit years, ' + R(X.wf.testX) + ' on 2022–23. So the search itself can find luck. The final rules are kept because they are also the long-known momentum and short-term reversal effects, and because they beat the average stock in each of the eight years.</li>' +
      '<li>The year-by-year factor tables for 2024–26 were looked at while writing this page, so the "unseen" years are not perfectly untouched.</li></ul>' +
      '<h2>Limits</h2><ul><li>Only stocks listed today are in the data. Stocks that were delisted (often after crashing) are missing, which flatters buy results a little.</li>' +
      '<li>Signals on the same day overlap in time and move together, so ' + N(M.rows) + ' rows are far fewer independent bets than they look. Trust results that hold year after year more than one big number.</li>' +
      '<li>The screener\'s chart-pattern bonus and weekly lists were not replayed.</li>' +
      '<li>Short selling overnight needs futures; only about 200 stocks have them.</li>' +
      '<li>Past results do not promise future ones. Paper-trade any checklist before using money.</li></ul>' +
      '<p class="small muted">Built ' + esc(X.built) + ' by scripts/research/ in the site\'s repository (download, build_dataset.py, study.py). It is not re-run automatically.</p>';
    main.innerHTML = h + '</div>';
  }

  MP.labResearch = function (main, sec) {
    if (!X) { main.innerHTML = '<div class="tp lab"><div class="alert bad">The research data did not load.</div></div>'; return; }
    ({ signals: signals, factors: factors, checklist: checklist, how: how }[sec] || summary)(main);
  };
})();
