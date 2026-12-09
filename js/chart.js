/* Tiny SVG candlestick renderer. MP.chart(spec) returns an SVG string.

   spec = {
     candles:   [{o,h,l,c,v}],             required
     highlight: [i, [a,b], ...]             candles (or ranges) to shade
     labels:    [{i, text, pos:'above'|'below', color}]
     hlines:    [{price, text, color, from, to, dash:true}]
     lines:     [{a:[i,price], b:[i,price], text, color, extend:n}]
     zones:     [{lo, hi, text, color, from, to}]
     overlays:  [{values:[], color, text}]  lines on the price pane (MAs, bands)
     fill:      {upper:[], lower:[], color} shaded area between two series
     panes:     [{kind:'volume'|'rsi'|'macd'|'line', ...}]
     height:    price pane height (default 260)
     padR:      right margin for labels (default 150)
     axis:      true to print prices on the grid lines
     lineOnly:  true to skip drawing candles (for a plain line chart via overlays)
     dim:       [from, to] candles drawn faded (e.g. the future after a reveal)
     slots:     total candle slots on the x axis (default candles.length); extra slots stay empty
   }
   The <svg> carries data-geo (JSON) so clicks can be turned into candle
   index and price: i = (x - padL) / slot - 0.5, price = hi - (y - padT) / H1 * (hi - lo). */
window.MP = window.MP || {};

MP.COLORS = {
  up: '#16a34a', down: '#e11d48', flat: '#64748b',
  hl: 'rgba(250, 204, 21, 0.22)', grid: '#e5e7eb', text: '#334155',
  blue: '#2563eb', orange: '#ea580c', purple: '#7c3aed', gray: '#64748b'
};

