/* MP.tr.stats: how good is the trading? Works on closed trades from the engine.
   Definitions (all after charges and funding):
     hit ratio   = winning trades / all trades (a trade = open to fully closed)
     payoff      = average win / average loss
     expectancy  = hit × avg win − (1 − hit) × avg loss  (money per trade)
     R           = net P&L / money at risk at the planned stop (entry − stop) × max quantity
     profit factor = gross wins / gross losses
     max drawdown = largest fall of realised equity from a previous peak (deposits excluded) */
var MP = (typeof window !== 'undefined' ? window : globalThis).MP = (typeof window !== 'undefined' ? window : globalThis).MP || {};
MP.tr = MP.tr || {};
(function () {
  function summary(ts) {
    const o = { n: ts.length, wins: 0, losses: 0, flat: 0, net: 0, gw: 0, gl: 0, charges: 0, funding: 0, best: null, worst: null,
      withR: 0, sumR: 0, rs: [], winStreak: 0, lossStreak: 0, holdMs: 0, withStop: 0 };
    let ws = 0, ls = 0;
    ts.slice().sort(function (a, b) { return a.closed - b.closed; }).forEach(function (t) {
      o.net += t.net; o.charges += t.charges; o.funding += t.funding; o.holdMs += t.closed - t.opened;
      if (t.stop) o.withStop++;
      if (t.net > 0) { o.wins++; o.gw += t.net; ws++; ls = 0; } else if (t.net < 0) { o.losses++; o.gl -= t.net; ls++; ws = 0; } else { o.flat++; ws = 0; ls = 0; }
      o.winStreak = Math.max(o.winStreak, ws); o.lossStreak = Math.max(o.lossStreak, ls);
      if (!o.best || t.net > o.best.net) o.best = t;
      if (!o.worst || t.net < o.worst.net) o.worst = t;
      if (t.R != null && isFinite(t.R)) { o.withR++; o.sumR += t.R; o.rs.push(t.R); }
    });
    o.hit = o.n ? o.wins / o.n : null;
    o.avgWin = o.wins ? o.gw / o.wins : null;
    o.avgLoss = o.losses ? o.gl / o.losses : null;
    o.payoff = o.avgWin != null && o.avgLoss ? o.avgWin / o.avgLoss : null;
    o.pf = o.gl ? o.gw / o.gl : (o.gw ? Infinity : null);
    o.expectancy = o.n ? o.net / o.n : null;
    o.avgR = o.withR ? o.sumR / o.withR : null;
    o.avgHoldMs = o.n ? o.holdMs / o.n : null;
    o.stopPct = o.n ? o.withStop / o.n : null;
    /* Break-even hit ratio for this payoff: 1 / (1 + payoff) */
    o.needHit = o.payoff ? 1 / (1 + o.payoff) : null;
    return o;
  }
  function groupBy(ts, fn) {
    const g = {};
    ts.forEach(function (t) { const k = fn(t) || '(none)'; (g[k] = g[k] || []).push(t); });
    return Object.keys(g).map(function (k) { return { key: k, s: summary(g[k]) }; }).sort(function (a, b) { return b.s.n - a.s.n; });
  }
  /* Equity curve from closed trades: [{t, v}] starting at 0 (cumulative net). */
  function curve(ts, field) {
    let v = 0; const out = [];
    ts.slice().sort(function (a, b) { return a.closed - b.closed; }).forEach(function (t) {
      const x = field === 'R' ? t.R : t.net;
      if (x == null || !isFinite(x)) return;
      v += x; out.push({ t: t.closed, v: v });
    });
    return out;
  }
  /* Max drawdown of a value series [{v}], given a starting value. */
  function drawdown(points, start) {
    let peak = start || 0, dd = 0, ddPct = 0;
    points.forEach(function (p) {
      const v = (start || 0) + p.v;
      if (v > peak) peak = v;
      const d = peak - v;
      if (d > dd) { dd = d; ddPct = peak > 0 ? d / peak : 0; }
    });
    return { dd: dd, pct: ddPct };
  }
  MP.tr.stats = { summary: summary, groupBy: groupBy, curve: curve, drawdown: drawdown };
})();
if (typeof module !== 'undefined') module.exports = MP.tr.stats;
