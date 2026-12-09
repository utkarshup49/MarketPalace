/* Group: Multi-candle patterns, part 2 (patterns Varsity module 2 does not cover).
   Rules: Nison first, then Morris and Bulkowski. Every tolerance used to find the
   real examples is in scripts/patterns.py (RULES); scripts/test_diagrams.py checks
   each drawing below against those rules. */
(function () {
  const C = MP.C, S = MP.scene;

  MP.SRC.bulkc = ['Thomas Bulkowski, Encyclopedia of Candlestick Charts (test results on thepatternsite.com)', 'https://thepatternsite.com/CandleEntry.html'];
  MP.SRC.morris = ['Gregory Morris, Candlestick Charting Explained', null];
  MP.SRC.tvkick = ['TradingView help: Kicking pattern', 'https://in.tradingview.com/support/solutions/43000583782'];

  /* ---------------- Tweezer tops and bottoms ---------------- */
  MP.add({
    id: 'tweezer', group: 'multi', name: 'Tweezer tops and bottoms', bias: 'Reversal (weak on its own)', candles: 2,
    dirNames: ['Tweezer bottom', 'Tweezer top'],
    summary: 'Two neighbouring candles that make the same high (tweezer top, after a rise) or the same low (tweezer bottom, after a fall). Price hit a level twice in a row and was turned back both times.',
    why: 'Tweezer top: buyers pushed to a high, then tried again the next session and stopped at exactly the same price. Sellers are defending that level. It is a tiny double top made of two candles.',
    context: [
      '<b>Tweezer top</b>: a prior uptrend, and the matching highs are the highest point of the recent move. <b>Tweezer bottom</b>: a prior downtrend, matching lows at the lowest point.',
      'Nison treats tweezers as a <b>minor</b> signal. It matters more when it sits at a known resistance (top) or support (bottom), or when the two candles also form another pattern (for example a bearish engulfing or a harami).'
    ],
    rules: [
      '<b>Top</b>: two candles in a row with the same (or nearly the same) high. <b>Bottom</b>: the same low.',
      '"Nearly the same": this site allows the two highs (or lows) to differ by up to <b>0.1% of price</b> (₹1 on a ₹1,000 stock).',
      'The matched high must be <b>above every high of the last 10 candles</b> (top), or the matched low below every recent low (bottom). A tweezer in the middle of a range means nothing.',
      'Colours are not required. The <b>classic</b> look is a long candle in the trend\'s direction followed by an opposite-colour candle (top: green then red).',
      'The two candles do not have to be the same size.'
    ],
    confirm: ['Wait for the next candle to close in the new direction (red after a top, green after a bottom). Because the signal is weak, many traders also want a second pattern or an S/R level at the same price.'],
    entry: ['Top: short near the close of the confirming red candle. Bottom: buy near the close of the confirming green candle.'],
    stop: ['Top: just above the matched high. Bottom: just below the matched low. The stop is usually tight, which is the pattern\'s main attraction.'],
    target: ['No pattern target. Use the next support (short) or resistance (long) and check that reward ÷ risk is at least 1.5.'],
    fails: ['Price closes above the matched highs (top) or below the matched lows (bottom): the level broke.', 'The confirming candle goes the wrong way.', 'Bulkowski\'s tests found the tweezer top acted as a reversal only 44% of the time (price more often kept rising), so never trade it alone.'],
    notes: [
      'Nison: tweezers are minor reversal signals and gain importance with other signals (a resistance level, a second candle pattern, a doji as the second candle).',
      'Bulkowski\'s test results: tweezer top acted as a bullish <b>continuation</b> 56% of the time; it ranks 81st of 103 candle patterns for performance. Treat the textbook "bearish reversal" label as a hint, not an edge.',
      'Some websites require opposite colours. Nison and Bulkowski do not; this site shows opposite colours as the classic look and same colours as still valid.'
    ],
    diagrams: [
      { title: 'Tweezer top', spec: function () {
        return S(MP.up(131, 98, 9), [C(98.2, 101.2, 97.9, 100.9), C(100.8, 101.22, 98.4, 98.7)], MP.join([C(98.5, 98.9, 96.6, 96.9)], MP.trend(96.6, 94.5, 2, { noise: 0.5, seed: 9 })),
          { tags: ['P1', 'P2'], pos: 'above', confirm: 'Confirmation', sl: 101.22, slText: 'Same high = stop' });
      } },
      { title: 'Tweezer bottom', spec: function () {
        return S(MP.down(132, 102, 9), [C(101.8, 102.1, 98.8, 99.1), C(99.2, 101.6, 98.78, 101.3)], MP.join([C(101.5, 103.4, 101.2, 103.1)], MP.trend(103.4, 105.5, 2, { noise: 0.5, seed: 10 })),
          { tags: ['P1', 'P2'], pos: 'below', confirm: 'Confirmation', sl: 98.78, slText: 'Same low = stop' });
      } }
    ],
    variants: [
      { title: 'Same colour candles', kind: 'valid', caption: 'Both candles are green but stop at the same high. Nison and Bulkowski do not require opposite colours; it is just less striking.', spec: function () {
        return S(MP.up(133, 98, 9), [C(98.2, 101.2, 97.9, 100.6), C(100.4, 101.18, 100.1, 100.9)], [C(100.7, 100.9, 98.6, 98.9)], { tags: ['P1', 'P2'], pos: 'above', confirm: 'Red next', sl: 101.2 });
      } },
      { title: 'Tweezer that is also a bearish harami', kind: 'valid', caption: 'P2 is small, red and inside P1\'s body, and the highs match. Two signals at once: Nison says this makes the top more important.', spec: function () {
        return S(MP.up(134, 98, 9), [C(97.6, 101.2, 97.4, 100.9), C(100.2, 101.21, 99.4, 99.6)], [C(99.4, 99.6, 97.4, 97.7)], { tags: ['P1', 'P2'], pos: 'above', confirm: 'Confirmation', sl: 101.21 });
      } },
      { title: 'Tweezer in a sideways range', kind: 'invalid', caption: 'Matching highs, but there is no uptrend before them. There is nothing to reverse.', spec: function () {
        return S(MP.flat(135), [C(99.6, 101.3, 99.4, 101), C(100.9, 101.31, 99.6, 99.8)], [], { tags: ['P1', 'P2'], pos: 'above' });
      } },
      { title: 'Highs not equal', kind: 'invalid', caption: 'P2\'s high is almost 1% above P1\'s. That is a new high, not a tweezer.', spec: function () {
        return S(MP.up(136, 98, 9), [C(98.2, 101.2, 97.9, 100.9), C(100.8, 102.1, 98.4, 98.7)], [], { tags: ['P1', 'P2'], pos: 'above' });
      } }
    ],
    sources: ['nison', 'bulkc'],
    examples: 'tweezer'
  });

  /* ---------------- Three white soldiers / three black crows ---------------- */
  MP.add({
    id: 'three-soldiers', group: 'multi', name: 'Three white soldiers and three black crows', bias: 'Reversal', candles: 3,
    dirNames: ['Three white soldiers', 'Three black crows'],
    summary: 'Three strong candles of the same colour in a row, each closing further in the new direction. Three white soldiers (green) end a fall; three black crows (red) end a rise.',
    why: 'Soldiers: for three sessions in a row buyers took price higher and held it near the high at the close. One green candle can be a bounce; three in a row is a steady change of control.',
    context: [
      '<b>Soldiers</b>: after a fall (this site: a 5% fall over the 8 candles before), or off a flat base at the lows. <b>Crows</b>: after a rise.',
      'Bulkowski: crows work best near the yearly high and soldiers near the yearly low; that is where there is most to reverse.'
    ],
    rules: [
      'Three candles of the same colour: green for soldiers, red for crows.',
      'Each candle is <b>tall</b> (this site: body at least 0.8× the average body of the 10 candles before) and closes <b>near its extreme</b>: soldiers near the high, crows near the low (the shadow on that side is at most a quarter of the candle).',
      'Each candle <b>opens inside the previous candle\'s body</b> and closes beyond the previous close (higher for soldiers, lower for crows).',
      'Warning shapes (Nison): if the second and third candles shrink and show long upper shadows (<b>advance block</b>), or the third is a small candle (<b>stalled / deliberation</b>), buyers are tiring. These do not count as soldiers.'
    ],
    confirm: ['The pattern already contains its own follow-through. Risk-averse traders still wait for the next candle not to erase the third candle.'],
    entry: ['Soldiers: buy near the close of the third candle, or on a small pullback the next day. Crows: short near the close of the third candle.'],
    stop: ['Soldiers: below the low of the first soldier. Crows: above the high of the first crow.', 'Three tall candles make this stop far away, so the position must be smaller. Check the risk-reward before you enter.'],
    target: ['Next resistance (soldiers) or support (crows). After a run of three tall candles, the move is often stretched; a pullback before the next leg is common.'],
    fails: ['Price closes back below the first soldier\'s open (or above the first crow\'s open).', 'The candles shrink and grow long shadows (advance block): the rally is stalling.', 'The third candle runs straight into a major resistance (soldiers) or support (crows).'],
    notes: [
      'Bulkowski\'s tests: three black crows acted as a bearish reversal 78% of the time; three white soldiers as a bullish reversal 82% of the time, but he notes soldiers often appear as a short bounce inside a bigger downtrend that then continues.',
      'Nison allows the soldiers to open "within or near" the prior body. Bulkowski and this site use "within" the prior body, which is stricter.'
    ],
    diagrams: [
      { title: 'Three white soldiers', spec: function () {
        return S(MP.down(141, 100, 9), [C(100.2, 103.4, 99.8, 103.2), C(102.4, 106.6, 102.1, 106.3), C(105.6, 109.8, 105.3, 109.5)], MP.trend(109.2, 111, 3, { noise: 0.8, seed: 11 }),
          { tags: ['1', '2', '3'], pos: 'below', sl: 99.8, slText: 'Stop (low of soldier 1)' });
      } },
      { title: 'Three black crows', spec: function () {
        return S(MP.up(142, 100, 9), [C(99.8, 100.2, 96.6, 96.8), C(97.6, 97.9, 93.6, 93.9), C(94.6, 94.9, 90.4, 90.7)], MP.trend(91, 89.5, 3, { noise: 0.8, seed: 12 }),
          { tags: ['1', '2', '3'], pos: 'above', sl: 100.2, slText: 'Stop (high of crow 1)' });
      } }
    ],
    variants: [
      { title: 'Soldiers off a flat base', kind: 'valid', caption: 'No 5% fall first, but price had been basing at its lows. Counts, though a clear prior downtrend is better.', spec: function () {
        return S(MP.flat(143), [C(100.1, 102.4, 99.2, 102.2), C(101.6, 104.6, 101.4, 104.4), C(103.9, 106.9, 103.6, 106.6)], [C(106.5, 107.4, 105.6, 106.9)], { tags: ['1', '2', '3'], pos: 'below', sl: 99.2 });
      } },
      { title: 'Advance block', kind: 'invalid', caption: 'Bodies shrink and upper shadows grow: buyers are struggling at higher prices. Nison treats this as a warning, not soldiers.', spec: function () {
        return S(MP.down(144, 100, 9), [C(100.2, 103.2, 99.8, 103), C(102.2, 105.6, 102, 103.9), C(103.4, 106.6, 103.2, 104.3)], [], { tags: ['1', '2', '3'], pos: 'below' });
      } },
      { title: 'Gapping opens', kind: 'invalid', caption: 'Each candle opens above the previous close instead of inside its body. Bulkowski\'s rule (and this site\'s) is "open inside the prior body".', spec: function () {
        return S(MP.down(145, 100, 9), [C(100.2, 102.6, 99.8, 102.4), C(103, 105.6, 102.8, 105.3), C(106, 108.6, 105.8, 108.3)], [], { tags: ['1', '2', '3'], pos: 'below' });
      } },
      { title: 'Small third candle (stalled)', kind: 'invalid', caption: 'Two strong candles, then a small one. Nison calls this a stalled pattern: momentum is fading.', spec: function () {
        return S(MP.down(146, 100, 9), [C(100.2, 103.2, 99.8, 103), C(102.4, 106, 102.2, 105.8), C(105.6, 106.4, 105.3, 106.1)], [], { tags: ['1', '2', '3'], pos: 'below' });
      } }
    ],
    sources: ['nison', 'bulkc'],
    examples: 'three-soldiers'
  });

  /* ---------------- Three inside up / down ---------------- */
  MP.add({
    id: 'three-inside', group: 'multi', name: 'Three inside up and down', bias: 'Reversal', candles: 3,
    dirNames: ['Three inside up', 'Three inside down'],
    summary: 'A harami followed by a confirming candle. Three inside up: a long red candle, a small green candle inside its body, then a green candle that closes higher still.',
    why: 'The harami shows the selling has stalled. The third candle is the confirmation that the risk-averse harami trader waits for, built into the pattern.',
    context: ['<b>Up</b>: a prior downtrend. <b>Down</b>: a prior uptrend. The same context as the harami.', 'Stronger at support (up) or resistance (down).'],
    rules: [
      '<b>P1 and P2 form a harami</b> (same rules as the harami lesson): a long P1, then an opposite-colour P2 whose body is inside P1\'s body.',
      '<b>P3</b> (up): a green candle that closes <b>above P2\'s close</b>. (Down: a red candle that closes below P2\'s close.)',
      'That is the minimum rule (Morris, Bulkowski, thinkorswim). This site marks it <b>textbook</b> when P3 also closes beyond P1\'s open, so the whole first candle is reversed.',
      'If P2 is a doji (a harami cross), it is not a three inside pattern; treat it as a harami cross.'
    ],
    confirm: ['P3 is the confirmation. A risk-averse trader can still wait for P3 to close beyond P1\'s open.'],
    entry: ['Up: buy near the close of P3. Down: short near the close of P3.'],
    stop: ['Up: the lowest low of the three candles. Down: the highest high.'],
    target: ['Next resistance (up) or support (down), with reward ÷ risk of at least 1.5.'],
    fails: ['Price closes beyond the stop (the pattern\'s low for up, high for down).', 'P3 is weak and stays inside P1\'s body: the reversal has not really happened yet.'],
    notes: [
      'Some websites ask for P3 to close above P1\'s <b>high</b> or <b>open</b>. Morris (who named it) and Bulkowski only ask for P3 to close above P2\'s close. This site uses the minimum rule and grades the stricter version as textbook.',
      'Bulkowski\'s tests: three inside up acted as a bullish reversal 65% of the time, and it worked best during a pullback inside a bigger uptrend.'
    ],
    diagrams: [
      { title: 'Three inside up', spec: function () {
        return S(MP.down(151, 100.6, 9), [C(100.4, 100.8, 95.6, 96), C(96.6, 98.4, 96.2, 98), C(98.2, 101.2, 97.9, 100.9)], MP.trend(101.1, 103.5, 3, { noise: 0.6, seed: 13 }),
          { tags: ['P1', 'P2', 'P3'], pos: 'below', sl: 95.6, slText: 'Stop (lowest low)', extra: { hlines: [{ price: 100.4, text: 'P1 open', from: 9, to: 12, color: '#2563eb' }] } });
      } },
      { title: 'Three inside down', spec: function () {
        return S(MP.up(152, 99.4, 9), [C(99.6, 104.4, 99.2, 104), C(103.4, 103.8, 101.6, 102), C(101.8, 102.1, 98.8, 99.1)], MP.trend(98.9, 96.5, 3, { noise: 0.6, seed: 14 }),
          { tags: ['P1', 'P2', 'P3'], pos: 'above', sl: 104.4, slText: 'Stop (highest high)' });
      } }
    ],
    variants: [
      { title: 'P3 closes above P2 but below P1\'s open', kind: 'valid', caption: 'Meets the minimum rule (Morris, Bulkowski). Weaker than the textbook: the first red candle is not fully reversed yet.', spec: function () {
        return S(MP.down(153, 100.6, 9), [C(100.4, 100.8, 95.6, 96), C(96.6, 98.4, 96.2, 98), C(98.1, 99.6, 97.8, 99.3)], [], { tags: ['P1', 'P2', 'P3'], pos: 'below', sl: 95.6, extra: { hlines: [{ price: 100.4, text: 'P1 open', from: 9, to: 11, color: '#2563eb' }] } });
      } },
      { title: 'P3 turns red', kind: 'invalid', caption: 'A harami, but the third candle falls. No confirmation: the harami has failed for now.', spec: function () {
        return S(MP.down(154, 100.6, 9), [C(100.4, 100.8, 95.6, 96), C(96.6, 98.4, 96.2, 98), C(97.8, 98.1, 96.1, 96.4)], [], { tags: ['P1', 'P2', 'P3'], pos: 'below' });
      } },
      { title: 'P2 sticks out of P1\'s body', kind: 'invalid', caption: 'P2 closes above P1\'s open, so it is not inside. Without a harami there is no three inside up (check engulfing instead).', spec: function () {
        return S(MP.down(155, 100.6, 9), [C(100.4, 100.8, 95.6, 96), C(96.6, 101.4, 96.2, 101), C(101.2, 102.6, 100.9, 102.3)], [], { tags: ['P1', 'P2', 'P3'], pos: 'below' });
      } }
    ],
    sources: ['morris', 'bulkc', 'nison'],
    examples: 'three-inside'
  });

  /* ---------------- Three outside up / down ---------------- */
  MP.add({
    id: 'three-outside', group: 'multi', name: 'Three outside up and down', bias: 'Reversal', candles: 3,
    dirNames: ['Three outside up', 'Three outside down'],
    summary: 'An engulfing pattern followed by a confirming candle. Three outside up: a red candle, a green candle whose body engulfs it, then a candle that closes higher still.',
    why: 'The engulfing candle shows buyers took over in one session. The third candle shows they kept control the next day, so it was not a one-day squeeze.',
    context: ['<b>Up</b>: a prior downtrend. <b>Down</b>: a prior uptrend. The same context as the engulfing pattern.'],
    rules: [
      '<b>P1 and P2 form an engulfing pattern</b> (same rules as the engulfing lesson): P2\'s body covers P1\'s body in the opposite colour.',
      '<b>P3</b> closes <b>beyond P2\'s close</b>: higher for three outside up, lower for three outside down (Morris). Its colour is not part of the rule.'
    ],
    confirm: ['P3 is the confirmation, the same check a risk-averse engulfing trader makes on the next candle.'],
    entry: ['Up: buy near the close of P3. Down: short near the close of P3.'],
    stop: ['Up: the lowest low of the three candles. Down: the highest high.'],
    target: ['Next resistance (up) or support (down), with reward ÷ risk of at least 1.5. Entering a day later than the engulfing trader means a slightly worse price, so check the risk-reward again.'],
    fails: ['P3 closes back inside P2\'s body: no follow-through.', 'Price closes beyond the stop.', 'In a sideways market engulfing candles are common and mean little; so does this pattern.'],
    notes: ['Bulkowski\'s tests: three outside up acted as a bullish reversal 75% of the time; it is one of the more frequent three-candle patterns. Choosing tall candles improved results.'],
    diagrams: [
      { title: 'Three outside up', spec: function () {
        return S(MP.down(161, 100.6, 9), [C(100.6, 101, 98.6, 99), C(98.8, 102.4, 98.4, 102.1), C(102.2, 104.2, 101.9, 103.9)], MP.trend(104.1, 106, 3, { noise: 0.6, seed: 15 }),
          { tags: ['P1', 'P2', 'P3'], pos: 'below', sl: 98.4, slText: 'Stop (lowest low)' });
      } },
      { title: 'Three outside down', spec: function () {
        return S(MP.up(162, 99.4, 9), [C(99.4, 101.4, 99, 101), C(101.2, 101.6, 97.6, 97.9), C(97.8, 98.1, 95.8, 96.1)], MP.trend(95.9, 94, 3, { noise: 0.6, seed: 16 }),
          { tags: ['P1', 'P2', 'P3'], pos: 'above', sl: 101.6, slText: 'Stop (highest high)' });
      } }
    ],
    variants: [
      { title: 'P3 is a small candle that still closes higher', kind: 'valid', caption: 'The rule is only "close above P2\'s close". A small P3 passes, but it is a weaker follow-through.', spec: function () {
        return S(MP.down(163, 100.6, 9), [C(100.6, 101, 98.6, 99), C(98.8, 102.4, 98.4, 102.1), C(102.15, 102.8, 101.8, 102.5)], [], { tags: ['P1', 'P2', 'P3'], pos: 'below', sl: 98.4 });
      } },
      { title: 'P3 closes lower', kind: 'invalid', caption: 'A bullish engulfing that did not follow through. It is not three outside up, and the engulfing is now in doubt.', spec: function () {
        return S(MP.down(164, 100.6, 9), [C(100.6, 101, 98.6, 99), C(98.8, 102.4, 98.4, 102.1), C(101.9, 102.2, 100.2, 100.6)], [], { tags: ['P1', 'P2', 'P3'], pos: 'below' });
      } }
    ],
    sources: ['morris', 'bulkc', 'nison'],
    examples: 'three-outside'
  });

  /* ---------------- Kicker ---------------- */
  MP.add({
    id: 'kicker', group: 'multi', name: 'Bullish and bearish kicker', bias: 'Reversal (strong, rare)', candles: 2,
    summary: 'Two big, almost shadow-less candles in opposite colours with a gap between them. Bullish kicker: a tall red candle, then price opens above that candle\'s open and closes as a tall green candle, never filling the gap.',
    why: 'Overnight, the market changed its mind completely, usually because of news. Everyone who sold on day 1 is trapped below the gap.',
    context: [
      '<b>No prior trend is needed</b> (Bulkowski, TradingView). The pattern itself shows the reversal of sentiment.',
      'Bulkowski: it works best when the kick goes <b>with</b> the bigger trend, for example a bullish kicker that ends a pullback inside an uptrend.'
    ],
    rules: [
      '<b>P1</b>: a tall candle with little or no shadow (this site: body at least 70% of its range and at least the 10-candle average body).',
      '<b>P2</b>: the opposite colour, just as tall and shadow-less.',
      '<b>The gap</b> (bullish): P2 <b>opens above P1\'s open</b> and its low never trades back down to P1\'s open, so the gap stays unfilled. Bearish: P2 opens below P1\'s open and its high stays below it.',
      'Some versions want P2 to gap past P1\'s whole range. That is even stronger and even rarer.'
    ],
    confirm: ['The gap itself is the signal. Risk-averse traders wait for the next candle to hold above P2\'s low (bullish) or below P2\'s high (bearish).'],
    entry: ['Bullish: buy near the close of P2 or on the next candle if the gap holds. Bearish: short near the close of P2.'],
    stop: ['Bullish: below P2\'s low (the gap is then filled). Bearish: above P2\'s high.'],
    target: ['Next resistance (bullish) or support (bearish), with reward ÷ risk of at least 1.5.'],
    fails: ['Price fills the gap: the kick has failed.', 'Bulkowski\'s tests found the bullish kicker almost random (53% reversal) and rare (rank 100 of 103 by frequency). Do not trust it alone.'],
    notes: [
      'Popular articles call the kicker "the most reliable candle pattern". Bulkowski\'s large tests disagree: it is rare and its results were near random. This site teaches it because traders talk about it, not because it is reliable.',
      'On 6 years of Nifty 50 daily charts our rules found only a handful of kickers; the real examples include some from hourly charts.'
    ],
    diagrams: [
      { title: 'Bullish kicker', spec: function () {
        return S(MP.flat(171, 100), [C(100.2, 100.5, 96.3, 96.5), C(100.6, 104.5, 100.4, 104.3)], MP.trend(104.5, 106.6, 3, { noise: 0.6, seed: 17 }),
          { tags: ['P1', 'P2'], pos: 'below', sl: 100.4, slText: 'Stop (P2 low; gap above P1 open)', extra: { zones: [{ lo: 100.2, hi: 100.4, text: '', color: '#2563eb', from: 9, to: 11 }] } });
      } },
      { title: 'Bearish kicker', spec: function () {
        return S(MP.flat(172, 100), [C(99.8, 103.7, 99.5, 103.5), C(99.4, 99.6, 95.6, 95.8)], MP.trend(95.6, 93.5, 3, { noise: 0.6, seed: 18 }),
          { tags: ['P1', 'P2'], pos: 'above', sl: 99.6, slText: 'Stop (P2 high)' });
      } }
    ],
    variants: [
      { title: 'Gap past the whole first candle', kind: 'valid', caption: 'P2\'s low is even above P1\'s high. The strongest form.', spec: function () {
        return S(MP.flat(173, 100), [C(100.2, 100.4, 96.3, 96.5), C(101.2, 105.1, 101, 104.9)], [], { tags: ['P1', 'P2'], pos: 'below', sl: 101 });
      } },
      { title: 'Gap filled the same day', kind: 'invalid', caption: 'P2 opens above P1\'s open but dips back below it before rallying. The gap was filled, so it is not a kicker (check bullish engulfing instead).', spec: function () {
        return S(MP.flat(174, 100), [C(100.2, 100.4, 96.3, 96.5), C(100.6, 104.9, 99.4, 104.7)], [], { tags: ['P1', 'P2'], pos: 'below' });
      } },
      { title: 'Long shadows', kind: 'invalid', caption: 'The bodies are small compared with the shadows. A kicker needs two near-marubozu candles.', spec: function () {
        return S(MP.flat(175, 100), [C(99.6, 100.6, 95.4, 98.1), C(100.8, 104.8, 100.5, 102.6)], [], { tags: ['P1', 'P2'], pos: 'below' });
      } }
    ],
    sources: ['bulkc', 'morris', 'tvkick'],
    examples: 'kicker'
  });

  /* ---------------- Rising / falling three methods ---------------- */
  MP.add({
    id: 'three-methods', group: 'multi', name: 'Rising and falling three methods', bias: 'Continuation', candles: '5 (4 to 6)',
    dirNames: ['Rising three methods', 'Falling three methods'],
    summary: 'A pause inside a trend. Rising three methods: a tall green candle, about three small candles drifting down but staying inside its range, then a tall green candle that closes at a new high.',
    why: 'The small candles are a rest, not a reversal: sellers could not even push price below the first candle\'s low. The last candle shows buyers back in charge.',
    context: ['<b>Rising</b>: a prior uptrend. <b>Falling</b>: a prior downtrend. Bulkowski: trade it only when the main trend points the same way.'],
    rules: [
      '<b>P1</b>: a long candle in the trend\'s direction (green in an uptrend).',
      '<b>Middle</b>: a group of small candles, classically <b>three</b> (Nison allows two to four), drifting against the trend. Each closes inside P1\'s high-low range and none goes past P1\'s low (rising) or high (falling). Small = body at most half of P1\'s body.',
      'Bulkowski: the middle candles are mostly the opposite colour (candles 2 and 4 red in the rising version; the middle one can be either).',
      '<b>Last candle</b>: long, in the trend\'s direction, and closes beyond P1\'s close (rising: above it).'
    ],
    confirm: ['The last candle is the confirmation.'],
    entry: ['Rising: buy near the close of the last candle. Falling: short near its close.'],
    stop: ['Rising: below the lowest low of the pattern. Falling: above the highest high.'],
    target: ['The trend\'s next resistance (rising) or support (falling). It is a continuation signal, so trailing the stop works better than a fixed target.'],
    fails: ['A middle candle closes below P1\'s low (rising): it is a pullback that turned into a reversal, not a rest.', 'The last candle cannot close above P1\'s close.'],
    notes: [
      'Nison uses "ideally three" small candles; Bulkowski uses exactly three. This site accepts two to four and grades three as textbook.',
      'Bulkowski: very rare (102 cases in 4.7 million candles) and a bullish continuation 74% of the time.'
    ],
    diagrams: [
      { title: 'Rising three methods', spec: function () {
        return S(MP.up(181, 100, 9), [C(100.2, 104.6, 100, 104.4), C(104.2, 104.5, 102.9, 103.2), C(103.1, 103.6, 102.1, 102.6), C(102.5, 103.1, 101.6, 101.8), C(102, 106.4, 101.8, 106.2)], MP.trend(106.4, 108, 2, { noise: 0.6, seed: 19 }),
          { tags: ['P1', '', 'small', '', 'Last'], pos: 'below', sl: 100, slText: 'Stop (lowest low)', extra: { hlines: [{ price: 104.6, text: 'P1 high', from: 9, to: 13, color: '#2563eb' }] } });
      } },
      { title: 'Falling three methods', spec: function () {
        return S(MP.down(182, 100, 9), [C(99.8, 100, 95.4, 95.6), C(95.8, 97.1, 95.5, 96.8), C(96.9, 97.9, 96.4, 97.4), C(97.5, 98.4, 96.9, 98.2), C(98, 98.2, 93.6, 93.8)], MP.trend(93.6, 92, 2, { noise: 0.6, seed: 20 }),
          { tags: ['P1', '', 'small', '', 'Last'], pos: 'above', sl: 100, slText: 'Stop (highest high)' });
      } }
    ],
    variants: [
      { title: 'Only two small candles', kind: 'valid', caption: 'Nison allows a few small candles, not exactly three. Same idea, slightly less classic.', spec: function () {
        return S(MP.up(183, 100, 9), [C(100.2, 104.6, 100, 104.4), C(104.2, 104.5, 102.9, 103.2), C(103.1, 103.6, 101.9, 102.2), C(102.4, 106.4, 102.2, 106.2)], [], { tags: ['P1', '', '', 'Last'], pos: 'below', sl: 100 });
      } },
      { title: 'Small candle closes below P1\'s low', kind: 'invalid', caption: 'The pullback broke the first candle\'s low. That is no longer a rest inside the trend.', spec: function () {
        return S(MP.up(184, 100, 9), [C(100.2, 104.6, 100, 104.4), C(104.2, 104.5, 102.4, 102.7), C(102.6, 103, 100.6, 101), C(101, 101.3, 99.2, 99.5), C(99.6, 104.9, 99.4, 104.7)], [], { tags: ['P1', '', '', '', 'Last'], pos: 'below' });
      } },
      { title: 'Last candle falls short', kind: 'invalid', caption: 'The last green candle closes below P1\'s close: no new high, no continuation signal yet.', spec: function () {
        return S(MP.up(185, 100, 9), [C(100.2, 104.6, 100, 104.4), C(104.2, 104.5, 102.9, 103.2), C(103.1, 103.6, 102.1, 102.6), C(102.5, 103.1, 101.6, 101.8), C(101.9, 104.2, 101.7, 104)], [], { tags: ['P1', '', '', '', 'Last'], pos: 'below' });
      } }
    ],
    sources: ['nison', 'bulkc'],
    examples: 'three-methods'
  });
})();
