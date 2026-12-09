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
  }
};
