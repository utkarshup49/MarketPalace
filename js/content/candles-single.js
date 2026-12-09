/* Group: Single-candle patterns */
(function () {
  const C = MP.C, S = MP.scene;
  const SL = '#e11d48';

  /* ---------------- Marubozu ---------------- */
  MP.add({
    id: 'marubozu', group: 'single', name: 'Marubozu', bias: 'Bullish or bearish', candles: 1,
    summary: 'A full-bodied candle with no shadows. Bullish marubozu: open = low and close = high, buyers in control from the first trade to the last. Bearish marubozu: open = high and close = low.',
    why: 'Nobody was willing to sell below the open (bullish case) and buyers were still buying at the close. That one-sided session suggests the move may continue.',
    context: [
      '<b>No prior trend needed.</b> Varsity says marubozu is the one pattern where the prior trend does not matter; the meaning is the same anywhere.',
      'It is still stronger when it breaks out of a range or a resistance level, and when volume is above the 10-day average.'
    ],
    rules: [
      '<b>Bullish</b>: open ≈ low and close ≈ high. <b>Bearish</b>: open ≈ high and close ≈ low.',
      'Tiny shadows are allowed if you quantify the tolerance in advance (readers in Varsity ch.5 use about 0.2 to 0.3% shadow).',
      '<b>Candle length</b>: Varsity suggests avoiding candles whose range is below about 1% (too small to mean anything) or above about 10% (the stop loss would be too far away).'
    ],
    confirm: [
      'Risk taker: on the marubozu day itself near the close, after checking the shape.',
      'Risk averse: wait for the next candle; buy only if it is green (bullish case) or short only if it is red (bearish case).'
    ],
    entry: ['Bullish: buy near the close of the marubozu (or of the confirming candle).', 'Bearish: short near the close.'],
    stop: ['Bullish: low of the marubozu (which is also its open).', 'Bearish: high of the marubozu.'],
    target: ['Varsity does not give a pattern target. Use the next resistance (long) or support (short), and check that reward ÷ risk is at least 1.5.'],
    fails: [
      'The next candle closes back inside the lower half of the marubozu: buyers could not follow through.',
      'Price closes below the marubozu low (bullish) or above its high (bearish): stop loss hit.',
      'Very long marubozu (over 10%): often exhaustion, and the stop is too far for a good risk-reward.'
    ],
    diagrams: [
      { title: 'Bullish marubozu breaking out of a sideways range', spec: function () {
        return S(MP.flat(3), [C(100, 106, 100, 106)], [C(106.3, 108.2, 105.4, 107.8), C(107.9, 109.5, 107, 109)],
          { tags: ['Bullish marubozu'], pos: 'above', confirm: 'Next candle green', sl: 100, slText: 'Stop loss (low)' });
      } },
      { title: 'Bearish marubozu', spec: function () {
        return S(MP.flat(4), [C(100, 100, 94, 94)], [C(93.8, 94.5, 91.6, 92)],
          { tags: ['Bearish marubozu'], pos: 'below', confirm: 'Next candle red', sl: 100, slText: 'Stop loss (high)' });
      } }
    ],
    variants: [
      { title: 'Tiny shadows', kind: 'valid', caption: 'A few paise of shadow on each end. Still a marubozu if it is within the tolerance you decided beforehand.', spec: function () {
        return S(MP.flat(7), [C(100, 105.3, 99.8, 105.1)], [C(105.2, 106.8, 104.6, 106.4)], { tags: ['Near-marubozu'], pos: 'above' });
      } },
      { title: 'Too long (over 10%)', kind: 'weak', caption: 'Shape is right, but a 13% candle puts the stop loss 13% away. Varsity suggests skipping these.', spec: function () {
        return S(MP.flat(8), [C(100, 113, 100, 113)], [C(112.6, 113.5, 108, 109)], { tags: ['13% range'], pos: 'above', sl: 100 });
      } },
      { title: 'Too small (under 1%)', kind: 'invalid', caption: 'No shadows, but the body is tiny compared with the surrounding candles. It tells you nothing.', spec: function () {
        return S(MP.flat(9), [C(100, 100.6, 100, 100.6)], [C(100.4, 101.8, 99.6, 101)], { tags: ['0.6% range'], pos: 'above' });
      } },
      { title: 'Long upper shadow is NOT a marubozu', kind: 'invalid', caption: 'Closing well below the high means sellers stepped in at the end. This is a strong green candle, not a marubozu.', spec: function () {
        return S(MP.flat(10), [C(100, 107, 100, 104.2)], [], { tags: ['Upper shadow'], pos: 'above' });
      } }
    ],
    sources: ['v5'],
    examples: 'marubozu'
  });

  /* ---------------- Spinning top ---------------- */
  MP.add({
    id: 'spinning-top', group: 'single', name: 'Spinning top', bias: 'Indecision', candles: 1,
    summary: 'A small real body with upper and lower shadows of roughly similar length. Colour does not matter.',
    why: 'Bulls pushed price up, bears pushed it down, and it closed near where it opened. Neither side won the session.',
    context: [
      '<b>In an uptrend</b>: either bulls are pausing before another leg up, or they are tiring and a correction may follow. Varsity treats the two outcomes as roughly equal odds.',
      '<b>In a downtrend</b>: either bears are pausing, or a reversal may be starting. Again roughly equal odds.'
    ],
    rules: [
      'Small real body: judge "small" against the last 10 to 12 candles, not in isolation.',
      'Shadows on both sides. They do not need to be exactly equal.',
      'Colour does not matter.'
    ],
    confirm: ['There is no standalone confirmation. A spinning top is <b>not a trade signal by itself</b>; wait for a proper pattern (for example a morning star where the spinning top is the middle candle).'],
    entry: [
      'No entry on its own.',
      'Varsity\'s suggestion if you already hold a position in an uptrend: book part of it (for example half) and keep the rest.',
      'If you want to buy in a downtrend: start with half the quantity and add only if the reversal confirms.'
    ],
    stop: ['Comes from the pattern you combine it with.'],
    target: ['Comes from the pattern you combine it with.'],
    fails: ['Treating every spinning top as a reversal. Half the time the trend simply continues.'],
    diagrams: [
      { title: 'Spinning top after an uptrend', spec: function () {
        return S(MP.up(12), [C(100, 102.4, 98, 100.9)], [], { tags: ['Spinning top'], pos: 'above' });
      } }
    ],
    variants: [
      { title: 'Uptrend continues', kind: 'valid', caption: 'The pause resolved upward. This is why a spinning top alone is not a short signal.', spec: function () {
        return S(MP.up(13), [C(100, 102.4, 98, 100.9)], MP.trend(101.5, 107, 4, { noise: 0.8, seed: 4 }), { tags: ['Spinning top'], pos: 'below' });
      } },
      { title: 'Uptrend reverses', kind: 'valid', caption: 'The pause resolved downward. You could only know after the next candles.', spec: function () {
        return S(MP.up(14), [C(100, 102.4, 98, 100.9)], MP.trend(99.5, 94, 4, { noise: 0.8, seed: 5 }), { tags: ['Spinning top'], pos: 'above' });
      } },
      { title: 'Uneven shadows', kind: 'valid', caption: 'Shadows need not be equal. What matters is the small body with activity on both sides.', spec: function () {
        return S(MP.down(15), [C(99.7, 101.2, 96.6, 100.3)], [], { tags: ['Spinning top'], pos: 'below' });
      } }
    ],
    sources: ['v6'],
    examples: 'spinning-top'
  });

  /* ---------------- Doji ---------------- */
  MP.add({
    id: 'doji', group: 'single', name: 'Doji (and its types)', bias: 'Indecision', candles: 1,
    summary: 'Open and close are (almost) equal, so there is virtually no body. Like the spinning top, it shows indecision. Nison\'s classic types are the standard doji, long-legged doji, dragonfly and gravestone.',
    why: 'After a whole session of trading, price ended where it started. After a strong trend that can mean the trend\'s fuel is running low.',
    context: [
      'Varsity: in an <b>uptrend</b>, a doji often comes after a healthy rally and before a correction. In a <b>downtrend</b>, it shows indecision before the next big move.',
      'Dojis often appear in clusters before a big move.',
      'Nison adds that a doji matters more after a long or overextended trend, and in markets where dojis are rare.'
    ],
    rules: [
      '<b>Doji</b>: open ≈ close. A wafer-thin body is fine; decide your tolerance (for example body under 0.1% of price, or under 5 to 10% of the day\'s range).',
      '<b>Long-legged doji</b>: very long upper and lower shadows.',
      '<b>Dragonfly doji</b>: open, close and high all at the top; long lower shadow. (Nison)',
      '<b>Gravestone doji</b>: open, close and low all at the bottom; long upper shadow. (Nison)'
    ],
    confirm: ['A doji alone is <b>not a trade</b> (Varsity). Combine it with the next candle or a multi-candle pattern: for example a doji in the middle of a morning star makes a "morning doji star".'],
    entry: ['No entry on its own. Wait for a confirming candle in the new direction, or a full pattern.'],
    stop: ['Comes from the combined pattern. A common choice is beyond the doji\'s high (short) or low (long).'],
    target: ['Comes from the combined pattern and the next support/resistance.'],
    fails: ['A doji in the middle of a sideways range means almost nothing.', 'Trading the doji before the next candle confirms direction.'],
    notes: ['Varsity does not separate dragonfly and gravestone. Those names come from Nison. A dragonfly at the bottom of a downtrend looks like a hammer, and a gravestone at the top of an uptrend looks like a shooting star; treat them with the same context rules.'],
    diagrams: [
      { title: 'Doji after a rally', spec: function () {
        return S(MP.up(21), [C(100.3, 102.2, 98.4, 100.35)], [], { tags: ['Doji'], pos: 'above' });
      } }
    ],
    variants: [
      { title: 'Long-legged doji', kind: 'valid', caption: 'Huge range both ways, close back at the open: real tug-of-war.', spec: function () {
        return S(MP.up(22), [C(100.2, 104.6, 95.8, 100.25)], [], { tags: ['Long-legged'], pos: 'above' });
      } },
      { title: 'Dragonfly doji in a downtrend', kind: 'valid', caption: 'Sellers pushed price down, buyers took it all the way back to the open. Bullish only if the next candle confirms.', spec: function () {
        return S(MP.down(23), [C(99.6, 99.65, 95.4, 99.6)], [C(99.8, 102.4, 99.5, 102)], { tags: ['Dragonfly'], pos: 'below', confirm: 'Green confirmation' });
      } },
      { title: 'Gravestone doji in an uptrend', kind: 'valid', caption: 'Buyers pushed up, sellers took it all back. Bearish only if the next candle confirms.', spec: function () {
        return S(MP.up(24), [C(100.4, 104.6, 100.35, 100.4)], [C(100.1, 100.3, 97.4, 97.8)], { tags: ['Gravestone'], pos: 'above', confirm: 'Red confirmation' });
      } },
      { title: 'Doji in a sideways range', kind: 'invalid', caption: 'No trend to reverse, so this doji carries little meaning.', spec: function () {
        return S(MP.flat(25), [C(100.1, 101.2, 99, 100.12)], [], { tags: ['Doji'], pos: 'above' });
      } }
    ],
    sources: ['v6', 'nison'],
    examples: 'doji'
  });

  /* ---------------- Hammer ---------------- */
  MP.add({
    id: 'hammer', group: 'single', name: 'Hammer', bias: 'Bullish reversal', candles: 1,
    summary: 'A small body near the top of the candle with a long lower shadow, appearing after a downtrend. Varsity calls the shape a "paper umbrella"; at the bottom of a downtrend it is a hammer.',
    why: 'Sellers pushed price to a new low during the session, then buyers bought it all back up. The long lower shadow is the footprint of that rejection.',
    context: [
      '<b>Prior downtrend is required.</b> The same shape after an uptrend is a hanging man, which is bearish.',
      'Stronger if the low is near a support level, and on above-average volume.'
    ],
    rules: [
      'Lower shadow at least <b>2 times</b> the real body. The longer the lower shadow, the more bullish.',
      'Little or no upper shadow (a very small one is acceptable).',
      'Small real body at the upper end of the range.',
      'Colour does not matter, though a green body is more reassuring.'
    ],
    confirm: [
      'Risk taker: buys near the close of the hammer day after checking the shape (Varsity: open and close within roughly 1 to 2% of each other, lower shadow ≥ 2× body).',
      'Risk averse: buys the next day only if that candle is green.'
    ],
    entry: ['Near the close of the hammer (risk taker) or of the green confirmation candle (risk averse).'],
    stop: ['Low of the hammer.'],
    target: ['Next resistance level. Check risk-reward is at least 1.5.'],
    fails: [
      'The next candle closes below the hammer\'s body: buyers could not hold.',
      'Any close below the hammer low: stop loss.',
      'Hammer in the middle of a sideways range: no trend to reverse.'
    ],
    diagrams: [
      { title: 'Textbook hammer with confirmation', spec: function () {
        return S(MP.down(31), [C(99.4, 100.6, 95, 100.3)], MP.join([C(100.5, 103.2, 100.1, 102.8)], MP.trend(103.6, 107, 3, { noise: 0.8, seed: 3 })),
          { tags: ['Hammer'], pos: 'below', confirm: 'Green confirmation', sl: 95, slText: 'Stop loss (hammer low)' });
      } }
    ],
    variants: [
      { title: 'Red hammer', kind: 'valid', caption: 'Body colour does not matter. Still needs the downtrend and the long lower shadow.', spec: function () {
        return S(MP.down(32), [C(100.4, 100.7, 95.2, 99.8)], [C(100, 102.8, 99.7, 102.4)], { tags: ['Red hammer'], pos: 'below', confirm: 'Green confirmation', sl: 95.2 });
      } },
      { title: 'Small upper shadow', kind: 'valid', caption: 'A short upper shadow is acceptable as long as the lower shadow is clearly ≥ 2× the body.', spec: function () {
        return S(MP.down(33), [C(99.4, 101, 95.4, 100.4)], [C(100.6, 103, 100.2, 102.6)], { tags: ['Hammer'], pos: 'below', confirm: 'Green confirmation', sl: 95.4 });
      } },
      { title: 'No confirmation', kind: 'weak', caption: 'Perfect hammer, but the next candle is red. A risk-averse trader skips it ("buy strength").', spec: function () {
        return S(MP.down(34), [C(99.4, 100.6, 95, 100.3)], [C(100, 100.4, 96.8, 97.2), C(97, 97.4, 93.6, 94)], { tags: ['Hammer'], pos: 'below', sl: 95, extra: { labels: [{ i: 11, text: 'Red: skip', pos: 'above', color: '#e11d48' }] } });
      } },
      { title: 'Shadow too short', kind: 'invalid', caption: 'Lower shadow is only about 1.2× the body. Not a hammer.', spec: function () {
        return S(MP.down(35), [C(98, 101.6, 95.8, 100.6)], [], { tags: ['Not a hammer'], pos: 'below' });
      } },
      { title: 'Same shape after an uptrend', kind: 'invalid', caption: 'Without a downtrend this is not a hammer. At the top it is a hanging man (bearish).', spec: function () {
        return S(MP.up(36), [C(99.4, 100.6, 95, 100.3)], [], { tags: ['Hanging man, not hammer'], pos: 'below' });
      } }
    ],
    sources: ['v7', 'nison'],
    examples: 'hammer'
  });

  /* ---------------- Hanging man ---------------- */
  MP.add({
    id: 'hanging-man', group: 'single', name: 'Hanging man', bias: 'Bearish reversal', candles: 1,
    summary: 'The same "paper umbrella" shape as the hammer (small body on top, long lower shadow) but appearing after an uptrend.',
    why: 'During a rally, sellers managed to drag price far below the open for the first time. Buyers recovered it, but the selling pressure has shown itself.',
    context: ['<b>Prior uptrend is required.</b>', 'Stronger near a resistance level and on above-average volume.'],
    rules: [
      'Lower shadow at least <b>2 times</b> the real body.',
      'Little or no upper shadow.',
      'Colour does not matter (Varsity).'
    ],
    confirm: ['Risk taker: shorts near the close of the hanging man day.', 'Risk averse: shorts the next day only after confirming that candle is red.'],
    entry: ['Short near the close of the hanging man or of the red confirmation candle.'],
    stop: ['High of the hanging man.'],
    target: ['Next support level, with risk-reward of at least 1.5.'],
    fails: ['The next candle closes above the hanging man\'s high.', 'The confirmation candle is green: skip the trade ("sell weakness").'],
    notes: ['Nison stresses that a hanging man needs bearish confirmation more than most patterns, because the long lower shadow itself shows buyers defending price. Waiting for the red confirmation candle is the safer route for beginners.'],
    diagrams: [
      { title: 'Hanging man with red confirmation', spec: function () {
        return S(MP.up(41), [C(100.4, 100.5, 96, 100)], MP.join([C(99.6, 99.9, 96.8, 97.2)], MP.trend(96.6, 93, 3, { noise: 0.8, seed: 7 })),
          { tags: ['Hanging man'], pos: 'above', confirm: 'Red confirmation', sl: 100.5, slText: 'Stop loss (high)' });
      } }
    ],
    variants: [
      { title: 'Green hanging man', kind: 'valid', caption: 'Body colour does not matter for Varsity. Confirmation still needed.', spec: function () {
        return S(MP.up(42), [C(99.8, 100.6, 95.8, 100.4)], [C(100.1, 100.3, 97, 97.4)], { tags: ['Hanging man'], pos: 'above', confirm: 'Red confirmation', sl: 100.6 });
      } },
      { title: 'Next candle green', kind: 'weak', caption: 'The pattern formed, but there is no confirmation. A risk-averse trader never shorts; a risk taker gets stopped out as the uptrend carries on.', spec: function () {
        return S(MP.up(43), [C(100.4, 100.5, 96, 100)], [C(100.3, 103, 100, 102.6), C(102.7, 104.6, 102.2, 104.1)], { tags: ['Hanging man'], pos: 'below', sl: 100.5 });
      } }
    ],
    sources: ['v7', 'nison'],
    examples: 'hanging-man'
  });

  /* ---------------- Inverted hammer ---------------- */
  MP.add({
    id: 'inverted-hammer', group: 'single', name: 'Inverted hammer', bias: 'Bullish reversal (needs confirmation)', candles: 1,
    summary: 'A small body near the bottom of the candle with a long upper shadow, appearing after a downtrend. It is the shooting star shape, but at a bottom.',
    why: 'Buyers tried to push price up during a downtrend. They could not hold it, but the attempt shows selling is weakening. Unlike the hammer, the close is near the low, so it needs stronger confirmation.',
    context: ['<b>Prior downtrend is required.</b>', 'Stronger at support.'],
    rules: [
      'Upper shadow at least <b>2 times</b> the real body.',
      'Little or no lower shadow.',
      'Small real body at the lower end of the range. Colour does not matter.'
    ],
    confirm: ['<b>Confirmation is essential</b> (Nison): the next candle should open above the inverted hammer\'s body and close higher (green).', 'Risk-taker entry on the pattern day is not recommended for this one.'],
    entry: ['Buy near the close of the green confirmation candle.'],
    stop: ['Low of the inverted hammer (or the lower of the two candles).'],
    target: ['Next resistance, with risk-reward of at least 1.5.'],
    fails: ['The next candle is red or closes below the inverted hammer\'s body: the downtrend continues.'],
    notes: ['Varsity module 2 does not teach the inverted hammer separately. These rules come from Nison and follow the same logic as Varsity\'s hammer and shooting star.'],
    diagrams: [
      { title: 'Inverted hammer with confirmation', spec: function () {
        return S(MP.down(51), [C(99.5, 104.2, 99.2, 100.2)], MP.join([C(100.8, 104, 100.5, 103.6)], MP.trend(104.2, 107, 3, { noise: 0.7, seed: 9 })),
          { tags: ['Inverted hammer'], pos: 'below', confirm: 'Gap up, green close', sl: 99.2, slText: 'Stop loss (low)' });
      } }
    ],
    variants: [
      { title: 'No confirmation', kind: 'weak', caption: 'The shape formed, but the next candle is red, so there is no trade. The upper shadow was just a failed bounce.', spec: function () {
        return S(MP.down(52), [C(99.5, 104.2, 99.2, 100.2)], [C(99.8, 100, 96.8, 97.2), C(97, 97.4, 94.6, 95)], { tags: ['Inverted hammer'], pos: 'below' });
      } },
      { title: 'Red inverted hammer', kind: 'valid', caption: 'Colour does not matter. The confirmation candle does the work.', spec: function () {
        return S(MP.down(53), [C(100.3, 104.4, 99.4, 99.6)], [C(100.4, 103.4, 100.2, 103)], { tags: ['Inverted hammer'], pos: 'below', confirm: 'Green confirmation', sl: 99.4 });
      } }
    ],
    sources: ['nison', 'v7'],
    examples: 'inverted-hammer'
  });

  /* ---------------- Shooting star ---------------- */
  MP.add({
    id: 'shooting-star', group: 'single', name: 'Shooting star', bias: 'Bearish reversal', candles: 1,
    summary: 'A small body near the bottom of the candle with a long upper shadow, appearing after an uptrend.',
    why: 'Buyers pushed price to a new high, then sellers took control and dragged it back near the open. The rally was rejected.',
    context: ['<b>Prior uptrend is required.</b> Varsity: a shooting star in a downtrend just means more bearishness, not a reversal signal.', 'Stronger near resistance and on above-average volume.'],
    rules: [
      'Upper shadow at least <b>2 times</b> the real body. Longer upper shadow = more bearish.',
      'A small lower shadow is acceptable.',
      'Colour does not matter, but a red body is slightly more reliable.'
    ],
    confirm: ['Risk taker: shorts on the shooting star day after confirming price is near the low and the upper shadow is ≥ 2× the body.', 'Risk averse: shorts the next day only if it is a red candle.'],
    entry: ['Short near the close of the shooting star or of the red confirmation candle.'],
    stop: ['High of the shooting star.'],
    target: ['Next support level, with risk-reward of at least 1.5.'],
    fails: ['A close above the shooting star\'s high.', 'The next candle is green: risk-averse traders skip.'],
    diagrams: [
      { title: 'Shooting star at the top of an uptrend', spec: function () {
        return S(MP.up(61), [C(100.3, 105, 99.6, 99.8)], MP.join([C(99.5, 99.9, 96.5, 96.9)], MP.trend(96.4, 93, 3, { noise: 0.8, seed: 2 })),
          { tags: ['Shooting star'], pos: 'above', confirm: 'Red confirmation', sl: 105, slText: 'Stop loss (high)' });
      } }
    ],
    variants: [
      { title: 'Green shooting star', kind: 'valid', caption: 'Still valid. Red would be slightly stronger.', spec: function () {
        return S(MP.up(62), [C(99.6, 104.6, 99.4, 100.2)], [C(99.9, 100.1, 97, 97.4)], { tags: ['Shooting star'], pos: 'above', confirm: 'Red confirmation', sl: 104.6 });
      } },
      { title: 'At resistance', kind: 'valid', caption: 'Shooting star whose high touches a known resistance level. Two reasons to expect selling at the same price.', spec: function () {
        return S(MP.up(63), [C(100.3, 105, 99.6, 99.8)], [C(99.5, 99.9, 96.5, 96.9)], { tags: ['Shooting star'], pos: 'above', confirm: 'Red confirmation', sl: 105, extra: { zones: [{ lo: 104.2, hi: 105.4, text: 'Resistance', color: '#ea580c' }] } });
      } },
      { title: 'In a downtrend', kind: 'invalid', caption: 'Same shape, wrong place. Varsity reads this as continued bearishness, not a reversal.', spec: function () {
        return S(MP.down(64), [C(100.3, 104.6, 99.6, 99.8)], [], { tags: ['Not a reversal'], pos: 'above' });
      } }
    ],
    sources: ['v7', 'nison'],
    examples: 'shooting-star'
  });
})();
