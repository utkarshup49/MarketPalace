/* Group: Basics */
(function () {
  const C = MP.C;

  MP.add({
    id: 'candle-anatomy', group: 'basics', name: 'Reading a candle',
    summary: 'Every candle shows four prices for one period: open, high, low and close (OHLC). The period is whatever timeframe you chose: one day, one hour, fifteen minutes.',
    sections: [
      { h: 'The parts', list: [
        '<b>Real body</b>: the box between open and close. Green (Varsity calls it blue) means close > open. Red means close < open.',
        '<b>Upper shadow (wick)</b>: from the top of the body to the high.',
        '<b>Lower shadow (wick)</b>: from the bottom of the body to the low.',
        '<b>Range</b>: high minus low. Varsity measures candle length as a % of price, for example (high − low) / low.',
        'A long body means one side was in control all session. A small body with long shadows means both sides fought and neither won.'
      ] },
      { h: 'Three rules Varsity repeats for every pattern', list: [
        '<b>Buy strength, sell weakness.</b> Strength = a green candle (close > open). Weakness = a red candle. Do not buy on a red day hoping it turns.',
        '<b>Be flexible, but quantify the flexibility.</b> Real candles are rarely perfect. Decide your tolerance up front (for example "a shadow below 1% of price counts as no shadow") and stick to it.',
        '<b>Look for the prior trend.</b> A bullish reversal pattern needs a prior downtrend; a bearish one needs a prior uptrend. The marubozu is the only exception.'
      ] },
      { h: 'Risk taker vs risk averse entry', list: [
        '<b>Risk taker</b>: enters on the pattern day itself, near the close (Varsity says around 3:20 PM for NSE), after checking the candle really matches the rules.',
        '<b>Risk averse</b>: waits one more candle. Buys only if the next candle is green (for a bullish pattern) or shorts only if it is red (for a bearish pattern). Better confirmation, worse price.',
        'The stop loss stays the same either way: below the pattern low for longs, above the pattern high for shorts.'
      ] }
    ],
    diagrams: [
      { title: 'A green (bullish) and a red (bearish) candle', spec: function () {
        return { candles: [C(103, 103.6, 102.6, 103.2), C(104.5, 106.5, 97.5, 99.5), C(101, 101.6, 100.4, 101), C(100, 106, 98, 104.5)],
          highlight: [1, 3],
          labels: [{ i: 1, text: 'Red: close < open', pos: 'above', color: '#e11d48' }, { i: 3, text: 'Green: close > open', pos: 'above', color: '#16a34a' }],
          hlines: [{ price: 106, text: 'High', from: 3, to: 3, color: '#64748b' }, { price: 104.5, text: 'Close', from: 3, to: 3, color: '#16a34a' }, { price: 100, text: 'Open', from: 3, to: 3, color: '#16a34a' }, { price: 98, text: 'Low', from: 3, to: 3, color: '#64748b' }] };
      } }
    ],
    sources: ['v4', 'v5']
  });

  MP.add({
    id: 'prior-trend', group: 'basics', name: 'Prior trend and context',
    summary: 'Most candlestick patterns are reversal signals, so they only mean something if there is a trend to reverse. This page is the "what came before" check that every pattern on this site asks for.',
    sections: [
      { h: 'How to tell the trend', list: [
        '<b>Uptrend</b>: higher highs and higher lows. <b>Downtrend</b>: lower highs and lower lows.',
        'A practical number from the Varsity author (in the reader Q&A of ch.6): look at the last <b>6 to 8 candles</b> with roughly an <b>8 to 12%</b> move. Another reply in ch.9 says at least <b>5%</b>. These are rules of thumb, not fixed laws; pick one and use it consistently.',
        'Another common check: price below a falling 20-period moving average is a downtrend, above a rising one is an uptrend.',
        'Use the same timeframe for the trend and the pattern. A hammer on a 15-minute chart needs a 15-minute downtrend.'
      ] },
      { h: 'The bigger picture (Dow theory)', list: [
        'Varsity\'s checklist also asks you to see the <b>primary trend</b> (months) and <b>secondary trend</b> (weeks). A bullish hammer inside a strong multi-month downtrend is a weaker trade than one in a pullback within an uptrend.',
        'Patterns near a <b>support or resistance</b> level are stronger. Varsity wants the pattern\'s stop loss to sit close to a support/resistance level (within about 4%).',
        'Volume on the pattern day should be at least the <b>10-day average</b> volume.'
      ] }
    ],
    diagrams: [
      { title: 'Downtrend: lower highs, lower lows', spec: function () {
        const cs = MP.path([[0, 120], [4, 112], [6, 115], [10, 106], [12, 109], [16, 100]], { noise: 0.8, wick: 0.8, seed: 5 });
        return { candles: cs, lines: [MP.thru(cs, MP.argmax(cs, 5, 7), MP.argmax(cs, 11, 13), 'h', { text: 'Lower highs', color: '#e11d48', dash: true, extend: 3 })] };
      } },
      { title: 'Uptrend: higher highs, higher lows', spec: function () {
        const cs = MP.path([[0, 80], [4, 88], [6, 85], [10, 94], [12, 91], [16, 100]], { noise: 0.8, wick: 0.8, seed: 6 });
        return { candles: cs, lines: [MP.thru(cs, MP.argmin(cs, 5, 7), MP.argmin(cs, 11, 13), 'l', { text: 'Higher lows', color: '#16a34a', dash: true, extend: 3 })] };
      } }
    ],
    sources: ['v6', 'v9', 'v19']
  });

  MP.add({
    id: 'checklist', group: 'basics', name: 'The trade checklist',
    summary: 'Varsity ends module 2 by combining everything into one checklist. A pattern on its own is not a trade. Use this list on every pattern page.',
    sections: [
      { h: 'Varsity\'s checklist (ch.19)', ordered: true, list: [
        '<b>A recognisable candlestick pattern</b>, and a strong version of it (check shadows and body sizes against the rules).',
        '<b>Prior trend</b>: a downtrend before bullish patterns, an uptrend before bearish ones.',
        '<b>Volume</b> on the pattern day at least equal to the 10-day average volume.',
        '<b>Support/resistance</b> close to the pattern\'s stop loss. If the nearest level is more than about 4% away from the stop loss, skip the chart.',
        '<b>Dow theory context</b>: look for double/triple tops and bottoms, flags, range breakouts, and the primary trend.',
        '<b>Risk-reward ratio</b> of at least <b>1.5</b>. Target = next resistance (longs) or next support (shorts).',
        '<b>Indicators</b> (RSI, MACD) as confirmation only. If they agree you may size up; they never make the decision alone.'
      ] },
      { h: 'After you enter', list: [
        'Hold until the target or stop loss is hit. Trailing the stop to lock in profit is fine.',
        'Do not change the timeframe after entering.',
        'Not trading today is a valid decision.'
      ] }
    ],
    sources: ['v11', 'v18', 'v19']
  });
})();
