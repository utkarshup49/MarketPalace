/* Bar Replay scenario detection. Pure functions, used by the offline scan
   (scripts/build_replay.js), the tests (scripts/test_replay_detect.js) and the page.

   Candles: [{t, o, h, l, c, v}], oldest first, t = unix seconds of the bar open.

   Rules (from the Bar Replay spec, ATR = Wilder ATR(14)):
   - Pool level, all known BEFORE the bar that tests it:
       * equal highs / lows: two or more swing points (3 bars each side) within a
         tolerance of 0.1-0.3% (0.25 x ATR%, clamped to that band). Level = the extreme.
         This also covers "a swing high/low touched 2+ times".
       * the prior day's high/low (5m-4h charts), prior week's (1D), prior month's (1W).
     A pool is used up once price trades beyond it.
   - Sweep: wick beyond the level, close back inside, then within N=10 bars price
     moves 1+ ATR the other way (measured from the level), before any close beyond
     the sweep candle's extreme.
   - Breakout: close beyond the level, the next 3 closes stay beyond, and within
     N=10 bars price reaches 1.5+ ATR beyond the level.
   - Failed breakout: close beyond the level, then a close back inside within 3 bars.
   - Chop: 30+ bars inside a range no wider than 2.5 x ATR (ATR at the range's first bar).
     The spec said about 2 ATR; at exactly 2 almost no real charts qualify (3 NSE daily
     cases in 6 years), 2.5 gives a usable number.
   - Decoy (answer: no trade), two kinds:
       touch: wick within tolerance of the level, not beyond, and for N bars price
              neither crosses it nor moves 1+ ATR away from it;
       cross: price crosses the level but it is none of the above (no 1 ATR move after a
              wick, or a close beyond that neither fails nor follows through). */
