/* Group: Chart patterns and support/resistance */
(function () {
  const P = function (pts, seed, vol) { return MP.path(pts, { noise: 0.7, wick: 0.7, seed: seed, vol: vol }); };
  const RED = '#e11d48', BLUE = '#2563eb', GREEN = '#16a34a', ORANGE = '#ea580c';
  const volBy = function (ranges, base) {
    return function (i) { for (const r of ranges) if (i >= r[0] && i <= r[1]) return r[2]; return base || 100; };
  };
  const lineAt = function (l, i) { return l.a[1] + (l.b[1] - l.a[1]) * (i - l.a[0]) / (l.b[0] - l.a[0]); };
  const hiOf = function (cs, a, b) { return cs[MP.argmax(cs, a, b)].h; };
  const loOf = function (cs, a, b) { return cs[MP.argmin(cs, a, b)].l; };

  /* ---------------- Support & resistance ---------------- */
  MP.add({
    id: 'support-resistance', group: 'chart', name: 'Support and resistance', bias: 'Context for every trade',
    summary: 'Support is a price zone where buying has repeatedly stopped a fall. Resistance is a zone where selling has repeatedly stopped a rise. Every pattern on this site is stronger at one of these levels.',
    why: 'Traders remember prices. People who missed buying at a level are waiting to buy there again; people stuck in losses at a level are waiting to sell there at breakeven.',
    context: ['Varsity\'s lookback: <b>3 to 6 months</b> of daily data for short-term levels, <b>12 to 18 months</b> for long-term levels.'],
    rules: [
      'Look for <b>price action zones</b>: where price paused after a rally, paused after a fall, or reversed sharply.',
      'Join at least <b>3 such touches</b> at roughly the same price with a horizontal line, and make sure they are <b>well spaced in time</b>.',
      'Treat it as a <b>zone</b>, not an exact price.',
      'Price above the level: it is support. Price below: it is resistance.',
      '<b>Role reversal</b>: broken resistance often becomes support, and broken support becomes resistance.'
    ],
    confirm: ['A breakout above resistance (or below support) is more trustworthy on <b>high volume</b> with follow-through. A low-volume poke that fades back into the range is a false breakout (Varsity ch.18).'],
    entry: [
      'In a range: buy near support, sell near resistance.',
      'On a breakout: buy above resistance or short below support, on high volume.'
    ],
    stop: ['For a long trade, the stop (the pattern\'s low) should be near support. Varsity: skip the trade if the nearest S/R level is more than about 4% from your stop.', 'On a range breakout: stop just back inside the range.'],
    target: ['Long: the next resistance above. Short: the next support below.', 'Range breakout: at least the height of the range added to the breakout price.'],
    fails: ['Levels are probabilities, not walls. Price can and does slice through them, especially on news.'],
    diagrams: [
      { title: 'A range with three touches on each side, then a breakout and retest', spec: function () {
        const cs = P([[0, 104], [3, 109.6], [6, 100.6], [9, 109.4], [12, 100.4], [15, 109.6], [18, 100.8], [21, 109.5], [23, 114], [25, 111], [29, 119]], 31,
          volBy([[22, 23, 240]], 100));
        return { candles: cs, panes: [{ kind: 'volume' }],
          zones: [{ lo: 109, hi: 110.6, text: 'Resistance', color: ORANGE, to: 22 }, { lo: 109, hi: 110.6, text: 'Now support', color: GREEN, from: 23 }, { lo: 99.6, hi: 101, text: 'Support', color: GREEN }],
          labels: [{ i: 23, text: 'Breakout, high volume', pos: 'above', color: BLUE }, { i: 25, text: 'Retest', pos: 'below', color: GREEN }] };
      } }
    ],
    variants: [
      { title: 'False breakout', kind: 'invalid', caption: 'Closes above resistance on low volume, then falls back into the range.', spec: function () {
        const cs = P([[0, 104], [3, 109.6], [6, 100.6], [9, 109.4], [12, 100.4], [15, 109.6], [17, 111.2], [19, 108], [23, 101]], 32, volBy([[16, 17, 70]], 100));
        return { candles: cs, panes: [{ kind: 'volume' }], zones: [{ lo: 109, hi: 110.6, text: 'Resistance', color: ORANGE }], labels: [{ i: 17, text: 'Low volume', pos: 'above', color: RED }] };
      } },
      { title: 'Support becomes resistance', kind: 'valid', caption: 'After support breaks, the old floor becomes the new ceiling.', spec: function () {
        const cs = P([[0, 108], [3, 100.6], [6, 106], [9, 100.4], [12, 105], [14, 96], [17, 100.2], [21, 92]], 33);
        return { candles: cs, zones: [{ lo: 99.6, hi: 101, text: 'Support', color: GREEN, to: 13 }, { lo: 99.6, hi: 101, text: 'Now resistance', color: ORANGE, from: 14 }], labels: [{ i: 17, text: 'Retest', pos: 'above', color: RED }] };
      } }
    ],
    sources: ['v11', 'v18', 'murphy'],
    examples: 'support-resistance'
  });

  /* ---------------- Flag and pole ---------------- */
  MP.add({
    id: 'flag-pole', group: 'chart', name: 'Flag and pole', bias: 'Continuation', candles: 'Usually 10 to 25',
    summary: 'A sharp, near-vertical move (the pole) followed by a short, orderly pullback inside two parallel lines (the flag). The trend usually resumes in the pole\'s direction.',
    why: 'After a big move, early buyers book profits and price drifts back. Volume dries up because the big buyers are holding, not selling. When the drift ends, the next leg starts.',
    context: [
      'A <b>strong prior move</b>: Varsity suggests a pole of roughly <b>8 to 10%</b> or more in a few sessions.',
      'Bull flag after a sharp rise; bear flag after a sharp fall.'
    ],
    rules: [
      '<b>Pole</b>: a steep move on high volume.',
      '<b>Flag</b>: a short pullback, about <b>5 to 15 sessions</b> (Varsity), inside two roughly parallel lines sloping against the pole.',
      '<b>Volume falls</b> during the flag.',
      'A flag usually gives back only a small part of the pole. A pullback that erases more than about half the pole is suspect (Murphy, Bulkowski).'
    ],
    confirm: ['A close outside the flag in the pole\'s direction, ideally with a volume jump.'],
    entry: ['Buy on the breakout above the flag\'s upper line (bull flag). Short on the break below the lower line (bear flag).'],
    stop: ['Below the flag\'s low (bull flag) or above the flag\'s high (bear flag). Varsity: use the checklist\'s rule that the stop should be near a support level.'],
    target: ['Measured move (Murphy, Bulkowski): add the pole\'s height to the breakout price. Varsity does not give a flag target; it uses the next resistance and a risk-reward of at least 1.5.'],
    fails: ['Price breaks the flag against the pole\'s direction.', 'Breakout on falling volume that quickly re-enters the flag.', 'The flag lasts too long (weeks on a daily chart) and turns into a range.'],
    diagrams: [
      { title: 'Bull flag with volume', spec: function () {
        const cs = P([[0, 100], [3, 99.5], [5, 100.5], [10, 118], [12, 113.8], [14, 116.6], [16, 112.6], [18, 115.2], [20, 111.6], [22, 118.6], [26, 128]], 41,
          volBy([[6, 10, 260], [11, 21, 70], [22, 23, 230]], 100));
        const up = MP.thru(cs, MP.argmax(cs, 10, 11), MP.argmax(cs, 17, 19), 'h', { color: BLUE, extend: 3 });
        const dn = MP.thru(cs, MP.argmin(cs, 11, 13), MP.argmin(cs, 19, 21), 'l', { color: BLUE, extend: 2 });
        const poleH = hiOf(cs, 9, 11) - loOf(cs, 4, 5);
        const bo = lineAt(up, 22);
        return { candles: cs, height: 280, panes: [{ kind: 'volume' }], lines: [up, dn, { a: [5, cs[5].l], b: [10, cs[10].h], color: ORANGE }],
          hlines: [{ price: bo + poleH, text: 'Target', color: GREEN, from: 20 }, { price: loOf(cs, 11, 21), text: 'Stop', color: RED, from: 18 }],
          labels: [{ i: 7, text: 'Pole', pos: 'above', color: ORANGE }, { i: 15, text: 'Flag', pos: 'above', color: BLUE }, { i: 22, text: 'Breakout', pos: 'above', color: BLUE }] };
      } }
    ],
    variants: [
      { title: 'Bear flag', kind: 'valid', caption: 'Sharp fall, then a small upward-sloping drift on low volume, then the fall resumes.', spec: function () {
        const cs = P([[0, 120], [3, 120.5], [5, 119.5], [10, 102], [12, 104.6], [14, 102.6], [16, 105.4], [18, 103.6], [20, 106.2], [22, 101], [26, 92]], 42,
          volBy([[6, 10, 260], [11, 21, 70], [22, 23, 230]], 100));
        return { candles: cs, panes: [{ kind: 'volume' }], lines: [MP.thru(cs, MP.argmax(cs, 11, 13), MP.argmax(cs, 19, 21), 'h', { color: BLUE, extend: 2 }), MP.thru(cs, MP.argmin(cs, 9, 11), MP.argmin(cs, 17, 19), 'l', { color: BLUE, extend: 3 })] };
      } },
      { title: 'Pennant (converging flag)', kind: 'valid', caption: 'The pause forms a tiny symmetrical triangle instead of a parallel channel. Same rules.', spec: function () {
        const cs = P([[0, 100], [3, 100.5], [8, 118], [10, 114.5], [12, 117.2], [14, 115.2], [16, 116.6], [17, 115.8], [19, 121], [23, 128]], 43,
          volBy([[4, 8, 260], [9, 17, 70], [18, 19, 230]], 100));
        return { candles: cs, panes: [{ kind: 'volume' }], lines: [MP.thru(cs, MP.argmax(cs, 8, 9), MP.argmax(cs, 15, 16), 'h', { color: BLUE, extend: 1 }), MP.thru(cs, MP.argmin(cs, 9, 11), MP.argmin(cs, 13, 15), 'l', { color: BLUE, extend: 3 })] };
      } },
      { title: 'Pullback too deep', kind: 'invalid', caption: 'The "flag" gives back about 70% of the pole. That is a reversal risk, not a flag.', spec: function () {
        const cs = P([[0, 100], [3, 99.5], [8, 118], [11, 112], [13, 114], [16, 107], [18, 109], [20, 105.5]], 44);
        return { candles: cs, lines: [{ a: [3, cs[3].l], b: [8, cs[8].h], color: ORANGE, text: 'Pole' }] };
      } }
    ],
    sources: ['v18', 'murphy', 'bulk'],
    examples: 'flag-pole'
  });

  /* ---------------- Head and shoulders ---------------- */
  const hs = function (cs, inverse) {
    const ext = inverse ? MP.argmin : MP.argmax;
    const ls = ext(cs, 5, 8), hd = ext(cs, 13, 15), rs = ext(cs, 19, 21);
    const t1 = (inverse ? MP.argmax : MP.argmin)(cs, 9, 11), t2 = (inverse ? MP.argmax : MP.argmin)(cs, 16, 18);
    const k = inverse ? 'h' : 'l';
    const neck = MP.thru(cs, t1, t2, k, { color: BLUE, extend: 12, text: 'Neckline' });
    const headPx = inverse ? cs[hd].l : cs[hd].h;
    const depth = Math.abs(headPx - lineAt(neck, hd));
    const brk = lineAt(neck, 25);
    const pos = inverse ? 'below' : 'above';
    return {
      candles: cs, height: 280, panes: [{ kind: 'volume' }], lines: [neck],
      labels: [{ i: ls, text: 'Left shoulder', pos: pos }, { i: hd, text: 'Head', pos: pos }, { i: rs, text: 'Right shoulder', pos: pos },
        { i: 25, text: 'Break', pos: inverse ? 'above' : 'below', color: BLUE }, { i: 27, text: 'Retest', pos: inverse ? 'below' : 'above', color: '#64748b' }],
      hlines: [{ price: inverse ? brk + depth : brk - depth, text: 'Target', color: GREEN, from: 22 },
        { price: inverse ? cs[rs].l : cs[rs].h, text: 'Stop', color: RED, from: 19 }]
    };
  };

  MP.add({
    id: 'head-shoulders', group: 'chart', name: 'Head and shoulders', bias: 'Bearish reversal', candles: 'Weeks to months on daily',
    summary: 'Three peaks after an uptrend: a left shoulder, a higher head, and a lower right shoulder. A break below the line joining the two troughs (the neckline) completes the top.',
    why: 'The head is the last higher high. The right shoulder fails to reach it: buyers are weakening. Breaking the neckline means the uptrend\'s higher-low structure is broken.',
    context: ['A clear <b>prior uptrend</b>. Without one, there is nothing to reverse.'],
    rules: [
      '<b>Left shoulder</b>: a peak in the uptrend, followed by a dip.',
      '<b>Head</b>: a higher peak, followed by a dip to roughly the same level as the first dip.',
      '<b>Right shoulder</b>: a lower peak than the head, roughly similar in height to the left shoulder.',
      '<b>Neckline</b>: the line joining the two dips. It can be flat or slightly sloped.',
      '<b>Volume</b> (Murphy): typically heaviest on the left shoulder or head, lighter on the right shoulder, and rising on the neckline break.'
    ],
    confirm: ['The pattern is <b>not complete until price closes below the neckline</b>. Before that it is only a possible H&S.'],
    entry: ['Short on a close below the neckline, or on a pullback (retest) to the neckline from below, which often happens.'],
    stop: ['Above the right shoulder\'s high. A tighter alternative some traders use: back above the neckline.'],
    target: ['Measure the head\'s height above the neckline and project it down from the breakout point (Murphy, Bulkowski). Treat this as a minimum guide, not a promise, and check the next support.'],
    fails: ['Price closes back above the neckline after the break, especially above the right shoulder: failed pattern.', 'Calling a H&S before the neckline breaks: many "right shoulders" turn into new highs.'],
    diagrams: [
      { title: 'Head and shoulders top with neckline break and retest', spec: function () {
        const cs = P([[0, 78], [5, 90], [7, 92], [10, 86], [14, 100], [17, 86.4], [20, 93], [23, 86.6], [25, 82], [27, 85.4], [31, 74]], 51,
          volBy([[4, 7, 170], [12, 14, 130], [19, 21, 80], [24, 26, 220]], 100));
        return hs(cs, false);
      } }
    ],
    variants: [
      { title: 'Sloping neckline', kind: 'valid', caption: 'The second trough is lower than the first. The neckline slopes down; the rules are the same.', spec: function () {
        const cs = P([[0, 78], [5, 90], [7, 92], [10, 87.5], [14, 100], [17, 85], [20, 91], [23, 84.4], [25, 80.5], [27, 83], [31, 73]], 52);
        return hs(cs, false);
      } },
      { title: 'Right shoulder breaks out (failed)', kind: 'invalid', caption: 'The "right shoulder" keeps rising above the head. The neckline never broke, so there was never a pattern.', spec: function () {
        const cs = P([[0, 78], [5, 90], [7, 92], [10, 86], [14, 100], [17, 86.4], [20, 93], [22, 91], [26, 103]], 53);
        return { candles: cs, lines: [MP.thru(cs, MP.argmin(cs, 9, 11), MP.argmin(cs, 16, 18), 'l', { color: BLUE, extend: 8, text: 'Neckline' })] };
      } }
    ],
    sources: ['murphy', 'bulk'],
    examples: 'head-shoulders'
  });

  MP.add({
    id: 'inverse-head-shoulders', group: 'chart', name: 'Inverse head and shoulders', bias: 'Bullish reversal', candles: 'Weeks to months on daily',
    summary: 'The mirror image at a bottom: three troughs after a downtrend, the middle one (head) the lowest. A break above the neckline completes it.',
    why: 'The head is the last lower low. The right shoulder holds above it: sellers are weakening. Breaking the neckline breaks the downtrend\'s lower-high structure.',
    context: ['A clear <b>prior downtrend</b>.'],
    rules: [
      'Left shoulder trough, a lower head trough, then a right shoulder trough above the head.',
      'Neckline joins the two rally highs between the troughs.',
      '<b>Volume should rise on the breakout.</b> Murphy stresses this matters more for bottoms than tops.'
    ],
    confirm: ['A close above the neckline, ideally on rising volume.'],
    entry: ['Buy on the close above the neckline, or on a retest of the neckline from above.'],
    stop: ['Below the right shoulder\'s low.'],
    target: ['Head\'s depth below the neckline, projected up from the breakout point (minimum guide).'],
    fails: ['Close back below the neckline, especially below the right shoulder.', 'Breakout on weak volume.'],
    diagrams: [
      { title: 'Inverse head and shoulders', spec: function () {
        const cs = P([[0, 122], [5, 110], [7, 108], [10, 114], [14, 100], [17, 113.6], [20, 107], [23, 113.4], [25, 118], [27, 114.6], [31, 126]], 61,
          volBy([[4, 7, 150], [12, 14, 120], [19, 21, 80], [24, 26, 240]], 100));
        return hs(cs, true);
      } }
    ],
    variants: [
      { title: 'Uneven shoulders', kind: 'valid', caption: 'The right shoulder is shallower than the left. Real patterns are rarely symmetrical; the key is that it holds above the head.', spec: function () {
        const cs = P([[0, 122], [5, 109], [7, 106.5], [10, 114], [14, 100], [17, 113.8], [20, 109.5], [23, 113.6], [25, 118], [27, 115], [31, 125]], 62);
        return hs(cs, true);
      } }
    ],
    sources: ['murphy', 'bulk'],
    examples: 'inverse-head-shoulders'
  });

  /* ---------------- Double top / bottom ---------------- */
  const dbl = function (cs, bottom) {
    const p1 = (bottom ? MP.argmin : MP.argmax)(cs, 6, 9), p2 = (bottom ? MP.argmin : MP.argmax)(cs, 16, 19);
    const v = (bottom ? MP.argmax : MP.argmin)(cs, 11, 13);
    const lvl = bottom ? cs[v].h : cs[v].l;
    const extreme = bottom ? Math.min(cs[p1].l, cs[p2].l) : Math.max(cs[p1].h, cs[p2].h);
    const h = Math.abs(extreme - lvl);
    const pos = bottom ? 'below' : 'above';
    return { candles: cs, panes: [{ kind: 'volume' }],
      labels: [{ i: p1, text: bottom ? 'Bottom 1' : 'Top 1', pos: pos }, { i: p2, text: bottom ? 'Bottom 2' : 'Top 2', pos: pos }, { i: 23, text: 'Confirmation', pos: bottom ? 'above' : 'below', color: BLUE }],
      hlines: [{ price: lvl, text: bottom ? 'Peak between' : 'Valley low', color: BLUE, from: v },
        { price: bottom ? lvl + h : lvl - h, text: 'Target', color: GREEN, from: 21 },
        { price: bottom ? extreme : extreme, text: 'Stop zone', color: RED, from: 16 }] };
  };

  MP.add({
    id: 'double-top', group: 'chart', name: 'Double top', bias: 'Bearish reversal', candles: 'Weeks on daily',
    summary: 'After an uptrend, price hits roughly the same high twice and fails, forming an "M". A break below the valley between the two peaks confirms it.',
    why: 'Buyers tried twice to push past the same price and sellers defended it both times. Breaking the valley means the last higher low is gone.',
    context: ['A <b>prior uptrend</b>.', 'Varsity lists double/triple tops and bottoms as a Dow-theory check in its trade checklist; its worked example combines a double top with a bearish engulfing on the second peak and volume at least 30% above the 10-day average.'],
    rules: [
      'Two peaks at about the same price. Bulkowski uses a tolerance of a few percent; perfectly equal tops are rare.',
      'A meaningful dip (valley) between them, and some time between the peaks (Bulkowski: typically a few weeks on a daily chart). Two peaks a couple of candles apart are just a pause.',
      'Volume often lower on the second peak.'
    ],
    confirm: ['A <b>close below the valley low</b>. Until then it is only two highs at the same level, which could still break out upward.'],
    entry: ['Short on the close below the valley low, or on a retest of that level from below. Varsity\'s approach: a bearish candle pattern on the second peak, if it meets the checklist.'],
    stop: ['Above the higher of the two peaks.'],
    target: ['Height from peaks to valley, projected down from the break (Murphy, Bulkowski). Varsity: next support, with risk-reward of at least 1.5.'],
    fails: ['Price closes above both peaks: the pattern failed and it is a breakout instead.', 'The valley never breaks: price ranges sideways.'],
    diagrams: [
      { title: 'Double top', spec: function () {
        const cs = P([[0, 80], [7, 99], [8, 100], [12, 90], [17, 99.6], [18, 99], [21, 91], [22, 90.4], [23, 88], [25, 89.6], [29, 80]], 71,
          volBy([[6, 8, 160], [16, 18, 100], [23, 24, 210]], 100));
        return dbl(cs, false);
      } }
    ],
    variants: [
      { title: 'Second top slightly higher', kind: 'valid', caption: 'Top 2 pokes about 1% above top 1 and then fails. Still treated as a double top once the valley breaks.', spec: function () {
        const cs = P([[0, 80], [8, 100], [12, 90], [17, 101], [18, 100], [21, 91], [22, 90.4], [23, 88], [25, 89.6], [29, 80]], 72);
        return dbl(cs, false);
      } },
      { title: 'Valley never breaks', kind: 'invalid', caption: 'Two equal highs, then price breaks out upward. Without the valley break, there was no double top.', spec: function () {
        const cs = P([[0, 80], [8, 100], [12, 90], [17, 99.6], [20, 93], [24, 104]], 73);
        return { candles: cs, hlines: [{ price: loOf(cs, 11, 13), text: 'Valley low', color: BLUE, from: 11 }] };
      } }
    ],
    sources: ['v19', 'murphy', 'bulk'],
    examples: 'double-top'
  });

  MP.add({
    id: 'double-bottom', group: 'chart', name: 'Double bottom', bias: 'Bullish reversal', candles: 'Weeks on daily',
    summary: 'After a downtrend, price hits roughly the same low twice and bounces, forming a "W". A break above the peak between the two lows confirms it.',
    why: 'Sellers tried twice to push below the same price and buyers defended it both times.',
    context: ['A <b>prior downtrend</b>.'],
    rules: ['Two lows at about the same price, a few weeks apart on a daily chart.', 'A meaningful rally between them.', 'Volume rising on the move up from the second low and on the breakout.'],
    confirm: ['A <b>close above the peak between the two lows</b>.'],
    entry: ['Buy on the close above that peak, or on a retest of it from above. Or, following Varsity, a bullish candle pattern on the second low that passes the checklist.'],
    stop: ['Below the lower of the two lows.'],
    target: ['Height from lows to the middle peak, projected up from the breakout. Check against the next resistance.'],
    fails: ['Price closes below both lows: the downtrend continues.'],
    diagrams: [
      { title: 'Double bottom', spec: function () {
        const cs = P([[0, 120], [7, 101], [8, 100], [12, 110], [17, 100.4], [18, 101], [21, 109], [22, 109.6], [23, 112], [25, 110.4], [29, 120]], 81,
          volBy([[6, 8, 150], [16, 18, 110], [22, 24, 220]], 100));
        return dbl(cs, true);
      } }
    ],
    variants: [
      { title: 'Second low slightly lower', kind: 'valid', caption: 'A brief undercut of the first low that quickly recovers. Often traps late sellers.', spec: function () {
        const cs = P([[0, 120], [8, 100], [12, 110], [17, 99], [18, 100.5], [21, 109], [22, 109.6], [23, 112], [25, 110.4], [29, 120]], 82);
        return dbl(cs, true);
      } }
    ],
    sources: ['v19', 'murphy', 'bulk'],
    examples: 'double-bottom'
  });

  /* ---------------- Triangles ---------------- */
  const tri = function (cs, topIdx, botIdx, flatTop, flatBot, brk, up) {
    const lines = [];
    let topL, botL;
    if (flatTop) { const lv = Math.max.apply(null, topIdx.map(function (i) { return cs[i].h; })); topL = { a: [topIdx[0], lv], b: [topIdx[topIdx.length - 1], lv] }; }
    else topL = MP.thru(cs, topIdx[0], topIdx[topIdx.length - 1], 'h');
    if (flatBot) { const lv = Math.min.apply(null, botIdx.map(function (i) { return cs[i].l; })); botL = { a: [botIdx[0], lv], b: [botIdx[botIdx.length - 1], lv] }; }
    else botL = MP.thru(cs, botIdx[0], botIdx[botIdx.length - 1], 'l');
    topL.color = BLUE; botL.color = BLUE; topL.extend = brk - topL.b[0] + 1; botL.extend = brk - botL.b[0] + 1;
    lines.push(topL, botL);
    const height = lineAt(topL, topIdx[0]) - lineAt(botL, topIdx[0]);
    const bo = up ? lineAt(topL, brk) : lineAt(botL, brk);
    return { candles: cs, panes: [{ kind: 'volume' }], lines: lines,
      labels: [{ i: brk, text: 'Breakout', pos: up ? 'below' : 'above', color: BLUE }],
      hlines: [{ price: up ? bo + height : bo - height, text: 'Target', color: GREEN, from: brk - 2 }] };
  };
  const triVol = volBy([[0, 4, 150], [5, 10, 110], [11, 16, 85], [17, 21, 65], [22, 23, 220]], 100);

  MP.add({
    id: 'triangles', group: 'chart', name: 'Triangles', bias: 'Usually continuation', candles: 'Weeks on daily',
    summary: 'Price swings in a narrowing range between two converging lines, then breaks out. Ascending (flat top, rising lows), descending (flat bottom, falling highs) and symmetrical (both lines converge).',
    why: 'Each swing is smaller than the last: buyers and sellers are reaching balance. In an ascending triangle, buyers keep stepping in at higher prices against a fixed supply; when the supply runs out, price breaks up.',
    context: [
      'Usually a <b>continuation</b> of the prior trend, especially symmetrical triangles (Murphy).',
      'Ascending triangles lean bullish and descending ones bearish, regardless of where they appear.'
    ],
    rules: [
      'At least <b>2 touches on each line</b> (so 4 reversal points in total); more touches make it more reliable.',
      '<b>Ascending</b>: horizontal resistance on top, rising support line below.',
      '<b>Descending</b>: horizontal support at the bottom, falling resistance line above.',
      '<b>Symmetrical</b>: falling upper line and rising lower line.',
      '<b>Volume shrinks</b> as the triangle develops.',
      'Murphy: breakouts usually come between about <b>half and three-quarters</b> of the way to the apex. Very close to the apex, the pattern loses meaning.'
    ],
    confirm: ['A close outside the triangle, with a volume increase (especially needed for upside breakouts).'],
    entry: ['Buy on a close above the upper line or short on a close below the lower line. A retest of the broken line is common.'],
    stop: ['Back inside the triangle, beyond the last swing point before the breakout.'],
    target: ['Height of the triangle at its widest (the base), projected from the breakout point (Murphy, Bulkowski).'],
    fails: ['A breakout that closes back inside the triangle.', 'Drifting all the way to the apex with no breakout.'],
    diagrams: [
      { title: 'Ascending triangle', spec: function () {
        const cs = P([[0, 95], [3, 110], [7, 100], [11, 110], [14, 104], [17, 110], [19, 107], [21, 110], [22, 113], [26, 120]], 91, triVol);
        return tri(cs, [MP.argmax(cs, 2, 4), MP.argmax(cs, 10, 12), MP.argmax(cs, 16, 18)], [MP.argmin(cs, 6, 8), MP.argmin(cs, 13, 15)], true, false, 22, true);
      } },
      { title: 'Descending triangle', spec: function () {
        const cs = P([[0, 115], [3, 100], [7, 110], [11, 100], [14, 106], [17, 100], [19, 103], [21, 100], [22, 97], [26, 90]], 92, triVol);
        return tri(cs, [MP.argmax(cs, 6, 8), MP.argmax(cs, 13, 15)], [MP.argmin(cs, 2, 4), MP.argmin(cs, 10, 12), MP.argmin(cs, 16, 18)], false, true, 22, false);
      } },
      { title: 'Symmetrical triangle (in an uptrend, breaks up)', spec: function () {
        const cs = P([[0, 90], [3, 112], [7, 96], [11, 109], [14, 99], [17, 106], [19, 102], [21, 104], [22, 108], [26, 118]], 93, triVol);
        return tri(cs, [MP.argmax(cs, 2, 4), MP.argmax(cs, 16, 18)], [MP.argmin(cs, 6, 8), MP.argmin(cs, 13, 15)], false, false, 22, true);
      } }
    ],
    variants: [
      { title: 'Breakout against the bias', kind: 'valid', caption: 'An ascending triangle that breaks down. It happens; trade the actual break, not the expected one.', spec: function () {
        const cs = P([[0, 95], [3, 110], [7, 100], [11, 110], [14, 104], [17, 110], [19, 106], [21, 108], [22, 102], [26, 95]], 94, triVol);
        return tri(cs, [MP.argmax(cs, 2, 4), MP.argmax(cs, 10, 12), MP.argmax(cs, 16, 18)], [MP.argmin(cs, 6, 8), MP.argmin(cs, 13, 15)], true, false, 22, false);
      } }
    ],
    sources: ['murphy', 'bulk'],
    examples: 'triangles'
  });

  /* ---------------- Wedges ---------------- */
  MP.add({
    id: 'wedges', group: 'chart', name: 'Rising and falling wedges', bias: 'Rising: bearish. Falling: bullish.', candles: 'Weeks on daily',
    summary: 'Like a triangle, but both lines slope the same way. A rising wedge slopes up and usually breaks down. A falling wedge slopes down and usually breaks up.',
    why: 'In a rising wedge, each new high is only slightly higher than the last, while the lows rise faster. The rally is losing steam even though price is still going up.',
    context: ['Murphy: a rising wedge is bearish whether it appears as a top in an uptrend or as a bounce in a downtrend. A falling wedge is bullish in either place.'],
    rules: [
      'Two converging lines that <b>both slope the same way</b>.',
      'At least two touches on each line.',
      'In a rising wedge, the lower line is steeper than the upper. In a falling wedge, the upper line is steeper.',
      'Volume usually falls as the wedge develops.'
    ],
    confirm: ['A close outside the wedge in the expected direction (below the lower line for a rising wedge, above the upper line for a falling wedge).'],
    entry: ['Rising wedge: short on the break below the lower line. Falling wedge: buy on the break above the upper line.'],
    stop: ['Beyond the last swing point inside the wedge.'],
    target: ['Bulkowski and Murphy: a common target is the start of the wedge (where it began). Check against support/resistance.'],
    fails: ['Breaking out in the "wrong" direction, which does happen.', 'Lines that are parallel are a channel, not a wedge.'],
    diagrams: [
      { title: 'Rising wedge (bearish)', spec: function () {
        const cs = P([[0, 90], [3, 100], [6, 96], [10, 104], [13, 101], [16, 106.5], [18, 104.6], [20, 107], [22, 103], [26, 95]], 101,
          volBy([[0, 6, 140], [7, 13, 110], [14, 20, 80], [22, 23, 200]], 100));
        const up = MP.thru(cs, MP.argmax(cs, 2, 4), MP.argmax(cs, 15, 17), 'h', { color: BLUE, extend: 4 });
        const dn = MP.thru(cs, MP.argmin(cs, 5, 7), MP.argmin(cs, 17, 19), 'l', { color: BLUE, extend: 3 });
        return { candles: cs, panes: [{ kind: 'volume' }], lines: [up, dn], labels: [{ i: 22, text: 'Breakdown', pos: 'below', color: BLUE }],
          hlines: [{ price: cs[MP.argmin(cs, 5, 7)].l, text: 'Wedge start', color: GREEN, from: 5 }] };
      } },
      { title: 'Falling wedge (bullish)', spec: function () {
        const cs = P([[0, 110], [3, 100], [6, 104], [10, 96], [13, 99], [16, 93.5], [18, 95.4], [20, 93], [22, 97], [26, 105]], 102,
          volBy([[0, 6, 140], [7, 13, 110], [14, 20, 80], [22, 23, 200]], 100));
        const up = MP.thru(cs, MP.argmax(cs, 5, 7), MP.argmax(cs, 17, 19), 'h', { color: BLUE, extend: 3 });
        const dn = MP.thru(cs, MP.argmin(cs, 2, 4), MP.argmin(cs, 15, 17), 'l', { color: BLUE, extend: 4 });
        return { candles: cs, panes: [{ kind: 'volume' }], lines: [up, dn], labels: [{ i: 22, text: 'Breakout', pos: 'above', color: BLUE }],
          hlines: [{ price: cs[MP.argmax(cs, 5, 7)].h, text: 'Wedge start', color: GREEN, from: 5 }] };
      } }
    ],
    variants: [
      { title: 'Parallel lines = channel, not wedge', kind: 'invalid', caption: 'Highs and lows rise at the same rate. That is a healthy rising channel, not a wedge.', spec: function () {
        const cs = P([[0, 90], [3, 96], [6, 93], [9, 99], [12, 96], [15, 102], [18, 99], [21, 105]], 103);
        return { candles: cs, lines: [MP.thru(cs, MP.argmax(cs, 2, 4), MP.argmax(cs, 14, 16), 'h', { color: BLUE, extend: 5 }), MP.thru(cs, MP.argmin(cs, 5, 7), MP.argmin(cs, 17, 19), 'l', { color: BLUE, extend: 2 })] };
      } }
    ],
    sources: ['murphy', 'bulk'],
    examples: 'wedges'
  });
})();
