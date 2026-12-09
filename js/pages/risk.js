/* Risk calculator (#risk): position size from the 1-2% rule, reward-to-risk,
   break-even win rate, a losing-streak table and a sizing drill.
   Inputs are remembered in the 'riskCalc' doc of MP.store. */
(function () {
  const R = MP.risk;
  const DEF = { capital: 100000, riskPct: 1, entry: 500, stop: 480, target: 540, lot: 1, costs: 0 };
  const inr = function (v, d) { return '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: d == null ? 0 : d, minimumFractionDigits: d || 0 }); };
  const num = function (v, d) { return Number(v).toLocaleString('en-IN', { maximumFractionDigits: d == null ? 2 : d }); };

  function field(k, label, v, extra) {
    return '<label class="fld"><span>' + label + '</span><input type="number" inputmode="decimal" step="any" min="0" data-k="' + k + '" value="' + v + '"' + (extra || '') + '></label>';
  }
  function results(o) {
    const r = R.size(o), U = MP.ui;
    if (!r.ok) return '<p class="bad">Enter a capital, an entry and a stop loss that is different from the entry.</p>';
    let h = '<div class="calc-out">';
    h += '<div class="big-out"><span>Buy' + (r.long ? '' : ' (short sell)') + '</span><b>' + num(r.qty, 0) + (o.lot > 1 ? ' units (' + num(r.qty / o.lot, 0) + ' lot' + (r.qty / o.lot === 1 ? '' : 's') + ')' : ' shares') + '</b><span>' + inr(r.value) + ' position · ' + num(r.pctOfCapital, 1) + '% of capital</span></div>';
    h += '<div class="kv"><span>Max risk (' + num(o.riskPct) + '% of capital)</span><b>' + inr(r.maxRisk) + '</b></div>';
    h += '<div class="kv"><span>Risk per share (' + (r.long ? 'entry − stop' : 'stop − entry') + ')</span><b>' + inr(r.perShare, 2) + ' · ' + num(r.stopPct, 2) + '% away</b></div>';
    h += '<div class="kv"><span>Loss if the stop is hit' + (o.costs ? ' (incl. costs)' : '') + '</span><b class="bad-t">' + inr(r.loss) + ' · ' + num(r.lossPct, 2) + '%</b></div>';
    if (o.target) {
      if (r.targetWrongSide) h += '<p class="warnbox">The target is on the wrong side of the entry for a ' + (r.long ? 'long' : 'short') + ' trade.</p>';
      else {
        const good = r.rr >= 1.5;
        h += '<div class="kv"><span>Profit at target' + (o.costs ? ' (after costs)' : '') + '</span><b class="good-t">' + inr(r.profit) + '</b></div>';
        h += '<div class="kv"><span>Reward : risk</span><b class="' + (good ? 'good-t' : 'bad-t') + '">' + num(r.rr) + (o.costs ? ' (' + num(r.rrAfterCosts) + ' after costs)' : '') + '</b></div>';
        h += '<div class="kv"><span>Win rate needed to break even</span><b>' + num(r.breakeven, 1) + '%</b></div>';
        h += '<p class="' + (good ? 'okbox' : 'warnbox') + '">' + (good ? 'Reward-to-risk is at least 1.5, which passes Varsity\'s checklist.' : 'Reward-to-risk is below 1.5. Varsity\'s checklist would skip this trade unless the target can honestly be further away.') + '</p>';
      }
    }
    if (r.cashLimited) h += '<p class="warnbox">Your cash only covers ' + num(r.qtyByCash, 0) + ' shares, fewer than the ' + num(r.qtyByRisk, 0) + ' the risk rule allows. That is fine: you simply risk less (' + inr(r.loss) + ').</p>';
    if (r.qty === 0) h += '<p class="warnbox">Even ' + (o.lot > 1 ? 'one lot' : 'one share') + ' risks more than ' + inr(r.maxRisk) + '. Skip the trade, or find one with a closer stop.</p>';
    if (o.riskPct > 2) h += '<p class="warnbox">' + num(o.riskPct) + '% per trade is above the usual 1-2%. Ten losses in a row would leave ' + num(R.afterLosses(100, o.riskPct, 10), 0) + '% of your capital.</p>';
    return h + '</div>';
  }
  function streakTable() {
    const pcts = [1, 2, 5, 10], ns = [5, 10, 20];
    return '<table class="tbl"><thead><tr><th>Risk per trade</th>' + ns.map(function (n) { return '<th>After ' + n + ' losses</th>'; }).join('') + '</tr></thead><tbody>' +
      pcts.map(function (p) {
        return '<tr><td><b>' + p + '%</b></td>' + ns.map(function (n) {
          const left = R.afterLosses(100, p, n);
          return '<td class="' + (left >= 80 ? 'good-t' : left >= 60 ? 'mid-t' : 'bad-t') + '">' + num(left, 0) + '% left<br><small>needs +' + num(R.recovery(100 - left), 0) + '% to recover</small></td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
  }

  /* ---- drill: random but always-checkable questions ---- */
  function rnd(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function opts(right, wrongs) {
    const all = [right].concat(wrongs.filter(function (w, i) { return w !== right && wrongs.indexOf(w) === i; })).slice(0, 4);
    const sh = MP.ui.shuffle(all);
    return { options: sh, correct: sh.indexOf(right) };
  }
  function qSize() {
    const cap = pick([50000, 100000, 200000, 300000, 500000]), rp = pick([0.5, 1, 1, 2]);
    const entry = rnd(10, 300) * 5, stopDist = rnd(2, 12) * (entry > 800 ? 5 : 1);
    const stop = entry - stopDist;
    const r = R.size({ capital: cap, riskPct: rp, entry: entry, stop: stop });
    const right = num(r.qty, 0);
    const o = opts(right, [num(Math.floor(cap * rp / 100 / entry), 0), num(Math.floor(cap * rp / 100 / stop), 0), num(r.qtyByRisk * 2, 0), num(Math.max(1, Math.floor(r.qty / 2)), 0)]);
    return { topic: 'position-sizing', key: 'risk-size', q: 'Capital ' + inr(cap) + ', risk ' + rp + '% per trade. Entry ' + inr(entry) + ', stop ' + inr(stop) + '. How many shares?',
      options: o.options, correct: o.correct,
      explain: 'Max risk ' + inr(r.maxRisk) + ' ÷ risk per share ' + inr(stopDist) + ' = ' + num(r.maxRisk / stopDist, 2) + (r.cashLimited ? ', but your cash only covers ' + num(r.qtyByCash, 0) + ' shares' : ', rounded down') + ' → <b>' + right + '</b>.' };
  }
  function qRR() {
    const entry = rnd(20, 200) * 5, risk = rnd(4, 20), mult = pick([0.8, 1, 1.2, 1.4, 1.6, 2, 2.5, 3]);
    const target = Math.round(entry + risk * mult), rr = (target - entry) / risk;
    const take = rr >= 1.5;
    return { topic: 'risk-reward', key: 'risk-rr', q: 'Entry ' + entry + ', stop ' + (entry - risk) + ', target ' + target + ' (the nearest resistance). Varsity\'s checklist says…',
      options: ['Take it: reward-to-risk is at least 1.5', 'Skip it: reward-to-risk is below 1.5'], correct: take ? 0 : 1,
      explain: 'Reward ' + (target - entry) + ' ÷ risk ' + risk + ' = <b>' + num(rr) + '</b>. ' + (take ? 'At least 1.5, so it passes.' : 'Below 1.5, so it fails the checklist.') };
  }
  function qBE() {
    const rr = pick([1, 1.5, 2, 3, 4]), be = R.breakeven(rr);
    const o = opts(num(be, 0) + '%', ['50%', '40%', '33%', '25%', '20%', num(rr * 10, 0) + '%']);
    return { topic: 'risk-reward', key: 'risk-be', q: 'Every trade aims for ' + rr + 'R and risks 1R. What win rate breaks even (before costs)?', options: o.options, correct: o.correct,
      explain: '1 ÷ (1 + ' + rr + ') = <b>' + num(be, 1) + '%</b>.' };
  }
  function qExp() {
    const w = pick([30, 40, 50, 60]), win = pick([1, 1.5, 2, 3]), loss = pick([1, 1, 1.5]);
    const e = R.expectancy(w, win, loss);
    const right = e > 0.001 ? 'Makes money' : e < -0.001 ? 'Loses money' : 'Breaks even';
    return { topic: 'risk-reward', key: 'risk-exp', q: 'You win ' + w + '% of trades. Average win ' + win + 'R, average loss ' + loss + 'R. Over many trades this…',
      options: ['Makes money', 'Breaks even', 'Loses money'], correct: ['Makes money', 'Breaks even', 'Loses money'].indexOf(right),
      explain: w / 100 + ' × ' + win + ' − ' + (100 - w) / 100 + ' × ' + loss + ' = <b>' + (e >= 0 ? '+' : '') + num(e) + 'R</b> per trade.' };
  }
  function drillItems() {
    const out = [];
    for (let i = 0; i < 8; i++) out.push([qSize, qSize, qRR, qBE, qExp][i % 5]());
    return MP.ui.shuffle(out);
  }

  function render(main) {
    const o = Object.assign({}, DEF, MP.store.get('riskCalc', {}) || {});
    main.innerHTML = '<article class="topic"><h1>Risk calculator</h1>' +
      '<p class="lead">Put in your stop loss from the chart. The calculator tells you how many shares keep the loss within your rule. Read the <a href="#position-sizing">position size</a> and <a href="#risk-reward">risk-reward</a> lessons for the why.</p>' +
      '<div class="calc"><form class="calc-in" onsubmit="return false">' +
      field('capital', 'Trading capital (₹)', o.capital) +
      '<label class="fld"><span>Risk per trade: <b id="rpv">' + o.riskPct + '%</b></span><input type="range" min="0.25" max="5" step="0.25" data-k="riskPct" value="' + o.riskPct + '"><span class="presets">' +
        [0.5, 1, 1.5, 2].map(function (p) { return '<button type="button" class="chip" data-rp="' + p + '">' + p + '%</button>'; }).join('') + '</span></label>' +
      field('entry', 'Entry price (₹)', o.entry) + field('stop', 'Stop loss (₹)', o.stop) + field('target', 'Target (₹, optional)', o.target || '') +
      '<details><summary>Lots and costs (optional)</summary>' + field('lot', 'Lot size (1 for shares)', o.lot || 1) + field('costs', 'Round-trip costs (₹): brokerage, STT, charges', o.costs || 0) + '</details>' +
      '<button type="button" class="btn ghost" data-reset>Reset</button></form><div id="calc-out"></div></div>' +
      '<h2>Why small risk: losing streaks</h2><p class="muted">Capital left after a run of losses, risking the same % of what is left each time.</p>' + streakTable() +
      '<h2>Practice: size the trade</h2><p class="muted">Eight quick questions on position size, reward-to-risk and win rates. New numbers every round. Wrong answers go to your mistake journal.</p><div id="rdrill"></div></article>';

    function read() {
      const v = {}; MP.ui.$$('[data-k]', main).forEach(function (i) { v[i.dataset.k] = i.value === '' ? 0 : parseFloat(i.value); });
      v.lot = Math.max(1, Math.round(v.lot || 1));
      return v;
    }
    function update() {
      const v = read();
      MP.ui.$('#rpv', main).textContent = v.riskPct + '%';
      MP.ui.$('#calc-out', main).innerHTML = results(v);
      MP.store.set('riskCalc', v);
    }
    main.oninput = function (e) { if (e.target.dataset.k) update(); };
    main.onclick = function (e) {
      const p = e.target.closest('[data-rp]');
      if (p) { MP.ui.$('[data-k=riskPct]', main).value = p.dataset.rp; update(); }
      if (e.target.closest('[data-reset]')) { MP.store.set('riskCalc', DEF); render(main); }
    };
    update();
    MP.ui.runGame(MP.ui.$('#rdrill', main), drillItems, { source: 'risk-drill', done: function (sc, n) { if (sc === n) MP.ui.celebrate('Perfect sizing round!'); MP.ui.refresh(); } });
  }

  MP.page({ id: 'risk', title: 'Risk calculator', nav: 'Risk calculator', order: 15, render: render });
})();
