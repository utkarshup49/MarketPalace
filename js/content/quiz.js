/* Checkpoint quizzes. Each question: { q, a: [options], c: index of the right answer, why }.
   Answers follow the rules taught on the matching page. */
window.MP = window.MP || {};
MP.QUIZ = {
  'candle-anatomy': [
    { q: 'A candle opens at 200, goes to 210, drops to 195 and closes at 198. What colour is it?', a: ['Green', 'Red', 'It depends on yesterday'], c: 1, why: 'Close (198) is below open (200), so it is red. Colour compares a candle\'s own open and close only.' },
    { q: 'You see a perfect hammer but the next candle is red. What does a risk-averse trader do?', a: ['Buy anyway', 'Skip the trade', 'Short the stock'], c: 1, why: 'Buy strength, sell weakness: the risk-averse trader buys only if the next candle is green.' },
    { q: 'Which pattern does NOT need a prior trend (Varsity)?', a: ['Hammer', 'Marubozu', 'Bullish engulfing'], c: 1, why: 'The marubozu is the one exception. Every other pattern needs the right prior trend.' }
  ],
  'prior-trend': [
    { q: 'What defines an uptrend?', a: ['Higher highs and higher lows', 'More green candles than red', 'Price above yesterday\'s close'], c: 0, why: 'An uptrend is a structure of higher highs and higher lows.' },
    { q: 'A hammer appears on a 15-minute chart. Which trend should you check?', a: ['The daily trend', 'The 15-minute trend', 'The weekly trend'], c: 1, why: 'Check the trend on the same timeframe as the pattern. The bigger trend is extra context.' },
    { q: 'Varsity\'s checklist wants pattern-day volume to be at least…', a: ['The 10-day average volume', 'Double yesterday\'s volume', 'Any volume is fine'], c: 0, why: 'Volume on the pattern day should be at least equal to the 10-day average.' }
  ],
  'checklist': [
    { q: 'What is the minimum risk-reward ratio in Varsity\'s checklist?', a: ['1.0', '1.5', '3.0'], c: 1, why: 'At least 1.5 for active traders; higher is better for beginners.' },
    { q: 'The nearest support is 7% below your pattern\'s stop loss. Varsity says…', a: ['Take the trade with a bigger position', 'Skip this chart', 'Move the stop to the support'], c: 1, why: 'If the S/R level is more than about 4% from the stop loss, stop evaluating that chart.' },
    { q: 'RSI and MACD disagree with your candlestick setup. What does Varsity suggest?', a: ['Always skip', 'Indicators decide, so reverse the trade', 'They only confirm; agreement may justify a bigger size'], c: 2, why: 'Indicators confirm. They are never the sole decision maker.' }
  ],
  'marubozu': [
    { q: 'A bullish marubozu has…', a: ['Open = low and close = high', 'Open = high and close = low', 'Equal upper and lower shadows'], c: 0, why: 'Buyers in control from the first trade to the last: open at the low, close at the high.' },
    { q: 'Where does the stop loss go on a bullish marubozu?', a: ['Its high', 'Its low', 'Its midpoint'], c: 1, why: 'The low of the marubozu (which is also its open).' },
    { q: 'A perfect bullish marubozu has a 14% range. Varsity says…', a: ['Best possible trade', 'Avoid: the stop would be too far', 'Wait for a 20% one'], c: 1, why: 'Avoid candles above about 10% range (stop too deep) and below about 1% (too small to mean anything).' }
  ],
  'spinning-top': [
    { q: 'A spinning top appears after a long uptrend. Varsity says…', a: ['Short immediately', 'It is indecision; the trend may continue or reverse', 'Buy more'], c: 1, why: 'Roughly equal odds. A spinning top alone is not a trade signal.' },
    { q: 'Does the colour of a spinning top matter?', a: ['Yes, green is bullish', 'No', 'Only in downtrends'], c: 1, why: 'Colour does not matter. The small body with shadows on both sides is what counts.' }
  ],
  'doji': [
    { q: 'What makes a candle a doji?', a: ['Open and close are (almost) equal', 'No shadows', 'Very long body'], c: 0, why: 'Virtually no real body: open ≈ close.' },
    { q: 'A gravestone doji has…', a: ['A long lower shadow', 'A long upper shadow, open and close at the low', 'Equal long shadows'], c: 1, why: 'Open, close and low at the bottom with a long upper shadow (Nison).' },
    { q: 'Should you trade a doji by itself?', a: ['Yes, always reverse', 'No, combine it with the next candle or a pattern', 'Only on Mondays'], c: 1, why: 'Varsity: a doji alone does not suggest a trade.' }
  ],
  'hammer': [
    { q: 'How long must a hammer\'s lower shadow be?', a: ['At least equal to the body', 'At least 2× the body', 'At least 5× the body'], c: 1, why: 'Varsity: lower shadow at least twice the real body.' },
    { q: 'A hammer shape appears after a strong uptrend. It is…', a: ['A hammer', 'A hanging man', 'A marubozu'], c: 1, why: 'Same shape, different place: after an uptrend it is a hanging man (bearish).' },
    { q: 'Stop loss for a hammer trade?', a: ['Hammer\'s low', 'Hammer\'s high', 'Previous day\'s close'], c: 0, why: 'The low of the hammer.' }
  ],
  'hanging-man': [
    { q: 'What prior trend does a hanging man need?', a: ['Downtrend', 'Uptrend', 'None'], c: 1, why: 'It is a bearish reversal, so it needs an uptrend to reverse.' },
    { q: 'Risk-averse entry for a hanging man?', a: ['Short next day only if it is red', 'Short next day only if it is green', 'Buy the next day'], c: 0, why: 'Sell weakness: wait for a red confirmation candle.' }
  ],
  'inverted-hammer': [
    { q: 'An inverted hammer has a long…', a: ['Lower shadow', 'Upper shadow', 'Body'], c: 1, why: 'Long upper shadow, small body near the low, after a downtrend.' },
    { q: 'Why does the inverted hammer need stronger confirmation than the hammer?', a: ['It closes near its low, so buyers failed to hold the highs', 'It is always red', 'It has no shadow'], c: 0, why: 'Buyers tried but price closed near the low; the next candle must prove the reversal.' }
  ],
  'shooting-star': [
    { q: 'A shooting star needs which prior trend?', a: ['Uptrend', 'Downtrend', 'Sideways'], c: 0, why: 'It is a bearish reversal at a top.' },
    { q: 'The same shape appears in a downtrend. Varsity reads it as…', a: ['A bullish reversal', 'More bearishness, not a reversal', 'A marubozu'], c: 1, why: 'In a downtrend it is not a reversal signal. (After a downtrend, traders call this shape an inverted hammer, which needs strong confirmation.)' },
    { q: 'Stop loss for a shooting star short?', a: ['Its high', 'Its low', 'Its close'], c: 0, why: 'Above the high of the shooting star.' }
  ],
  'engulfing': [
    { q: 'In a bullish engulfing, P2 must close…', a: ['Above P1\'s open', 'Above P1\'s midpoint', 'Above P1\'s high'], c: 0, why: 'P2\'s body engulfs P1\'s body: it closes above P1\'s open (and opens at or below P1\'s close).' },
    { q: 'P2 engulfs P1\'s body but not its long lower shadow. Does it count?', a: ['Yes', 'No'], c: 0, why: 'Only real bodies need to be engulfed.' },
    { q: 'Stop loss for a bullish engulfing?', a: ['Low of P2 only', 'Lowest low of P1 and P2', 'P1\'s open'], c: 1, why: 'The lowest low of the two candles.' }
  ],
  'piercing': [
    { q: 'How much of P1\'s body must P2 recover in a piercing pattern?', a: ['Any amount', 'At least 50% but less than 100%', 'More than 100%'], c: 1, why: '50% to under 100%. Over 100% makes it an engulfing.' },
    { q: 'P1\'s body is 20 points. P2 recovers 8 of them. Is it a piercing pattern?', a: ['Yes', 'No'], c: 1, why: '8 is only 40% of 20. It needs at least 10.' }
  ],
  'dark-cloud': [
    { q: 'Dark cloud cover: where does P2 open?', a: ['Above P1\'s close', 'Below P1\'s open', 'At P1\'s midpoint'], c: 0, why: 'P2 opens above P1\'s close (classically above P1\'s high), then sells off.' },
    { q: 'P2 closes below P1\'s open. What is it now?', a: ['A stronger dark cloud cover', 'A bearish engulfing', 'A harami'], c: 1, why: 'Covering all of P1\'s body makes it a bearish engulfing.' }
  ],
  'harami': [
    { q: 'In a harami, P2\'s body must be…', a: ['Bigger than P1\'s body', 'Inside P1\'s body', 'The same colour as P1'], c: 1, why: 'P2\'s small body sits inside P1\'s long body. Shadows are ignored.' },
    { q: 'A harami with a doji P2 is called…', a: ['Harami cross', 'Morning star', 'Inside bar'], c: 0, why: 'Nison calls it a harami cross.' }
  ],
  'morning-star': [
    { q: 'What is the middle candle (P2) of a morning star?', a: ['A long green candle', 'A small body that gaps down', 'A long red candle'], c: 1, why: 'P2 gaps below P1 and forms a small body: doji or spinning top.' },
    { q: 'Varsity\'s strict rule for P3 is to close…', a: ['Above P1\'s open', 'Above P2\'s high', 'Above P1\'s midpoint'], c: 0, why: 'Varsity: above P1\'s open. Nison accepts above P1\'s midpoint.' },
    { q: 'Stop loss for a morning star?', a: ['Lowest low of the three candles', 'P3\'s low', 'P1\'s open'], c: 0, why: 'The lowest low of the pattern, usually P2\'s low.' }
  ],
  'evening-star': [
    { q: 'An evening star needs which prior trend?', a: ['Uptrend', 'Downtrend'], c: 0, why: 'It is a bearish top pattern.' },
    { q: 'If P2 is a doji, the pattern is called…', a: ['Evening doji star', 'Gravestone', 'Dark cloud cover'], c: 0, why: 'An evening doji star.' }
  ],
  'inside-bar': [
    { q: 'For a candle to be "inside" the mother candle…', a: ['Its body must be inside', 'Its high and low must be inside', 'It must be smaller in volume'], c: 1, why: 'The whole range, shadows included, must stay inside the mother\'s high and low. That is the difference from harami.' },
    { q: 'Price pokes above the mother high but closes back inside. Trade?', a: ['Yes, breakout', 'No, wait for a close outside'], c: 1, why: 'A wick alone is a false breakout risk. Wait for a close beyond the mother candle.' }
  ],
  'support-resistance': [
    { q: 'How many touches does Varsity want before drawing a level?', a: ['1', 'At least 3, well spaced in time', '10'], c: 1, why: 'At least 3 price action zones at roughly the same level, spaced apart in time.' },
    { q: 'Resistance breaks on high volume. What often happens to that level?', a: ['It disappears', 'It becomes support', 'It becomes stronger resistance'], c: 1, why: 'Role reversal: broken resistance often becomes support.' },
    { q: 'A breakout on low volume that falls back into the range is…', a: ['A false breakout', 'A flag', 'A double bottom'], c: 0, why: 'Varsity: true breakouts come with high volume and follow-through.' }
  ],
  'flag-pole': [
    { q: 'What should volume do during the flag?', a: ['Rise sharply', 'Fall', 'It does not matter'], c: 1, why: 'Volume dries up during the flag and rises again on the breakout.' },
    { q: 'How long does Varsity say the flag usually lasts?', a: ['1 to 2 sessions', 'About 5 to 15 sessions', '6 months'], c: 1, why: 'A short pullback of about 5 to 15 sessions.' },
    { q: 'The measured-move target for a flag is…', a: ['Pole height added to the breakout', 'Flag height added to the breakout', 'The previous low'], c: 0, why: 'Murphy and Bulkowski: add the pole\'s height to the breakout price.' }
  ],
  'head-shoulders': [
    { q: 'When is a head and shoulders top complete?', a: ['When the right shoulder forms', 'When price closes below the neckline', 'When the head forms'], c: 1, why: 'Until the neckline breaks, it is only a possible H&S.' },
    { q: 'Where does the stop loss usually go?', a: ['Above the right shoulder', 'Above the head only', 'Below the neckline'], c: 0, why: 'Above the right shoulder\'s high.' },
    { q: 'Head is 120, neckline is 100, break happens at 100. Minimum target?', a: ['80', '90', '60'], c: 0, why: 'Head height above neckline (20) projected down from the break: 100 − 20 = 80.' }
  ],
  'inverse-head-shoulders': [
    { q: 'Which matters more on an inverse H&S breakout?', a: ['Rising volume', 'Falling volume', 'Neither'], c: 0, why: 'Murphy stresses volume should rise on the breakout, especially at bottoms.' },
    { q: 'The inverse H&S needs which prior trend?', a: ['Uptrend', 'Downtrend'], c: 1, why: 'It is a bottom pattern.' }
  ],
  'double-top': [
    { q: 'What confirms a double top?', a: ['The second peak', 'A close below the valley between the peaks', 'A red candle anywhere'], c: 1, why: 'Until the valley low breaks, it is just two highs at the same level.' },
    { q: 'Price closes above both peaks. What happened?', a: ['The double top failed', 'It is now a triple top', 'Nothing changes'], c: 0, why: 'A close above both peaks is a breakout, and the pattern has failed.' }
  ],
  'double-bottom': [
    { q: 'Where is the buy trigger for a double bottom?', a: ['At the second low', 'A close above the peak between the lows', 'Anywhere in between'], c: 1, why: 'The pattern confirms on a close above the middle peak.' },
    { q: 'Stop loss for a double bottom?', a: ['Below the lower of the two lows', 'At the middle peak', 'No stop needed'], c: 0, why: 'Below the lows.' }
  ],
  'triangles': [
    { q: 'An ascending triangle has…', a: ['Flat top, rising lows', 'Flat bottom, falling highs', 'Both lines rising'], c: 0, why: 'Horizontal resistance with rising support.' },
    { q: 'What usually happens to volume inside a triangle?', a: ['It shrinks', 'It grows', 'It stays the same'], c: 0, why: 'Volume contracts as the range narrows, then expands on the breakout.' }
  ],
  'tweezer': [
    { q: 'A tweezer top is two neighbouring candles with…', a: ['The same high, after a rise', 'The same close, anywhere', 'The same low, after a rise'], c: 0, why: 'Matching highs at the top of an uptrend. Matching lows after a fall make a tweezer bottom.' },
    { q: 'Do the two candles of a tweezer need opposite colours?', a: ['Yes, always', 'No: opposite colours are the classic look, but not required'], c: 1, why: 'Nison and Bulkowski only need the matching highs or lows. Opposite colours make it more striking.' },
    { q: 'Bulkowski tested tweezer tops. Price most often…', a: ['Reversed down, as the textbook says', 'Kept rising', 'Went sideways for a month'], c: 1, why: 'It acted as a bullish continuation 56% of the time. Use it only with resistance, another pattern and confirmation.' }
  ],
  'three-soldiers': [
    { q: 'Where should each white soldier open?', a: ['Above the previous high', 'Inside the previous candle\'s body', 'Below the previous low'], c: 1, why: 'Each opens within the prior body and closes higher, near its high.' },
    { q: 'The second and third soldiers shrink and grow long upper shadows. This is…', a: ['A stronger signal', 'An advance block: buyers are tiring', 'Three black crows'], c: 1, why: 'Nison\'s advance block warns that the rally is stalling.' },
    { q: 'Stop loss for three white soldiers?', a: ['Below the first soldier\'s low', 'Below the third soldier\'s open', 'No stop needed'], c: 0, why: 'Below the low of the first soldier. It is far away, so trade a smaller size.' }
  ],
  'three-inside': [
    { q: 'The first two candles of a three inside up form…', a: ['A bullish engulfing', 'A bullish harami', 'A morning star'], c: 1, why: 'Long red P1, small green P2 inside its body: a harami. P3 confirms it.' },
    { q: 'Minimum rule for P3 in three inside up (Morris, Bulkowski)?', a: ['Closes above P2\'s close', 'Closes above P1\'s high', 'Any green candle'], c: 0, why: 'A green P3 closing above P2\'s close. Closing above P1\'s open as well makes it stronger.' }
  ],
  'three-outside': [
    { q: 'Three outside up = ?', a: ['Bullish engulfing + a higher close', 'Harami + a higher close', 'Three green candles'], c: 0, why: 'An engulfing pattern followed by a candle that closes above P2\'s close.' },
    { q: 'P3 closes below P2\'s close. What do you have?', a: ['Three outside up', 'An engulfing with no follow-through', 'A kicker'], c: 1, why: 'Without the higher close it is only an engulfing pattern, and its confirmation failed.' }
  ],
  'kicker': [
    { q: 'In a bullish kicker, P2 opens…', a: ['Below P1\'s close', 'Above P1\'s open, and the gap is not filled', 'At P1\'s midpoint'], c: 1, why: 'A gap above P1\'s open that holds all session, on a tall green near-marubozu.' },
    { q: 'Does a kicker need a prior trend?', a: ['Yes, a 5% move', 'No'], c: 1, why: 'Bulkowski and TradingView: no prior trend required.' },
    { q: 'What did Bulkowski\'s large test find for the bullish kicker?', a: ['The best pattern of all', 'Rare and close to random (53%)', 'Always fails'], c: 1, why: 'Rank 100 of 103 by frequency, 53% reversal rate. Popular articles oversell it.' }
  ],
  'three-methods': [
    { q: 'Rising three methods is a…', a: ['Bullish continuation', 'Bearish reversal', 'Indecision signal'], c: 0, why: 'A pause inside an uptrend, then the trend resumes.' },
    { q: 'The small middle candles must…', a: ['Close inside the first candle\'s range', 'Make new highs', 'Be bigger than the first candle'], c: 0, why: 'They drift against the trend but stay inside P1\'s high-low range.' },
    { q: 'The last candle must close…', a: ['Above P1\'s close', 'Above P1\'s open', 'Anywhere above the middle candles'], c: 0, why: 'A close beyond the first candle\'s close (a new high in the rising version).' }
  ],
  'cup-handle': [
    { q: 'Which cup shape is wanted?', a: ['A sharp V', 'A rounded U', 'Any shape'], c: 1, why: 'A rounded U shows a base being built. V-shaped cups are rejected.' },
    { q: 'Where should the handle stay?', a: ['In the upper half of the cup', 'Below the cup\'s bottom', 'Anywhere'], c: 0, why: 'Bulkowski: the handle forms in the upper half; ideally it gives back a third of the cup or less.' },
    { q: 'Stop loss for a cup and handle breakout?', a: ['Below the cup\'s bottom', 'Below the handle low', 'At the left rim'], c: 1, why: 'Bulkowski: the handle low.' },
    { q: 'O\'Neil\'s ideal cup depth is about…', a: ['2 to 5%', '12 to 33%', '60 to 80%'], c: 1, why: '12 to 33% from the rim. Deeper cups are weaker.' }
  ],
  'triple-top': [
    { q: 'What confirms a triple top?', a: ['The third peak', 'A close below the LOWEST valley', 'A close below the first valley'], c: 1, why: 'Bulkowski: valid only once price closes below the lowest valley in the pattern.' },
    { q: 'Price closes above all three peaks. Now it is…', a: ['A failed triple top (a breakout)', 'A quadruple top', 'Still a triple top'], c: 0, why: 'It was never confirmed. A close above the peaks is a resistance breakout.' }
  ],
  'triple-bottom': [
    { q: 'Buy trigger for a triple bottom?', a: ['At the third low', 'A close above the highest peak between the lows', 'When RSI is 30'], c: 1, why: 'The mirror of the triple top rule.' },
    { q: 'Stop loss for a triple bottom?', a: ['Below the lowest of the three lows', 'At the middle peak', 'At the breakout price'], c: 0, why: 'Below the lows.' }
  ],
  'rectangle': [
    { q: 'Varsity: what marks a TRUE range breakout?', a: ['High volume and fast momentum', 'Low volume', 'A long wick'], c: 0, why: 'Low-volume breakouts are often false and fall back into the range.' },
    { q: 'Range 128 to 165. Price breaks out and you buy at 170. Varsity\'s stop?', a: ['128', '165', '160'], c: 1, why: 'The broken edge, 165.' },
    { q: 'Minimum target after a breakout from a 128 to 165 range at 165?', a: ['About 202 (165 + 37)', '170', '293'], c: 0, why: 'At least the range width (165 − 128 = 37) added to the breakout.' }
  ],
  'wedges': [
    { q: 'A rising wedge usually breaks…', a: ['Up', 'Down'], c: 1, why: 'Rising wedges are bearish (Murphy).' },
    { q: 'Both lines rise at the same rate. It is…', a: ['A rising wedge', 'A rising channel', 'A triangle'], c: 1, why: 'Parallel lines make a channel; a wedge converges.' }
  ],
  'moving-averages': [
    { q: 'Which reacts faster to new prices?', a: ['SMA', 'EMA'], c: 1, why: 'The EMA weights recent prices more.' },
    { q: 'Where do moving-average systems lose money?', a: ['Strong trends', 'Sideways markets', 'Gaps'], c: 1, why: 'Sideways markets cause whipsaws: many small losing signals.' },
    { q: 'Varsity\'s short-term crossover pair is…', a: ['9 × 21', '50 × 200', '3 × 5'], c: 0, why: '9×21 short term, 25×50 medium, 50×100 a few months, 100×200 long term.' }
  ],
  'rsi': [
    { q: 'Wilder\'s overbought and oversold levels are…', a: ['70 / 30', '80 / 20', '60 / 40'], c: 0, why: '70/30. The Varsity author personally prefers 80/20.' },
    { q: 'RSI stays above 70 for weeks in a strong uptrend. Varsity says…', a: ['Short it', 'Trade with the momentum, not against it', 'RSI is broken'], c: 1, why: 'A long stay in an extreme zone means strong momentum.' },
    { q: 'Price makes a higher high but RSI makes a lower high. This is…', a: ['Bearish divergence', 'Bullish divergence', 'A crossover'], c: 0, why: 'Momentum is fading even though price rose.' }
  ],
  'macd': [
    { q: 'MACD line = ?', a: ['12 EMA − 26 EMA', '26 EMA − 12 EMA', '9 EMA of price'], c: 0, why: 'Fast EMA minus slow EMA. The signal line is the 9 EMA of the MACD line.' },
    { q: 'MACD crosses above the signal line. That is…', a: ['Bullish', 'Bearish'], c: 0, why: 'MACD above signal is bullish. (Varsity\'s checklist line has this backwards; the author confirmed it in the comments.)' }
  ],
  'bollinger': [
    { q: 'Default Bollinger settings?', a: ['20 SMA, ±2 standard deviations', '14 EMA, ±1 SD', '50 SMA, ±3 SD'], c: 0, why: '20-period SMA with bands 2 standard deviations away.' },
    { q: 'Bollinger mean reversion works best in…', a: ['Trending markets', 'Sideways markets'], c: 1, why: 'In trends, price walks the band and fading it fails.' },
    { q: 'Bands squeeze very narrow. What does it tell you?', a: ['A big move may come; direction unknown', 'Price will go up', 'Price will go down'], c: 0, why: 'A squeeze hints at a volatility expansion, not its direction.' }
  ]
};
