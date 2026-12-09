/* Strategy rule tester page (#rule-test). Build a trading rule from menus, run it over every bundled
   NSE chart, and see the trades and the numbers. The maths lives in js/practice/ruletest-engine.js.
   Saved rules: MP.store doc 'ruleTests' = { rules: [{ id, name, rule, saved, last }], draft: rule }. */
(function () {
  const PR = MP.practice, RT = MP.ruleTest;
  const esc = function (s) { return MP.ui.esc(s); };
  const DOC = 'ruleTests';

  const COND_NEW = {
    rsi: { t: 'rsi', n: 14, op: 'xa', v: 30 },
    macd: { t: 'macd', f: 12, s: 26, g: 9, op: 'xa', vs: 'signal' },
    ma: { t: 'ma', k1: 'ema', n1: 20, op: 'xa', k2: 'ema', n2: 50 },
    price: { t: 'price', op: 'above', k: 'sma', n: 200 },
    vol: { t: 'vol', op: 'above', m: 1.5, n: 20 },
    bb: { t: 'bb', op: 'below', band: 'lower', n: 20, m: 2 }
  };
  const COND_NAMES = { rsi: 'RSI', macd: 'MACD', ma: 'Moving average cross', price: 'Price vs moving average', vol: 'Volume vs average', bb: 'Bollinger band' };

  /* Ready-made examples so a beginner can press Run straight away. */
  const PRESETS = [
    { name: 'Bullish engulfing in an uptrend', rule: { pattern: { id: 'engulfing', quality: 'any' }, conds: [{ t: 'price', op: 'above', k: 'sma', n: 200 }], stop: { t: 'candle' }, target: { t: 'r', v: 2 }, hold: 20 } },
    { name: 'Hammer with RSI oversold', rule: { pattern: { id: 'hammer', quality: 'any' }, conds: [{ t: 'rsi', n: 14, op: 'below', v: 40 }], win: 1, stop: { t: 'candle' }, target: { t: 'r', v: 2 }, hold: 15 } },
    { name: '20/50 EMA crossover, ride the trend', rule: { conds: [{ t: 'ma', k1: 'ema', n1: 20, op: 'xa', k2: 'ema', n2: 50 }], stop: { t: 'atr', v: 2 }, target: { t: 'opposite' }, hold: 0 } },
    { name: 'RSI bounce from 30 on high volume', rule: { conds: [{ t: 'rsi', n: 14, op: 'xa', v: 30 }, { t: 'vol', op: 'above', m: 1.5, n: 20 }], stop: { t: 'pct', v: 3 }, target: { t: 'r', v: 1.5 }, hold: 10 } },
    { name: 'MACD cross above zero', rule: { conds: [{ t: 'macd', f: 12, s: 26, g: 9, op: 'xa', vs: 'zero' }], stop: { t: 'atr', v: 1.5 }, target: { t: 'r', v: 2 }, hold: 30 } },
    { name: 'Breakout chart patterns (short side)', rule: { side: 'short', pattern: { id: 'any-chart', quality: 'any' }, stop: { t: 'pattern' }, target: { t: 'r', v: 2 }, hold: 30 } }
  ];

  function load() { const d = MP.store.get(DOC, {}) || {}; d.rules = d.rules || []; return d; }
  function fresh(o) { return Object.assign(RT.defaults(), JSON.parse(JSON.stringify(o || {}))); }

  let rule = null;      /* the rule in the form */
  let last = null;      /* last run: { rule, trades, sum, syms, skipped, files } */
  let running = 0;      /* run id, so an old run can't overwrite a new one */

  /* ---------- form ---------- */
  function sel(name, opts, val, extra) {
    return '<select data-f="' + name + '"' + (extra || '') + '>' + opts.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(val) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('') + '</select>';
  }
  function num(name, val, min, max, step, w) {
    return '<input type="number" inputmode="decimal" data-f="' + name + '" value="' + esc(val) + '" min="' + min + '" max="' + max + '" step="' + (step || 1) + '" style="width:' + (w || 4.5) + 'em">';
  }
  const OPS4 = [['above', 'is above'], ['below', 'is below'], ['xa', 'crosses above'], ['xb', 'crosses below']];
  const MAK = [['sma', 'SMA'], ['ema', 'EMA']];
  function condRow(c, k) {
    const p = 'c' + k + '.';
    let h = '<div class="rt-cond" data-k="' + k + '"><b>' + esc(COND_NAMES[c.t]) + '</b><span class="rt-cline">';
    if (c.t === 'rsi') h += 'RSI(' + num(p + 'n', c.n, 2, 100) + ') ' + sel(p + 'op', OPS4, c.op) + ' ' + num(p + 'v', c.v, 1, 99);
    if (c.t === 'macd') h += 'MACD(' + num(p + 'f', c.f, 2, 100, 1, 3.5) + ',' + num(p + 's', c.s, 3, 200, 1, 3.5) + ',' + num(p + 'g', c.g, 2, 100, 1, 3.5) + ') line ' + sel(p + 'op', OPS4, c.op) + ' ' + sel(p + 'vs', [['signal', 'signal line'], ['zero', 'zero']], c.vs);
    if (c.t === 'ma') h += sel(p + 'k1', MAK, c.k1) + '(' + num(p + 'n1', c.n1, 2, 250) + ') ' + sel(p + 'op', OPS4, c.op) + ' ' + sel(p + 'k2', MAK, c.k2) + '(' + num(p + 'n2', c.n2, 2, 250) + ')';
    if (c.t === 'price') h += 'Close ' + sel(p + 'op', OPS4, c.op) + ' ' + sel(p + 'k', MAK, c.k) + '(' + num(p + 'n', c.n, 2, 250) + ')';
    if (c.t === 'vol') h += 'Volume ' + sel(p + 'op', OPS4.slice(0, 2), c.op) + ' ' + num(p + 'm', c.m, 0.1, 10, 0.1) + '× the average of the last ' + num(p + 'n', c.n, 2, 100) + ' candles';
    if (c.t === 'bb') h += 'Close ' + sel(p + 'op', OPS4, c.op) + ' the ' + sel(p + 'band', [['upper', 'upper'], ['mid', 'middle'], ['lower', 'lower']], c.band) + ' band (' + num(p + 'n', c.n, 2, 100) + ', ' + num(p + 'm', c.m, 0.5, 4, 0.5) + ')';
    return h + '</span><button class="btn ghost small" data-act="rm" data-k="' + k + '" aria-label="Remove condition">✕</button></div>';
  }
  function patternOptions() {
    const o = [['', 'No pattern (indicators only)'], ['any-candle', 'Any candlestick pattern'], ['any-chart', 'Any chart pattern']];
    PR.CANDLE_IDS.concat(PR.CHART_IDS).forEach(function (p) { o.push([p, PR.topicName(p)]); });
    return o;
  }
  function formHtml(r) {
    const d = load();
    const saved = d.rules.map(function (s) { return [s.id, s.name]; });
    let h = '<div class="rt-top pbar">' +
      '<label class="small">Start from ' + sel('preset', [['', 'Pick an example…']].concat(PRESETS.map(function (p, i) { return ['p' + i, p.name]; })).concat(saved.length ? [['', '──── Your saved rules ────']].concat(saved.map(function (s) { return ['s' + s[0], s[1]]; })) : []), '') + '</label>' +
      '<button class="btn ghost small" data-act="reset">Clear</button></div>';
    h += '<div class="rt-form">';
    h += '<section class="rt-box"><h3>1 · Market</h3><div class="rt-row">' +
      '<label>Trade ' + sel('side', [['long', 'Long (buy first)'], ['short', 'Short (sell first)']], r.side) + '</label>' +
      '<label>Chart ' + sel('tf', [['1d', 'Daily (~6 years)'], ['1h', 'Hourly (~2 years)']], r.tf) + '</label>' +
      '<label>On ' + sel('universe', [['stocks', 'Nifty 50 stocks'], ['index', 'Nifty and Bank Nifty'], ['all', 'Both']], r.universe) + '</label></div></section>';
    h += '<section class="rt-box"><h3>2 · Entry</h3><div class="rt-row">' +
      '<label>Pattern ' + sel('pattern.id', patternOptions(), r.pattern.id) + '</label>' +
      (r.pattern.id ? '<label>' + sel('pattern.quality', [['any', 'Every one the rules found'], ['t', 'Only textbook ones (judged on the day)']], r.pattern.quality) + '</label>' : '') + '</div>' +
      (r.pattern.id ? '<p class="small muted">' + (r.side === 'long' ? 'Bullish' : 'Bearish') + ' versions only (neutral ones like doji count for both sides). The same detectors as the lessons found them.</p>' : '') +
      '<div class="rt-conds">' + r.conds.map(condRow).join('') + '</div>' +
      '<div class="rt-add"><span class="small muted">' + (r.conds.length ? 'And also:' : (r.pattern.id ? 'Add a condition (optional):' : 'Add at least one condition:')) + '</span> ' +
      Object.keys(COND_NEW).map(function (k) { return '<button class="btn ghost small" data-act="add" data-t="' + k + '">+ ' + esc(COND_NAMES[k]) + '</button>'; }).join(' ') + '</div>' +
      (r.conds.some(function (c) { return c.op === 'xa' || c.op === 'xb'; }) ? '<div class="rt-row"><label>A cross counts if it happened in the last ' + num('win', r.win, 1, 20) + ' candle(s)</label></div>' : '') +
      '<div class="rt-row"><label class="chk"><input type="checkbox" data-f="confirm"' + (r.confirm ? ' checked' : '') + '> Wait for a confirmation candle (the next candle is ' + (r.side === 'long' ? 'green and closes above' : 'red and closes below') + ' the signal close)</label></div></section>';
    h += '<section class="rt-box"><h3>3 · Exit</h3><div class="rt-row">' +
      '<label>Stop loss ' + sel('stop.t', [['candle', r.side === 'long' ? 'Below the signal candle low' : 'Above the signal candle high'], ['pattern', "The pattern's own stop"], ['atr', 'ATR(14) multiple'], ['pct', 'Percent from entry']], r.stop.t) +
      (r.stop.t === 'atr' ? ' ' + num('stop.v', r.stop.v, 0.5, 10, 0.5) + '× ATR' : r.stop.t === 'pct' ? ' ' + num('stop.v', r.stop.v, 0.2, 30, 0.1) + '%' : '') + '</label>' +
      '<label>Target ' + sel('target.t', [['r', 'Reward : risk'], ['opposite', 'Opposite signal'], ['none', 'None']], r.target.t) +
      (r.target.t === 'r' ? ' ' + num('target.v', r.target.v, 0.5, 10, 0.5) + 'R' : '') + '</label>' +
      '<label>Max hold ' + num('hold', r.hold, 0, 500) + ' candles <span class="small muted">(0 = no limit)</span></label></div>' +
      (r.stop.t === 'pattern' ? '<p class="small muted">Uses the stop the lesson rules give each pattern; falls back to the signal candle when a pattern has none.</p>' : '') +
      (r.target.t === 'opposite' ? '<p class="small muted">Exit at the next open after the mirrored rule fires: <b>' + esc(mirrorText(r)) + '</b>.</p>' : '') + '</section>';
    h += '<section class="rt-box"><h3>4 · Costs</h3><div class="rt-row">' +
      '<label class="chk"><input type="checkbox" data-f="costs"' + (r.costs ? ' checked' : '') + '> Take off Zerodha charges</label>' +
      '<label>Trade size ₹' + num('size', r.size, 1000, 100000000, 1000, 7) + '</label>' +
      '<label>Slippage ' + num('slip', r.slip, 0, 2, 0.01) + '% each side</label></div>' +
      '<p class="small muted">Long stock trades held overnight pay delivery charges (STT 0.1% each side, stamp duty, DP ₹15.34 per sale); same-day trades on hourly charts pay intraday charges. Stocks can only be shorted overnight through futures, and Nifty / Bank Nifty only trade as futures, so those use futures charges. Slippage hits market exits (stops, time, signal) and entries; targets are limit orders.</p></section>';
    h += '</div><div class="rt-say" id="rtsay">' + sayHtml(r) + '</div>' +
      '<div class="rt-go"><button class="btn big" data-act="run">▶ Test this rule</button>' +
      '<input type="text" id="rtname" placeholder="Name this rule" maxlength="60" value="' + esc(r.name || '') + '"><button class="btn ghost" data-act="save">Save rule</button></div>' +
      '<div id="rtout"></div>';
    return h;
  }
  function entryText(r) {
    const parts = [];
    if (r.pattern.id) {
      const d = r.side === 'long' ? 1 : -1, dn = d > 0 ? 'bullish' : 'bearish';
      const pn = r.pattern.id === 'any-candle' ? 'any ' + dn + ' (or neutral) candlestick pattern' : r.pattern.id === 'any-chart' ? 'any ' + dn + ' chart pattern' : PR.evName({ p: r.pattern.id, d: d }).toLowerCase();
      parts.push(pn + (r.pattern.quality === 't' ? ' (textbook on the day)' : '') + ' appears');
    }
    r.conds.forEach(function (c) { parts.push(RT.condText(c)); });
    return parts.join(' and ');
  }
  function mirrorText(r) { const m = RT.mirror(r); return entryText(m) || 'nothing'; }
  function sayHtml(r) {
    const e = entryText(r);
    if (!e) return '<p class="muted">Pick a pattern or add a condition to build your rule.</p>';
    const stop = r.stop.t === 'atr' ? r.stop.v + '× ATR(14) away' : r.stop.t === 'pct' ? r.stop.v + '% away' : r.stop.t === 'pattern' ? "at the pattern's own stop" : (r.side === 'long' ? 'below the signal candle low' : 'above the signal candle high');
    const tgt = r.target.t === 'r' ? 'take profit at ' + r.target.v + '× the risk' : r.target.t === 'opposite' ? 'exit when the opposite signal comes' : 'no fixed target';
    return '<p><b>Your rule:</b> ' + (r.side === 'long' ? 'Buy' : 'Short') + ' at the next open when ' + esc(e) + (r.conds.some(function (c) { return c.op[0] === 'x'; }) && r.win > 1 ? ' (crosses within ' + r.win + ' candles)' : '') +
      (r.confirm ? ', after a confirmation candle' : '') + '. Stop ' + esc(stop) + ', ' + tgt + (r.hold ? ', and exit after ' + r.hold + ' candles at the latest' : '') + '.</p>';
  }

  /* Read one field from the form into the rule. */
  function setField(r, f, v) {
    const m = /^c(\d+)\.(\w+)$/.exec(f);
    const numeric = function (x) { return x === '' || isNaN(+x) ? x : +x; };
    if (m) { r.conds[+m[1]][m[2]] = numeric(v); return; }
    const p = f.split('.');
    if (p.length === 2) r[p[0]][p[1]] = numeric(v); else r[f] = typeof v === 'boolean' ? v : numeric(v);
  }

  /* ---------- run ---------- */
  function symbolsFor(r) {
    const idx = MP.marketIndex.symbols;
    return MP.market.symbols(r.tf).filter(function (s) { return r.universe === 'all' || (r.universe === 'index') === !!idx[s].index; });
  }
  function validate(r) {
    if (!r.pattern.id && !r.conds.length) return 'Pick a pattern or add at least one condition.';
    for (let k = 0; k < r.conds.length; k++) {
      const c = r.conds[k];
      for (const key in c) if (key !== 't' && key !== 'op' && typeof COND_NEW[c.t][key] === 'number' && !(+c[key] > 0)) return 'Condition ' + (k + 1) + ' (' + COND_NAMES[c.t] + ') has an empty or zero number.';
      if (c.t === 'rsi' && !(c.v > 0 && c.v < 100)) return 'RSI levels go from 1 to 99.';
    }
    if ((r.stop.t === 'atr' || r.stop.t === 'pct') && !(+r.stop.v > 0)) return 'Give the stop loss a number above zero.';
    if (r.target.t === 'r' && !(+r.target.v > 0)) return 'Give the target a number above zero.';
    if (r.stop.t === 'pattern' && !r.pattern.id) return "\"The pattern's own stop\" needs a pattern. Pick one, or choose another stop.";
    return '';
  }
  function run(el) {
    const out = MP.ui.$('#rtout', el);
    const bad = validate(rule);
    if (bad) { out.innerHTML = '<p class="err">' + esc(bad) + '</p>'; return; }
    const r = JSON.parse(JSON.stringify(rule)), id = ++running;
    const syms = symbolsFor(r);
    let done = 0;
    out.innerHTML = '<p class="muted loading" id="rtprog">Loading charts 0 / ' + syms.length + '…</p>';
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const results = [], files = {};
    /* Load a few at a time so a phone does not fetch 20 MB at once. */
    let next = 0;
    function worker() {
      if (next >= syms.length) return Promise.resolve();
      const s = syms[next++];
      return MP.market.load(s, r.tf).then(function (f) {
        if (id !== running) return;
        files[s] = f;
        results.push(RT.runFile(f, r));
        done++;
        const p = MP.ui.$('#rtprog', el); if (p) p.textContent = 'Testing ' + done + ' / ' + syms.length + ' charts…';
      }, function (e) { console.warn(e); done++; }).then(worker);
    }
    Promise.all([worker(), worker(), worker(), worker()]).then(function () {
      if (id !== running || !PR.here(out)) return;
      let trades = [], skipped = { gap: 0, noconfirm: 0, nostop: 0 };
      results.forEach(function (x) { trades = trades.concat(x.trades); for (const k in skipped) skipped[k] += x.skipped[k]; });
      last = { rule: r, trades: trades, sum: RT.summary(trades), syms: RT.bySymbol(trades), skipped: skipped, files: files, nsym: syms.length, sort: 'sumR', page: 0, filter: '' };
      MP.store.update(DOC, {}, function (d) { d = d || {}; d.draft = r; return d; });
      if (!PR.stats('rule-test').played) MP.progress.addXp(5);
      PR.finish('rule-test', 0, 0);
      drawResults(el);
    }).catch(function (e) { PR.fail(out, e); });
  }

  /* ---------- results ---------- */
  function fmtR(x, d) { return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d == null ? 2 : d) + 'R'; }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function cls(x) { return x > 0 ? 'up' : x < 0 ? 'dn' : ''; }
  function kpi(label, val, c, tip) { return '<div class="kpi"' + (tip ? ' title="' + esc(tip) + '"' : '') + '><span>' + label + '</span><b class="' + (c || '') + '">' + val + '</b></div>'; }

  function equitySvg(curve) {
    const W = 640, H = 200, pl = 44, pr = 10, pt = 12, pb = 22;
    if (!curve.length) return '';
    const ys = curve.map(function (p) { return p.eq; }).concat([0]);
    let lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys);
    if (hi - lo < 1) { hi += 0.5; lo -= 0.5; }
    const X = function (i) { return pl + (curve.length < 2 ? 0 : i / (curve.length - 1)) * (W - pl - pr); };
    const Y = function (v) { return pt + (hi - v) / (hi - lo) * (H - pt - pb); };
    let peak = -Infinity, dd = '';
    const pts = curve.map(function (p, i) { return X(i).toFixed(1) + ',' + Y(p.eq).toFixed(1); });
    /* shade the drawdowns: area between the running peak and the curve */
    const peaks = curve.map(function (p) { peak = Math.max(peak, p.eq, 0); return peak; });
    dd = peaks.map(function (p, i) { return X(i).toFixed(1) + ',' + Y(p).toFixed(1); }).join(' ') + ' ' + pts.slice().reverse().join(' ');
    const ticks = [];
    const step = Math.max(1, Math.pow(10, Math.floor(Math.log10((hi - lo) / 2))));
    const nice = (hi - lo) / step > 8 ? step * 2 : step;
    for (let v = Math.ceil(lo / nice) * nice; v <= hi; v += nice) ticks.push(v);
    const yrs = []; let lastY = '';
    curve.forEach(function (p, i) { const y = p.t.slice(0, 4); if (y !== lastY) { lastY = y; yrs.push([i, y]); } });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="rt-eq" role="img" aria-label="Equity curve in R">' +
      ticks.map(function (v) { return '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" class="g' + (v === 0 ? ' z' : '') + '"/><text x="' + (pl - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + (Math.round(v * 10) / 10) + 'R</text>'; }).join('') +
      yrs.filter(function (_, k) { return yrs.length < 9 || k % 2 === 0; }).map(function (y) { return '<text x="' + X(y[0]).toFixed(1) + '" y="' + (H - 6) + '">' + y[1] + '</text>'; }).join('') +
      '<polygon points="' + dd + '" class="dd"/><polyline points="' + pts.join(' ') + '" class="ln"/></svg>';
  }

  function drawResults(el) {
    const out = MP.ui.$('#rtout', el), L = last, s = L.sum, r = L.rule;
    if (!s.n) {
      out.innerHTML = '<h2>Results</h2><p>No trades. The rule never fired on ' + L.nsym + ' charts' + (L.skipped.noconfirm ? ' (' + L.skipped.noconfirm + ' signals had no confirmation candle)' : '') + '. Try fewer conditions, a wider cross window, or another pattern.</p>';
      return;
    }
    const tf = r.tf === '1d' ? 'days' : 'hours';
    let h = '<h2>Results</h2><p class="muted small">' + s.n + ' trades on ' + L.syms.length + ' of ' + L.nsym + ' charts' + (r.costs ? ', after charges' : ', before charges') + '. All trades added up in the order they closed, as if you took every one.</p>';
    if (s.n < 30) h += '<p class="warn">Only ' + s.n + ' trades. That is too few to trust: a handful of lucky or unlucky trades can swing every number here.</p>';
    h += '<div class="kpis">' +
      kpi('Trades', s.n) + kpi('Win rate', pct(s.winRate), '', 'Trades that ended above 0R') +
      kpi('Average R', fmtR(s.avgR), cls(s.avgR), 'What one trade made on average, in units of the risk') +
      kpi('Expectancy', fmtR(s.expectancy), cls(s.expectancy), 'win% × average win − loss% × average loss') +
      kpi('Average win', fmtR(s.avgWin), 'up') + kpi('Average loss', fmtR(s.avgLoss), 'dn') +
      kpi('Total', fmtR(s.sumR, 1), cls(s.sumR)) + kpi('Max drawdown', fmtR(s.maxDD, 1), 'dn', 'Biggest fall from a high point of the equity curve') +
      kpi('Profit factor', s.pf == null ? '∞' : s.pf.toFixed(2), s.pf == null || s.pf > 1 ? 'up' : 'dn', 'Total won ÷ total lost') +
      kpi('Worst losing run', s.streak + ' in a row') + kpi('Average hold', s.avgBars.toFixed(1) + ' ' + tf) + '</div>';
    h += '<p class="rt-verdict">' + verdict(s) + '</p>';
    h += '<h3>Equity curve</h3><div class="rt-eqwrap">' + equitySvg(s.curve) + '</div><p class="small muted">Cumulative R. Shaded = drawdown from the last high. If you risk 1% of your capital per trade, 1R ≈ 1% (so a ' + fmtR(s.maxDD, 1) + ' drawdown ≈ ' + Math.abs(s.maxDD).toFixed(0) + '% down, before compounding).</p>';
    const why = s.why, WHY = { target: 'Target hit', stop: 'Stopped out', time: 'Max hold reached', signal: 'Opposite signal', open: 'Still open at data end' };
    h += '<div class="rt-two"><div><h3>How trades ended</h3><table class="rt-t"><tbody>' + Object.keys(WHY).filter(function (k) { return why[k]; }).map(function (k) { return '<tr><td>' + WHY[k] + '</td><td>' + why[k] + '</td><td>' + pct(why[k] / s.n) + '</td></tr>'; }).join('') + '</tbody></table>' +
      ((L.skipped.gap || L.skipped.noconfirm) ? '<p class="small muted">Skipped: ' + [L.skipped.gap ? L.skipped.gap + ' signals where the next open was already past the stop' : '', L.skipped.noconfirm ? L.skipped.noconfirm + ' signals with no confirmation candle' : ''].filter(Boolean).join('; ') + '.</p>' : '') +
      (r.costs ? '<p class="small muted">Charges cost ' + fmtR(-avg(L.trades, 'costR')) + ' per trade on average (₹' + Math.round(avg(L.trades, 'costRs')).toLocaleString('en-IN') + ').</p>' : '') + '</div>';
    h += '<div><h3>By year</h3><table class="rt-t"><thead><tr><th>Year</th><th>Trades</th><th>Win</th><th>Total</th></tr></thead><tbody>' + Object.keys(s.years).sort().map(function (y) { const Y = s.years[y]; return '<tr><td>' + y + '</td><td>' + Y.n + '</td><td>' + pct(Y.wins / Y.n) + '</td><td class="' + cls(Y.sumR) + '">' + fmtR(Y.sumR, 1) + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p class="small muted">A rule that only works in one or two years probably fits those years, not the market.</p></div></div>';
    h += '<h3>By symbol</h3><p class="small muted">Tap a column to sort, tap a symbol to see only its trades.</p><div class="rt-scroll" id="rtsym"></div>';
    h += '<h3>Trades</h3><div id="rtview"></div><div class="rt-scroll" id="rttr"></div>';
    out.innerHTML = h;
    drawSymbols(el); drawTrades(el);
  }
  function avg(ts, k) { let x = 0; ts.forEach(function (t) { x += t[k]; }); return ts.length ? x / ts.length : 0; }
  function verdict(s) {
    if (s.n < 30) return 'Not enough trades to judge yet.';
    if (s.expectancy > 0.2 && s.maxDD > -15) return '✅ Positive expectancy with a drawdown you could sit through. Next: check it holds in most years and on most symbols, then forward-test it.';
    if (s.expectancy > 0) return '🟡 Slightly positive. After real-world slippage and the times you would skip a trade, the edge may vanish.';
    return '🔴 Negative expectancy: taking every signal lost money. Try a trend filter, a confirmation candle or a different exit, and keep the trade count high.';
  }
  function drawSymbols(el) {
    const L = last, box = MP.ui.$('#rtsym', el);
    const rows = L.syms.slice().sort(function (a, b) { return L.sort === 'sym' ? (a.sym < b.sym ? -1 : 1) : b[L.sort] - a[L.sort]; });
    const th = function (k, t) { return '<th data-sort="' + k + '"' + (L.sort === k ? ' class="on"' : '') + '>' + t + '</th>'; };
    box.innerHTML = '<table class="rt-t rt-click"><thead><tr>' + th('sym', 'Symbol') + th('n', 'Trades') + th('winRate', 'Win') + th('avgR', 'Avg') + th('sumR', 'Total') + th('maxDD', 'Max DD') + '</tr></thead><tbody>' +
      rows.map(function (x) {
        return '<tr data-sym="' + esc(x.sym) + '"' + (L.filter === x.sym ? ' class="on"' : '') + '><td>' + esc((MP.marketIndex.symbols[x.sym] || {}).name || x.sym) + '</td><td>' + x.n + '</td><td>' + pct(x.winRate) + '</td><td class="' + cls(x.avgR) + '">' + fmtR(x.avgR) + '</td><td class="' + cls(x.sumR) + '">' + fmtR(x.sumR, 1) + '</td><td>' + fmtR(x.maxDD, 1) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  const PAGE = 40;
  function drawTrades(el) {
    const L = last, box = MP.ui.$('#rttr', el);
    const list = L.sum.sorted.filter(function (t) { return !L.filter || t.sym === L.filter; }).slice().reverse();
    const shown = list.slice(0, (L.page + 1) * PAGE);
    const WHY = { target: '🎯 target', stop: '🛑 stop', time: '⏱ time', signal: '↩ signal', open: '… open' };
    box.innerHTML = (L.filter ? '<p>Showing <b>' + esc(L.filter) + '</b> only · <button class="btn ghost small" data-act="allsym">Show all symbols</button></p>' : '') +
      '<p class="small muted">Newest first. Tap a trade to see it on the chart.</p><table class="rt-t rt-click"><thead><tr><th>Entry</th><th>Symbol</th><th>In</th><th>Out</th><th>Exit</th><th>R</th></tr></thead><tbody>' +
      shown.map(function (t) {
        const k = L.trades.indexOf(t);
        return '<tr data-tr="' + k + '"><td>' + esc(t.t0) + '</td><td>' + esc(t.sym) + '</td><td>' + PR.px(t.entry) + '</td><td>' + PR.px(t.exit) + '</td><td>' + WHY[t.why] + '</td><td class="' + cls(t.r) + '">' + fmtR(t.r) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      (list.length > shown.length ? '<p><button class="btn ghost" data-act="more">Show more (' + (list.length - shown.length) + ' left)</button></p>' : '');
  }
  function showTrade(el, k) {
    const t = last.trades[k], f = last.files[t.sym], r = last.rule, view = MP.ui.$('#rtview', el);
    if (!t || !f) return;
    const a = Math.max(0, t.s - 40), b = Math.min(f.cs.length - 1, t.x + 12);
    const o = {
      highlight: [[t.s, t.sig]], volume: r.conds.some(function (c) { return c.t === 'vol'; }), volAvg: true,
      hlines: [{ price: t.entry, text: 'Entry ' + PR.px(t.entry), color: MP.COLORS.blue, from: t.e, to: t.x },
        { price: t.stop, text: 'Stop ' + PR.px(t.stop), color: MP.COLORS.down, from: t.e, to: t.x }]
        .concat(t.target != null ? [{ price: t.target, text: 'Target ' + PR.px(t.target), color: MP.COLORS.up, from: t.e, to: t.x }] : []),
      labels: [{ i: t.e, text: r.side === 'long' ? 'Buy' : 'Sell', pos: r.side === 'long' ? 'below' : 'above', color: MP.COLORS.blue },
        { i: t.x, text: 'Exit ' + fmtR(t.r, 1), pos: r.side === 'long' ? 'above' : 'below', color: t.r > 0 ? MP.COLORS.up : MP.COLORS.down }]
    };
    const sp = PR.spec(f.cs, a, b, o);
    /* indicators the rule uses, drawn on the chart */
    const S = RT.series, cut = function (xs) { return xs.slice(a, b + 1); };
    const ov = [], panes = sp.panes || [];
    const colors = [MP.COLORS.orange, MP.COLORS.purple, MP.COLORS.gray];
    const addMa = function (kind, n) { const lab = (kind === 'ema' ? 'EMA ' : 'SMA ') + n; if (!ov.some(function (x) { return x.text === lab; })) ov.push({ values: cut(S.ma(f, kind, n)), color: colors[ov.length % 3], text: lab }); };
    r.conds.forEach(function (c) {
      if (c.t === 'ma') { addMa(c.k1, c.n1); addMa(c.k2, c.n2); }
      if (c.t === 'price') addMa(c.k, c.n);
      if (c.t === 'bb') { const B = S.bb(f, c.n, c.m); ov.push({ values: cut(B.upper), color: MP.COLORS.gray, text: 'BB' }); ov.push({ values: cut(B.lower), color: MP.COLORS.gray }); }
      if (c.t === 'rsi') panes.push({ kind: 'rsi', title: 'RSI ' + c.n, values: cut(S.rsi(f, c.n)), levels: [c.v, 100 - c.v].sort(function (x, y) { return x - y; }) });
      if (c.t === 'macd') { const M = S.macd(f, c.f, c.s, c.g); panes.push({ kind: 'macd', title: 'MACD', macd: cut(M.macd), signal: cut(M.signal), hist: cut(M.hist) }); }
    });
    if (ov.length) sp.overlays = ov;
    if (panes.length) sp.panes = panes;
    const ev = t.p ? ' · signal: ' + esc(PR.evName({ p: t.p, d: r.side === 'long' ? 1 : -1 })) : '';
    view.innerHTML = '<div class="rt-trade"><div class="rt-th"><b>' + esc(t.sym) + '</b> ' + esc(t.t0) + ' → ' + esc(t.t1) + ev + ' · ' + t.bars + ' ' + (r.tf === '1d' ? 'days' : 'hours') +
      ' · <b class="' + cls(t.r) + '">' + fmtR(t.r) + '</b> (' + (t.pct >= 0 ? '+' : '') + t.pct.toFixed(1) + '% price move' + (r.costs ? ', charges ₹' + Math.round(t.costRs) : '') + ')<button class="btn ghost small" data-act="close" aria-label="Close chart">✕</button></div>' +
      '<div class="chart">' + MP.chart(sp) + '</div>' + PR.reveal(f, a, b) + '</div>';
    view.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ---------- page ---------- */
  function draw(el) {
    el.innerHTML = formHtml(rule);
    if (last && same(last.rule, rule)) drawResults(el);
  }
  /* Same rule apart from its name? */
  function same(a, b) { return JSON.stringify(Object.assign({}, a, { name: '' })) === JSON.stringify(Object.assign({}, b, { name: '' })); }
  function wire(el) {
    el.addEventListener('change', function (e) {
      const f = e.target.dataset.f;
      if (f === 'preset') {
        const v = e.target.value;
        if (v[0] === 'p') rule = fresh(Object.assign({ name: PRESETS[+v.slice(1)].name }, PRESETS[+v.slice(1)].rule));
        else if (v[0] === 's') { const s = load().rules.find(function (x) { return x.id === v.slice(1); }); if (s) rule = fresh(s.rule); }
        draw(el); return;
      }
      if (!f) return;
      setField(rule, f, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
      if (f === 'pattern.id' && !rule.pattern.id && rule.stop.t === 'pattern') rule.stop.t = 'candle';
      if (f === 'stop.t' && rule.stop.t === 'atr' && !(rule.stop.v > 0 && rule.stop.v <= 10)) rule.stop.v = 1.5;
      if (f === 'stop.t' && rule.stop.t === 'pct' && !(rule.stop.v > 0)) rule.stop.v = 3;
      /* structural changes redraw the form; plain numbers only refresh the summary line so typing isn't interrupted */
      if (/^(side|pattern\.id|stop\.t|target\.t|c\d+\.op|preset)$/.test(f)) { const y = window.scrollY; draw(el); window.scrollTo(0, y); }
      else MP.ui.$('#rtsay', el).innerHTML = sayHtml(rule);
    });
    el.addEventListener('input', function (e) { if (e.target.dataset.f && e.target.type === 'number') { setField(rule, e.target.dataset.f, e.target.value); MP.ui.$('#rtsay', el).innerHTML = sayHtml(rule); } });
    el.addEventListener('click', function (e) {
      const b = e.target.closest('[data-act],[data-sort],[data-sym],[data-tr]');
      if (!b || !el.contains(b)) return;
      const act = b.dataset.act, y = window.scrollY;
      if (act === 'add') { rule.conds.push(JSON.parse(JSON.stringify(COND_NEW[b.dataset.t]))); draw(el); window.scrollTo(0, y); }
      else if (act === 'rm') { rule.conds.splice(+b.dataset.k, 1); draw(el); window.scrollTo(0, y); }
      else if (act === 'reset') { rule = fresh(); last = null; draw(el); }
      else if (act === 'run') { rule.name = MP.ui.$('#rtname', el).value.trim(); run(el); }
      else if (act === 'save') save(el);
      else if (act === 'more') { last.page++; drawTrades(el); }
      else if (act === 'allsym') { last.filter = ''; last.page = 0; drawSymbols(el); drawTrades(el); }
      else if (act === 'close') MP.ui.$('#rtview', el).innerHTML = '';
      else if (b.dataset.sort) { last.sort = b.dataset.sort; drawSymbols(el); }
      else if (b.dataset.sym) { last.filter = last.filter === b.dataset.sym ? '' : b.dataset.sym; last.page = 0; drawSymbols(el); drawTrades(el); MP.ui.$('#rttr', el).scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      else if (b.dataset.tr) showTrade(el, +b.dataset.tr);
    });
  }
  function save(el) {
    const name = MP.ui.$('#rtname', el).value.trim();
    if (!name) { MP.ui.toast('Give the rule a name first.'); MP.ui.$('#rtname', el).focus(); return; }
    rule.name = name;
    const res = last && same(last.rule, rule) ? { n: last.sum.n, win: last.sum.winRate, avgR: last.sum.avgR, dd: last.sum.maxDD } : null;
    MP.store.update(DOC, {}, function (d) {
      d = d || {}; d.rules = d.rules || [];
      const old = d.rules.find(function (x) { return x.name === name; });
      const row = { id: old ? old.id : Date.now().toString(36), name: name, rule: JSON.parse(JSON.stringify(rule)), saved: MP.progress.today(), last: res || (old && old.last) || null };
      if (old) d.rules[d.rules.indexOf(old)] = row; else d.rules.push(row);
      return d;
    });
    MP.ui.toast('Saved "' + name + '". Find it under "Start from".');
    const y = window.scrollY; draw(el); window.scrollTo(0, y);
  }

  PR.register({
    id: 'rule-test', section: 'trade', icon: '🧪', name: 'Strategy tester',
    desc: 'Build a trading rule from menus and test it on every chart: win rate, expectancy, drawdown, every trade.',
    intro: 'Pick an entry (a pattern and/or indicator conditions), a stop, a target and a time limit. The tester takes <b>every</b> signal on 6 years of real Nifty 50 charts. Signals are read on a candle\'s close and the trade opens at the next candle\'s open, so it never peeks at the future. One trade at a time per stock. If a candle touches both stop and target, the stop counts.',
    statLine: function (s) { const n = load().rules.length; return s.played ? s.played + ' tests run' + (n ? ' · ' + n + ' saved' : '') : 'Not tried yet'; },
    render: function (el) {
      if (!RT) { el.innerHTML = '<p class="err">The tester engine did not load.</p>'; return; }
      if (!rule) { const d = load(); rule = fresh(d.draft || PRESETS[0].rule); if (!d.draft) rule.name = PRESETS[0].name; }
      draw(el); wire(el);
    }
  });
})();
