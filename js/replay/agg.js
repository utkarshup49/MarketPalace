/* Bar Replay: time buckets and aggregation from a smaller timeframe to a bigger one.
   Used by the page (timeframe switch mid-replay) and scripts/build_replay.js.
   kind: 'crypto' (24/7, UTC buckets, weeks start Monday 00:00 UTC),
         'nse' (IST session 09:15-15:30; 4h = 09:15-13:15 and 13:15-15:30),
         'fut' (daily bars, weeks start Monday UTC). */
(function (root) {
  'use strict';
  const SEC = { '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '1w': 604800 };
  const ORDER = ['5m', '15m', '1h', '4h', '1d', '1w'];
  const MON = 4 * 86400; /* 1970-01-05 was a Monday */
  function weekStart(t) { return Math.floor((t - MON) / 604800) * 604800 + MON; }

  function bucket(t, tf, kind) {
    if (kind === 'nse') {
      const ist = t + 19800, day = Math.floor(ist / 86400) * 86400, m = (ist - day) / 60;
      if (tf === '1w') return weekStart(day) - 19800 + 555 * 60;
      if (tf === '1d') return day - 19800 + 555 * 60;
      let s;
      if (tf === '4h') s = m < 795 ? 555 : 795;
      else { const z = SEC[tf] / 60; s = 555 + Math.floor((m - 555) / z) * z; }
      return day + s * 60 - 19800;
    }
    if (tf === '1w') return weekStart(t);
    return Math.floor(t / SEC[tf]) * SEC[tf];
  }

  /* Aggregate bars (oldest first) into tf buckets. The last bucket may be partial. */
  function aggregate(cs, tf, kind) {
    const out = []; let cur = null, key = null;
    for (const c of cs) {
      const k = bucket(c.t, tf, kind);
      if (k !== key) { cur = { t: k, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v || 0 }; out.push(cur); key = k; }
      else { cur.h = Math.max(cur.h, c.h); cur.l = Math.min(cur.l, c.l); cur.c = c.c; cur.v += c.v || 0; }
    }
    return out;
  }

  const api = { SEC: SEC, ORDER: ORDER, bucket: bucket, aggregate: aggregate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.MP = root.MP || {}; root.MP.replayAgg = api; }
})(this);
