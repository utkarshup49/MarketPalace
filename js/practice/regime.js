/* MP.regime: the "mood" of a stretch of market, measured on daily candles, so a
   replay can start in the kind of market you want to practise, and replay trades
   can be split by mood afterwards.

   Rules (window = the daily candles the replay will play, a..b):
   - crash     : closes fall 15% or more from a peak inside the window (10% for windows of 25 days or less)
   - volatile  : average daily range (true range / close) is 1.5x the stock's usual (median over all its data)
   - up        : efficiency ratio >= 0.25 and the close rises 3 ATR(14) or more
   - down      : efficiency ratio >= 0.25 and the close falls 3 ATR(14) or more
   - sideways  : efficiency ratio <= 0.15 and the close ends within 1.5 ATR of the start
   - mixed     : none of the above
   Efficiency ratio (Kaufman) = |last close - first close| / sum of |close-to-close moves|:
   1 = a straight line, near 0 = back and forth. First match in the order above wins.
   Event days: the window starts 3 to 10 trading days before the day and includes it. */
(function () {
  const LIST = [['any', 'Any (random)'], ['up', 'Strong uptrend'], ['down', 'Strong downtrend'], ['side', 'Sideways range'], ['volatile', 'High volatility'], ['crash', 'Sharp fall'], ['event', 'Budget or election day']];
  const NAMES = { up: 'Strong uptrend', down: 'Strong downtrend', side: 'Sideways range', volatile: 'High volatility', crash: 'Sharp fall', mixed: 'Mixed', event: 'Budget or election day' };
  /* Union Budget days and the 2024 general election result. Checked against Budget/ECI dates. */
  const EVENTS = [['2021-02-01', 'Union Budget 2021'], ['2022-02-01', 'Union Budget 2022'], ['2023-02-01', 'Union Budget 2023'], ['2024-02-01', 'Interim Budget 2024'],
    ['2024-06-04', 'Lok Sabha election results'], ['2024-07-23', 'Union Budget July 2024'], ['2025-02-01', 'Union Budget 2025'], ['2026-02-01', 'Union Budget 2026']];
  const usual = {};

  function trp(D, j) { const p = D[j - 1] || D[j]; return Math.max(D[j].h - D[j].l, Math.abs(D[j].h - p.c), Math.abs(D[j].l - p.c)) / D[j].c; }
  function usualVol(key, D) {
    if (usual[key]) return usual[key];
    const xs = []; for (let j = 1; j < D.length; j++) xs.push(trp(D, j));
    xs.sort(function (a, b) { return a - b; });
    return (usual[key] = xs[Math.floor(xs.length / 2)] || 0.02);
  }
  function classify(D, a, b, key) {
    if (b - a < 5) return 'mixed';
    let path = 0, peak = D[a].c, mdd = 0, vol = 0;
    for (let j = a + 1; j <= b; j++) {
      path += Math.abs(D[j].c - D[j - 1].c);
      peak = Math.max(peak, D[j].c); mdd = Math.max(mdd, (peak - D[j].c) / peak);
      vol += trp(D, j);
    }
    vol /= (b - a);
    const net = D[b].c - D[a].c, er = path ? Math.abs(net) / path : 0, atr = MP.practice.atr(D, a), m = atr ? net / atr : 0;
    if (mdd >= (b - a <= 25 ? 0.10 : 0.15)) return 'crash';
    if (vol >= 1.5 * usualVol(key || 'x', D)) return 'volatile';
    if (er >= 0.25 && m >= 3) return 'up';
    if (er >= 0.25 && m <= -3) return 'down';
    if (er <= 0.15 && Math.abs(m) <= 1.5) return 'side';
    return 'mixed';
  }

  /* Daily index range of base candles [s, e]. */
  function dayRange(D, B, s, e) {
    const day = function (t) { return t.slice(0, 10); };
    let a = 0, b = D.length - 1;
    const ds = day(B[s].t), de = day(B[e].t);
    for (let j = 0; j < D.length; j++) { if (D[j].t >= ds) { a = j; break; } }
    for (let j = D.length - 1; j >= 0; j--) { if (D[j].t <= de) { b = j; break; } }
    return [a, b];
  }

  /* Find a replay window. o = {want, base:'1d'|'1h', len (base candles), warm, sym|null, rand}
     -> Promise of {sym, start, end, regime, event} or an Error when nothing fits. */
  function find(o) {
    const rand = o.rand || Math.random;
    const all = MP.market.symbols(o.base);
    let order = o.sym ? [o.sym] : all.slice().sort(function () { return rand() - 0.5; }).slice(0, 12);
    let k = 0;
    function next() {
      if (k >= order.length) return Promise.reject(new Error(o.sym ? 'No "' + NAMES[o.want] + '" stretch of this length in ' + o.sym + '. Try another stock, a shorter length or "Any".' : 'No matching stretch found. Try a shorter length or another mood.'));
      const sym = order[k++];
      return Promise.all([MP.market.load(sym, '1d'), o.base === '1h' ? MP.market.load(sym, '1h') : null]).then(function (ff) {
        const D = ff[0].cs, B = (ff[1] || ff[0]).cs, len = o.len, warm = o.warm;
        const span = B.length - warm - len - 1;
        if (span < 1) return next();
        const try1 = function (start) {
          const end = Math.min(B.length - 1, start + len), r = dayRange(D, B, start, end);
          return { sym: sym, start: start, end: end, regime: classify(D, r[0], r[1], sym) };
        };
        if (o.want === 'event') {
          const evs = EVENTS.slice().sort(function () { return rand() - 0.5; });
          for (let i = 0; i < evs.length; i++) {
            const at = B.findIndex(function (c) { return c.t.slice(0, 10) >= evs[i][0]; });
            if (at < 0 || B[at].t.slice(0, 10) > addDays(evs[i][0], 4)) continue;
            const per = o.base === '1h' ? 7 : 1, before = (3 + Math.floor(rand() * 8)) * per;
            const start = at - before;
            if (start < warm || start + len >= B.length) continue;
            const w = try1(start); w.event = evs[i][1]; w.regime = 'event'; w.mood = classifyAt(D, B, start, w.end, sym); return w;
          }
          return next();
        }
        for (let t = 0; t < 160; t++) {
          const w = try1(warm + Math.floor(rand() * span));
          if (o.want === 'any' || w.regime === o.want) return w;
        }
        return next();
      });
    }
    return next();
  }
  function classifyAt(D, B, s, e, key) { const r = dayRange(D, B, s, e); return classify(D, r[0], r[1], key); }
  function addDays(d, n) { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }

  MP.regime = { LIST: LIST, EVENTS: EVENTS, classify: classify, find: find, name: function (id) { return NAMES[id] || id; } };
})();