MP.chart = function (spec) {
  const K = MP.COLORS;
  const cs = spec.candles;
  const n = cs.length;
  const W = spec.width || 640;
  const padL = 8, padR = spec.padR != null ? spec.padR : 150, padT = 26, padB = 26;
  const plotW = W - padL - padR;
  const slot = plotW / Math.max(n, spec.slots || 0); /* spec.slots: leave empty room on the right */
  const bodyW = Math.max(2, Math.min(18, slot * 0.62));
  const H1 = spec.height || 260;
  const panes = spec.panes || [];
  const paneH = 92, gap = 14;
  const H = padT + H1 + panes.length * (paneH + gap) + padB;

  let lo = Infinity, hi = -Infinity;
  cs.forEach(function (c) { lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); });
  (spec.overlays || []).forEach(function (o) { o.values.forEach(function (v) { if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); });
  (spec.hlines || []).forEach(function (h) { lo = Math.min(lo, h.price); hi = Math.max(hi, h.price); });
  (spec.zones || []).forEach(function (z) { lo = Math.min(lo, z.lo); hi = Math.max(hi, z.hi); });
  (spec.lines || []).forEach(function (l) { lo = Math.min(lo, l.a[1], l.b[1]); hi = Math.max(hi, l.a[1], l.b[1]); });
  const pad = (hi - lo) * 0.1 || 1;
  lo -= pad; hi += pad;

  const x = function (i) { return padL + (i + 0.5) * slot; };
  const y = function (p) { return padT + (hi - p) / (hi - lo) * H1; };
  const f = function (v) { return Math.round(v * 10) / 10; };
  const esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };

  const svg = [];
  const geo = JSON.stringify({ padL: padL, padT: padT, W: W, H: H, H1: H1, slot: slot, lo: lo, hi: hi, n: n });
  svg.push('<svg viewBox="0 0 ' + W + ' ' + H + '" class="mp-chart" data-geo=\'' + geo + '\' role="img" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif">');

  // grid
  for (let g = 0; g <= 4; g++) {
    const yy = padT + g * H1 / 4;
    svg.push('<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + f(yy) + '" y2="' + f(yy) + '" stroke="' + K.grid + '" stroke-width="1"/>');
    if (spec.axis) {
      const pv = hi - g * (hi - lo) / 4;
      svg.push('<text x="' + (W - padR + 4) + '" y="' + f(yy + 4) + '" font-size="10" fill="' + K.gray + '">' + (pv >= 1000 ? Math.round(pv).toLocaleString('en-IN') : pv.toFixed(pv >= 100 ? 1 : 2)) + '</text>');
    }
  }

  // highlights
  (spec.highlight || []).forEach(function (h) {
    const a = Array.isArray(h) ? h[0] : h, b = Array.isArray(h) ? h[1] : h;
    svg.push('<rect x="' + f(x(a) - slot / 2) + '" y="' + padT + '" width="' + f((b - a + 1) * slot) + '" height="' + H1 + '" fill="' + K.hl + '"/>');
  });

  // zones
  (spec.zones || []).forEach(function (z) {
    const x1 = z.from != null ? x(z.from) - slot / 2 : padL, x2 = z.to != null ? x(z.to) + slot / 2 : W - padR;
    const col = z.color || K.blue;
    svg.push('<rect x="' + f(x1) + '" y="' + f(y(z.hi)) + '" width="' + f(x2 - x1) + '" height="' + f(y(z.lo) - y(z.hi)) + '" fill="' + col + '" opacity="0.12"/>');
    if (z.text) svg.push('<text x="' + f(x2 + 4) + '" y="' + f((y(z.hi) + y(z.lo)) / 2 + 4) + '" font-size="11" fill="' + col + '">' + esc(z.text) + '</text>');
  });

  // fill between two series
  if (spec.fill) {
    const up = spec.fill.upper, dn = spec.fill.lower, pts = [];
    for (let i = 0; i < n; i++) if (up[i] != null) pts.push(f(x(i)) + ',' + f(y(up[i])));
    for (let i = n - 1; i >= 0; i--) if (dn[i] != null) pts.push(f(x(i)) + ',' + f(y(dn[i])));
    svg.push('<polygon points="' + pts.join(' ') + '" fill="' + (spec.fill.color || K.blue) + '" opacity="0.08"/>');
  }

  // overlays
  (spec.overlays || []).forEach(function (o) {
    svg.push(MP._poly(o.values, x, y, o.color || K.blue, o.dash));
    if (o.text) {
      let li = o.values.length - 1; while (li > 0 && o.values[li] == null) li--;
      svg.push('<text x="' + f(W - padR + 4) + '" y="' + f(y(o.values[li]) + 4) + '" font-size="11" fill="' + (o.color || K.blue) + '">' + esc(o.text) + '</text>');
    }
  });

  // candles
  const dim = spec.dim || [Infinity, -1];
  if (!spec.lineOnly) cs.forEach(function (c, i) {
    const col = c.c > c.o ? K.up : c.c < c.o ? K.down : K.flat;
    const top = y(Math.max(c.o, c.c)), bot = y(Math.min(c.o, c.c));
    if (i === dim[0]) svg.push('<g opacity="0.45">');
    svg.push('<line x1="' + f(x(i)) + '" x2="' + f(x(i)) + '" y1="' + f(y(c.h)) + '" y2="' + f(y(c.l)) + '" stroke="' + col + '" stroke-width="1.4"/>');
    svg.push('<rect x="' + f(x(i) - bodyW / 2) + '" y="' + f(top) + '" width="' + f(bodyW) + '" height="' + f(Math.max(1.2, bot - top)) + '" fill="' + col + '"/>');
    if (i === Math.min(dim[1], n - 1)) svg.push('</g>');
  });

  // horizontal lines
  (spec.hlines || []).forEach(function (h) {
    const x1 = h.from != null ? x(h.from) - slot / 2 : padL, x2 = h.to != null ? x(h.to) + slot / 2 : W - padR;
    const col = h.color || K.gray;
    svg.push('<line x1="' + f(x1) + '" x2="' + f(x2) + '" y1="' + f(y(h.price)) + '" y2="' + f(y(h.price)) + '" stroke="' + col + '" stroke-width="1.4"' + (h.dash === false ? '' : ' stroke-dasharray="5 4"') + '/>');
    if (h.text) {
      if (h.to != null) svg.push('<line x1="' + f(x2) + '" x2="' + (W - padR) + '" y1="' + f(y(h.price)) + '" y2="' + f(y(h.price)) + '" stroke="' + col + '" stroke-width="0.8" stroke-dasharray="1 3"/>');
      svg.push('<text x="' + f(W - padR + 4) + '" y="' + f(y(h.price) + 4) + '" font-size="11" fill="' + col + '">' + esc(h.text) + '</text>');
    }
  });

  // sloped lines
  (spec.lines || []).forEach(function (l) {
    let [i1, p1] = l.a, [i2, p2] = l.b;
    if (l.extend) { const s = (p2 - p1) / (i2 - i1); p2 = p2 + s * l.extend; i2 = i2 + l.extend; }
    const col = l.color || K.blue;
    svg.push('<line x1="' + f(x(i1)) + '" x2="' + f(x(i2)) + '" y1="' + f(y(p1)) + '" y2="' + f(y(p2)) + '" stroke="' + col + '" stroke-width="1.6"' + (l.dash ? ' stroke-dasharray="5 4"' : '') + '/>');
    if (l.text) svg.push('<text x="' + f(Math.min(x(i2) + 4, W - padR + 4)) + '" y="' + f(y(p2) + 4) + '" font-size="11" fill="' + col + '">' + esc(l.text) + '</text>');
  });

  // labels
  (spec.labels || []).forEach(function (lb) {
    const c = cs[lb.i];
    const col = lb.color || K.text;
    if (lb.pos === 'below') {
      const yy = y(c.l) + 6;
      svg.push('<path d="M' + f(x(lb.i)) + ' ' + f(yy) + ' l-4 7 h8 z" fill="' + col + '"/>');
      svg.push('<text x="' + f(x(lb.i)) + '" y="' + f(yy + 19) + '" font-size="11" text-anchor="middle" fill="' + col + '" font-weight="600">' + esc(lb.text) + '</text>');
    } else {
      const yy = y(c.h) - 6;
      svg.push('<path d="M' + f(x(lb.i)) + ' ' + f(yy) + ' l-4 -7 h8 z" fill="' + col + '"/>');
      svg.push('<text x="' + f(x(lb.i)) + '" y="' + f(yy - 11) + '" font-size="11" text-anchor="middle" fill="' + col + '" font-weight="600">' + esc(lb.text) + '</text>');
    }
  });

  // sub panes
  let top = padT + H1 + gap;
  panes.forEach(function (p) {
    svg.push(MP._pane(p, cs, top, paneH, x, slot, bodyW, W, padL, padR, f, esc));
    top += paneH + gap;
  });

  svg.push('</svg>');
  return svg.join('');
};

