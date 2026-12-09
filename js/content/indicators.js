/* Group: Indicators. Indicator lines are computed with js/indicators.js. */
(function () {
  const I = MP.ind;
  const BLUE = '#2563eb', ORANGE = '#ea580c', GREEN = '#16a34a', RED = '#e11d48', PURPLE = '#7c3aed';
  const closes = function (cs) { return cs.map(function (c) { return c.c; }); };
  const series = function (pts, seed) { return MP.path(pts, { noise: 1.1, wick: 1, seed: seed }); };
  /* Indexes where a crosses above b (dir 1) or below b (dir -1). */
  const crosses = function (a, b, from) {
    const out = [];
    for (let i = Math.max(1, from || 1); i < a.length; i++) {
      const bp = typeof b === 'number' ? b : b[i - 1], bc = typeof b === 'number' ? b : b[i];
      if (a[i - 1] == null || a[i] == null || bp == null || bc == null) continue;
      if (a[i - 1] <= bp && a[i] > bc) out.push({ i: i, dir: 1 });
      if (a[i - 1] >= bp && a[i] < bc) out.push({ i: i, dir: -1 });
    }
    return out;
  };
  const TREND = [[0, 100], [12, 98], [30, 125], [40, 118], [55, 132], [62, 128], [80, 104], [90, 108]];
  const RANGE = [[0, 100], [8, 108], [16, 100], [24, 108.5], [32, 99.5], [40, 108], [48, 100], [56, 107.5], [64, 101]];

  /* ---------------- Moving averages ---------------- */
  MP.add({
    id: 'moving-averages', group: 'indicators', name: 'Moving averages (SMA and EMA)', bias: 'Trend following (lagging)',
    summary: 'The average closing price of the last N candles, recalculated every candle. It smooths out noise so the trend is easier to see.',
    why: 'If price stays above its average, recent prices are higher than older ones: an uptrend. Below the average: a downtrend.',
    sections: [
      { h: 'How it is calculated', list: [
        '<b>SMA (simple)</b>: add the last N closes and divide by N. Every close has the same weight.',
        '<b>EMA (exponential)</b>: EMA today = close × k + EMA yesterday × (1 − k), where k = 2 ÷ (N + 1). Recent prices count more, so it reacts faster. Varsity recommends EMAs.',
        'Common periods: 9, 21, 50, 100, 200.'
      ] }
    ],
    context: ['Moving averages are <b>trend-following</b> tools. They work in trends and lose money in sideways markets.'],
    rules: [
      '<b>Price crossover</b> (Varsity): buy when price closes above the EMA and hold; exit when it closes below.',
      '<b>Two-average crossover</b> (Varsity): buy when the faster EMA crosses above the slower one; exit when it crosses back below. This filters many sideways whipsaws.',
      'Varsity\'s pairs: <b>9×21</b> (short term, a few sessions), <b>25×50</b> (a few weeks), <b>50×100</b> (a few months), <b>100×200</b> (long term).'
    ],
    confirm: ['Use with candlesticks, support/resistance and volume. Varsity\'s checklist treats indicators as confirmation, not the main reason to trade.'],
    entry: ['On the crossover close. If price has already run far past the crossover, Varsity suggests waiting for a pullback.'],
    stop: ['The opposite crossover is the exit. Many traders also use a price stop below a recent swing low.'],
    target: ['None by design: hold until the opposite signal. One big trend can pay for many small whipsaw losses, so the system expects you to take every signal.'],
    fails: ['Sideways markets: many small losing signals (whipsaws).', 'Lag: entries and exits are always late.'],
    diagrams: [
      { title: '9 and 21 EMA crossovers in a trending market', spec: function () {
        const cs = series(TREND, 7), cl = closes(cs), f = I.ema(cl, 9), s = I.ema(cl, 21);
        const x = crosses(f, s, 22);
        return { candles: cs, overlays: [{ values: f, color: BLUE, text: 'EMA 9' }, { values: s, color: ORANGE, text: 'EMA 21' }],
          labels: x.map(function (c) { return { i: c.i, text: c.dir > 0 ? 'Buy' : 'Exit', pos: c.dir > 0 ? 'below' : 'above', color: c.dir > 0 ? GREEN : RED }; }) };
      } }
    ],
    variants: [
      { title: 'Whipsaws in a sideways market', kind: 'weak', caption: 'The same 9×21 system in a range: frequent crossovers, most of them small losses.', spec: function () {
        const cs = series(RANGE, 8), cl = closes(cs), f = I.ema(cl, 9), s = I.ema(cl, 21);
        const x = crosses(f, s, 22);
        return { candles: cs, overlays: [{ values: f, color: BLUE, text: 'EMA 9' }, { values: s, color: ORANGE, text: 'EMA 21' }],
          labels: x.map(function (c) { return { i: c.i, text: c.dir > 0 ? 'Buy' : 'Exit', pos: c.dir > 0 ? 'below' : 'above', color: c.dir > 0 ? GREEN : RED }; }) };
      } },
      { title: 'SMA vs EMA (both 20)', kind: 'valid', caption: 'The EMA (blue) turns sooner than the SMA (grey) after the top.', spec: function () {
        const cs = series(TREND, 9), cl = closes(cs);
        return { candles: cs, overlays: [{ values: I.sma(cl, 20), color: '#64748b', text: 'SMA 20' }, { values: I.ema(cl, 20), color: BLUE, text: 'EMA 20' }] };
      } }
    ],
    sources: ['v13', 'murphy'],
    examples: null
  });

  /* ---------------- RSI ---------------- */
  MP.add({
    id: 'rsi', group: 'indicators', name: 'RSI (Relative Strength Index)', bias: 'Momentum oscillator',
    summary: 'A 0 to 100 oscillator by J. Welles Wilder that compares the size of recent gains with recent losses. High RSI = strong upward momentum, low RSI = strong downward momentum.',
    why: 'If most recent candles closed up, and by large amounts, the up-move has momentum. When momentum stretches very far, a pause or pullback becomes more likely.',
    sections: [
      { h: 'How it is calculated', list: [
        'RS = average gain ÷ average loss over the last <b>14</b> periods (Wilder\'s default).',
        'RSI = 100 − 100 ÷ (1 + RS).',
        'Wilder smooths the averages: new average = (previous average × 13 + today\'s gain or loss) ÷ 14. Charting platforms use this; a plain 14-day average gives slightly different numbers.'
      ] }
    ],
    context: ['Varsity calls RSI a <b>leading</b> indicator: it can warn early, but gives more false signals than lagging ones.'],
    rules: [
      '<b>Overbought</b>: Wilder used <b>above 70</b>. <b>Oversold</b>: <b>below 30</b>.',
      'The Varsity author personally prefers <b>80/20</b> for fewer, stronger signals.',
      'Overbought does <b>not</b> mean "sell now". In a strong trend RSI can stay above 70 for weeks. Varsity: if RSI stays in an extreme zone for long, trade with the momentum, not against it.',
      '<b>Divergence</b> (Wilder, Murphy): price makes a higher high but RSI makes a lower high = bearish warning; price makes a lower low but RSI makes a higher low = bullish warning.'
    ],
    confirm: ['RSI is <b>not a standalone</b> signal (Varsity). Use it to confirm a candlestick pattern: for example, a hammer while RSI is oversold and turning up.'],
    entry: ['From the candle pattern, not from RSI alone.'],
    stop: ['From the candle pattern.'],
    target: ['From support/resistance.'],
    fails: ['Shorting just because RSI > 70 in a strong uptrend.', 'Shorter look-back periods (for example 7) make RSI jumpier and give more false signals.'],
    notes: ['The Varsity chapter text says RSI works best in sideways markets, but the author corrects this in the comments: RSI is a momentum tool and readings between the bands carry little information.'],
    diagrams: [
      { title: 'Price with RSI(14): overbought and oversold zones', spec: function () {
        const cs = series(TREND, 11), r = I.rsi(closes(cs), 14);
        const marks = [];
        crosses(r, 70, 15).forEach(function (c) { if (c.dir > 0) marks.push({ i: c.i, v: r[c.i], text: '>70', color: RED }); });
        crosses(r, 30, 15).forEach(function (c) { if (c.dir < 0) marks.push({ i: c.i, v: r[c.i], text: '<30', color: GREEN }); });
        return { candles: cs, panes: [{ kind: 'rsi', title: 'RSI 14', values: r, levels: [30, 70], marks: marks }] };
      } }
    ],
    variants: [
      { title: 'Staying overbought in a strong trend', kind: 'weak', caption: 'RSI stays above 70 for a long stretch while price keeps rising. Shorting every "overbought" reading would have lost money.', spec: function () {
        const cs = series([[0, 100], [10, 99], [40, 150], [44, 147]], 12), r = I.rsi(closes(cs), 14);
        return { candles: cs, panes: [{ kind: 'rsi', title: 'RSI 14', values: r, levels: [30, 70] }] };
      } },
      { title: '80/20 levels (Varsity author\'s preference)', kind: 'valid', caption: 'Same chart with stricter levels: fewer signals, only the most stretched moves.', spec: function () {
        const cs = series(TREND, 11), r = I.rsi(closes(cs), 14);
        return { candles: cs, panes: [{ kind: 'rsi', title: 'RSI 14', values: r, levels: [20, 80] }] };
      } }
    ],
    sources: ['v14', 'wilder', 'murphy'],
    examples: null
  });

  /* ---------------- MACD ---------------- */
  MP.add({
    id: 'macd', group: 'indicators', name: 'MACD', bias: 'Trend and momentum (lagging)',
    summary: 'Moving Average Convergence Divergence, by Gerald Appel. It measures the gap between a fast and a slow EMA, and whether that gap is growing or shrinking.',
    why: 'When the fast EMA pulls away above the slow EMA, short-term prices are rising faster than long-term ones: momentum is building upward.',
    sections: [
      { h: 'How it is calculated (12, 26, 9)', list: [
        '<b>MACD line</b> = 12-period EMA − 26-period EMA of closes.',
        '<b>Signal line</b> = 9-period EMA of the MACD line.',
        '<b>Histogram</b> = MACD line − signal line. Bars above zero when MACD is above the signal.'
      ] }
    ],
    context: ['MACD is built from moving averages, so it is <b>lagging</b> and works best in trending markets.'],
    rules: [
      '<b>Signal-line crossover</b>: MACD crosses <b>above</b> the signal line = bullish; <b>below</b> = bearish.',
      '<b>Zero-line crossover</b>: MACD going from negative to positive = bullish momentum building (slower, more confirmed signal).',
      '<b>Divergence</b>: price makes a new high but MACD makes a lower high = momentum fading.'
    ],
    confirm: ['Varsity: indicators confirm, they do not lead. If MACD agrees with your candlestick setup you may size up; if it disagrees, size down or skip.'],
    entry: ['From the candle pattern, confirmed by MACD direction.'],
    stop: ['From the candle pattern.'],
    target: ['From support/resistance.'],
    fails: ['Sideways markets: MACD crosses back and forth around zero and gives repeated false signals.'],
    notes: ['The Varsity ch.15 checklist line describes the bullish crossover backwards ("signal line greater than MACD"). The author confirmed in the comments that the <b>MACD line above the signal line</b> is the bullish case, which is what this page uses.'],
    diagrams: [
      { title: 'Price with MACD (12, 26, 9) and its crossovers', spec: function () {
        const cs = series(TREND, 13), m = I.macd(closes(cs));
        const marks = crosses(m.macd, m.signal, 34).map(function (c) { return { i: c.i, v: m.macd[c.i], text: c.dir > 0 ? 'Bull' : 'Bear', color: c.dir > 0 ? GREEN : RED }; });
        return { candles: cs, panes: [{ kind: 'macd', title: 'MACD 12, 26, 9', macd: m.macd, signal: m.signal, hist: m.hist, marks: marks }] };
      } }
    ],
    variants: [
      { title: 'Choppy signals in a range', kind: 'weak', caption: 'In a sideways market MACD hugs zero and crosses often. Most of these crossovers lead nowhere.', spec: function () {
        const cs = series(RANGE, 14), m = I.macd(closes(cs));
        const marks = crosses(m.macd, m.signal, 34).map(function (c) { return { i: c.i, v: m.macd[c.i], color: c.dir > 0 ? GREEN : RED }; });
        return { candles: cs, panes: [{ kind: 'macd', title: 'MACD 12, 26, 9', macd: m.macd, signal: m.signal, hist: m.hist, marks: marks }] };
      } }
    ],
    sources: ['v15', 'appel', 'murphy'],
    examples: null
  });

  /* ---------------- Bollinger ---------------- */
  MP.add({
    id: 'bollinger', group: 'indicators', name: 'Bollinger Bands', bias: 'Volatility',
    summary: 'A 20-period moving average with a band 2 standard deviations above and below it. The bands widen when price is volatile and narrow when it is quiet.',
    why: 'Statistically, most closes fall inside two standard deviations of the average. A close outside the band is unusual, and in a range, unusual moves tend to snap back.',
    sections: [
      { h: 'How it is calculated (20, 2)', list: [
        '<b>Middle band</b> = 20-period SMA of closes.',
        '<b>Upper band</b> = middle + 2 × standard deviation of the last 20 closes.',
        '<b>Lower band</b> = middle − 2 × standard deviation.'
      ] }
    ],
    context: ['Varsity: the bands work in <b>sideways</b> markets and fail in <b>trending</b> ones. Check the trend first.'],
    rules: [
      '<b>Sideways market</b> (Varsity): price at the upper band = relatively expensive, consider shorting with the middle band as target. Price at the lower band = relatively cheap, consider buying with the middle band as target.',
      '<b>Trending market</b>: price can "walk the band", closing at or above the upper band candle after candle. Fading it is a losing trade.',
      '<b>Squeeze</b> (Bollinger): when the bands become unusually narrow, a big move often follows. The squeeze does not tell you the direction.',
      'John Bollinger\'s own rule: a touch of a band is <b>not</b> a signal on its own.'
    ],
    confirm: ['Use with a candlestick reversal pattern at the band (for example a shooting star at the upper band in a range).'],
    entry: ['In a range: at the band, after a reversal candle.'],
    stop: ['Beyond the reversal candle\'s high or low.'],
    target: ['The middle band (Varsity), or the opposite band in a clean range.'],
    fails: ['Shorting the upper band in a strong uptrend.', 'Assuming a squeeze will break in a particular direction.'],
    diagrams: [
      { title: 'Mean reversion inside a range', spec: function () {
        const cs = series(RANGE, 15), b = I.bollinger(closes(cs), 20, 2);
        return { candles: cs, fill: { upper: b.upper, lower: b.lower, color: BLUE }, overlays: [{ values: b.upper, color: BLUE, text: 'Upper' }, { values: b.mid, color: ORANGE, text: 'SMA 20', dash: true }, { values: b.lower, color: BLUE, text: 'Lower' }] };
      } }
    ],
    variants: [
      { title: 'Walking the band in a trend', kind: 'weak', caption: 'Price rides the upper band in an uptrend. Selling every touch fails, exactly as Varsity warns.', spec: function () {
        const cs = series([[0, 100], [20, 101], [50, 140], [54, 138]], 16), b = I.bollinger(closes(cs), 20, 2);
        return { candles: cs, fill: { upper: b.upper, lower: b.lower, color: BLUE }, overlays: [{ values: b.upper, color: BLUE, text: 'Upper' }, { values: b.mid, color: ORANGE, text: 'SMA 20', dash: true }, { values: b.lower, color: BLUE, text: 'Lower' }] };
      } },
      { title: 'Squeeze then expansion', kind: 'valid', caption: 'The bands pinch together during a quiet stretch, then widen sharply when price breaks out.', spec: function () {
        const cs = MP.join(MP.path([[0, 100], [10, 106], [20, 98], [24, 101], [44, 101.5]], { noise: 0.35, wick: 0.4, seed: 17 }), MP.path([[0, 102.5], [10, 115]], { noise: 1.2, wick: 1, seed: 18 }));
        const b = I.bollinger(closes(cs), 20, 2);
        return { candles: cs, fill: { upper: b.upper, lower: b.lower, color: BLUE }, overlays: [{ values: b.upper, color: BLUE, text: 'Upper' }, { values: b.mid, color: ORANGE, text: 'SMA 20', dash: true }, { values: b.lower, color: BLUE, text: 'Lower' }],
          labels: [{ i: 40, text: 'Squeeze', pos: 'below', color: PURPLE }] };
      } }
    ],
    sources: ['v15', 'boll'],
    examples: null
  });
})();
