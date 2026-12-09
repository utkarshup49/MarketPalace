/* Strategy rule tester: the backtest engine (no page code, so node can test it: scripts/test_ruletest.js).
   A rule = an entry (a pattern the lesson detectors found, and/or indicator conditions), a side, a stop,
   a target and a time limit. MP.ruleTest.runFile() walks one real price file candle by candle:
     - signals are judged on a candle's CLOSE; the trade opens at the NEXT candle's open (no look-ahead)
     - one trade at a time per symbol
     - a gap through the stop or target fills at that open; if one candle touches both stop and target,
       the stop counts (the cautious reading, same as Bar replay)
     - "opposite signal" exits at the next open after the mirrored rule fires
   Results are in R (1R = the money between entry and stop), after charges when costs are on. */
window.MP = window.MP || {};
(function () {
  const IND = function () { return MP.ind; };

  const OPS = { above: 'is above', below: 'is below', xa: 'crosses above', xb: 'crosses below' };
  const FLIP = { above: 'below', below: 'above', xa: 'xb', xb: 'xa' };

  function defaults() {
    return {
      name: '', side: 'long', tf: '1d', universe: 'stocks',
      pattern: { id: '', quality: 'any' },
      conds: [], win: 1, confirm: false,
      stop: { t: 'candle', v: 1.5 }, target: { t: 'r', v: 2 }, hold: 20,
      costs: true, slip: 0.05, size: 100000
    };
  }

  /* ---------- series (cached per file) ---------- */
  function cache(f) { if (!f._rt) Object.defineProperty(f, '_rt', { value: {}, enumerable: false }); return f._rt; }
  function memo(f, key, make) { const c = cache(f); if (!(key in c)) c[key] = make(); return c[key]; }
  function closes(f) { return memo(f, 'c', function () { return f.cs.map(function (c) { return c.c; }); }); }
  function ma(f, kind, n) { return memo(f, kind + n, function () { return IND()[kind === 'ema' ? 'ema' : 'sma'](closes(f), n); }); }
  function atr(f, n) { return memo(f, 'atr' + n, function () { return IND().atr(f.cs, n); }); }
  function rsi(f, n) { return memo(f, 'rsi' + n, function () { return IND().rsi(closes(f), n); }); }
  function macd(f, a, b, g) { return memo(f, 'macd' + a + '/' + b + '/' + g, function () { return IND().macd(closes(f), a, b, g); }); }
  function bb(f, n, m) { return memo(f, 'bb' + n + '/' + m, function () { return IND().bollinger(closes(f), n, m); }); }
  /* Average volume of the n candles BEFORE i (the candle itself is not in its own average). */
  function volAvg(f, n) {
    return memo(f, 'va' + n, function () {
      const out = new Array(f.cs.length).fill(null); let s = 0;
      for (let i = 0; i < f.cs.length; i++) {
        if (i >= n) out[i] = s / n;
        s += f.cs[i].v || 0; if (i >= n) s -= f.cs[i - n].v || 0;
      }
      return out;
    });
  }
  function constant(f, v) { return memo(f, 'k' + v, function () { return new Array(f.cs.length).fill(v); }); }

  /* The two lines a condition compares: left vs right. */
  function sides(f, c) {
    const num = function (x, d) { x = +x; return isFinite(x) && x > 0 ? Math.round(x) : d; };
    if (c.t === 'rsi') return [rsi(f, num(c.n, 14)), constant(f, +c.v)];
    if (c.t === 'macd') { const m = macd(f, num(c.f, 12), num(c.s, 26), num(c.g, 9)); return [m.macd, c.vs === 'zero' ? constant(f, 0) : m.signal]; }
    if (c.t === 'ma') return [ma(f, c.k1, num(c.n1, 20)), ma(f, c.k2, num(c.n2, 50))];
    if (c.t === 'price') return [closes(f), ma(f, c.k, num(c.n, 200))];
    if (c.t === 'vol') {
      const a = volAvg(f, num(c.n, 20)), m = +c.m || 1;
      return [f.cs.map(function (x) { return x.v || 0; }), memo(f, 'vam' + c.n + '/' + m, function () { return a.map(function (v) { return v == null ? null : v * m; }); })];
    }
    if (c.t === 'bb') { const b = bb(f, num(c.n, 20), +c.m || 2); return [closes(f), c.band === 'upper' ? b.upper : c.band === 'lower' ? b.lower : b.mid]; }
    throw new Error('Unknown condition ' + c.t);
  }
  function condAt(L, R, op, i, win) {
    if (op === 'above' || op === 'below') {
      if (L[i] == null || R[i] == null) return false;
      return op === 'above' ? L[i] > R[i] : L[i] < R[i];
    }
    for (let j = i; j > i - win && j >= 1; j--) {
      if (L[j] == null || R[j] == null || L[j - 1] == null || R[j - 1] == null) continue;
      if (op === 'xa' && L[j] > R[j] && L[j - 1] <= R[j - 1]) return true;
      if (op === 'xb' && L[j] < R[j] && L[j - 1] >= R[j - 1]) return true;
    }
    return false;
  }

  /* ---------- the mirrored rule (for "exit on the opposite signal") ---------- */
  function mirrorCond(c) {
    const m = Object.assign({}, c, { op: FLIP[c.op] || c.op });
    if (c.t === 'rsi') m.v = 100 - c.v;
    if (c.t === 'vol') m.op = c.op; /* volume has no direction */
    if (c.t === 'bb') m.band = c.band === 'upper' ? 'lower' : c.band === 'lower' ? 'upper' : 'mid';
    return m;
  }
  function mirror(rule) { return Object.assign({}, rule, { side: rule.side === 'long' ? 'short' : 'long', conds: rule.conds.map(mirrorCond) }); }

  const CANDLE_IDS = ['marubozu', 'spinning-top', 'doji', 'hammer', 'hanging-man', 'inverted-hammer', 'shooting-star',
    'engulfing', 'piercing', 'dark-cloud', 'harami', 'morning-star', 'evening-star', 'inside-bar'];
  function patternOk(ev, rule) {
    const p = rule.pattern || {};
    if (!p.id) return false;
    const isCandle = CANDLE_IDS.indexOf(ev.p) >= 0;
    if (p.id === 'any-candle' ? !isCandle : p.id === 'any-chart' ? isCandle : ev.p !== p.id) return false;
    const want = rule.side === 'long' ? 1 : -1;
    if (ev.d && ev.d !== want) return false;
    /* Quality judged ON the day (q). Chart patterns have no such field: their kind uses hindsight, so it is never used here. */
    if (p.quality === 't' && isCandle && ev.q !== 't') return false;
    return true;
  }

  /* signal[i] = the pattern event ending at i (or true) when the rule fires on candle i's close. */
  function signals(f, rule) {
    const n = f.cs.length, out = new Array(n).fill(null);
    const conds = (rule.conds || []).map(function (c) { const s = sides(f, c); return { L: s[0], R: s[1], op: c.op }; });
    const win = Math.max(1, Math.round(+rule.win || 1));
    const all = function (i) { for (let k = 0; k < conds.length; k++) if (!condAt(conds[k].L, conds[k].R, conds[k].op, i, win)) return false; return true; };
    if (rule.pattern && rule.pattern.id) {
      f.events.forEach(function (ev) { if (!out[ev.e] && patternOk(ev, rule) && all(ev.e)) out[ev.e] = ev; });
      return out;
    }
    if (!conds.length) return out;
    /* Only "is above / below" conditions: fire on the first candle they ALL become true, not on every candle after. */
    const edge = conds.every(function (c) { return c.op === 'above' || c.op === 'below'; });
    let prev = false;
    for (let i = 1; i < n; i++) { const now = all(i); if (now && (!edge || !prev)) out[i] = true; prev = now; }
    return out;
  }

  /* ---------- charges (Zerodha, same numbers as js/trade/rules.js, checked 2026-12-09) ---------- */
  /* Stocks: long held overnight = delivery (CNC); same-day trades = intraday (MIS).
     Overnight shorts on stocks and every index trade can't be done in the cash market, so they use futures charges. */
  function legCharges(kind, buy, v) {
    let brok = 0, stt = 0, txn = 0, stamp = 0, dp = 0;
    const sebi = v * 10 / 1e7;
    if (kind === 'CNC') { txn = v * 0.0000307; stt = v * 0.001; if (buy) stamp = v * 0.00015; else dp = 15.34; }
    else if (kind === 'MIS') { txn = v * 0.0000307; brok = Math.min(20, v * 0.0003); if (!buy) stt = v * 0.00025; if (buy) stamp = v * 0.00003; }
    else { txn = v * 0.0000183; brok = Math.min(20, v * 0.0003); if (!buy) stt = v * 0.0005; if (buy) stamp = v * 0.00002; }
    return brok + stt + txn + stamp + sebi + (brok + txn + sebi) * 0.18 + dp;
  }
  function chargeKind(isIndex, side, sameDay) {
    if (isIndex) return 'FUT';
    if (sameDay) return 'MIS';
    return side === 'long' ? 'CNC' : 'FUT';
  }
  function roundTrip(kind, side, qty, entry, exit) {
    const long = side === 'long';
    return legCharges(kind, long, qty * entry) + legCharges(kind, !long, qty * exit);
  }

  /* ---------- one symbol ---------- */
  function stopPrice(f, rule, i, ev, entry, long) {
    const cs = f.cs, s = rule.stop || {}, v = +s.v;
    if (s.t === 'pct') return long ? entry * (1 - v / 100) : entry * (1 + v / 100);
    if (s.t === 'atr') { const a = atr(f, 14)[i]; return a == null ? null : long ? entry - v * a : entry + v * a; }
    if (s.t === 'pattern' && ev && ev !== true) {
      if (ev.sl != null) return ev.sl;
      const h = (ev.hlines || []).find(function (x) { return x.text === 'Stop'; });
      if (h) return h.price;
    }
    /* 'candle': beyond the signal candle (all the pattern's candles when a pattern fired) */
    const a = ev && ev !== true ? ev.s : i;
    let x = long ? Infinity : -Infinity;
    for (let j = a; j <= i; j++) x = long ? Math.min(x, cs[j].l) : Math.max(x, cs[j].h);
    return x;
  }

  function runFile(f, rule, o) {
    o = o || {};
    const cs = f.cs, n = cs.length, long = rule.side === 'long', dir = long ? 1 : -1;
    const sig = signals(f, rule);
    const opp = rule.target && rule.target.t === 'opposite' ? signals(f, mirror(rule)) : null;
    const slip = (+rule.slip || 0) / 100;
    const hold = Math.max(0, Math.round(+rule.hold || 0));
    const trades = [], skipped = { gap: 0, noconfirm: 0, nostop: 0 };
    const from = o.from || 0;
    let i = Math.max(from, 1);
    while (i < n - 1) {
      const ev = sig[i];
      if (!ev) { i++; continue; }
      let e = i + 1;
      if (rule.confirm) {
        const c = cs[i + 1];
        const ok = long ? c.c > c.o && c.c > cs[i].c : c.c < c.o && c.c < cs[i].c;
        if (!ok) { skipped.noconfirm++; i++; continue; }
        e = i + 2;
        if (e >= n) break;
      }
      const entry = cs[e].o * (1 + dir * slip);
      const stop = stopPrice(f, rule, rule.confirm ? i + 1 : i, ev, entry, long);
      if (stop == null || !isFinite(stop)) { skipped.nostop++; i++; continue; }
      const risk = (entry - stop) * dir;
      if (!(risk > 0)) { skipped.gap++; i = e; continue; } /* the open gapped past the stop: no trade */
      const tgt = rule.target && rule.target.t === 'r' ? entry + dir * risk * (+rule.target.v || 2) : null;
      let x = null, px = 0, why = '';
      for (let j = e; j < n; j++) {
        const c = cs[j];
        if (j > e && opp && opp[j - 1]) { x = j; px = c.o * (1 - dir * slip); why = 'signal'; break; }
        if (long ? c.o <= stop : c.o >= stop) { x = j; px = c.o * (1 - dir * slip); why = 'stop'; break; }       /* gap through the stop */
        if (tgt != null && (long ? c.o >= tgt : c.o <= tgt)) { x = j; px = c.o; why = 'target'; break; }       /* gap through the target */
        if (long ? c.l <= stop : c.h >= stop) { x = j; px = stop * (1 - dir * slip); why = 'stop'; break; }
        if (tgt != null && (long ? c.h >= tgt : c.l <= tgt)) { x = j; px = tgt; why = 'target'; break; }
        if (hold && j - e + 1 >= hold) { x = j; px = c.c * (1 - dir * slip); why = 'time'; break; }
      }
      if (x == null) { x = n - 1; px = cs[n - 1].c; why = 'open'; }
      const qty = Math.max(1, Math.floor((+rule.size || 100000) / entry));
      const gross = (px - entry) * dir;
      let costR = 0, costRs = 0;
      if (rule.costs) {
        const sameDay = f.tf !== '1d' && cs[e].t.slice(0, 10) === cs[x].t.slice(0, 10) && why !== 'open';
        costRs = roundTrip(chargeKind(!!(f.info && f.info.index), rule.side, sameDay), rule.side, qty, entry, px);
        costR = costRs / (risk * qty);
      }
      trades.push({
        sym: f.sym, sig: i, s: ev === true ? i : ev.s, e: e, x: x, entry: entry, stop: stop, target: tgt, exit: px, why: why,
        r: gross / risk - costR, costR: costR, costRs: costRs, qty: qty, pct: gross / entry * 100,
        t0: cs[e].t, t1: cs[x].t, bars: x - e + 1, p: ev === true ? null : ev.p
      });
      i = Math.max(x, i + 1); /* a new signal may come on the exit candle's close */
    }
    return { trades: trades, skipped: skipped };
  }

  /* ---------- totals ---------- */
  function summary(trades) {
    const s = { n: trades.length, wins: 0, losses: 0, sumR: 0, winR: 0, lossR: 0, maxDD: 0, streak: 0, bars: 0, why: {}, years: {} };
    const sorted = trades.slice().sort(function (a, b) { return a.t1 < b.t1 ? -1 : a.t1 > b.t1 ? 1 : a.sym < b.sym ? -1 : 1; });
    let eq = 0, peak = 0, run = 0;
    s.curve = sorted.map(function (t) {
      if (t.r > 0) { s.wins++; s.winR += t.r; run = 0; } else { s.losses++; s.lossR += t.r; run++; s.streak = Math.max(s.streak, run); }
      s.sumR += t.r; s.bars += t.bars;
      eq += t.r; peak = Math.max(peak, eq); s.maxDD = Math.min(s.maxDD, eq - peak);
      s.why[t.why] = (s.why[t.why] || 0) + 1;
      const y = t.t1.slice(0, 4), Y = s.years[y] || (s.years[y] = { n: 0, wins: 0, sumR: 0 });
      Y.n++; if (t.r > 0) Y.wins++; Y.sumR += t.r;
      return { t: t.t1, eq: eq };
    });
    s.sorted = sorted;
    s.winRate = s.n ? s.wins / s.n : 0;
    s.avgR = s.n ? s.sumR / s.n : 0;
    s.avgWin = s.wins ? s.winR / s.wins : 0;
    s.avgLoss = s.losses ? s.lossR / s.losses : 0;
    /* expectancy = win% x average win - loss% x average loss (same number as the average R, shown the way Varsity writes it) */
    s.expectancy = s.winRate * s.avgWin + (1 - s.winRate) * s.avgLoss;
    s.pf = s.lossR ? s.winR / -s.lossR : null;
    s.avgBars = s.n ? s.bars / s.n : 0;
    return s;
  }
  function bySymbol(trades) {
    const m = {};
    trades.forEach(function (t) { const x = m[t.sym] || (m[t.sym] = []); x.push(t); });
    return Object.keys(m).map(function (k) { const s = summary(m[k]); return { sym: k, n: s.n, winRate: s.winRate, avgR: s.avgR, sumR: s.sumR, maxDD: s.maxDD }; });
  }

  /* ---------- plain-English text ---------- */
  function condText(c) {
    const op = OPS[c.op] || c.op;
    const k = function (x) { return x === 'ema' ? 'EMA' : 'SMA'; };
    if (c.t === 'rsi') return 'RSI(' + c.n + ') ' + op + ' ' + c.v;
    if (c.t === 'macd') return 'MACD(' + c.f + ',' + c.s + ',' + c.g + ') line ' + op + ' ' + (c.vs === 'zero' ? 'zero' : 'its signal line');
    if (c.t === 'ma') return k(c.k1) + '(' + c.n1 + ') ' + op + ' ' + k(c.k2) + '(' + c.n2 + ')';
    if (c.t === 'price') return 'close ' + op + ' ' + k(c.k) + '(' + c.n + ')';
    if (c.t === 'vol') return 'volume ' + op + ' ' + c.m + '× its ' + c.n + '-candle average';
    if (c.t === 'bb') return 'close ' + op + ' the ' + (c.band === 'mid' ? 'middle' : c.band) + ' Bollinger band (' + c.n + ', ' + c.m + ')';
    return '';
  }

  MP.ruleTest = {
    OPS: OPS, defaults: defaults, mirror: mirror, mirrorCond: mirrorCond, signals: signals, runFile: runFile,
    summary: summary, bySymbol: bySymbol, condText: condText, legCharges: legCharges, roundTrip: roundTrip, chargeKind: chargeKind,
    series: { closes: closes, ma: ma, rsi: rsi, macd: macd, bb: bb, atr: atr, volAvg: volAvg }
  };
})();