MP._poly = function (vals, x, y, col, dash, width) {
  const segs = []; let cur = [];
  vals.forEach(function (v, i) {
    if (v == null) { if (cur.length) segs.push(cur); cur = []; return; }
    cur.push((Math.round(x(i) * 10) / 10) + ',' + (Math.round(y(v) * 10) / 10));
  });
  if (cur.length) segs.push(cur);
  return segs.map(function (s) {
    return '<polyline points="' + s.join(' ') + '" fill="none" stroke="' + col + '" stroke-width="' + (width || 1.6) + '"' + (dash ? ' stroke-dasharray="5 4"' : '') + '/>';
  }).join('');
};

MP._pane = function (p, cs, top, h, x, slot, bodyW, W, padL, padR, f, esc) {
  const K = MP.COLORS;
  const out = [];
  let lo, hi;
  if (p.kind === 'rsi') { lo = 0; hi = 100; }
  else if (p.kind === 'volume') { lo = 0; hi = Math.max.apply(null, cs.map(function (c) { return c.v || 0; })) * 1.1; }
  else {
    const all = [].concat(p.values || [], p.macd || [], p.signal || [], p.hist || []).filter(function (v) { return v != null; });
    lo = Math.min.apply(null, all); hi = Math.max.apply(null, all);
    if (p.kind === 'macd') { const m = Math.max(Math.abs(lo), Math.abs(hi)); lo = -m; hi = m; }
    const pd = (hi - lo) * 0.1 || 1; lo -= pd; hi += pd;
  }
  const y = function (v) { return top + (hi - v) / (hi - lo) * h; };
  out.push('<rect x="' + padL + '" y="' + top + '" width="' + (W - padL - padR) + '" height="' + h + '" fill="#f8fafc" stroke="' + K.grid + '"/>');
  out.push('<text x="' + (padL + 4) + '" y="' + (top + 12) + '" font-size="11" fill="' + K.gray + '">' + esc(p.title || p.kind.toUpperCase()) + '</text>');

  const level = function (v, col, txt) {
    out.push('<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + f(y(v)) + '" y2="' + f(y(v)) + '" stroke="' + (col || K.gray) + '" stroke-dasharray="4 4"/>');
    out.push('<text x="' + (W - padR + 4) + '" y="' + f(y(v) + 4) + '" font-size="11" fill="' + (col || K.gray) + '">' + esc(txt != null ? txt : v) + '</text>');
  };

  if (p.kind === 'volume') {
    cs.forEach(function (c, i) {
      const col = c.c >= c.o ? K.up : K.down;
      out.push('<rect x="' + f(x(i) - bodyW / 2) + '" y="' + f(y(c.v)) + '" width="' + f(bodyW) + '" height="' + f(y(0) - y(c.v)) + '" fill="' + col + '" opacity="0.55"/>');
    });
    if (p.avg) out.push(MP._poly(p.avg, x, y, K.orange, true));
  } else if (p.kind === 'rsi') {
    (p.levels || [30, 70]).forEach(function (v) { level(v); });
    out.push(MP._poly(p.values, x, y, K.purple));
  } else if (p.kind === 'macd') {
    level(0, K.gray, '0');
    p.hist.forEach(function (v, i) {
      if (v == null) return;
      out.push('<rect x="' + f(x(i) - bodyW / 2) + '" y="' + f(Math.min(y(v), y(0))) + '" width="' + f(bodyW) + '" height="' + f(Math.abs(y(v) - y(0))) + '" fill="' + (v >= 0 ? K.up : K.down) + '" opacity="0.45"/>');
    });
    out.push(MP._poly(p.macd, x, y, K.blue));
    out.push(MP._poly(p.signal, x, y, K.orange));
    out.push('<text x="' + (W - padR + 4) + '" y="' + (top + 24) + '" font-size="11" fill="' + K.blue + '">MACD</text>');
    out.push('<text x="' + (W - padR + 4) + '" y="' + (top + 38) + '" font-size="11" fill="' + K.orange + '">Signal</text>');
  } else {
    out.push(MP._poly(p.values, x, y, p.color || K.blue));
  }
  (p.lines || []).forEach(function (l) {
    out.push('<line x1="' + f(x(l.a[0])) + '" x2="' + f(x(l.b[0])) + '" y1="' + f(y(l.a[1])) + '" y2="' + f(y(l.b[1])) + '" stroke="' + (l.color || K.orange) + '" stroke-width="1.8"/>');
  });
  (p.marks || []).forEach(function (m) {
    out.push('<circle cx="' + f(x(m.i)) + '" cy="' + f(y(m.v)) + '" r="4" fill="none" stroke="' + (m.color || K.text) + '" stroke-width="1.6"/>');
    if (m.text) out.push('<text x="' + f(x(m.i)) + '" y="' + f(y(m.v) - 8) + '" font-size="10" text-anchor="middle" fill="' + (m.color || K.text) + '">' + esc(m.text) + '</text>');
  });
  return out.join('');
};
