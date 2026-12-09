/* Risk maths used by the calculator, the risk lessons and the practice modes.
   All prices in rupees. Long if stop < entry, short if stop > entry. */
window.MP = window.MP || {};
MP.risk = {
  /* Position size from the "risk a fixed % of capital" rule.
     o = { capital, riskPct, entry, stop, target?, costs? (round-trip charges in rupees, optional),
           lot? (lot size for F&O, default 1), leverage? (default 1 = cash, no margin) }
     Returns everything the calculator shows. */
  size: function (o) {
    const lot = Math.max(1, o.lot || 1);
    const perShare = Math.abs(o.entry - o.stop);
    const long = o.stop < o.entry;
    const maxRisk = o.capital * o.riskPct / 100;
    const out = { long: long, perShare: perShare, maxRisk: maxRisk, lot: lot, ok: perShare > 0 && o.entry > 0 && o.capital > 0 };
    if (!out.ok) return out;
    const byRisk = Math.floor(maxRisk / (perShare * lot)) * lot;
    const byCash = Math.floor(o.capital * (o.leverage || 1) / (o.entry * lot)) * lot;
    out.qtyByRisk = byRisk; out.qtyByCash = byCash;
    out.qty = Math.max(0, Math.min(byRisk, byCash));
    out.cashLimited = byCash < byRisk;
    out.value = out.qty * o.entry;
    out.loss = out.qty * perShare + (o.costs || 0);
    out.lossPct = out.loss / o.capital * 100;
    out.pctOfCapital = out.value / o.capital * 100;
    out.stopPct = perShare / o.entry * 100;
    if (o.target) {
      const reward = long ? o.target - o.entry : o.entry - o.target;
      out.reward = reward;
      out.targetWrongSide = reward <= 0;
      out.rr = reward / perShare;
      out.profit = out.qty * reward - (o.costs || 0);
      out.rrAfterCosts = out.loss > 0 ? out.profit / out.loss : null;
      out.breakeven = MP.risk.breakeven(out.rrAfterCosts != null ? out.rrAfterCosts : out.rr);
    }
    return out;
  },
  /* Win rate needed to break even at a given reward:risk, before costs: 1 / (1 + R). */
  breakeven: function (rr) { return rr > 0 ? 100 / (1 + rr) : null; },
  /* Average result per trade, in R (multiples of the amount risked). */
  expectancy: function (winRatePct, avgWinR, avgLossR) {
    const w = winRatePct / 100;
    return w * avgWinR - (1 - w) * (avgLossR == null ? 1 : avgLossR);
  },
  /* Capital left after n losses in a row, risking riskPct of what is left each time. */
  afterLosses: function (capital, riskPct, n) { return capital * Math.pow(1 - riskPct / 100, n); },
  /* Gain needed to get back to where you were after losing lossPct. */
  recovery: function (lossPct) { return lossPct >= 100 ? Infinity : lossPct / (100 - lossPct) * 100; }
};
