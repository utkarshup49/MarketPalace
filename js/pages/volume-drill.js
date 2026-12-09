/* Volume drill (#volume-drill): real NSE days from data/examples-more.js.
   You see the chart up to the highlighted day and its volume against the
   10-day average, and pick Varsity's reading. Then the next 5 days are shown. */
(function () {
  const OPTS = ['Bullish', 'Bearish', 'Caution: weak hands buying', 'Caution: weak hands selling'];
  function spec(d, upto) {
    const cs = d.candles.slice(0, upto + 1).map(function (r) { return MP.C(r[0], r[1], r[2], r[3], r[4]); });
    return { candles: cs, height: 190, highlight: [d.day], slots: d.candles.length,
      panes: [{ kind: 'volume', title: 'Volume (orange = 10-day avg)', avg: d.avg.slice(0, upto + 1) }] };
  }
  function items() {
    const all = window.MP_VOLUME_DRILL || [];
    return MP.ui.shuffle(all).slice(0, 10).map(function (d) {
      const full = spec(d, d.candles.length - 1);
      full.labels = [{ i: d.day, text: 'This day', pos: 'above', color: '#2563eb' }];
      const up = d.chg > 0, high = d.ratio >= 1;
      return { topic: 'volume', key: 'voldrill:' + d.symbol + ':' + d.date,
        q: '<b>' + MP.ui.esc(d.symbol) + '</b>, ' + d.date + ' (shaded). Read price and volume together. Varsity\'s table says…',
        spec: spec(d, d.day), full: full, options: OPTS, correct: OPTS.indexOf(d.answer),
        explain: 'Price ' + (up ? 'rose' : 'fell') + ' <b>' + (d.chg > 0 ? '+' : '') + d.chg + '%</b> on volume <b>' + d.ratio + '×</b> the 10-day average (' + (high ? 'high' : 'low') + ' volume) → <b>' + d.answer + '</b>. ' +
          'What happened next: <b>' + (d.next5 > 0 ? '+' : '') + d.next5 + '%</b> over the next 5 sessions' +
          ((d.next5 > 0) === up ? '.' : ', against the reading. Volume raises the odds; it guarantees nothing.') +
          ' <a href="https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(d.tv) + '" target="_blank" rel="noopener">Open on TradingView</a>' };
    });
  }
  function render(main) {
    const n = (window.MP_VOLUME_DRILL || []).length;
    main.innerHTML = '<article class="topic"><h1>Volume drill</h1><p class="lead">Ten real NSE days from the last few years. Is the shaded day bullish, bearish, or a "caution" day? Use Varsity\'s table from the <a href="#volume">Volume lesson</a>: price up or down, volume above or below its 10-day average (the orange line).</p>' +
      '<p class="muted">' + n + ' real days in the pool, picked by scripts/find_more_examples.py. After each answer you see the next 5 sessions. Wrong answers go to your mistake journal.</p><div id="vgame"></div></article>';
    MP.ui.runGame(MP.ui.$('#vgame', main), items, { source: 'volume-drill', done: function (sc, k) { if (sc >= 9) MP.ui.celebrate(sc + '/' + k + ' on real volume!'); MP.ui.refresh(); } });
  }
  MP.page({ id: 'volume-drill', title: 'Volume drill', nav: 'Volume drill', order: 12, render: render });
})();
