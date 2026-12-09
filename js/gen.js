/* Helpers that build SYNTHETIC candles for the textbook diagrams.
   These are drawings, not market data. Real examples live in data/examples.js. */
window.MP = window.MP || {};
/* Extra pages in their own files (js/pages/*.js): MP.page({ id, title, nav: 'Sidebar label', order,
   badge: fn -> short text, render: function (mainEl, args) {} }). Route is #<id> or #<id>/<arg>/... */
MP.pages = MP.pages || {};
MP.page = function (p) { MP.pages[p.id] = p; };

MP.rng = function (seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
};

/* A single hand-made candle. */
MP.C = function (o, h, l, c, v) { return { o: o, h: h, l: l, c: c, v: v }; };

/* Walk through waypoints [[index, price], ...] and return candles.
   opts.noise: random size of each close around the path (price units)
   opts.wick:  max wick size (price units)
   opts.seed:  random seed so the drawing is always the same
   opts.vol:   function(i, n) -> volume, or a number
   Candles at waypoint indexes close exactly on the waypoint price.
   Candle i sits at waypoint index i. */
MP.path = function (points, opts) {
  opts = opts || {};
  const r = MP.rng(opts.seed || 11);
  const n = points[points.length - 1][0];
  const waypoint = {};
  points.forEach(function (p) { waypoint[p[0]] = p[1]; });
  const out = [];
  let prev = opts.start != null ? opts.start : points[0][1];
  for (let i = 0; i <= n; i++) {
    let k = 0;
    while (k < points.length - 2 && points[k + 1][0] < i) k++;
    const x0 = points[k][0], y0 = points[k][1], x1 = points[k + 1][0], y1 = points[k + 1][1];
    const target = y0 + (y1 - y0) * (i - x0) / (x1 - x0);
    const noise = opts.noise != null ? opts.noise : 1;
    const c = waypoint[i] != null ? waypoint[i] : target + (r() - 0.5) * 2 * noise;
    const o = i === 0 && opts.start == null ? c - (y1 - y0) / (x1 - x0) : prev + (r() - 0.5) * noise * 0.3;
    const wick = opts.wick != null ? opts.wick : noise;
    const h = Math.max(o, c) + r() * wick;
    const l = Math.min(o, c) - r() * wick;
    let v = typeof opts.vol === 'function' ? opts.vol(i, n) : (opts.vol || 100);
    v = v * (0.8 + r() * 0.4);
    out.push(MP.C(o, h, l, c, v));
    prev = c;
  }
  return out;
};

/* Shortcut: straight trend of n candles from -> to (last close = to). */
MP.trend = function (from, to, n, opts) {
  return MP.path([[0, from], [n - 1, to]], opts);
};

/* Line through the highs ('h') or lows ('l') of two candles. */
MP.thru = function (cs, i1, i2, key, extra) {
  const l = { a: [i1, cs[i1][key]], b: [i2, cs[i2][key]] };
  if (extra) for (const k in extra) l[k] = extra[k];
  return l;
};

/* Index of the highest high / lowest low between a and b (inclusive). */
MP.argmax = function (cs, a, b) { let m = a; for (let i = a; i <= b; i++) if (cs[i].h > cs[m].h) m = i; return m; };
MP.argmin = function (cs, a, b) { let m = a; for (let i = a; i <= b; i++) if (cs[i].l < cs[m].l) m = i; return m; };

/* Join several candle arrays. */
MP.join = function () { return [].concat.apply([], arguments); };

/* Close of the last candle of an array. */
MP.last = function (arr) { return arr[arr.length - 1].c; };
