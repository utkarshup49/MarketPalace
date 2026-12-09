/* Group: Multi-candle patterns */
(function () {
  const C = MP.C, S = MP.scene;

  /* ---------------- Engulfing ---------------- */
  MP.add({
    id: 'engulfing', group: 'multi', name: 'Bullish and bearish engulfing', bias: 'Reversal', candles: 2,
    summary: 'A two-candle reversal. The second candle\'s real body completely covers (engulfs) the first candle\'s real body, in the opposite colour.',
    why: 'Bullish case: on day 1 sellers are in charge and close lower. On day 2 price opens even lower, then buyers take it above day 1\'s open. Anyone who sold on day 1 is now losing, which can fuel the reversal.',
    context: ['<b>Bullish engulfing</b>: prior downtrend. <b>Bearish engulfing</b>: prior uptrend (Varsity: P1 makes a new high).', 'Stronger at support (bullish) or resistance (bearish), with above-average volume on P2.'],
    rules: [
      '<b>Bullish</b>: P1 is red. P2 is green, opens at or below P1\'s close and closes above P1\'s open.',
      '<b>Bearish</b>: P1 is green. P2 is red, opens at or above P1\'s close and closes below P1\'s open.',
      'Only the <b>real bodies</b> need to be engulfed. Shadows do not have to be covered (Varsity).',
      'The bigger P2 is compared with P1, the stronger the signal.'
    ],
    confirm: ['Risk taker: enters on P2 near the close, after checking that price is beyond P1\'s open.', 'Risk averse: enters the next day only if that candle is green (bullish) or red (bearish).'],
    entry: ['Bullish: buy near the close of P2 or the confirmation candle.', 'Bearish: short near the close of P2 or the confirmation candle.'],
    stop: ['Bullish: lowest low of P1 and P2.', 'Bearish: highest high of P1 and P2.'],
    target: ['Next resistance (bullish) or support (bearish), with risk-reward of at least 1.5. Trail the stop as price moves.'],
    fails: ['Price closes back beyond the stop (pattern low/high).', 'The confirmation candle is the wrong colour.', 'In a sideways market, engulfing candles appear all the time and mean little.'],
    notes: ['Varsity prefers an engulfing pattern over the similar piercing / dark cloud cover when both are present, because engulfing shows a stronger shift.', 'In 24-hour markets (crypto) and on intraday charts, P2 usually opens exactly at P1\'s close, so the "opens below/above" condition becomes "opens at". That is acceptable.'],
    diagrams: [
      { title: 'Bullish engulfing', spec: function () {
        return S(MP.down(71, 102, 9), [C(102.2, 102.6, 99.4, 99.8), C(99.5, 103.6, 99, 103.2)], MP.join([C(103.4, 105.5, 103, 105.1)], MP.trend(105.6, 108, 2, { noise: 0.6, seed: 1 })),
          { tags: ['P1', 'P2'], pos: 'below', confirm: 'Confirmation', sl: 99, slText: 'Stop (lowest low)' });
      } },
      { title: 'Bearish engulfing', spec: function () {
        return S(MP.up(72, 98, 9), [C(97.8, 100.6, 97.4, 100.2), C(100.5, 101, 96.4, 96.8)], MP.join([C(96.6, 96.9, 94.2, 94.6)], MP.trend(94.1, 92, 2, { noise: 0.6, seed: 2 })),
          { tags: ['P1', 'P2'], pos: 'above', confirm: 'Confirmation', sl: 101, slText: 'Stop (highest high)' });
      } }
    ],
    variants: [
      { title: 'Shadows not engulfed', kind: 'valid', caption: 'P1 has a long lower shadow below P2\'s low. Only bodies matter, so this still counts.', spec: function () {
        return S(MP.down(73, 102, 9), [C(102.2, 102.6, 98, 99.8), C(99.6, 103.4, 99.2, 103)], [C(103.2, 105, 102.8, 104.6)], { tags: ['P1', 'P2'], pos: 'below', confirm: 'Confirmation', sl: 98 });
      } },
      { title: 'P2 opens at P1\'s close (no gap)', kind: 'valid', caption: 'Typical on crypto and intraday charts. Still a valid engulfing.', spec: function () {
        return S(MP.down(74, 102, 9), [C(102.2, 102.6, 99.4, 99.8), C(99.8, 103.6, 99.3, 103.2)], [C(103.2, 105.2, 102.9, 104.8)], { tags: ['P1', 'P2'], pos: 'below', confirm: 'Confirmation', sl: 99.3 });
      } },
      { title: 'Close falls short of P1\'s open', kind: 'invalid', caption: 'P2 closes below P1\'s open, so the body is not engulfed. Check if it qualifies as a piercing pattern instead.', spec: function () {
        return S(MP.down(75, 102, 9), [C(102.2, 102.6, 99.4, 99.8), C(99.5, 101.9, 99, 101.6)], [], { tags: ['P1', 'P2'], pos: 'below' });
      } },
      { title: 'Engulfing in a sideways range', kind: 'invalid', caption: 'No prior trend. These appear constantly in ranges and are not reversal signals.', spec: function () {
        return S(MP.flat(76), [C(100.8, 101.2, 99.2, 99.6), C(99.4, 101.8, 99.1, 101.4)], [], { tags: ['P1', 'P2'], pos: 'below' });
      } }
    ],
    sources: ['v8', 'nison'],
    examples: 'engulfing'
  });

  /* ---------------- Piercing ---------------- */
  MP.add({
    id: 'piercing', group: 'multi', name: 'Piercing pattern', bias: 'Bullish reversal', candles: 2,
    summary: 'A weaker cousin of the bullish engulfing. The green P2 recovers more than half, but not all, of the red P1\'s body.',
    why: 'Buyers recovered most of the previous day\'s losses after opening lower. Not a complete takeover, but a strong sign.',
    context: ['<b>Prior downtrend</b>.', 'Stronger at support and with above-average volume on P2.'],
    rules: [
      'P1 is a red candle.',
      'P2 is green and opens <b>below P1\'s close</b> (Nison: below P1\'s low is the classic version).',
      'P2 closes <b>above the midpoint of P1\'s body</b> but <b>below P1\'s open</b>: it covers 50% to under 100% of P1\'s body.',
      'Example (Varsity): if P1\'s body is 12 points, P2\'s recovery into it must be at least 6 points and less than 12.'
    ],
    confirm: ['Same as bullish engulfing: risk taker on P2 near the close, risk averse on the next green candle.'],
    entry: ['Buy near the close of P2 or of the green confirmation candle.'],
    stop: ['Lowest low of P1 and P2.'],
    target: ['Next resistance, with risk-reward of at least 1.5.'],
    fails: ['P2 covers less than 50% of P1\'s body: not a piercing pattern (Nison calls weaker versions "on-neck" or "in-neck", which are bearish continuation).', 'Close below the pattern low.'],
    notes: ['If P2 closes above P1\'s open, it is a bullish engulfing, which Varsity considers the stronger signal.'],
    diagrams: [
      { title: 'Piercing pattern', spec: function () {
        return S(MP.down(81, 102, 9), [C(102.2, 102.6, 99.4, 99.8), C(99.3, 101.9, 98.9, 101.6)], MP.join([C(101.8, 104.4, 101.5, 104)], MP.trend(104.4, 106.5, 2, { noise: 0.6, seed: 3 })),
          { tags: ['P1', 'P2'], pos: 'below', confirm: 'Confirmation', sl: 98.9, slText: 'Stop (lowest low)', extra: { hlines: [{ price: 101, text: 'P1 midpoint', from: 9, to: 11, color: '#2563eb' }] } });
      } }
    ],
    variants: [
      { title: 'Just over half', kind: 'valid', caption: 'P2 closes only slightly above P1\'s midpoint. Valid, but weaker.', spec: function () {
        return S(MP.down(82, 102, 9), [C(102.2, 102.6, 99.4, 99.8), C(99.3, 101.3, 98.9, 101.15)], [C(101.3, 103.2, 101, 102.8)], { tags: ['P1', 'P2'], pos: 'below', confirm: 'Confirmation', sl: 98.9, extra: { hlines: [{ price: 101, text: 'Midpoint', from: 9, to: 11, color: '#2563eb' }] } });
      } },
      { title: 'Below the midpoint', kind: 'invalid', caption: 'P2 covers only about 30% of P1. Not a piercing pattern.', spec: function () {
        return S(MP.down(83, 102, 9), [C(102.2, 102.6, 99.4, 99.8), C(99.3, 100.7, 98.9, 100.5)], [C(100.3, 100.5, 98, 98.4)], { tags: ['P1', 'P2'], pos: 'below', extra: { hlines: [{ price: 101, text: 'Midpoint', from: 9, to: 11, color: '#2563eb' }] } });
      } }
    ],
    sources: ['v8', 'nison'],
    examples: 'piercing'
  });

  /* ---------------- Dark cloud cover ---------------- */
  MP.add({
    id: 'dark-cloud', group: 'multi', name: 'Dark cloud cover', bias: 'Bearish reversal', candles: 2,
    summary: 'The mirror of the piercing pattern. After an uptrend, a red P2 opens above the green P1\'s close and closes below the middle of P1\'s body.',
    why: 'Price opened at a new high, but sellers pushed it down through more than half of the previous day\'s gain.',
    context: ['<b>Prior uptrend</b>.', 'Stronger at resistance and with above-average volume on P2.'],
    rules: [
      'P1 is a green candle.',
      'P2 is red and opens <b>above P1\'s close</b> (Nison: above P1\'s high is the classic version).',
      'P2 closes <b>below the midpoint of P1\'s body</b> but <b>above P1\'s open</b>: 50% to under 100% coverage.'
    ],
    confirm: ['Same as bearish engulfing: risk taker on P2 near the close, risk averse on the next red candle.'],
    entry: ['Short near the close of P2 or of the red confirmation candle.'],
    stop: ['Highest high of P1 and P2.'],
    target: ['Next support, with risk-reward of at least 1.5.'],
    fails: ['P2 closes above P1\'s midpoint: not a dark cloud cover.', 'Close above the pattern high.'],
    notes: ['If P2 closes below P1\'s open, it is a bearish engulfing (stronger, per Varsity).'],
    diagrams: [
      { title: 'Dark cloud cover', spec: function () {
        return S(MP.up(91, 98, 9), [C(97.8, 100.6, 97.4, 100.2), C(100.7, 101.1, 98.4, 98.6)], MP.join([C(98.4, 98.7, 95.8, 96.2)], MP.trend(95.8, 93.5, 2, { noise: 0.6, seed: 4 })),
          { tags: ['P1', 'P2'], pos: 'above', confirm: 'Confirmation', sl: 101.1, slText: 'Stop (highest high)', extra: { hlines: [{ price: 99, text: 'P1 midpoint', from: 9, to: 11, color: '#2563eb' }] } });
      } }
    ],
    variants: [
      { title: 'Opens above P1\'s high', kind: 'valid', caption: 'Nison\'s classic version: a true gap above P1\'s high before the sell-off. Stronger.', spec: function () {
        return S(MP.up(92, 98, 9), [C(97.8, 100.4, 97.4, 100.2), C(101, 101.4, 98.6, 98.8)], [C(98.6, 98.8, 96.2, 96.5)], { tags: ['P1', 'P2'], pos: 'above', confirm: 'Confirmation', sl: 101.4 });
      } },
      { title: 'Above the midpoint', kind: 'invalid', caption: 'P2 only gives back about 25% of P1. Not a dark cloud cover.', spec: function () {
        return S(MP.up(93, 98, 9), [C(97.8, 100.6, 97.4, 100.2), C(100.7, 101.1, 99.4, 99.6)], [], { tags: ['P1', 'P2'], pos: 'above', extra: { hlines: [{ price: 99, text: 'Midpoint', from: 9, to: 11, color: '#2563eb' }] } });
      } }
    ],
    sources: ['v8', 'nison'],
    examples: 'dark-cloud'
  });

  /* ---------------- Harami ---------------- */
  MP.add({
    id: 'harami', group: 'multi', name: 'Bullish and bearish harami', bias: 'Reversal', candles: 2,
    summary: 'The opposite of engulfing: a long P1 followed by a small P2 whose real body sits completely inside P1\'s body. "Harami" means pregnant in Japanese.',
    why: 'After a strong move on P1, P2 opens against that direction and stays quiet. The momentum has stalled.',
    context: ['<b>Bullish harami</b>: prior downtrend, P1 is a long red candle making a new low.', '<b>Bearish harami</b>: prior uptrend, P1 is a long green candle making a new high.'],
    rules: [
      '<b>Bullish</b>: P1 long red. P2 small green that opens above P1\'s close and closes below P1\'s open.',
      '<b>Bearish</b>: P1 long green. P2 small red that opens below P1\'s close and closes above P1\'s open.',
      'Only the bodies matter: P2\'s body inside P1\'s body. Shadows can be ignored (Varsity).',
      'If P2 is a doji, it is called a <b>harami cross</b> (Nison).'
    ],
    confirm: ['Risk taker: enters near the close of P2.', 'Risk averse: enters the next day only if it is green (bullish) or red (bearish). Because harami is a weaker signal than engulfing, waiting is sensible.'],
    entry: ['Bullish: buy. Bearish: short. Near the close of P2 or of the confirmation candle.'],
    stop: ['Bullish: lowest low of P1 and P2.', 'Bearish: highest high of P1 and P2.'],
    target: ['Next resistance or support, with risk-reward of at least 1.5.'],
    fails: ['P1 is not long compared with recent candles: then P2 being "inside" means little.', 'The confirmation candle continues the old trend.'],
    notes: ['Varsity describes P2 in the opposite colour to P1. Nison and many other sources accept a P2 of either colour; the opposite colour is the stronger version.'],
    diagrams: [
      { title: 'Bullish harami', spec: function () {
        return S(MP.down(101, 104, 9), [C(104.2, 104.6, 99.6, 100), C(100.6, 102.3, 100.2, 101.8)], MP.join([C(102, 104.5, 101.7, 104.1)], MP.trend(104.5, 107, 2, { noise: 0.6, seed: 5 })),
          { tags: ['P1', 'P2'], pos: 'below', confirm: 'Confirmation', sl: 99.6, slText: 'Stop (lowest low)' });
      } },
      { title: 'Bearish harami', spec: function () {
        return S(MP.up(102, 96, 9), [C(95.8, 100.4, 95.4, 100), C(99.4, 99.8, 97.6, 98)], MP.join([C(97.8, 98.1, 95.2, 95.6)], MP.trend(95.2, 93, 2, { noise: 0.6, seed: 6 })),
          { tags: ['P1', 'P2'], pos: 'above', confirm: 'Confirmation', sl: 100.4, slText: 'Stop (highest high)' });
      } }
    ],
    variants: [
      { title: 'Harami cross (doji P2)', kind: 'valid', caption: 'P2 is a doji inside P1\'s body. Nison considers this stronger than a regular harami.', spec: function () {
        return S(MP.down(103, 104, 9), [C(104.2, 104.6, 99.6, 100), C(101.6, 102.6, 100.5, 101.62)], [C(101.8, 104, 101.5, 103.7)], { tags: ['P1', 'P2 doji'], pos: 'below', confirm: 'Confirmation', sl: 99.6 });
      } },
      { title: 'P2 shadow pokes outside', kind: 'valid', caption: 'P2\'s upper shadow goes above P1\'s open, but its body is inside. Shadows are ignored, so it counts.', spec: function () {
        return S(MP.down(104, 104, 9), [C(104.2, 104.6, 99.6, 100), C(100.6, 105.2, 100.2, 101.9)], [C(102, 104.2, 101.6, 103.9)], { tags: ['P1', 'P2'], pos: 'below', confirm: 'Confirmation', sl: 99.6 });
      } },
      { title: 'P2 body sticks out', kind: 'invalid', caption: 'P2 closes above P1\'s open. That is an engulfing-type move, not a harami.', spec: function () {
        return S(MP.down(105, 104, 9), [C(104.2, 104.6, 99.6, 100), C(100.6, 105.4, 100.2, 105)], [], { tags: ['P1', 'P2'], pos: 'below' });
      } }
    ],
    sources: ['v9', 'nison'],
    examples: 'harami'
  });

  /* ---------------- Morning star ---------------- */
  MP.add({
    id: 'morning-star', group: 'multi', name: 'Morning star', bias: 'Bullish reversal', candles: 3,
    summary: 'A three-candle bottom: a long red candle, a small "star" that gaps down, then a strong green candle that gaps up and closes well into (Varsity: above) the first candle.',
    why: 'P1: sellers in full control. P2: price gaps lower but goes nowhere; selling has stalled. P3: buyers gap it up and take back the losses.',
    context: ['<b>Prior downtrend</b>, with P1 making a new low.'],
    rules: [
      '<b>P1</b>: a long red candle.',
      '<b>P2</b>: gaps down (opens below P1\'s close) and forms a small body, a doji or spinning top. Colour does not matter.',
      '<b>P3</b>: gaps up (opens above P2) and closes green. Varsity: P3 closes <b>above P1\'s open</b>.',
      'If P2 is a doji, it is a <b>morning doji star</b>.'
    ],
    confirm: ['Risk taker: buys near the close of P3, once price is above P1\'s open.', 'Risk averse: buys the next day only if it is green. Varsity notes that for 3-candle patterns, entering on P3 is more reasonable because the pattern itself already contains confirmation.'],
    entry: ['Buy near the close of P3 or of the next green candle.'],
    stop: ['Lowest low of the three candles (usually P2\'s low).'],
    target: ['Next resistance, with risk-reward of at least 1.5. Note that the stop is often far away for this pattern, so check the risk-reward carefully.'],
    fails: ['P3 is weak and closes in the lower half of P1\'s body.', 'Price closes below P2\'s low.'],
    notes: [
      '<b>Sources differ on P3</b>: Varsity asks for P3 to close above P1\'s open. Nison only requires P3 to close well into P1\'s body (above its midpoint). This site shows Varsity\'s strict rule as the textbook, and Nison\'s version as a variant.',
      'Gaps are common in Indian stocks (daily charts), rare in crypto and intraday charts. Without gaps, the shape is weaker but traders often still use it.'
    ],
    diagrams: [
      { title: 'Morning star (Varsity strict version)', spec: function () {
        return S(MP.down(111, 106, 9), [C(106.2, 106.6, 101.6, 102), C(100.8, 101.4, 99.8, 101), C(101.8, 106.8, 101.6, 106.5)], MP.trend(106.9, 109.5, 3, { noise: 0.6, seed: 7 }),
          { tags: ['P1', 'P2 star', 'P3'], pos: 'below', sl: 99.8, slText: 'Stop (lowest low)', extra: { hlines: [{ price: 106.2, text: 'P1 open', from: 9, to: 11, color: '#2563eb' }] } });
      } }
    ],
    variants: [
      { title: 'Nison version: P3 above midpoint', kind: 'valid', caption: 'P3 closes past the middle of P1 but not above its open. Valid for Nison, not for Varsity\'s strict rule.', spec: function () {
        return S(MP.down(112, 106, 9), [C(106.2, 106.6, 101.6, 102), C(100.8, 101.4, 99.8, 101), C(101.8, 105.3, 101.6, 105)], [], { tags: ['P1', 'P2', 'P3'], pos: 'below', sl: 99.8, extra: { hlines: [{ price: 104.1, text: 'P1 midpoint', from: 9, to: 11, color: '#2563eb' }] } });
      } },
      { title: 'Morning doji star', kind: 'valid', caption: 'P2 is a doji. Nison treats this as a stronger version.', spec: function () {
        return S(MP.down(113, 106, 9), [C(106.2, 106.6, 101.6, 102), C(100.9, 101.6, 100, 100.92), C(101.8, 106.8, 101.6, 106.5)], [], { tags: ['P1', 'Doji', 'P3'], pos: 'below', sl: 100 });
      } },
      { title: 'No gaps (crypto / intraday)', kind: 'weak', caption: 'Each candle opens at the previous close. Same story, weaker signal; many traders still use it.', spec: function () {
        return S(MP.down(114, 106, 9), [C(106, 106.4, 101.6, 102), C(102, 102.6, 100.4, 101.7), C(101.7, 106.6, 101.4, 106.3)], [], { tags: ['P1', 'P2', 'P3'], pos: 'below', sl: 100.4 });
      } },
      { title: 'Abandoned baby (very rare)', kind: 'valid', caption: 'The doji gaps clear of BOTH neighbours\' shadows, leaving it alone like an island. Nison calls it rare and important. Our rules found none on 6 years of Nifty 50 daily and hourly charts, so do not wait for one.', spec: function () {
        return S(MP.down(116, 106, 9), [C(106.2, 106.6, 101.6, 102), C(100.5, 100.9, 100.1, 100.52), C(101.4, 106.8, 101.2, 106.5)], [], { tags: ['P1', 'Doji', 'P3'], pos: 'below', sl: 100.1 });
      } },
      { title: 'Weak P3', kind: 'invalid', caption: 'P3 recovers only a small part of P1. Not a morning star.', spec: function () {
        return S(MP.down(115, 106, 9), [C(106.2, 106.6, 101.6, 102), C(100.8, 101.4, 99.8, 101), C(101.5, 103.2, 101.3, 102.9)], [], { tags: ['P1', 'P2', 'P3'], pos: 'below' });
      } }
    ],
    sources: ['v10', 'nison'],
    examples: 'morning-star'
  });

  /* ---------------- Evening star ---------------- */
  MP.add({
    id: 'evening-star', group: 'multi', name: 'Evening star', bias: 'Bearish reversal', candles: 3,
    summary: 'The mirror of the morning star at a top: a long green candle, a small star that gaps up, then a red candle that gaps down and closes below (Varsity) the first candle\'s open.',
    why: 'P1: buyers in control. P2: price gaps up but stalls. P3: sellers gap it down and erase P1\'s gains.',
    context: ['<b>Prior uptrend</b>, with P1 making a new high.'],
    rules: [
      '<b>P1</b>: a long green candle.',
      '<b>P2</b>: gaps up and forms a small body (doji or spinning top). Colour does not matter.',
      '<b>P3</b>: gaps down and closes red. Varsity: P3 closes <b>below P1\'s open</b>. Nison: well into P1\'s body (below its midpoint).',
      'If P2 is a doji, it is an <b>evening doji star</b>.'
    ],
    confirm: ['Risk taker: shorts near the close of P3, once price is below P1\'s open.', 'Risk averse: shorts the next day only if it is red.'],
    entry: ['Short near the close of P3 or of the next red candle.'],
    stop: ['Highest high of the three candles.'],
    target: ['Next support, with risk-reward of at least 1.5.'],
    fails: ['P3 closes in the upper half of P1\'s body.', 'Price closes above P2\'s high.'],
    notes: ['Same source difference as the morning star: Varsity strict (below P1\'s open) vs Nison (below P1\'s midpoint).'],
    diagrams: [
      { title: 'Evening star (Varsity strict version)', spec: function () {
        return S(MP.up(121, 94, 9), [C(93.8, 98.4, 93.4, 98), C(99, 100, 98.6, 99.2), C(98.2, 98.4, 93.2, 93.5)], MP.trend(93.1, 90.5, 3, { noise: 0.6, seed: 8 }),
          { tags: ['P1', 'P2 star', 'P3'], pos: 'above', sl: 100, slText: 'Stop (highest high)', extra: { hlines: [{ price: 93.8, text: 'P1 open', from: 9, to: 11, color: '#2563eb' }] } });
      } }
    ],
    variants: [
      { title: 'Evening doji star', kind: 'valid', caption: 'P2 is a doji.', spec: function () {
        return S(MP.up(122, 94, 9), [C(93.8, 98.4, 93.4, 98), C(99.1, 99.9, 98.5, 99.12), C(98.2, 98.4, 93.2, 93.5)], [], { tags: ['P1', 'Doji', 'P3'], pos: 'above', sl: 99.9 });
      } },
      { title: 'Nison version: P3 below midpoint', kind: 'valid', caption: 'P3 closes past P1\'s midpoint but above its open. Valid for Nison, not for Varsity\'s strict rule.', spec: function () {
        return S(MP.up(123, 94, 9), [C(93.8, 98.4, 93.4, 98), C(99, 100, 98.6, 99.2), C(98.2, 98.4, 94.6, 95)], [], { tags: ['P1', 'P2', 'P3'], pos: 'above', sl: 100, extra: { hlines: [{ price: 95.9, text: 'P1 midpoint', from: 9, to: 11, color: '#2563eb' }] } });
      } }
    ],
    sources: ['v10', 'nison'],
    examples: 'evening-star'
  });

  /* ---------------- Mother candle / inside bar ---------------- */
  MP.add({
    id: 'inside-bar', group: 'multi', name: 'Mother candle (inside bar)', bias: 'Breakout (either way)', candles: '2+',
    summary: 'A big "mother" candle followed by one or more smaller candles whose entire range (high and low) stays inside the mother\'s range. You trade the breakout of the mother\'s high or low.',
    why: 'After a big move, the market pauses and volatility shrinks. The breakout from that tight range often starts the next move.',
    context: [
      'Works best <b>in the direction of the existing trend</b> (as a continuation), or at a key support/resistance level.',
      'Unlike harami, the whole candle (including shadows) of each baby must be inside the mother\'s high-low range.'
    ],
    rules: [
      '<b>Mother candle</b>: a large candle, clearly bigger than recent candles.',
      '<b>Inside candles</b>: each one\'s high ≤ mother\'s high and low ≥ mother\'s low. There can be one or several.',
      'The more inside candles and the tighter they are, the stronger the coiling.'
    ],
    confirm: ['A candle <b>closes</b> above the mother\'s high (bullish) or below the mother\'s low (bearish). Many traders use a close, not just an intraday poke, to avoid false breakouts.'],
    entry: ['Buy on a close above the mother\'s high, or short on a close below the mother\'s low.'],
    stop: ['Common choices: the other end of the mother candle, or the mother\'s midpoint for a tighter stop. Choose one and be consistent.'],
    target: ['Common choice: the mother candle\'s range projected from the breakout, or the next support/resistance. Keep risk-reward at least 1.5.'],
    fails: ['Price breaks out one side, then closes back inside the mother: a false breakout. Many traders then reverse or exit.', 'Inside bars in a choppy, directionless market break out in both directions.'],
    notes: ['The "mother candle" name is popular with Indian traders, and the setup is the classic "inside bar" in Western price-action trading. <b>It is not in Varsity module 2</b>, and the stop and target rules vary between traders. The closest Varsity pattern is the harami, which only looks at bodies.'],
    diagrams: [
      { title: 'Mother candle with two inside candles, bullish breakout', spec: function () {
        return S(MP.up(131, 100, 8), [C(100, 106, 99.4, 105.4), C(105, 105.6, 102.4, 103), C(103.2, 104.8, 102.6, 104.4)], MP.join([C(104.6, 108.2, 104.2, 107.8)], MP.trend(108.2, 111, 2, { noise: 0.6, seed: 9 })),
          { tags: ['Mother', 'Inside', 'Inside'], pos: 'below', confirm: 'Close above mother high', sl: 99.4, slText: 'Stop (mother low)', extra: { hlines: [{ price: 106, text: 'Mother high', from: 8, color: '#2563eb' }] } });
      } }
    ],
    variants: [
      { title: 'Bearish breakout', kind: 'valid', caption: 'Inside candles break below the mother\'s low. The setup works both ways.', spec: function () {
        return S(MP.down(132, 100, 8), [C(100, 100.6, 94, 94.6), C(95, 97.4, 94.6, 96.8), C(96.6, 97.2, 95.2, 95.6)], [C(95.4, 95.8, 92.4, 92.8)], { tags: ['Mother', 'Inside', 'Inside'], pos: 'above', confirm: 'Close below mother low', sl: 100.6, extra: { hlines: [{ price: 94, text: 'Mother low', from: 8, color: '#2563eb' }] } });
      } },
      { title: 'False breakout', kind: 'invalid', caption: 'Pokes above the mother\'s high but closes back inside. No close above = no trade.', spec: function () {
        return S(MP.up(133, 100, 8), [C(100, 106, 99.4, 105.4), C(105, 105.6, 102.4, 103)], [C(103.2, 107, 102.8, 104.2), C(104, 104.4, 100.5, 101)], { tags: ['Mother', 'Inside'], pos: 'below', extra: { hlines: [{ price: 106, text: 'Mother high', from: 8, color: '#2563eb' }], labels: [{ i: 10, text: 'Wick only', pos: 'above', color: '#e11d48' }] } });
      } },
      { title: 'Not inside (higher high)', kind: 'invalid', caption: 'The second candle\'s high is above the mother\'s high, so it is not an inside candle.', spec: function () {
        return S(MP.up(134, 100, 8), [C(100, 106, 99.4, 105.4), C(105, 106.8, 103.4, 104)], [], { tags: ['Mother', 'Not inside'], pos: 'below', extra: { hlines: [{ price: 106, text: 'Mother high', from: 8, color: '#2563eb' }] } });
      } }
    ],
    sources: ['v9'],
    examples: 'inside-bar'
  });
})();
