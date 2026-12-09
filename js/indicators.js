/* Standard indicator formulas. Same maths the site teaches.
   Each function takes an array of closes and returns an array of the same
   length, with null where there is not enough history yet. */
window.MP = window.MP || {};

MP.ind = {
  sma: function (xs, n) {
    const out = new Array(xs.length).fill(null);
    let sum = 0;
    for (let i = 0; i < xs.length; i++) {
      sum += xs[i];
      if (i >= n) sum -= xs[i - n];
      if (i >= n - 1) out[i] = sum / n;
    }
    return out;
  },

  /* EMA with alpha = 2/(n+1), seeded with the SMA of the first n values. */
  ema: function (xs, n) {
    const out = new Array(xs.length).fill(null);
    const a = 2 / (n + 1);
    let start = xs.findIndex(function (x) { return x != null; });
    if (start < 0 || xs.length - start < n) return out;
    let seed = 0;
    for (let i = start; i < start + n; i++) seed += xs[i];
    let prev = seed / n;
    out[start + n - 1] = prev;
    for (let i = start + n; i < xs.length; i++) {
      prev = xs[i] * a + prev * (1 - a);
      out[i] = prev;
    }
    return out;
  },

  /* Wilder's RSI (default 14). First average = simple mean of the first n
     gains/losses, then Wilder smoothing: avg = (prevAvg*(n-1) + current)/n. */
  rsi: function (xs, n) {
    n = n || 14;
    const out = new Array(xs.length).fill(null);
    if (xs.length <= n) return out;
    let g = 0, l = 0;
    for (let i = 1; i <= n; i++) {
      const d = xs[i] - xs[i - 1];
      if (d > 0) g += d; else l -= d;
    }
    let ag = g / n, al = l / n;
    out[n] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    for (let i = n + 1; i < xs.length; i++) {
      const d = xs[i] - xs[i - 1];
      ag = (ag * (n - 1) + Math.max(d, 0)) / n;
      al = (al * (n - 1) + Math.max(-d, 0)) / n;
      out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    }
    return out;
  },

  /* MACD line = EMA(fast) - EMA(slow); signal = EMA(signal) of MACD;
     histogram = MACD - signal. Defaults 12, 26, 9. */
  macd: function (xs, f, s, sig) {
    f = f || 12; s = s || 26; sig = sig || 9;
    const ef = MP.ind.ema(xs, f), es = MP.ind.ema(xs, s);
    const line = xs.map(function (_, i) { return ef[i] != null && es[i] != null ? ef[i] - es[i] : null; });
    const signal = MP.ind.ema(line, sig);
    const hist = line.map(function (m, i) { return m != null && signal[i] != null ? m - signal[i] : null; });
    return { macd: line, signal: signal, hist: hist };
  },

  /* Bollinger Bands: middle = SMA(n), bands = middle +/- k * population
     standard deviation of the same n closes. Defaults 20, 2. */
  bollinger: function (xs, n, k) {
    n = n || 20; k = k || 2;
    const mid = MP.ind.sma(xs, n);
    const up = mid.slice(), lo = mid.slice();
    for (let i = n - 1; i < xs.length; i++) {
      let v = 0;
      for (let j = i - n + 1; j <= i; j++) v += Math.pow(xs[j] - mid[i], 2);
      const sd = Math.sqrt(v / n);
      up[i] = mid[i] + k * sd;
      lo[i] = mid[i] - k * sd;
    }
    return { mid: mid, upper: up, lower: lo };
  },

  /* ---- functions below take CANDLES [{o,h,l,c,v,t}] ---- */

  /* Average True Range, Wilder smoothing (RMA), as TradingView and Kite use.
     TR = max(high - low, |high - prev close|, |low - prev close|). */
  atr: function (cs, n) {
    n = n || 14;
    const out = new Array(cs.length).fill(null);
    const tr = cs.map(function (c, i) {
      if (!i) return c.h - c.l;
      const pc = cs[i - 1].c;
      return Math.max(c.h - c.l, Math.abs(c.h - pc), Math.abs(c.l - pc));
    });
    if (cs.length < n) return out;
    let a = 0; for (let i = 0; i < n; i++) a += tr[i];
    a /= n; out[n - 1] = a;
    for (let i = n; i < cs.length; i++) { a = (a * (n - 1) + tr[i]) / n; out[i] = a; }
    return out;
  },

  /* SuperTrend (Olivier Seban), same steps as TradingView's ta.supertrend.
     basic upper = (H+L)/2 + m*ATR, basic lower = (H+L)/2 - m*ATR.
     The upper band may only move DOWN while price stays below it, the lower band
     only UP while price stays above it. Trend flips up on a close above the upper
     band and down on a close below the lower band. Returns line values and
     dir (+1 up / -1 down) per candle. */
  supertrend: function (cs, n, m) {
    n = n || 10; m = m || 3;
    const atr = MP.ind.atr(cs, n);
    const line = new Array(cs.length).fill(null), dir = new Array(cs.length).fill(null);
    let up = null, dn = null, d = -1;
    for (let i = 0; i < cs.length; i++) {
      if (atr[i] == null) continue;
      const mid = (cs[i].h + cs[i].l) / 2, bu = mid + m * atr[i], bl = mid - m * atr[i];
      const pc = i ? cs[i - 1].c : cs[i].c;
      const nu = (up == null || bu < up || pc > up) ? bu : up;
      const nl = (dn == null || bl > dn || pc < dn) ? bl : dn;
      /* TradingView's rule: in a downtrend flip up on a close above the (new) upper band;
         in an uptrend flip down on a close below the (new) lower band. Starts as a downtrend. */
      if (up != null) d = d === -1 ? (cs[i].c > nu ? 1 : -1) : (cs[i].c < nl ? -1 : 1);
      up = nu; dn = nl;
      dir[i] = d; line[i] = d === 1 ? dn : up;
    }
    return { line: line, dir: dir };
  },

  /* Intraday VWAP: running sum(typical price x volume) / running sum(volume),
     restarting every session. typical = (H+L+C)/3. day(c) returns the session key. */
  vwap: function (cs, day) {
    day = day || function (c) { return String(c.t || '').slice(0, 10); };
    const out = []; let pv = 0, vv = 0, cur = null;
    cs.forEach(function (c) {
      const k = day(c); if (k !== cur) { cur = k; pv = 0; vv = 0; }
      pv += (c.h + c.l + c.c) / 3 * (c.v || 0); vv += c.v || 0;
      out.push(vv ? pv / vv : null);
    });
    return out;
  },

  /* Floor-trader pivot points from the PREVIOUS period's high, low and close.
     R3/S3 have two versions: 'classic' (H + 2(P - L), L - 2(H - P)) and 'kite'
     (P + 2(H - L), P - 2(H - L)) which is what Zerodha Kite plots. */
  pivots: function (h, l, c, r3) {
    const p = (h + l + c) / 3, rg = h - l;
    const bc = (h + l) / 2, tc = 2 * p - bc;
    return { p: p, r1: 2 * p - l, s1: 2 * p - h, r2: p + rg, s2: p - rg,
      r3: r3 === 'kite' ? p + 2 * rg : h + 2 * (p - l), s3: r3 === 'kite' ? p - 2 * rg : l - 2 * (h - p),
      tc: Math.max(tc, bc), bc: Math.min(tc, bc) };
  },

  /* Fibonacci retracement levels of a move from `from` to `to` (a rally if to > from).
     Level x% = to - (to - from) * x. */
  FIB: [0.236, 0.382, 0.5, 0.618, 0.786],
  fib: function (from, to) {
    const out = {}; MP.ind.FIB.forEach(function (x) { out[x] = to - (to - from) * x; }); return out;
  }
};
