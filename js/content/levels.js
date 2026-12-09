/* Group: Volume, levels and trend tools. Volume, Fibonacci retracements, pivot
   points (and CPR), VWAP and SuperTrend. Maths in js/indicators.js; real
   examples in data/examples-more.js (scripts/find_more_examples.py). */
(function () {
  const I = MP.ind;
  const BLUE = '#2563eb', ORANGE = '#ea580c', GREEN = '#16a34a', RED = '#e11d48', PURPLE = '#7c3aed', GRAY = '#64748b';
  Object.assign(MP.SRC, {
    v16: ['Varsity M2 ch.16: Fibonacci retracements', 'https://zerodha.com/varsity/chapter/fibonacci-retracements/'],
    v20: ['Varsity M2 ch.20: Other indicators (SuperTrend, VWAP, ATR...)', 'https://zerodha.com/varsity/chapter/supplementary-notes-1/'],
    vcpr: ['Varsity M2: The Central Pivot Range', 'https://zerodha.com/varsity/chapter/the-central-pivot-range/'],
    kitepiv: ['Zerodha support: pivot points on Kite charts (formulas and timeframes)', 'https://support.zerodha.com/category/trading-and-markets/charts-and-orders/charts/articles/pivot-points-on-kite-charts'],
    tvst: ['TradingView: SuperTrend calculation', 'https://in.tradingview.com/support/solutions/43000634738']
  });
  const closes = function (cs) { return cs.map(function (c) { return c.c; }); };
  /* Average volume of the 10 sessions BEFORE each candle (Varsity's comparison). */
  const vavg = function (cs) { return cs.map(function (c, i) { if (i < 10) return null; let s = 0; for (let k = i - 10; k < i; k++) s += cs[k].v; return s / 10; }); };
  const volPane = function (cs) { return { kind: 'volume', title: 'Volume (orange = 10-day avg)', avg: vavg(cs) }; };
  const pct = function (x) { return (Math.round(x * 1000) / 10) + '%'; };

  /* ---------------- Volume ---------------- */
  MP.add({
    id: 'volume', group: 'levels', name: 'Volume', bias: 'Confirmation',
    summary: 'Volume is the number of shares traded in a candle. It shows how many people took part in a move, and so how much to trust it.',
    why: 'A big move on heavy volume means many traders, often institutions ("smart money"), agreed with it. The same move on thin volume may be just a few small traders, and it can reverse easily.',
    sections: [
      { h: 'High or low? Compare with the 10-day average', list: [
        'Varsity: <b>high volume</b> = today\'s volume above the average of the last 10 sessions; <b>low volume</b> = below it.',
        'Most charts let you add a moving average to the volume bars. The orange line in these charts is that 10-day average.',
        'Volume counts each matched trade once: a buyer of 100 shares and the seller of those 100 make a volume of 100, not 200.'
      ] },
      { h: 'Varsity\'s price and volume table', list: [
        'Price <b>up</b> + volume <b>up</b> → <b>Bullish</b>.',
        'Price <b>up</b> + volume <b>down</b> → <b>Caution</b>: weak hands buying. A possible bull trap.',
        'Price <b>down</b> + volume <b>up</b> → <b>Bearish</b>.',
        'Price <b>down</b> + volume <b>down</b> → <b>Caution</b>: weak hands selling. A possible bear trap.',
        'Practise it on real NSE days in the <a href="#volume-drill">volume drill</a>.'
      ] }
    ],
    context: ['Read volume together with the price trend before it. One high-volume day in the middle of nowhere means less than a high-volume breakout from a range or a reversal pattern at support.'],
    rules: [
      'Candlestick patterns: Varsity\'s checklist wants volume on the pattern day (and on the confirmation day) to be <b>at least the 10-day average</b>.',
      'Breakouts from ranges, triangles and flags should come with clearly <b>above-average</b> volume (Murphy, Bulkowski). A breakout on thin volume is more likely to fail.',
      'Volume tends to grow in the direction of the trend: in a healthy uptrend, up days carry more volume than down days (Murphy).',
      'Avoid trading on unusually low-volume days (Varsity).'
    ],
    confirm: ['Volume never decides a trade alone. It confirms (or questions) what the price pattern says.'],
    entry: ['From the pattern or breakout; volume decides whether you trust it.'],
    stop: ['From the pattern or breakout level.'],
    target: ['From support and resistance.'],
    fails: [
      'Index charts on many free sources (for example Nifty on Yahoo) have no volume. Use futures or the stocks themselves.',
      'Results days, block deals and index rebalancing create one-off volume spikes that say little about the trend.',
      'A high-volume move can still reverse: volume raises the odds, it does not guarantee anything.'
    ],
    diagrams: [
      { title: 'A healthy uptrend: up days on rising volume', spec: function () {
        const cs = MP.path([[0, 100], [8, 101], [30, 124]], { noise: 0.9, wick: 0.8, seed: 81, vol: function (i) { return i < 10 ? 100 : 120 + i * 5; } });
        cs.forEach(function (c, i) { if (i > 10 && c.c < c.o) c.v *= 0.6; });
        return { candles: cs, panes: [volPane(cs)] };
      } },
      { title: 'Range breakout on high volume', spec: function () {
        const cs = MP.join(MP.path([[0, 100], [5, 104], [10, 100.5], [15, 104], [20, 101], [24, 103.5]], { noise: 0.6, wick: 0.6, seed: 82, vol: 100 }),
          MP.path([[0, 106.5], [6, 112]], { noise: 0.6, wick: 0.6, seed: 83, vol: function (i) { return i === 0 ? 290 : 170; } }));
        return { candles: cs, panes: [volPane(cs)], hlines: [{ price: 104.6, text: 'Resistance', color: GRAY, to: 24 }], labels: [{ i: 25, text: 'Breakout, 2.5× avg volume', pos: 'above', color: GREEN }] };
      } }
    ],
    variants: [
      { title: 'Breakout on high volume', kind: 'valid', caption: 'Price closes above resistance on volume far above the 10-day average: participation confirms the breakout.', spec: function () {
        const cs = MP.join(MP.path([[0, 100], [6, 104], [12, 100.5], [18, 104], [24, 102]], { noise: 0.6, wick: 0.6, seed: 84, vol: 100 }), MP.path([[0, 106], [5, 109]], { noise: 0.6, wick: 0.6, seed: 85, vol: function (i) { return i === 0 ? 260 : 150; } }));
        return { candles: cs, panes: [volPane(cs)], hlines: [{ price: 104.6, text: 'Resistance', color: GRAY, to: 24 }], highlight: [25] };
      } },
      { title: 'Breakout on low volume', kind: 'weak', caption: 'The close is above resistance, but volume is below average: "weak hands buying". Varsity would hesitate; such breakouts fail more often.', spec: function () {
        const cs = MP.join(MP.path([[0, 100], [6, 104], [12, 100.5], [18, 104], [24, 102]], { noise: 0.6, wick: 0.6, seed: 86, vol: 110 }), MP.path([[0, 105.4], [3, 104.2]], { noise: 0.5, wick: 0.5, seed: 87, vol: 60 }));
        return { candles: cs, panes: [volPane(cs)], hlines: [{ price: 104.6, text: 'Resistance', color: GRAY, to: 24 }], highlight: [25] };
      } },
      { title: 'Bullish engulfing on thin volume', kind: 'weak', caption: 'A valid engulfing shape at support, but volume is about half the 10-day average. The checklist point on volume fails: weak or no trade.', spec: function () {
        const pr = MP.down(88, 100, 14); pr.forEach(function (c) { c.v = 100; });
        const pat = [MP.C(100.2, 100.6, 98.8, 99.0, 90), MP.C(98.7, 101.6, 98.5, 101.4, 50)];
        const cs = MP.join(pr, pat, MP.path([[0, 101.2], [3, 101.8]], { noise: 0.5, wick: 0.5, seed: 89, vol: 60 }));
        return { candles: cs, panes: [volPane(cs)], highlight: [[14, 15]] };
      } }
    ],
    sources: ['v12', 'v19', 'murphy', 'bulk'],
    examples: 'volume'
  });

  /* ---------------- Fibonacci ---------------- */
  function fibSpec(seed, depth, after, extra) {
    const lo = 100, hi = 150, d = hi - (hi - lo) * depth;
    const cs = MP.join(MP.path([[0, 104], [4, lo + 0.5], [22, hi - 0.5], [24, hi - 2], [34, d + 1]], { noise: 1, wick: 1, seed: seed }), MP.path(after(d), { noise: 1, wick: 1, seed: seed + 1 }));
    const lv = I.fib(lo, hi);
    const hl = [{ price: hi, text: '0% · 150', color: GRAY, from: 22, dash: false }, { price: lo, text: '100% · 100', color: GRAY, from: 4, dash: false }];
    I.FIB.forEach(function (x) { hl.push({ price: lv[x], text: pct(x) + ' · ' + Math.round(lv[x] * 10) / 10, color: x === 0.382 || x === 0.618 ? BLUE : x === 0.5 ? PURPLE : GRAY, from: 22 }); });
    const spec = { candles: cs, height: 250, hlines: hl, zones: [{ lo: lv[0.618], hi: lv[0.382], color: BLUE, from: 22 }],
      labels: [{ i: 4, text: 'Swing low', pos: 'below', color: GRAY }, { i: 22, text: 'Swing high', pos: 'above', color: GRAY }], highlight: [[33, 35]] };
    for (const k in (extra || {})) spec[k] = (spec[k] || []).concat(extra[k]);
    return spec;
  }
  MP.add({
    id: 'fibonacci', group: 'levels', name: 'Fibonacci retracements', bias: 'Pullback levels',
    summary: 'After a strong move, prices often pull back part of the way before the trend continues. Fibonacci retracements mark how far: 23.6%, 38.2%, 50% and 61.8% of the move.',
    why: 'Traders around the world watch the same few levels, so buy orders cluster there. Whether or not the ratios are magic, the crowd makes them matter.',
    sections: [
      { h: 'How to draw it', ordered: true, list: [
        'Find a clear, recent move: the <b>swing low</b> and the <b>swing high</b> of a rally (or high and low of a fall).',
        'With the Fibonacci tool, click the swing low and drag to the swing high (Varsity). The software draws the levels.',
        'Each level = high − (high − low) × ratio. A rally from 100 to 150: 23.6% = 138.2, 38.2% = 130.9, 50% = 125, 61.8% = 119.1.',
        'In a downtrend, draw from the swing high to the swing low; the levels then show how far a bounce may go.'
      ] },
      { h: 'Where the numbers come from', list: [
        'Fibonacci series: 0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89... Each number divided by the next tends to 0.618, by the one after to 0.382, by the one after that to 0.236.',
        '<b>50%</b> is not a Fibonacci ratio. It comes from Dow theory (a "half-back" retracement) and is used just as widely.'
      ] }
    ],
    context: ['Use retracements in a <b>clear trend</b> after a sharp move. In a sideways market there is no meaningful swing to measure.'],
    rules: [
      'Varsity\'s levels: <b>61.8%, 38.2%, 23.6%</b>. Most platforms also draw 50% (and 78.6%).',
      'The <b>38.2% to 61.8%</b> band is where most pullbacks in a healthy trend find buyers (Murphy). A shallow 23.6% pullback shows a very strong trend.',
      'Varsity uses Fibonacci only as <b>confirmation</b>: buy only with (1) a recognisable bullish candle pattern, (2) a stop loss that matches a support level, (3) above-average volume. If the stop also sits at a Fibonacci level, Varsity calls it a strong buy.',
      'A pullback that closes below the <b>78.6%</b> level, or below the swing low itself, says the trend is probably over.'
    ],
    confirm: ['A bullish candlestick pattern at the level, with volume at least the 10-day average.'],
    entry: ['On the confirmation candle at the level (risk-averse: the next candle\'s close).'],
    stop: ['Below the pattern low, ideally where it matches the next Fibonacci level or a support.'],
    target: ['The previous swing high (0%) first.'],
    fails: [
      'Different traders pick different swings (and wicks or bodies), so the levels are somewhat subjective.',
      'Price can stop between levels, or slice through all of them in a real reversal. A level is a place to look, not a reason to buy.',
      'Buying a level with no candle pattern is guessing (Varsity).'
    ],
    notes: ['Varsity\'s chapter lists 61.8, 38.2 and 23.6; the author confirms in the comments that 50% matters too. Murphy covers 38%, 50% and 62% as the main retracements.'],
    diagrams: [
      { title: 'Rally 100 → 150, pullback to 61.8%, then the trend resumes', spec: function () {
        return fibSpec(91, 0.6, function (d) { return [[0, d + 2], [14, 152]]; }, { labels: [{ i: 34, text: 'Buyers at 61.8%', pos: 'below', color: GREEN }] });
      } }
    ],
    variants: [
      { title: 'Shallow pullback to 38.2%', kind: 'valid', caption: 'A strong trend pulls back only to 38.2% and resumes. Still a textbook retracement entry, with a confirming candle.', spec: function () { return fibSpec(93, 0.38, function (d) { return [[0, d + 2], [12, 155]]; }); } },
      { title: 'Deep pullback to 78.6%', kind: 'weak', caption: 'Price falls to 78.6% before turning. It held, but so deep a pullback weakens the trend and puts the logical stop far away: a weak trade.', spec: function () { return fibSpec(95, 0.78, function (d) { return [[0, d + 1.5], [12, 140]]; }); } },
      { title: 'Breaks below the swing low', kind: 'invalid', caption: 'The pullback slices through every level and closes below 100%. This is not a retracement any more: the uptrend has failed.', spec: function () { return fibSpec(97, 0.95, function (d) { return [[0, d - 1], [10, 92]]; }); } }
    ],
    sources: ['v16', 'murphy'],
    examples: 'fibonacci'
  });

  /* ---------------- Pivot points ---------------- */
  function pivSpec(seed, cur) {
    const prev = MP.path([[0, 100], [8, 108], [14, 99], [19, 104]], { noise: 0.9, wick: 0.9, seed: seed });
    const h = Math.max.apply(null, prev.map(function (c) { return c.h; })), l = Math.min.apply(null, prev.map(function (c) { return c.l; })), c = prev[prev.length - 1].c;
    const p = I.pivots(h, l, c);
    const now = MP.path(cur(p), { noise: 0.7, wick: 0.7, seed: seed + 1 });
    const cs = MP.join(prev, now);
    const r = function (v) { return Math.round(v * 10) / 10; };
    return { p: p, spec: { candles: cs, height: 250, zones: [{ lo: l, hi: h, from: 0, to: 19, color: GRAY }],
      hlines: [{ price: p.r2, text: 'R2 ' + r(p.r2), color: RED, from: 20 }, { price: p.r1, text: 'R1 ' + r(p.r1), color: RED, from: 20 }, { price: p.p, text: 'Pivot ' + r(p.p), color: BLUE, from: 20, dash: false },
        { price: p.s1, text: 'S1 ' + r(p.s1), color: GREEN, from: 20 }, { price: p.s2, text: 'S2 ' + r(p.s2), color: GREEN, from: 20 }],
      labels: [{ i: 9, text: 'Previous period: H, L, C', pos: 'above', color: GRAY }] } };
  }
  MP.add({
    id: 'pivot-points', group: 'levels', name: 'Pivot points and CPR', bias: 'Support and resistance levels',
    summary: 'Levels calculated from the previous period\'s high, low and close: a central pivot (P), resistances R1, R2, R3 above it and supports S1, S2, S3 below. Very popular with Indian intraday traders.',
    why: 'Thousands of traders draw the same pivot levels every morning from the same formula, so orders gather around them and they often act as support and resistance.',
    sections: [
      { h: 'Formulas (classic floor pivots, as on Kite)', list: [
        '<b>P</b> = (High + Low + Close) ÷ 3 of the previous period.',
        '<b>R1</b> = 2P − Low. <b>S1</b> = 2P − High.',
        '<b>R2</b> = P + (High − Low). <b>S2</b> = P − (High − Low).',
        '<b>R3 / S3</b>: Kite uses P ± 2 × (High − Low). Classic texts use High + 2 × (P − Low) and Low − 2 × (High − P). They differ, so check your platform.'
      ] },
      { h: 'Which "previous period"? (Kite)', list: [
        '1 to 15-minute charts: the <b>previous day</b>\'s H, L, C. This is the usual intraday use.',
        '30-minute and 1-hour charts: the previous <b>week</b>. Daily charts: the previous <b>month</b>. Weekly and monthly charts: the previous year.',
        'The real examples below are daily NSE charts, so they use the previous month\'s levels.'
      ] },
      { h: 'Central Pivot Range (CPR), from Varsity', list: [
        '<b>BC</b> (bottom) = (High + Low) ÷ 2. <b>TC</b> (top) = P + (P − BC). If TC comes out below BC, swap them.',
        'Varsity: a sideways day gives a <b>narrow</b> CPR for the next day; a trending day gives a <b>wide</b> one.',
        'Price above TC: look to buy pullbacks to TC (it acts as support). Below BC: look to short pullbacks to BC. Inside the CPR: a range; the author prefers to trade only the pullbacks.',
        'Many traders also say a narrow CPR hints at a trending day <i>ahead</i>. That is a popular belief, not a Varsity rule.'
      ] }
    ],
    context: ['Pivot levels are support and resistance. Treat them like any other level: they matter more when they line up with a real swing high or low, a round number or a moving average.'],
    rules: [
      'Price above P = bullish bias for the period; below P = bearish bias.',
      'S1 and R1 are the first levels to watch for a bounce or a rejection; S2 and R2 are reached on stronger days; R3 and S3 only on unusual days.',
      'Look for a candlestick reversal pattern at the level (hammer at S1, shooting star at R1), with volume.',
      'A clean close through a level turns it into the next target: a break above R1 points to R2.'
    ],
    confirm: ['A reversal candle at the level, or a close beyond it for a breakout.'],
    entry: ['On the confirming candle at S1/R1 or on the pullback after a breakout (Varsity CPR: buy the pullback to TC).'],
    stop: ['Just beyond the level (or beyond the reversal candle).'],
    target: ['The next level: P from S1, R1 from P, R2 from R1.'],
    fails: [
      'On strong news days price runs through every level.',
      'Different platforms compute R3/S3 (and sometimes the period) differently, so your levels may not be the ones others watch.',
      'Using daily pivots on a daily chart: on Kite a daily chart uses the previous month, not the previous day.'
    ],
    notes: ['R3/S3: Kite\'s formula (P ± 2 × range) and the classic floor-trader formula give different numbers. R1, S1, R2, S2 and P are the same everywhere.'],
    diagrams: [
      { title: 'Levels from the previous period, then a bounce at S1', spec: function () {
        const x = pivSpec(101, function (p) { return [[0, p.p + 0.5], [5, p.s1 + 0.3], [7, p.s1 + 0.6], [14, p.r1 - 0.3]]; });
        x.spec.labels.push({ i: 25, text: 'Bounce at S1', pos: 'below', color: GREEN });
        return x.spec;
      } }
    ],
    variants: [
      { title: 'Rejected at R1', kind: 'valid', caption: 'Price rallies into R1, prints a long upper shadow and falls back to the pivot: R1 worked as resistance.', spec: function () {
        return pivSpec(103, function (p) { return [[0, p.p], [6, p.r1 - 0.2], [8, p.r1 - 0.8], [14, p.p - 0.3]]; }).spec;
      } },
      { title: 'Straight through S1 and S2', kind: 'invalid', caption: 'A strong down day: price closes through S1 and then S2 without pausing. The levels gave no support; S1 broken is the signal to step aside, not to buy.', spec: function () {
        return pivSpec(105, function (p) { return [[0, p.p - 0.5], [5, p.s1 - 1], [10, p.s2 - 1.5], [14, p.s2 - 2.5]]; }).spec;
      } }
    ],
    sources: ['kitepiv', 'vcpr', 'murphy'],
    examples: 'pivot-points'
  });

  /* ---------------- VWAP ---------------- */
  function session(pts, seed) {
    const vol = function (i, n) { const u = i / n; return 260 * (1.4 - Math.sin(u * Math.PI)) ; }; /* U-shaped: busy open and close */
    const cs = MP.path(pts, { noise: 0.45, wick: 0.45, seed: seed, vol: vol });
    return { candles: cs, overlays: [{ values: I.vwap(cs), color: ORANGE, text: 'VWAP' }], panes: [{ kind: 'volume', title: 'Volume (15 min)' }] };
  }
  MP.add({
    id: 'vwap', group: 'levels', name: 'VWAP (intraday)', bias: 'Intraday trend and fair price',
    summary: 'Volume Weighted Average Price: the average price of every share traded today, weighted by volume. It starts fresh each morning and is used on intraday charts.',
    why: 'VWAP is the day\'s "fair price". Big institutions judge their own buying and selling against it. Price holding above VWAP means today\'s buyers are in profit and in control; below it, sellers are.',
    sections: [
      { h: 'How it is calculated (Varsity)', ordered: true, list: [
        'Typical price of each candle = (High + Low + Close) ÷ 3.',
        'Multiply by that candle\'s volume.',
        'Keep running totals from the first candle of the day: VWAP = total (typical price × volume) ÷ total volume.',
        'It resets at the open the next day, so it only makes sense on intraday (minute) charts.'
      ] }
    ],
    context: ['Use it on 1 to 15-minute charts of liquid stocks and index futures. The first 15 to 30 minutes are noisy because the running total is still small.'],
    rules: [
      'Varsity: price <b>above VWAP</b> = the stock is generally trending up for the day; <b>below</b> = trending down.',
      'On a trend day price stays on one side of VWAP for hours, and pullbacks to VWAP are where traders join the trend.',
      'Repeated crossing of VWAP = no trend today. Most traders stand aside or trade the range.',
      'Combine with the day\'s pivot levels or the previous day\'s high and low for targets.'
    ],
    confirm: ['A bullish candle bouncing off VWAP (in an up day), or a close back above VWAP after a dip, with rising volume.'],
    entry: ['On the bounce candle, in the direction of the side price is on.'],
    stop: ['A little beyond VWAP or the bounce candle\'s low.'],
    target: ['The day\'s high, R1, or the previous day\'s high (for longs).'],
    fails: ['Choppy days: price crosses VWAP again and again and every signal fails.', 'Illiquid stocks: a few large trades distort it.', 'It says nothing about tomorrow: the line restarts every session.'],
    notes: ['Varsity also says a short above VWAP or a long below it is an "efficient fill" (a better price than the day\'s average). Readers pointed out that this conflicts with the trend reading. Treat the trend rule as the main one.'],
    diagrams: [
      { title: 'Trend day: price stays above VWAP, pullbacks hold it', spec: function () {
        const s = session([[0, 100], [3, 100.8], [6, 100.4], [12, 102], [15, 101.6], [24, 103.4]], 111);
        s.labels = [{ i: 6, text: 'Pullback to VWAP', pos: 'below', color: GREEN }];
        return s;
      } }
    ],
    variants: [
      { title: 'Trend day down below VWAP', kind: 'valid', caption: 'Price opens, fails to hold VWAP and stays below it all day. Bounces into VWAP are selling chances.', spec: function () { return session([[0, 100], [3, 99.3], [7, 99.8], [14, 98.6], [17, 99], [24, 97.6]], 113); } },
      { title: 'Choppy day around VWAP', kind: 'weak', caption: 'Price crosses VWAP many times and ends near where it began. Above/below VWAP means little today: no trade.', spec: function () { return session([[0, 100], [3, 100.6], [6, 99.6], [9, 100.5], [12, 99.5], [15, 100.4], [18, 99.6], [21, 100.3], [24, 100]], 115); } }
    ],
    sources: ['v20'],
    examples: 'vwap'
  });

  /* ---------------- SuperTrend ---------------- */
  function stSpec(pts, seed, n, m) {
    const cs = MP.path(pts, { noise: 1.1, wick: 1, seed: seed });
    const st = I.supertrend(cs, n || 10, m || 3);
    const labels = [];
    for (let i = 1; i < cs.length; i++) if (st.dir[i] != null && st.dir[i - 1] != null && st.dir[i] !== st.dir[i - 1]) labels.push({ i: i, text: st.dir[i] > 0 ? 'Buy' : 'Sell', pos: st.dir[i] > 0 ? 'below' : 'above', color: st.dir[i] > 0 ? GREEN : RED });
    return { candles: cs, overlays: [
      { values: st.line.map(function (v, i) { return st.dir[i] === 1 ? v : null; }), color: GREEN, text: 'SuperTrend ' + (n || 10) + ', ' + (m || 3) },
      { values: st.line.map(function (v, i) { return st.dir[i] === -1 ? v : null; }), color: RED }], labels: labels };
  }
  const STT = [[0, 100], [12, 98], [34, 126], [42, 119], [54, 134], [62, 129], [82, 104], [90, 108]];
  MP.add({
    id: 'supertrend', group: 'levels', name: 'SuperTrend', bias: 'Trend following (trailing stop)',
    summary: 'A line that sits below price in an uptrend (green) and above it in a downtrend (red). It is built from the Average True Range (ATR), so it keeps a volatility-sized distance from price. Created by Olivier Seban.',
    why: 'Normal wiggles stay inside an ATR-sized cushion. A close beyond that cushion is a move bigger than normal noise, so the trend has probably turned.',
    sections: [
      { h: 'How it is calculated', list: [
        '<b>ATR</b> (Average True Range): the average size of recent candles, including gaps, over N periods (Wilder smoothing).',
        'Upper band = (High + Low) ÷ 2 + <b>multiplier × ATR</b>. Lower band = (High + Low) ÷ 2 − multiplier × ATR.',
        'The lower band may only rise while price stays above it; the upper band may only fall while price stays below it. That makes it a <b>trailing</b> line.',
        'In an uptrend the line is the lower band; a <b>close</b> below it flips the trend down, and the line jumps to the upper band (and the reverse).',
        'Settings: TradingView defaults to ATR 10, multiplier 3. Kite defaults to 7 and 3. Varsity suggests a multiplier of 3 to 4.'
      ] }
    ],
    context: ['A trend-following tool: it shines in long trends and loses money in sideways markets. Check that the market is trending first.'],
    rules: [
      '<b>Buy</b> when price closes above the line (it turns green). <b>Sell</b> or short when price closes below it (it turns red). Varsity.',
      'Hold the long until a close below the green line: the line is your <b>trailing stop loss</b>.',
      'A higher multiplier gives fewer, later signals and fewer whipsaws; a lower one gives more, earlier signals and more false ones.',
      'Use the same settings consistently, and test them on the stock and timeframe you trade.'
    ],
    confirm: ['Stronger with a breakout, a candle pattern or volume. Some traders add a trend filter such as ADX above 25 or price above the 50 EMA.'],
    entry: ['On the close that flips the line (or the next candle\'s open).'],
    stop: ['The SuperTrend line itself, trailing up (long) or down (short) every candle.'],
    target: ['None by design: ride the trend until the opposite signal.'],
    fails: ['Sideways markets: back-to-back flips, each a small loss (whipsaws).', 'Gaps can jump straight past the line, so the exit is worse than the line price.', 'Late by design: it never catches the exact top or bottom.'],
    diagrams: [
      { title: 'SuperTrend (10, 3) on a trending chart', spec: function () { return stSpec(STT, 121); } }
    ],
    variants: [
      { title: 'Whipsaws in a range', kind: 'weak', caption: 'In a sideways market SuperTrend flips back and forth. Most of these signals are small losses.', spec: function () { return stSpec([[0, 100], [8, 106], [16, 99], [24, 106.5], [32, 99.5], [40, 106], [48, 100], [56, 105.5], [64, 101]], 123, 10, 2); } },
      { title: 'Multiplier 1.5 vs 3: too tight', kind: 'weak', caption: 'The same trending chart with a 1.5 multiplier: the line hugs price and flips on ordinary pullbacks. Many more signals, many of them false.', spec: function () { return stSpec(STT, 121, 10, 1.5); } }
    ],
    sources: ['v20', 'tvst'],
    examples: 'supertrend'
  });

  Object.assign(MP.QUIZ, {
    'volume': [
      { q: 'Price rises 3% today on volume well below its 10-day average. Varsity reads this as…', a: ['Bullish', 'Caution: weak hands buying', 'Bearish'], c: 1, why: 'Price up on low volume: caution, possibly a bull trap.' },
      { q: 'What does Varsity compare today\'s volume with?', a: ['Yesterday\'s volume', 'The average of the last 10 sessions', 'The yearly average'], c: 1, why: 'High volume = above the 10-day average; low volume = below it.' },
      { q: 'Price falls 2% on volume twice its average. Expectation?', a: ['Bearish', 'Caution: weak hands selling', 'Bullish'], c: 0, why: 'Price down with volume up: bearish, strong participation in the fall.' }
    ],
    'fibonacci': [
      { q: 'A stock rallies from 200 to 300. Where is the 61.8% retracement?', a: ['261.8', '238.2', '250'], c: 1, why: '300 − 100 × 0.618 = 238.2.' },
      { q: 'Which level is NOT a Fibonacci ratio?', a: ['38.2%', '50%', '61.8%'], c: 1, why: '50% comes from Dow theory, though nearly everyone uses it.' },
      { q: 'Price pulls back to 38.2% but there is no candlestick pattern. Varsity says…', a: ['Buy: the level is enough', 'Wait for a pattern, a stop at support and volume', 'Short it'], c: 1, why: 'Fibonacci only confirms. Varsity wants a candle pattern, a stop that matches support and above-average volume.' }
    ],
    'pivot-points': [
      { q: 'Yesterday: high 110, low 100, close 105. What is today\'s pivot P?', a: ['105', '110', '100'], c: 0, why: '(110 + 100 + 105) ÷ 3 = 105.' },
      { q: 'Same numbers. R1 = 2P − Low = ?', a: ['115', '110', '120'], c: 1, why: '2 × 105 − 100 = 110.' },
      { q: 'On Kite, a 5-minute chart\'s pivots come from…', a: ['The previous day', 'The previous week', 'The previous month'], c: 0, why: '1 to 15-minute charts use the previous day\'s high, low and close.' },
      { q: 'Price is above the CPR\'s top (TC). Varsity\'s approach?', a: ['Short at TC', 'Buy pullbacks to TC', 'Ignore the CPR'], c: 1, why: 'Above TC, look for buys on a pullback to TC, which acts as support.' }
    ],
    'vwap': [
      { q: 'VWAP is meant for…', a: ['Weekly charts', 'Intraday charts', 'Monthly charts'], c: 1, why: 'It restarts every session, so it is an intraday tool.' },
      { q: 'Typical price for VWAP is…', a: ['(Open + Close) ÷ 2', '(High + Low + Close) ÷ 3', 'The close'], c: 1, why: 'Varsity: average of high, low and close, multiplied by volume.' },
      { q: 'Price has crossed VWAP eight times today and is flat. What now?', a: ['Trade every cross', 'No clear trend today: stand aside or trade the range', 'Buy because it is above VWAP right now'], c: 1, why: 'Repeated crossing means VWAP gives no edge today.' }
    ],
    'supertrend': [
      { q: 'SuperTrend gives a buy signal when…', a: ['Price closes above the line', 'The line touches a candle', 'ATR rises'], c: 0, why: 'A close above the line turns it green (Varsity).' },
      { q: 'You raise the multiplier from 3 to 4. You get…', a: ['More signals', 'Fewer, later signals and fewer whipsaws', 'The same signals'], c: 1, why: 'A bigger ATR cushion needs a bigger move to flip.' },
      { q: 'Where does SuperTrend work worst?', a: ['Long trends', 'Sideways markets', 'Strong downtrends'], c: 1, why: 'It flips back and forth in ranges: whipsaws.' }
    ]
  });
})();
