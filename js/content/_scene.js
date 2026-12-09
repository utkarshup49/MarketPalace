/* Shared helpers for building the teaching diagrams. */
window.MP = window.MP || {};
MP.topics = [];
MP.add = function (t) { MP.topics.push(t); };

/* Prior context. All of them end with a close of exactly `end`. */
MP.down = function (seed, end, n) { end = end || 100; n = n || 10; return MP.trend(end * 1.18, end, n, { noise: end * 0.012, wick: end * 0.008, seed: seed }); };
MP.up = function (seed, end, n) { end = end || 100; n = n || 10; return MP.trend(end * 0.82, end, n, { noise: end * 0.012, wick: end * 0.008, seed: seed }); };
MP.flat = function (seed, end, n) { end = end || 100; n = n || 9; return MP.path([[0, end + 1.5], [3, end - 1.5], [6, end + 1], [n - 1, end]], { noise: 0.9, wick: 0.8, seed: seed }); };

/* scene(prior, patternCandles, afterCandles, options) -> chart spec
   options.tags     ['P1','P2'] text under/over each pattern candle
   options.pos      'below' | 'above'  (where the tags go)
   options.confirm  text for the first candle after the pattern
   options.sl       stop-loss price      options.slText
   options.extra    any other spec keys (hlines, lines, labels, zones...) */
MP.scene = function (prior, pat, after, o) {
  o = o || {};
  after = after || [];
  const p0 = prior.length;
  const candles = MP.join(prior, pat, after);
  const spec = { candles: candles, highlight: [[p0, p0 + pat.length - 1]], labels: [], hlines: [] };
  const pos = o.pos || 'below';
  (o.tags || []).forEach(function (t, k) { if (t) spec.labels.push({ i: p0 + k, text: t, pos: pos }); });
  if (o.confirm && after.length) spec.labels.push({ i: p0 + pat.length, text: o.confirm, pos: pos === 'below' ? 'above' : 'below', color: '#2563eb' });
  if (o.sl != null) spec.hlines.push({ price: o.sl, text: o.slText || 'Stop loss', color: '#e11d48', from: p0 });
  const ex = o.extra || {};
  for (const k in ex) spec[k] = (spec[k] && Array.isArray(spec[k])) ? spec[k].concat(ex[k]) : ex[k];
  return spec;
};

MP.C2 = MP.C;

/* Sources referenced by topics. */
MP.SRC = {
  v4: ['Varsity M2 ch.4: Getting started with candlesticks', 'https://zerodha.com/varsity/chapter/getting-started-candlesticks/'],
  v5: ['Varsity M2 ch.5: Single candlestick patterns (Part 1)', 'https://zerodha.com/varsity/chapter/single-candlestick-patterns-part-1/'],
  v6: ['Varsity M2 ch.6: Single candlestick patterns (Part 2)', 'https://zerodha.com/varsity/chapter/single-candlestick-patterns-part-2/'],
  v7: ['Varsity M2 ch.7: Single candlestick patterns (Part 3)', 'https://zerodha.com/varsity/chapter/single-candlestick-patterns-part-3/'],
  v8: ['Varsity M2 ch.8: Multiple candlestick patterns (Part 1)', 'https://zerodha.com/varsity/chapter/multiple-candlestick-patterns-part-1/'],
  v9: ['Varsity M2 ch.9: Multiple candlestick patterns (Part 2)', 'https://zerodha.com/varsity/chapter/multiple-candlestick-patterns-part-2/'],
  v10: ['Varsity M2 ch.10: Multiple candlestick patterns (Part 3)', 'https://zerodha.com/varsity/chapter/multiple-candlestick-patterns-part-3/'],
  v11: ['Varsity M2 ch.11: Support and resistance', 'https://zerodha.com/varsity/chapter/support-resistance/'],
  v12: ['Varsity M2 ch.12: Volumes', 'https://zerodha.com/varsity/chapter/volumes/'],
  v13: ['Varsity M2 ch.13: Moving averages', 'https://zerodha.com/varsity/chapter/moving-averages/'],
  v14: ['Varsity M2 ch.14: Indicators (Part 1), RSI', 'https://zerodha.com/varsity/chapter/indicators-part-1/'],
  v15: ['Varsity M2 ch.15: Indicators (Part 2), MACD and Bollinger', 'https://zerodha.com/varsity/chapter/indicators-part-2/'],
  v18: ['Varsity M2 ch.18: Dow theory (Part 2), ranges and flags', 'https://zerodha.com/varsity/chapter/dow-theory-part-2/'],
  v19: ['Varsity M2 ch.19: The finale, trading checklist', 'https://zerodha.com/varsity/chapter/finale-helping-get-started/'],
  nison: ['Steve Nison, Japanese Candlestick Charting Techniques (2nd ed.)', null],
  murphy: ['John J. Murphy, Technical Analysis of the Financial Markets', null],
  bulk: ['Thomas Bulkowski, Encyclopedia of Chart Patterns', 'https://thepatternsite.com/'],
  wilder: ['J. Welles Wilder, New Concepts in Technical Trading Systems (1978)', null],
  appel: ['Gerald Appel, Technical Analysis: Power Tools for Active Investors (MACD)', null],
  boll: ['John Bollinger, Bollinger on Bollinger Bands', 'https://www.bollingerbands.com/bollinger-band-rules']
};
