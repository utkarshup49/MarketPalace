/* MP.edge: is a trading record skill or luck, what streaks to expect, and is
   the trader ready to go live? Pure maths plus small HTML builders, no MP.ui,
   so both the Learn site (replay, playbook) and the Trade space can use it.

   Definitions
   - R          = net P&L of a trade / money at risk at the first stop.
   - expectancy = average R per trade.
   - 95% range  = average R ± 1.96 × standard error (sd / √n). When the whole
                  range sits above 0 the edge is unlikely to be luck (a normal
                  approximation; with fewer than 30 trades it is only rough).
   - win-rate range = Wilson score interval, 95%.
   - streaks    = Monte Carlo: 2,000 runs of N trades that win with your win
                  rate and pay your average win / average loss in R. */
var MP = (typeof window !== 'undefined' ? window : globalThis).MP = (typeof window !== 'undefined' ? window : globalThis).MP || {};
(function () {
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function f2(x) { return (x >= 0 ? '+' : '') + x.toFixed(2) + 'R'; }
  function pct(x) { return Math.round(x * 100) + '%'; }

  function wilson(k, n, z) {
    z = z || 1.96;
    if (!n) return [0, 1];
    const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)];
  }

  /* Summary of a list of R values. */
  function rStats(rs) {
    rs = (rs || []).filter(function (x) { return x != null && isFinite(x); });
    const n = rs.length, o = { n: n };
    if (!n) return o;
    const wins = rs.filter(function (x) { return x > 0; }), losses = rs.filter(function (x) { return x <= 0; });
    o.mean = rs.reduce(function (s, x) { return s + x; }, 0) / n;
    o.sd = n > 1 ? Math.sqrt(rs.reduce(function (s, x) { return s + (x - o.mean) * (x - o.mean); }, 0) / (n - 1)) : 0;
    o.se = n > 1 ? o.sd / Math.sqrt(n) : Infinity;
    o.lo = o.mean - 1.96 * o.se; o.hi = o.mean + 1.96 * o.se;
    o.win = wins.length / n;
    o.winCI = wilson(wins.length, n);
    o.avgWin = wins.length ? wins.reduce(function (s, x) { return s + x; }, 0) / wins.length : 0;
    o.avgLoss = losses.length ? -losses.reduce(function (s, x) { return s + x; }, 0) / losses.length : 1;
    /* trades needed for the 95% range to clear 0, if the average and spread stay as they are */
    o.need = o.mean > 0 && o.sd > 0 ? Math.ceil(Math.pow(1.96 * o.sd / o.mean, 2)) : null;
    let ls = 0, cur = 0; rs.forEach(function (x) { cur = x <= 0 ? cur + 1 : 0; ls = Math.max(ls, cur); }); o.lossStreak = ls;
    return o;
  }
  function verdict(o) {
    if (!o.n) return { k: 'none', text: 'No trades yet.' };
    if (o.n < 20) return { k: 'early', text: 'Too early to tell. ' + o.n + ' trade' + (o.n === 1 ? '' : 's') + ' can come from luck either way; aim for at least 30, ideally 100.' };
    if (o.lo > 0) return { k: 'skill', text: 'Likely a real edge: even the low end of the 95% range is above 0R.' };
    if (o.hi < 0) return { k: 'losing', text: 'Likely a real losing edge: even the high end of the range is below 0R. Change the method before adding money.' };
    if (o.mean > 0) return { k: 'maybe', text: 'Positive so far, but it could still be luck.' + (o.need ? ' At this average and spread you need about ' + o.need + ' trades in total to be fairly sure.' : '') };
    return { k: 'maybe', text: 'Slightly negative so far, but too close to 0 to call.' };
  }

  function rng(seed) { let s = seed >>> 0 || 1; return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
  function q(xs, p) { const a = xs.slice().sort(function (x, y) { return x - y; }); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; }
  /* Streaks and drawdowns to expect over n trades. */
  function simulate(win, avgWin, avgLoss, n, runs, seed) {
    n = n || 100; runs = runs || 2000;
    const r = rng(seed || 12345), streak = [], dd = [], end = [];
    for (let k = 0; k < runs; k++) {
      let cur = 0, best = 0, eq = 0, peak = 0, mdd = 0;
      for (let i = 0; i < n; i++) {
        if (r() < win) { eq += avgWin; cur = 0; } else { eq -= avgLoss; cur++; best = Math.max(best, cur); }
        peak = Math.max(peak, eq); mdd = Math.max(mdd, peak - eq);
      }
      streak.push(best); dd.push(mdd); end.push(eq);
    }
    return {
      n: n, streakMed: q(streak, 0.5), streak90: q(streak, 0.9), ddMed: q(dd, 0.5), dd90: q(dd, 0.9),
      endMed: q(end, 0.5), end10: q(end, 0.1), end90: q(end, 0.9),
      pLose: end.filter(function (x) { return x < 0; }).length / runs, exp: win * avgWin - (1 - win) * avgLoss
    };
  }

  /* ---------- HTML ---------- */
  function luckHtml(rs, title) {
    const o = rStats(rs), v = verdict(o);
    let h = '<div class="edge-box edge-' + v.k + '"><h3>' + esc(title || 'Skill or luck?') + '</h3><p>' + esc(v.text) + '</p>';
    if (o.n >= 2) {
      /* a number line: the 95% range of average R around 0 */
      const lo = Math.max(-3, Math.min(o.lo, -0.5)), hi = Math.min(3, Math.max(o.hi, 0.5)), W = 300, x = function (v) { return 10 + (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (W - 20); };
      h += '<svg class="edge-line" viewBox="0 0 ' + W + ' 46" role="img" aria-label="Average R ' + f2(o.mean) + ', 95% range ' + f2(o.lo) + ' to ' + f2(o.hi) + '">' +
        '<line x1="10" x2="' + (W - 10) + '" y1="22" y2="22" stroke="currentColor" opacity=".25"/>' +
        '<line x1="' + x(0) + '" x2="' + x(0) + '" y1="8" y2="36" stroke="currentColor" opacity=".5" stroke-dasharray="3 3"/><text x="' + x(0) + '" y="45" font-size="10" text-anchor="middle" fill="currentColor" opacity=".7">0R</text>' +
        '<line x1="' + x(o.lo) + '" x2="' + x(o.hi) + '" y1="22" y2="22" stroke="#2563eb" stroke-width="6" stroke-linecap="round" opacity=".35"/>' +
        '<circle cx="' + x(o.mean) + '" cy="22" r="6" fill="#2563eb"/><text x="' + x(o.mean) + '" y="11" font-size="11" text-anchor="middle" fill="currentColor" font-weight="700">' + f2(o.mean) + '</text></svg>' +
        '<p class="small muted">' + o.n + ' trades. Average ' + f2(o.mean) + ' per trade; the true average is probably between ' + (isFinite(o.lo) ? f2(o.lo) : '?') + ' and ' + (isFinite(o.hi) ? f2(o.hi) : '?') +
        '. Win rate ' + pct(o.win) + ' (probably ' + pct(o.winCI[0]) + ' to ' + pct(o.winCI[1]) + ').</p>';
    }
    return h + '</div>';
  }
  /* The losing-streak simulator. Wire with wireSim(el) after inserting. */
  function simHtml(defaults) {
    const d = defaults || {};
    const w = Math.round((d.win != null ? d.win : 0.45) * 100), aw = (d.avgWin || 2).toFixed(1), al = (d.avgLoss || 1).toFixed(1);
    return '<div class="edge-sim"><div class="edge-form"><label>Win rate %<input type="number" data-sim="w" min="5" max="95" value="' + w + '"></label>' +
      '<label>Average win (R)<input type="number" data-sim="aw" min="0.1" max="10" step="0.1" value="' + aw + '"></label>' +
      '<label>Average loss (R)<input type="number" data-sim="al" min="0.1" max="5" step="0.1" value="' + al + '"></label>' +
      '<label>Trades<select data-sim="n"><option>50</option><option selected>100</option><option>250</option></select></label></div><div data-sim="out"></div></div>';
  }
  function wireSim(root) {
    const g = function (k) { return root.querySelector('[data-sim="' + k + '"]'); };
    if (!g('out')) return;
    function run() {
      const w = Math.max(5, Math.min(95, +g('w').value || 45)) / 100, aw = Math.max(0.1, +g('aw').value || 2), al = Math.max(0.1, +g('al').value || 1), n = +g('n').value || 100;
      const s = simulate(w, aw, al, n);
      g('out').innerHTML = '<div class="edge-kpis">' +
        [['Expectancy', f2(s.exp) + ' per trade'], ['Losing streak to expect', s.streakMed + ' in a row', '1 run in 10: ' + s.streak90 + ' or more'],
          ['Worst drawdown', '−' + s.ddMed.toFixed(1) + 'R', '1 run in 10: −' + s.dd90.toFixed(1) + 'R'], ['After ' + n + ' trades', f2(s.endMed), '80% of runs: ' + f2(s.end10) + ' to ' + f2(s.end90)],
          ['Chance of ending down', pct(s.pLose)]]
          .map(function (k) { return '<div class="edge-kpi"><span>' + k[0] + '</span><b>' + k[1] + '</b>' + (k[2] ? '<em>' + k[2] + '</em>' : '') + '</div>'; }).join('') + '</div>' +
        '<p class="small muted">From 2,000 simulated runs of ' + n + ' trades. At 1% risk per trade, −' + s.dd90.toFixed(0) + 'R is about −' + s.dd90.toFixed(0) + '% of the account. A streak this long is normal for this method, not a sign it stopped working.</p>';
    }
    root.querySelectorAll('[data-sim]').forEach(function (i) { if (i.tagName !== 'DIV') i.oninput = run; });
    run();
  }

  /* Go-live scorecard. trades: replay trades {r, tags[], setup, stopKept}. */
  const READY = [
    ['count', 'At least 50 practice trades', function (t) { return { ok: t.length >= 50, val: t.length + ' trades' }; }],
    ['exp', 'Positive expectancy', function (t, o) { return { ok: o.n >= 1 && o.mean > 0, val: o.n ? f2(o.mean) + ' per trade' : '–' }; }],
    ['luck', 'Edge unlikely to be luck (95% range above 0R)', function (t, o) { return { ok: o.n >= 20 && o.lo > 0, val: o.n >= 2 ? f2(o.lo) + ' to ' + f2(o.hi) : '–' }; }],
    ['process', 'Process score 80% or more (trades with no mistakes)', function (t) {
      const n = t.length, clean = t.filter(function (x) { return x.setup && !(x.tags || []).length; }).length;
      return { ok: n > 0 && clean / n >= 0.8, val: n ? pct(clean / n) : '–' };
    }],
    ['stops', 'Stops kept on 95% of trades (never widened)', function (t) {
      const n = t.length, kept = t.filter(function (x) { return (x.tags || []).indexOf('Widened stop') < 0; }).length;
      return { ok: n > 0 && kept / n >= 0.95, val: n ? pct(kept / n) : '–' };
    }],
    ['dd', 'Worst drawdown under 10R', function (t) {
      let eq = 0, pk = 0, dd = 0; t.forEach(function (x) { eq += x.r || 0; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); });
      return { ok: t.length > 0 && dd < 10, val: t.length ? (dd > 0.05 ? '−' + dd.toFixed(1) + 'R' : 'none yet') : '–' };
    }]
  ];
  function readiness(trades) {
    const t = (trades || []).filter(function (x) { return x.r != null; });
    const o = rStats(t.map(function (x) { return x.r; }));
    const rows = READY.map(function (c) { const r = c[2](t, o); return { id: c[0], name: c[1], ok: r.ok, val: r.val }; });
    return { rows: rows, passed: rows.filter(function (r) { return r.ok; }).length };
  }
  function readinessHtml(trades) {
    const r = readiness(trades), all = r.passed === r.rows.length;
    return '<div class="edge-box ' + (all ? 'edge-skill' : '') + '"><h3>Ready to trade real money? ' + r.passed + ' of ' + r.rows.length + '</h3><ul class="ready">' + r.rows.map(function (x) {
      return '<li class="' + (x.ok ? 'ok' : 'no') + '"><span>' + (x.ok ? '✓' : '○') + '</span>' + esc(x.name) + '<b>' + esc(x.val) + '</b></li>';
    }).join('') + '</ul><p class="small muted">' + (all ? 'You meet every target. Start live with the smallest size you can (for example 1 share or 0.25% risk) for your first 20 trades: the goal is to learn how real money changes your decisions, not to earn yet.' :
      'Targets drawn from common advice: practise with fixed rules for 50 to 100 trades, judge the process not single results, and go live small. These numbers are guides, not a guarantee.') + '</p></div>';
  }

  MP.edge = { wilson: wilson, rStats: rStats, verdict: verdict, simulate: simulate, luckHtml: luckHtml, simHtml: simHtml, wireSim: wireSim, readiness: readiness, readinessHtml: readinessHtml };
})();
