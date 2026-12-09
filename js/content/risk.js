/* Group: Risk and money management. Numbers checked with js/risk.js.
   Sources: Varsity M9 (Risk management and trading psychology) ch.14 percentage risk,
   Varsity M2 ch.19 checklist (risk-reward at least 1.5), Van Tharp (R multiples, expectancy). */
(function () {
  const BLUE = '#2563eb', GREEN = '#16a34a', RED = '#e11d48', GRAY = '#64748b';
  MP.SRC.m9c14 = ['Varsity M9 ch.14: Percentage risk and Kelly\'s criterion', 'https://zerodha.com/varsity/chapter/kellys-criterion/'];
  MP.SRC.m9c11 = ['Varsity M9 ch.11: Position sizing', 'https://zerodha.com/varsity/chapter/position-sizing/'];
  MP.SRC.tharp = ['Van K. Tharp, Trade Your Way to Financial Freedom (R multiples, expectancy)', null];

  /* A pullback to support then a bounce, with entry / stop / target drawn on it. */
  function setup(seed, o) {
    const cs = MP.path([[0, 470], [12, o.peak || 520], [20, 492], [22, 497]], { noise: 3, wick: 3, seed: seed });
    const after = MP.path([[0, 499], [o.afterN || 12, o.afterEnd || 540]], { noise: 3, wick: 3, seed: seed + 1 });
    const all = o.hideAfter ? cs : MP.join(cs, after), e = 22;
    const spec = { candles: all, height: 230, highlight: [[e, e]],
      zones: [{ lo: o.stop, hi: o.entry, color: RED, from: e, text: o.riskText }, { lo: o.entry, hi: o.target, color: GREEN, from: e, text: o.rewardText }],
      hlines: [{ price: o.entry, text: 'Entry ' + o.entry, color: BLUE, from: e, dash: false }, { price: o.stop, text: 'Stop ' + o.stop, color: RED, from: e },
        { price: o.target, text: o.targetText || 'Target ' + o.target, color: GREEN, from: e }].concat(o.extra || []),
      slots: o.hideAfter ? all.length + 12 : undefined,
      labels: o.labels || [] };
    return spec;
  }

  MP.add({
    id: 'position-sizing', group: 'risk', name: 'Position size and the 1-2% rule', bias: 'Survival', rulesLabel: 'Rules',
    summary: 'Decide how much money you are willing to lose on a trade <b>before</b> you decide how many shares to buy. Most professionals lose no more than 1 to 2% of their capital on any one trade.',
    why: 'You will be wrong often, sometimes many times in a row. Small, fixed losses let you survive a losing streak and still have capital when the good trades come.',
    sections: [
      { h: 'The formula (4 steps)', ordered: true, list: [
        '<b>Maximum risk</b> = capital × risk %. With ₹1,00,000 and 1%, that is ₹1,000.',
        '<b>Risk per share</b> = entry − stop loss (for a short: stop − entry). Entry ₹500, stop ₹480 → ₹20 a share. The stop comes from the chart, not from your wallet.',
        '<b>Quantity</b> = maximum risk ÷ risk per share, rounded <b>down</b>. ₹1,000 ÷ ₹20 = <b>50 shares</b> (a ₹25,000 position).',
        '<b>Check you can afford it</b>: quantity × entry must fit your cash. If it does not, buy what you can afford; your risk is then simply smaller.'
      ] },
      { h: 'Why small losses matter (losing streaks)', list: [
        'Ten losses in a row happen to every trader eventually. Risking <b>2%</b> each time leaves you with about <b>82%</b> of your capital (0.98<sup>10</sup>). Risking <b>10%</b> leaves about <b>35%</b>.',
        'Losses are harder to win back than they look: after a <b>10%</b> loss you need <b>+11%</b> to get back; after <b>20%</b>, +25%; after <b>50%</b>, <b>+100%</b>.',
        'The 1-2% rule caps the loss on one trade, not the size of the position. A wide stop means fewer shares; a tight stop allows more shares for the same rupee risk.'
      ] }
    ],
    rules: [
      'Risk <b>1-2%</b> of current capital per trade. Varsity (Module 9) quotes professionals at <b>1 to 3%</b> and uses 1.5% in its example. Beginners are better off at the low end.',
      '<b>Stop first, size second.</b> Place the stop where the chart says the trade is wrong (below the pattern low, below support), then size the position to that stop.',
      'Never widen a stop to "fit" a bigger position, and never move a stop further away once you are in the trade.',
      'Recalculate on your <b>current</b> capital: after losses the rupee risk shrinks, after gains it grows. Varsity also recalculates on capital left after margin is blocked.',
      'Futures and options trade in lots: work out the risk of <b>one lot</b> (risk per share × lot size). If one lot is more than your maximum risk, skip the trade or use a smaller instrument.'
    ],
    fails: [
      '<b>Gaps</b>: a stock can open far below your stop after bad news. The loss is then bigger than planned. This is a reason to keep the planned risk small.',
      'Illiquid stocks: the stop may fill far from its price.',
      'Averaging down on a losing trade quietly multiplies the risk you planned.',
      'Costs (brokerage, STT, exchange charges, slippage) add to every loss and cut every gain. On small, frequent trades they matter.'
    ],
    notes: [
      'Varsity M9 ch.14 says professional traders risk "1 to 3%"; many other educators say 1 to 2%. The rule of thumb is the same idea: keep each loss a small, fixed slice of capital.',
      'Varsity also suggests that a high-conviction trade can use more (capped at about 5%) using Kelly\'s criterion. That is an advanced idea; this site sticks to a fixed percentage.'
    ],
    diagrams: [
      { title: 'Size from the stop: ₹1,00,000 capital, 1% risk', spec: function () {
        return setup(31, { entry: 500, stop: 480, target: 540, riskText: 'Risk ₹20/share', rewardText: 'Reward ₹40/share',
          labels: [{ i: 22, text: '₹1,000 ÷ ₹20 = 50 shares', pos: 'below', color: BLUE }] });
      } }
    ],
    sources: ['m9c14', 'm9c11', 'v19'],
    examples: null
  });

  MP.add({
    id: 'risk-reward', group: 'risk', name: 'Risk-reward and win rate', bias: 'Edge', rulesLabel: 'Rules',
    summary: 'Compare what you can win with what you can lose. A trade that risks ₹20 to make ₹40 has a reward-to-risk of 2 (often written 1:2). The higher it is, the fewer trades you need to win.',
    why: 'Nobody wins every trade. Whether you make money depends on two numbers together: how often you win, and how much you win compared with how much you lose.',
    drillQ: 'Is this a trade worth taking on risk-reward? (What happened next is hidden.)',
    /* The levels ARE the question here, so the drill shows them (with the future cut off). */
    drillSpec: function (v) { return v.spec(true); },
    sections: [
      { h: 'The numbers', list: [
        '<b>R</b> = the amount you risk on the trade (entry to stop). A loss is −1R; a trade that makes twice the risk is +2R.',
        '<b>Reward : risk</b> = (target − entry) ÷ (entry − stop). Entry 500, stop 480, target 540 → 40 ÷ 20 = <b>2</b>.',
        '<b>Break-even win rate</b> = 1 ÷ (1 + reward:risk). At 1 → 50%. At 1.5 → 40%. At 2 → 33%. At 3 → 25%. Win more often than this and you make money (before costs).',
        '<b>Expectancy</b> = win rate × average win − loss rate × average loss. Winning 40% of trades at +2R and losing 60% at −1R: 0.4 × 2 − 0.6 × 1 = <b>+0.2R per trade</b>.'
      ] }
    ],
    context: ['Find the target on the chart first: the nearest resistance for a long, the nearest support for a short. A target you just wish for gives a fake risk-reward.'],
    rules: [
      'Varsity\'s checklist: reward-to-risk of <b>at least 1.5</b>. Higher is better, especially for beginners.',
      'Measure the reward to the <b>nearest</b> opposing level, not the furthest one.',
      'A tight stop gives a pretty ratio but gets hit by normal noise. The stop belongs where the setup is proven wrong.',
      'Costs and slippage shrink the reward and grow the risk. Check the ratio after costs for small or intraday trades.'
    ],
    fails: [
      'Moving the target further away to make the numbers work.',
      'Taking profits early on winners but letting losers run: the real average win falls and the real average loss grows, so expectancy turns negative.',
      'Assuming a high reward-to-risk is enough on its own. A 1:5 trade that almost never reaches its target loses money.'
    ],
    diagrams: [
      { title: 'Reward 40, risk 20: reward-to-risk 2', spec: function () {
        return setup(41, { entry: 500, stop: 480, target: 540, peak: 541, riskText: 'Risk 20 (1R)', rewardText: 'Reward 40 (2R)', targetText: 'Target 540, at resistance',
          extra: [{ price: 541, color: GRAY, to: 12, dash: true }] });
      } }
    ],
    variants: [
      { title: 'Target at the nearest resistance, 2.5R', kind: 'valid', caption: 'Stop under the pullback low, target at the earlier high. Reward 50 against risk 20 = 2.5, well above Varsity\'s 1.5.', spec: function (hide) {
        return setup(51, { hideAfter: hide, entry: 500, stop: 480, target: 550, peak: 551, riskText: 'Risk 20', rewardText: 'Reward 50', afterEnd: 552, targetText: 'Target 550, prior high',
          extra: [{ price: 551, color: GRAY, to: 12, dash: true }] });
      } },
      { title: 'Resistance too close, 1.1R', kind: 'weak', caption: 'The nearest resistance is only 22 above the entry for a risk of 20. 1.1 is below the 1.5 minimum: a weak trade, usually skipped.', spec: function (hide) {
        return setup(61, { hideAfter: hide, entry: 500, stop: 480, target: 522, peak: 523, riskText: 'Risk 20', rewardText: 'Reward 22', afterEnd: 515, targetText: 'Target 522, resistance',
          extra: [{ price: 523, color: GRAY, to: 12, dash: true }] });
      } },
      { title: 'Target placed beyond resistance', kind: 'invalid', caption: 'The "3R" target sits above a resistance level that is only 15 away. The real reward is to the resistance, so the honest ratio is 0.75. Do not count the wished-for target.', spec: function (hide) {
        return setup(71, { hideAfter: hide, entry: 500, stop: 480, target: 560, riskText: 'Risk 20', rewardText: 'Wished-for 60', afterEnd: 512, afterN: 10, peak: 515,
          extra: [{ price: 515, text: 'Resistance 515', color: RED, dash: true }] });
      } }
    ],
    sources: ['v19', 'tharp'],
    examples: null
  });

  Object.assign(MP.QUIZ, {
    'position-sizing': [
      { q: 'Capital ₹2,00,000, risk 1%, entry ₹250, stop ₹240. How many shares?', a: ['80', '200', '800'], c: 1, why: 'Max risk ₹2,000 ÷ ₹10 risk per share = 200 shares (₹50,000 position).' },
      { q: 'Which comes first?', a: ['Decide the quantity, then put the stop where the loss fits', 'Put the stop where the chart says you are wrong, then size the position', 'Use the same quantity every time'], c: 1, why: 'Stop first from the chart, size second. Moving a stop to fit a size puts it where the market can easily hit it.' },
      { q: 'You lose 20% of your account. What gain gets you back to where you started?', a: ['20%', '25%', '40%'], c: 1, why: '0.8 × 1.25 = 1. Losses need bigger gains to recover, which is why each loss is kept small.' },
      { q: 'Say a futures lot is 75 units. Your stop is 80 points away and your max risk is ₹5,000. What do you do?', a: ['Buy one lot anyway', 'Skip, or use a smaller instrument: one lot risks ₹6,000', 'Widen the stop'], c: 1, why: '80 × 75 = ₹6,000 per lot, more than ₹5,000. Even one lot breaks the rule.' }
    ],
    'risk-reward': [
      { q: 'Entry 300, stop 290, target 325. Reward-to-risk?', a: ['1.5', '2.5', '3.25'], c: 1, why: 'Reward 25 ÷ risk 10 = 2.5.' },
      { q: 'At a reward-to-risk of 2, what win rate breaks even (before costs)?', a: ['50%', '33%', '20%'], c: 1, why: '1 ÷ (1 + 2) = 33%. Win more often than that and the trades make money.' },
      { q: 'You win 50% of trades, average win +1R, average loss −1.5R. Expectancy?', a: ['+0.25R', '0R', '−0.25R'], c: 2, why: '0.5 × 1 − 0.5 × 1.5 = −0.25R. Letting losses grow bigger than wins loses money even at a 50% win rate.' },
      { q: 'Varsity\'s checklist asks for a reward-to-risk of at least…', a: ['1', '1.5', '3'], c: 1, why: 'At least 1.5; higher is better.' }
    ]
  });
})();
