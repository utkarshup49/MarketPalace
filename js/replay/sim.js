/* Bar Replay trade simulation (pure, also used by scripts/test_replay_detect.js).
   order: {dir:'long'|'short', type:'market'|'limit'|'stop', entry, stop, target, expiry}
   bars:  the bars AFTER the call, oldest first.
   Fill rules:
   - market: the next bar's open.
   - limit (buy below / sell above the price at the call): fills when price trades to the
     entry; a gap past it fills at the open (better price).
   - stop (buy above / sell below): fills when price trades through the entry; a gap past
     it fills at the open (worse price).
   - not filled within `expiry` bars -> cancelled, 0 R.
   Exits: stop or target touched. If one bar touches both (or the fill bar touches the
   stop), the stop counts. A gap past the stop exits at the open (can be worse than -1 R).
   Still open at the end -> closed at the last close (marked "open at end").
   R = profit / (entry - stop) distance at the planned entry. */
(function (root) {
  'use strict';
  function run(order, bars) {
    const L = order.dir === 'long', risk = Math.abs(order.entry - order.stop);
    let fill = null, fillI = -1;
    const res = { filled: false, exit: null, exitI: -1, how: 'not filled', r: 0 };
    if (!risk) return res;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      if (fill === null) {
        if (i >= (order.expiry || 1e9)) { res.how = 'cancelled (not filled in ' + order.expiry + ' bars)'; return res; }
        if (order.type === 'market') fill = b.o;
        else if (order.type === 'limit') { if (L ? b.l <= order.entry : b.h >= order.entry) fill = L ? Math.min(b.o, order.entry) : Math.max(b.o, order.entry); }
        else if (L ? b.h >= order.entry : b.l <= order.entry) fill = L ? Math.max(b.o, order.entry) : Math.min(b.o, order.entry);
        if (fill === null) continue;
        fillI = i; res.filled = true; res.fill = fill; res.fillI = i;
        /* on the fill bar, only a stop/target beyond the fill can be hit */
      }
      const hitStop = L ? b.l <= order.stop : b.h >= order.stop;
      const hitTgt = order.target != null && (L ? b.h >= order.target : b.l <= order.target);
      if (hitStop && (i > fillI || (L ? fill > order.stop : fill < order.stop))) {
        const px = i > fillI && (L ? b.o < order.stop : b.o > order.stop) ? b.o : order.stop;
        return finish(res, px, i, 'stop');
      }
      if (hitTgt && (i > fillI || (L ? fill < order.target : fill > order.target))) {
        const px = i > fillI && (L ? b.o > order.target : b.o < order.target) ? b.o : order.target;
        return finish(res, px, i, 'target');
      }
    }
    if (fill !== null && bars.length) return finish(res, bars[bars.length - 1].c, bars.length - 1, 'open at end');
    return res;
    function finish(r, px, i, how) {
      r.exit = px; r.exitI = i; r.how = how;
      r.r = ((L ? px - fill : fill - px)) / risk;
      return r;
    }
  }
  const api = { run: run };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.MP = root.MP || {}; root.MP.replaySim = api; }
})(this);