(function (root) {
  'use strict';
  const N = 10, PIV = 3, HOLD = 3, CHOP_BARS = 30, CHOP_ATR = 2.5, POOL_LOOKBACK = 150, DECOY_ATR = 1;

  function atr(cs, n) {
    n = n || 14;
    const out = new Array(cs.length).fill(NaN);
    let a = 0;
    for (let i = 0; i < cs.length; i++) {
      const tr = i === 0 ? cs[i].h - cs[i].l : Math.max(cs[i].h - cs[i].l, Math.abs(cs[i].h - cs[i - 1].c), Math.abs(cs[i].l - cs[i - 1].c));
      if (i < n) { a += tr; if (i === n - 1) { a /= n; out[i] = a; } }
      else { a = (a * (n - 1) + tr) / n; out[i] = a; }
    }
    return out;
  }

  /* Tolerance in price for "equal" levels at bar i. */
  function tolAt(price, a) {
    const pct = Math.min(0.3, Math.max(0.1, 25 * a / price)); /* 0.25 x ATR% */
    return price * pct / 100;
  }

  /* Period key for prior-day/week/month levels. tz = minutes east of UTC for the market's day. */
  function periodKey(t, unit, tz) {
    const d = new Date((t + (tz || 0) * 60) * 1000);
    if (unit === 'day') return d.toISOString().slice(0, 10);
    if (unit === 'month') return d.toISOString().slice(0, 7);
    /* week starting Monday */
    const day = (d.getUTCDay() + 6) % 7;
    return new Date(d.getTime() - day * 86400000).toISOString().slice(0, 10);
  }
  function priorUnit(tf) { return tf === '1w' ? 'month' : tf === '1d' ? 'week' : 'day'; }

  /* Main scan. opts: {tf, tz, minIndex}. Returns [{i, label, side, level, src, atr}] where
     i = event bar index, side 'high'|'low' (which pool), label one of
     sweep-high sweep-low breakout-up breakdown failed-up failed-down chop decoy. */
  function scan(cs, opts) {
    opts = opts || {};
    const A = atr(cs, 14);
    const out = [];
    const unit = priorUnit(opts.tf || '1h');
    const pools = []; /* {side, level, src, born, dead} */
    const swH = [], swL = []; /* confirmed swing points {i, p} */
    /* prior period tracking */
    let curKey = null, curH = -Infinity, curL = Infinity, prevH = null, prevL = null;
    let busyUntil = -1; /* one event at a time: skip bars inside an event's follow window */

    function addPool(side, level, src, born) {
      /* merge with an existing live pool within tolerance */
      for (const p of pools) if (!p.dead && p.side === side && Math.abs(p.level - level) <= tolAt(level, A[born] || 0)) return;
      pools.push({ side: side, level: level, src: src, born: born, dead: false });
    }

    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      /* 1. prior-period levels become pools when a new period starts */
      const k = periodKey(c.t, unit, opts.tz);
      if (k !== curKey) {
        if (curKey !== null) {
          prevH = curH; prevL = curL;
          pools.forEach(function (p) { if (p.src === 'prior' && !p.dead) p.dead = true; });
          addPool('high', prevH, 'prior', i - 1); addPool('low', prevL, 'prior', i - 1);
        }
        curKey = k; curH = -Infinity; curL = Infinity;
      }
      /* 2. swing point confirmed at i (pivot at i-PIV) -> equal highs/lows pools */
      const j = i - PIV;
      if (j >= PIV) {
        let isH = true, isL = true;
        for (let m = j - PIV; m <= j + PIV; m++) {
          if (m === j) continue;
          if (cs[m].h >= cs[j].h) isH = false;
          if (cs[m].l <= cs[j].l) isL = false;
        }
        if (isH && !isNaN(A[i])) {
          const tol = tolAt(cs[j].h, A[i]);
          /* an earlier swing high of similar height, with nothing higher in between */
          for (let q = swH.length - 1; q >= 0; q--) {
            const s = swH[q];
            if (j - s.i > POOL_LOOKBACK) break;
            if (s.p > cs[j].h + tol) break;
            if (Math.abs(s.p - cs[j].h) <= tol) { addPool('high', Math.max(s.p, cs[j].h), 'equal', i); break; }
          }
          swH.push({ i: j, p: cs[j].h });
        }
        if (isL && !isNaN(A[i])) {
          const tol = tolAt(cs[j].l, A[i]);
          for (let q = swL.length - 1; q >= 0; q--) {
            const s = swL[q];
            if (j - s.i > POOL_LOOKBACK) break;
            if (s.p < cs[j].l - tol) break;
            if (Math.abs(s.p - cs[j].l) <= tol) { addPool('low', Math.min(s.p, cs[j].l), 'equal', i); break; }
          }
          swL.push({ i: j, p: cs[j].l });
        }
      }
      /* 3. test live pools against bar i (pools born at i are tested from i+1) */
      const a = A[i - 1];
      if (!isNaN(a) && i >= (opts.minIndex || 0)) {
        for (const p of pools) {
          if (p.dead || p.born >= i || i - p.born > POOL_LOOKBACK * 2) { if (!p.dead && i - p.born > POOL_LOOKBACK * 2) p.dead = true; continue; }
          const ev = classify(cs, A, i, p, a);
          if (ev === null) continue;
          if (ev === 'used') { p.dead = true; continue; }
          p.dead = true;
          if (i > busyUntil) {
            out.push({ i: i, label: ev.label, side: p.side, level: p.level, src: p.src, atr: a, how: ev.how });
            busyUntil = i + N;
          }
        }
      }
      /* 4. chop: range of the last CHOP_BARS bars */
      if (i >= CHOP_BARS + 14 && i > busyUntil && i >= (opts.minIndex || 0)) {
        const s0 = i - CHOP_BARS + 1, a0 = A[s0];
        let hi = -Infinity, lo = Infinity;
        for (let m = s0; m <= i; m++) { hi = Math.max(hi, cs[m].h); lo = Math.min(lo, cs[m].l); }
        if (!isNaN(a0) && hi - lo <= CHOP_ATR * a0) {
          out.push({ i: i, label: 'chop', side: null, level: (hi + lo) / 2, src: 'range', atr: a0, hi: hi, lo: lo });
          busyUntil = i + CHOP_BARS;
        }
      }
      curH = Math.max(curH, c.h); curL = Math.min(curL, c.l);
    }
    return out;
  }

  /* What bar i does to pool p. null = untouched,
     else {label}. Looks ahead up to N bars (that is the label's hindsight). */
  function classify(cs, A, i, p, a) {
    const c = cs[i], L = p.level, up = p.side === 'high';
    const tol = tolAt(L, a);
    const beyondWick = up ? c.h > L : c.l < L;
    const beyondClose = up ? c.c > L : c.c < L;
    const end = Math.min(cs.length - 1, i + N);
    if (end - i < N) return null; /* not enough future bars to label */
    if (!beyondWick) {
      const touch = up ? c.h >= L - tol : c.l <= L + tol;
      if (!touch) return null;
      /* decoy: nothing happens for N bars */
      for (let m = i + 1; m <= end; m++) {
        const b = cs[m];
        if (up ? b.h > L : b.l < L) return null;
        if (up ? b.l <= L - DECOY_ATR * a : b.h >= L + DECOY_ATR * a) return null;
      }
      return { label: 'decoy', how: 'touch' };
    }
    if (!beyondClose) {
      /* sweep candidate */
      const ext = up ? c.h : c.l;
      for (let m = i + 1; m <= end; m++) {
        const b = cs[m];
        if (up ? b.c > ext : b.c < ext) return { label: 'decoy', how: 'cross' };
        if (up ? b.l <= L - a : b.h >= L + a) return { label: up ? 'sweep-high' : 'sweep-low' };
      }
      return { label: 'decoy', how: 'cross' };
    }
    /* closed beyond: failed or breakout */
    for (let m = i + 1; m <= Math.min(end, i + HOLD); m++) {
      if (up ? cs[m].c <= L : cs[m].c >= L) return { label: up ? 'failed-up' : 'failed-down' };
    }
    for (let m = i + 1; m <= end; m++) {
      if (up ? cs[m].h >= L + 1.5 * a : cs[m].l <= L - 1.5 * a) return { label: up ? 'breakout-up' : 'breakdown' };
    }
    return { label: 'decoy', how: 'cross' };
  }

  /* The right call for each label. dir: 'long' | 'short' | null (no direction needed). */
  const ANSWER = {
    'sweep-low': { call: 'sweep', dir: 'long' }, 'sweep-high': { call: 'sweep', dir: 'short' },
    'breakout-up': { call: 'breakout', dir: 'long' }, 'breakdown': { call: 'breakout', dir: 'short' },
    'failed-up': { call: 'fail', dir: 'short' }, 'failed-down': { call: 'fail', dir: 'long' },
    'chop': { call: 'chop', dir: null }, 'decoy': { call: 'none', dir: null }
  };
  function isRight(label, call, dir) {
    const a = ANSWER[label];
    if (!a) return false;
    if (label === 'chop') return call === 'chop' || call === 'none';
    if (label === 'decoy') return call === 'none';
    return a.call === call && a.dir === dir;
  }

  const api = { atr: atr, scan: scan, classify: classify, tolAt: tolAt, periodKey: periodKey, ANSWER: ANSWER, isRight: isRight, N: N };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.MP = root.MP || {}; root.MP.replayDetect = api; }
})(this);
