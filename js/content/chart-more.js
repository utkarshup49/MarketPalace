/* Group: Chart patterns, part 2. Rules: Varsity ch.18 where it covers them (ranges,
   triple formations in the checklist), then Bulkowski, O'Neil and StockCharts.
   The real examples come from scripts/chart_finders.py (tolerances in its RULES). */
(function () {
  const P = function (pts, seed, vol) { return MP.path(pts, { noise: 0.7, wick: 0.7, seed: seed, vol: vol }); };
  const RED = '#e11d48', BLUE = '#2563eb', GREEN = '#16a34a', PURPLE = '#7c3aed';
  const volBy = function (ranges, base) {
    return function (i) { for (const r of ranges) if (i >= r[0] && i <= r[1]) return r[2]; return base || 100; };
  };
  const hiOf = function (cs, a, b) { return cs[MP.argmax(cs, a, b)].h; };
  const loOf = function (cs, a, b) { return cs[MP.argmin(cs, a, b)].l; };

  MP.SRC.bulkcup = ['Bulkowski: Cup with handle', 'https://thepatternsite.com/cup.html'];
  MP.SRC.sccup = ['StockCharts ChartSchool: Cup with handle', 'https://chartschool.stockcharts.com/table-of-contents/chart-analysis/chart-patterns/cup-with-handle'];
  MP.SRC.oneil = ['William O\'Neil, How to Make Money in Stocks (cup with handle)', null];
  MP.SRC.bulktt = ['Bulkowski: Triple tops', 'https://thepatternsite.com/tt.html'];
  MP.SRC.bulkrect = ['Bulkowski: Rectangle bottoms', 'https://thepatternsite.com/rectbots.html'];

  /* ---------------- Cup and handle ---------------- */
  MP.add({
    id: 'cup-handle', group: 'chart', name: 'Cup and handle', bias: 'Bullish continuation', candles: 'About 2 to 6 months on daily',
    summary: 'After a rise, price dips and recovers in a rounded "U" (the cup) back to about the old high, then pulls back a little (the handle). A close above the handle\'s high, the right rim, is the buy signal.',
    why: 'The cup shakes out weak holders slowly. Near the old high, people who bought at the top sell to break even: that selling makes the handle. Once that supply is used up, price breaks out.',
    context: [
      '<b>A prior uptrend</b> into the left rim (StockCharts: ideally an advance a few months old). Bulkowski says he does not weigh this rule much.',
      'O\'Neil (who made the pattern popular) looks for it in strong stocks, with the market itself in an uptrend.'
    ],
    rules: [
      '<b>Cup shape</b>: a rounded <b>U</b>, not a sharp <b>V</b>. Price should spend some time near the bottom. This site checks that at least 20% of the cup\'s closes sit in its lowest third.',
      '<b>Cup length</b>: Bulkowski 7 to 65 weeks; StockCharts 1 to 6 months on a daily chart. This site looks for 35 to 130 sessions.',
      '<b>Cup depth</b>: O\'Neil 12 to 33% from the rim; StockCharts allows up to half of the prior rise in volatile markets. Deeper cups are graded imperfect here.',
      '<b>Rims</b>: the left and right highs near the same price (this site: within 5%).',
      '<b>Handle</b>: a short, gentle pullback after the right rim, at least about a week (Bulkowski), staying in the <b>upper half</b> of the cup. Ideally it gives back a third of the cup\'s height or less (StockCharts).',
      '<b>Volume</b>: dries up in the handle and expands on the breakout. O\'Neil wants breakout volume at least 40 to 50% above average.'
    ],
    confirm: ['A <b>close above the right rim</b> (the top of the handle). Bulkowski also allows an earlier entry on a close above a down-sloping trendline drawn across the handle\'s highs.'],
    entry: ['Buy on the close above the right rim, ideally with volume well above average.'],
    stop: ['Below the <b>handle low</b> (Bulkowski). Raise it as price rises.'],
    target: ['Cup height (right rim minus cup bottom) added to the breakout price (StockCharts). Bulkowski\'s more cautious version adds only 61% of the height. Check the next resistance and a reward ÷ risk of at least 1.5.'],
    fails: ['Price closes below the handle low: the setup failed.', 'The handle drops into the lower half of the cup: it is a new decline, not a handle.', 'A sharp V-shaped cup: price jumped back without building a base. Bulkowski and StockCharts both reject these.', 'A breakout on weak volume that falls back below the rim.'],
    notes: [
      'Cup depth: O\'Neil 12 to 33%, StockCharts up to one half (two thirds in extreme cases), Bulkowski gives no depth limit. This site accepts 12 to 50% and grades over 33% as imperfect.',
      'Bulkowski\'s results for cups with handles in bull markets: 5% break-even failure rate, average rise 54%, 61% reached the measured target. Short handles (under about 22 days) did better.',
      'The <b>inverted cup with handle</b> (a cap shape, then a small bounce) is the bearish mirror. It is not covered here yet.'
    ],
    diagrams: [
      { title: 'Cup with handle', spec: function () {
        const cs = P([[0, 82], [6, 98], [8, 100], [11, 94], [14, 89], [17, 86.4], [20, 85.6], [23, 86.6], [26, 89.6], [29, 94.5], [32, 99.6], [34, 97.2], [36, 96], [38, 97.4], [40, 101.8], [46, 111]], 191,
          volBy([[30, 32, 130], [33, 39, 60], [40, 41, 240]], 100));
        const rimL = hiOf(cs, 7, 9), rimR = hiOf(cs, 31, 33), bot = loOf(cs, 15, 25), hl = loOf(cs, 33, 39);
        return { candles: cs, height: 290, panes: [{ kind: 'volume' }],
          lines: [{ a: [MP.argmax(cs, 7, 9), rimL], b: [MP.argmax(cs, 31, 33), rimR], color: PURPLE, text: '' }],
          hlines: [{ price: rimR, text: 'Breakout level', color: BLUE, from: 31 }, { price: hl, text: 'Stop (handle low)', color: RED, from: 33 },
            { price: rimR + (rimR - bot), text: 'Target', color: GREEN, from: 38 }],
          labels: [{ i: 20, text: 'Cup', pos: 'below', color: PURPLE }, { i: 36, text: 'Handle', pos: 'below', color: PURPLE }, { i: 40, text: 'Breakout', pos: 'above', color: BLUE }] };
      } }
    ],
    variants: [
      { title: 'Handle sloping down like a flag', kind: 'valid', caption: 'StockCharts: the handle may slope down like a small flag. Bulkowski\'s early entry is a close above a line along its highs.', spec: function () {
        const cs = P([[0, 82], [8, 100], [14, 89], [20, 85.6], [26, 89.6], [32, 99.6], [33, 98.4], [34, 99], [35, 97.4], [36, 98], [37, 96.4], [38, 97], [40, 101.6], [44, 108]], 192);
        return { candles: cs, lines: [MP.thru(cs, MP.argmax(cs, 31, 33), MP.argmax(cs, 35, 36), 'h', { color: BLUE, extend: 3 })], labels: [{ i: 35, text: 'Handle', pos: 'below', color: PURPLE }] };
      } },
      { title: 'V-shaped cup', kind: 'invalid', caption: 'Price plunged and shot straight back up. No rounded base, so this is not a cup (StockCharts, Bulkowski).', spec: function () {
        const cs = P([[0, 82], [8, 100], [19, 86], [30, 99.6], [32, 97.4], [34, 97.8], [36, 101.6]], 193);
        return { candles: cs, labels: [{ i: 19, text: 'V bottom', pos: 'below', color: RED }] };
      } },
      { title: 'Handle too deep', kind: 'invalid', caption: 'The "handle" falls into the lower half of the cup. That is a new decline, not a pause before the breakout.', spec: function () {
        const cs = P([[0, 82], [8, 100], [14, 89], [20, 85.6], [26, 89.6], [32, 99.6], [36, 92.5], [38, 91.8], [41, 95]], 194);
        return { candles: cs, hlines: [{ price: 92.8, text: 'Cup midpoint', color: BLUE, from: 20 }] };
      } }
    ],
    sources: ['bulkcup', 'sccup', 'oneil'],
    examples: 'cup-handle'
  });

  /* ---------------- Triple top / bottom ---------------- */
  const triple = function (cs, bottom, pk, vl) {
    const ext = bottom ? MP.argmin : MP.argmax;
    const peaks = pk.map(function (r) { return ext(cs, r[0], r[1]); });
    const vals = vl.map(function (r) { return (bottom ? MP.argmax : MP.argmin)(cs, r[0], r[1]); });
    const level = bottom ? Math.max(cs[vals[0]].h, cs[vals[1]].h) : Math.min(cs[vals[0]].l, cs[vals[1]].l);
    const extreme = bottom ? Math.min.apply(null, peaks.map(function (i) { return cs[i].l; })) : Math.max.apply(null, peaks.map(function (i) { return cs[i].h; }));
    const h = Math.abs(extreme - level);
    return { candles: cs, height: 280, panes: [{ kind: 'volume' }],
      labels: peaks.map(function (i, k) { return { i: i, text: String(k + 1), pos: bottom ? 'below' : 'above' }; }),
      hlines: [{ price: level, text: 'Confirmation', color: PURPLE, from: peaks[0] },
        { price: bottom ? level + h : level - h, text: 'Target', color: GREEN, from: peaks[2] + 2 },
        { price: extreme, text: 'Stop zone', color: RED, from: peaks[2] - 2 }] };
  };

  MP.add({
    id: 'triple-top', group: 'chart', name: 'Triple top', bias: 'Bearish reversal', candles: 'Weeks to months on daily',
    summary: 'After an uptrend, price hits about the same high three times and fails each time. A close below the lowest valley between the peaks confirms the top.',
    why: 'Three times buyers pushed to the same price and sellers turned them back. Each failure leaves more trapped buyers. Breaking the lowest valley ends the pattern of higher lows.',
    context: ['A <b>prior uptrend</b>. Bulkowski: price must have something to reverse; a small rise into the pattern means a small fall after it.', 'Varsity lists double and triple formations as a Dow-theory check in its trade checklist (ch.18, ch.19).'],
    rules: [
      '<b>Three peaks near the same price</b>. This site: all three within 3% of each other. The middle peak is sometimes slightly lower (Bulkowski).',
      'Clear dips (valleys) between the peaks, and some time between them (this site: at least 10 sessions between neighbouring peaks).',
      'Volume often trends down across the pattern but is usually high near each peak (Bulkowski).'
    ],
    confirm: ['A <b>close below the lowest valley</b> between the peaks (Bulkowski), the purple "Confirmation" line. Until then it is only three highs at the same level, which may still break out upward.'],
    entry: ['Short on the close below the lowest valley, or on a pullback up to that level.'],
    stop: ['Above the highest of the three peaks.'],
    target: ['Pattern height (highest peak minus lowest valley) taken from the lowest valley. Bulkowski: only 49% of triple tops reached that full target, so also check the next support.'],
    fails: ['Price closes above all three peaks: the top failed and it became a breakout.', 'The valley never breaks: the stock keeps ranging (a rectangle).', 'Bulkowski: pullbacks to the breakout level after the break hurt performance.'],
    notes: ['Bulkowski\'s results: 25% break-even failure rate and an average decline of 14% after the break. When the third peak is lower than the middle one, expect a stronger decline.'],
    diagrams: [
      { title: 'Triple top', spec: function () {
        const cs = P([[0, 80], [6, 99.4], [7, 100], [11, 91], [16, 99.8], [21, 91.6], [26, 99.6], [30, 92], [32, 90.6], [33, 88.6], [35, 90], [40, 80]], 201,
          volBy([[5, 7, 170], [15, 17, 140], [25, 27, 115], [32, 34, 220]], 100));
        return triple(cs, false, [[5, 8], [15, 17], [25, 27]], [[10, 12], [20, 22]]);
      } }
    ],
    variants: [
      { title: 'Lower third peak', kind: 'valid', caption: 'The third peak stops short of the others. Bulkowski: a third peak below the middle one tends to lead to a stronger decline.', spec: function () {
        const cs = P([[0, 80], [7, 100], [11, 91], [16, 100.2], [21, 91.6], [26, 98.4], [30, 92], [33, 88.6], [38, 81]], 202);
        return triple(cs, false, [[5, 8], [15, 17], [25, 27]], [[10, 12], [20, 22]]);
      } },
      { title: 'Breakout above the peaks', kind: 'invalid', caption: 'Three equal highs, then a close above all of them. It was never confirmed; it became a resistance breakout.', spec: function () {
        const cs = P([[0, 80], [7, 100], [11, 91], [16, 99.8], [21, 91.6], [26, 99.6], [29, 95], [33, 105]], 203);
        return { candles: cs, hlines: [{ price: 100.4, text: 'Three equal highs', color: BLUE, from: 5 }] };
      } }
    ],
    sources: ['bulktt', 'v18', 'murphy'],
    examples: 'triple-top'
  });

  MP.add({
    id: 'triple-bottom', group: 'chart', name: 'Triple bottom', bias: 'Bullish reversal', candles: 'Weeks to months on daily',
    summary: 'After a downtrend, price hits about the same low three times and bounces each time. A close above the highest peak between the lows confirms the bottom.',
    why: 'Sellers tried three times to push below the same price and buyers absorbed it every time.',
    context: ['A <b>prior downtrend</b>.'],
    rules: [
      '<b>Three lows near the same price</b> (this site: within 3% of each other), with clear rallies between them.',
      'At least 10 sessions between neighbouring lows on a daily chart.',
      'Volume rising on the rally away from the third low and on the breakout is a good sign.'
    ],
    confirm: ['A <b>close above the highest peak between the lows</b> (the mirror of Bulkowski\'s triple top rule), the purple "Confirmation" line.'],
    entry: ['Buy on that close, or on a pullback to the broken level.'],
    stop: ['Below the lowest of the three lows.'],
    target: ['Pattern height (highest peak between the lows minus the lowest low) added to the breakout level. Check the next resistance.'],
    fails: ['Price closes below all three lows: the downtrend continues.', 'The peaks between the lows never break: still a range.'],
    diagrams: [
      { title: 'Triple bottom', spec: function () {
        const cs = P([[0, 120], [6, 100.6], [7, 100], [11, 109], [16, 100.2], [21, 108.4], [26, 100.4], [30, 108], [32, 109.4], [33, 111.4], [35, 110], [40, 120]], 211,
          volBy([[5, 7, 160], [15, 17, 120], [25, 27, 100], [32, 34, 230]], 100));
        return triple(cs, true, [[5, 8], [15, 17], [25, 27]], [[10, 12], [20, 22]]);
      } }
    ],
    variants: [
      { title: 'Lows not quite equal', kind: 'valid', caption: 'The second low undercuts the first by about 1% and recovers. Still within the tolerance.', spec: function () {
        const cs = P([[0, 120], [7, 100], [11, 109], [16, 99], [21, 108.4], [26, 100.4], [30, 108], [33, 111.4], [38, 118]], 212);
        return triple(cs, true, [[5, 8], [15, 17], [25, 27]], [[10, 12], [20, 22]]);
      } },
      { title: 'Breaks below the lows', kind: 'invalid', caption: 'After three tests the floor gives way. Never confirmed, so it was never a triple bottom.', spec: function () {
        const cs = P([[0, 120], [7, 100], [11, 109], [16, 100.2], [21, 108.4], [26, 100.4], [29, 104], [33, 94]], 213);
        return { candles: cs, hlines: [{ price: 99.6, text: 'Three equal lows', color: BLUE, from: 5 }] };
      } }
    ],
    sources: ['bulktt', 'v18', 'murphy'],
    examples: 'triple-bottom'
  });

  /* ---------------- Rectangle (trading range) ---------------- */
  MP.add({
    id: 'rectangle', group: 'chart', name: 'Rectangle (range breakout)', bias: 'Breakout (either way)', candles: 'Weeks to months on daily',
    summary: 'Price bounces between a flat ceiling and a flat floor, then closes outside the box. Varsity calls it a trading range; Bulkowski calls it a rectangle.',
    why: 'Buyers and sellers are balanced: one group buys every dip to the floor, another sells every rise to the ceiling. When one side runs out, price leaves the box, often with force.',
    context: [
      'Any trend. A rectangle can continue the trend or reverse it. Bulkowski: rectangle bottoms broke upward 59% of the time.',
      'Varsity: a range can last a few weeks to a couple of years, and the longer it lasts, the wider it tends to be.'
    ],
    rules: [
      '<b>Flat top and flat bottom</b>: two nearly horizontal lines.',
      'At least <b>5 touches</b>: three on one line and two on the other (Bulkowski).',
      'This site: highs within 20% of the box\'s height from the top line (lows likewise from the bottom), box height 4 to 25% of price, 20 to 120 sessions long, and no close outside the box while it forms.'
    ],
    confirm: [
      'A <b>close</b> outside the box. A wick poking out is not a breakout (Bulkowski: wait for the close).',
      'Varsity: a true breakout has <b>high volume</b> and fast momentum. Low volume breakouts are often false and fall back into the range.'
    ],
    entry: [
      'Breakout: buy the close above the top (short the close below the bottom), on good volume (Varsity).',
      'Inside the range: buy near the floor and sell near the ceiling, if the box is tall enough to make it worth it (Varsity, Bulkowski).'
    ],
    stop: ['Varsity: the broken edge. For an upside breakout, a stop just below the old ceiling (Varsity\'s example: range ₹128 to ₹165, buy at ₹170, stop ₹165).'],
    target: ['At least the <b>width of the range</b> added to the breakout (Varsity). Bulkowski\'s more cautious version: 79% of the height for upward breakouts, 55% for downward.'],
    fails: ['Price closes back inside the box soon after the breakout (a false breakout), especially on low volume.', 'Bulkowski: throwbacks to the breakout level are common (about 64% of upward breakouts) and hurt performance; a tight stop at the edge will be hit often.'],
    notes: [
      'Varsity\'s stop sits exactly at the broken edge; Bulkowski measures failure differently. Because throwbacks are so common, our real examples call a breakout "failed" only if price closes back past the middle of the box.',
      'The support and resistance lesson covers the levels themselves; this lesson is about trading the box as a pattern.'
    ],
    diagrams: [
      { title: 'Rectangle with an upside breakout', spec: function () {
        const cs = P([[0, 92], [3, 99.4], [7, 91.6], [11, 99.6], [15, 91.4], [19, 99.5], [23, 91.8], [26, 98.6], [28, 101.8], [30, 100.6], [35, 108.6]], 221,
          volBy([[0, 25, 90], [27, 28, 240]], 100));
        return { candles: cs, panes: [{ kind: 'volume' }],
          zones: [{ lo: 91.2, hi: 100, text: 'Range', color: PURPLE, to: 27 }],
          hlines: [{ price: 100 + 8.8, text: 'Target (range width)', color: GREEN, from: 27 }, { price: 100, text: 'Stop (broken edge)', color: RED, from: 27 }],
          labels: [{ i: 28, text: 'Close above, high volume', pos: 'above', color: BLUE }] };
      } }
    ],
    variants: [
      { title: 'Downside breakout', kind: 'valid', caption: 'Same box, broken the other way. Short the close below the floor; target is the range width below it.', spec: function () {
        const cs = P([[0, 98], [3, 99.4], [7, 91.6], [11, 99.6], [15, 91.4], [19, 99.5], [23, 92.4], [26, 90], [28, 88.6], [33, 82]], 222, volBy([[25, 26, 230]], 100));
        return { candles: cs, panes: [{ kind: 'volume' }], zones: [{ lo: 91.2, hi: 100, text: 'Range', color: PURPLE, to: 25 }] };
      } },
      { title: 'False breakout on low volume', kind: 'invalid', caption: 'A close just above the ceiling on light volume, then straight back into the box. Varsity\'s warning sign.', spec: function () {
        const cs = P([[0, 92], [3, 99.4], [7, 91.6], [11, 99.6], [15, 91.4], [19, 99.5], [21, 100.6], [23, 98], [27, 92]], 223, volBy([[20, 21, 40]], 130));
        return { candles: cs, panes: [{ kind: 'volume' }], zones: [{ lo: 91.2, hi: 100, text: 'Range', color: PURPLE }], labels: [{ i: 21, text: 'Low volume', pos: 'above', color: RED }] };
      } },
      { title: 'Sloping box is a channel', kind: 'invalid', caption: 'Highs and lows both rise. That is a rising channel, not a rectangle; the rules here need flat lines.', spec: function () {
        const cs = P([[0, 90], [3, 96], [7, 92], [11, 99], [15, 95], [19, 102], [23, 98], [27, 105]], 224);
        return { candles: cs };
      } }
    ],
    sources: ['v18', 'bulkrect'],
    examples: 'rectangle'
  });
})();
