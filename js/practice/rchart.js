/* Interactive candlestick chart on <canvas> for the bar replay.
   - Drag (or swipe) to scroll back in time, mouse wheel or pinch to zoom,
     double-click to jump back to "now". It never shows candles past the last
     one it was given, so the replay cannot be peeked ahead.
   - Crosshair with the candle's open, high, low, close and volume.
   - Overlays (moving averages, bands), sub-panes (RSI, MACD), volume.
   - Drawings: horizontal line, trendline, Fibonacci retracement, zone (rectangle).
     Drawing points are stored as {t: time in ms, p: price}, so they stay in
     place when you switch timeframe.

   const ch = MP.RChart(hostEl, { onAdd(drawing), onErase(index), hidden });
   ch.setData({ candles:[{ts,o,h,l,c,v}], intraday, overlays:[{values,color,dash,width}],
                fills:[{upper,lower,color}], panes:[{type:'rsi'|'macd', ...}], volume:true,
                hlines:[{price,color,text}], markers:[{ts,text,color,below}], legend:[{text,color}], drawings:[...] });
   ch.setTool('pan'|'h'|'trend'|'fib'|'rect'|'erase'); ch.reset(); */
window.MP = window.MP || {};
(function () {
  const FIBS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const IST = 330 * 60000;
  function ist(ts) { return new Date(ts + IST); } /* read with getUTC* */
  function fmtP(p) { const a = Math.abs(p); return a >= 1000 ? p.toLocaleString('en-IN', { maximumFractionDigits: 1 }) : p.toFixed(2); }
  function fmtV(v) { return v >= 1e7 ? (v / 1e7).toFixed(2) + ' Cr' : v >= 1e5 ? (v / 1e5).toFixed(2) + ' L' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : String(Math.round(v)); }

  MP.RChart = function (host, opts) {
    opts = opts || {};
    host.innerHTML = '';
    host.classList.add('rchart');
    const cv = document.createElement('canvas');
    host.appendChild(cv);
    const ctx = cv.getContext('2d');
    let D = { candles: [] };
    let view = { right: null, count: 90 };
    let tool = 'pan', pending = null, hover = null, drag = null;
    const pointers = {};
    let W = 0, H = 0, dpr = 1, L = null;

    function colors() {
      const cs = getComputedStyle(document.documentElement);
      const g = function (k, d) { return (cs.getPropertyValue(k) || '').trim() || d; };
      const dark = document.documentElement.dataset.theme === 'dark';
      return { bg: g('--card', '#fff'), ink: g('--ink', '#0f172a'), muted: g('--muted', '#64748b'), line: g('--line', '#e2e8f0'),
        up: dark ? '#22c55e' : '#16a34a', down: dark ? '#f43f5e' : '#e11d48', draw: dark ? '#fbbf24' : '#d97706', cross: dark ? '#94a3b8' : '#64748b', dark: dark };
    }

    /* ---------- geometry ---------- */
    function layout() {
      const n = D.candles.length;
      const axisW = W < 500 ? 54 : 64, timeH = 20;
      const panes = D.panes || [];
      const ph = W < 500 ? 64 : 82, gap = 6;
      const priceH = Math.max(120, H - timeH - panes.length * (ph + gap));
      const plotW = W - axisW;
      const count = Math.max(10, Math.min(view.count, 600));
      const maxRight = n - 1 + Math.round(count * 0.08) + 2;
      if (view.right == null) view.right = maxRight;
      view.right = Math.min(view.right, maxRight);
      view.right = Math.max(view.right, Math.min(n - 1, count * 0.4));
      const slot = plotW / count, left = view.right - count + 1;
      const i0 = Math.max(0, Math.floor(left)), i1 = Math.min(n - 1, Math.ceil(view.right));
      let lo = Infinity, hi = -Infinity, vmax = 0;
      for (let i = i0; i <= i1; i++) {
        const c = D.candles[i]; lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); vmax = Math.max(vmax, c.v || 0);
        (D.overlays || []).forEach(function (o) { const v = o.values[i]; if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
      }
      (D.hlines || []).forEach(function (h) { if (h.price > lo * 0.85 && h.price < hi * 1.15) { lo = Math.min(lo, h.price); hi = Math.max(hi, h.price); } });
      if (!isFinite(lo)) { lo = 0; hi = 1; }
      const pad = (hi - lo) * 0.08 || hi * 0.01 || 1; lo -= pad; hi += pad;
      const paneTops = []; let top = priceH + gap;
      panes.forEach(function () { paneTops.push(top); top += ph + gap; });
      L = { n: n, axisW: axisW, timeH: timeH, priceH: priceH, ph: ph, plotW: plotW, slot: slot, left: left, i0: i0, i1: i1, lo: lo, hi: hi, vmax: vmax, paneTops: paneTops, count: count };
      return L;
    }
    function X(i) { return (i - L.left) * L.slot + L.slot / 2; }
    function Y(p) { return (L.hi - p) / (L.hi - L.lo) * L.priceH; }
    function P(y) { return L.hi - y / L.priceH * (L.hi - L.lo); }
    function I(x) { return Math.round(x / L.slot - 0.5 + L.left); }
    /* candle index for a time: the last candle that starts at or before t */
    function idxOf(t) {
      const cs = D.candles; let a = 0, b = cs.length - 1;
      if (!cs.length) return 0;
      if (t <= cs[0].ts) return 0;
      if (t >= cs[b].ts) return b;
      while (a < b) { const m = (a + b + 1) >> 1; if (cs[m].ts <= t) a = m; else b = m - 1; }
      return a;
    }

    /* ---------- drawing ---------- */
    function draw() {
      if (!W) return;
      const K = colors();
      layout();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = K.bg; ctx.fillRect(0, 0, W, H);
      ctx.font = '11px system-ui, sans-serif'; ctx.textBaseline = 'middle';
      const cs = D.candles;
      if (!cs.length) return;

      /* price grid + axis */
      const step = niceStep((L.hi - L.lo) / Math.max(3, Math.floor(L.priceH / 50)));
      ctx.strokeStyle = K.line; ctx.lineWidth = 1; ctx.fillStyle = K.muted; ctx.textAlign = 'left';
      for (let p = Math.ceil(L.lo / step) * step; p <= L.hi; p += step) {
        const y = Math.round(Y(p)) + 0.5;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(L.plotW, y); ctx.stroke();
        ctx.fillText(fmtP(p), L.plotW + 5, y);
      }
      /* time axis */
      timeAxis(K);

      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, L.plotW, L.priceH); ctx.clip();
      /* volume */
      if (D.volume && L.vmax) {
        const vh = L.priceH * 0.18;
        for (let i = L.i0; i <= L.i1; i++) {
          const c = cs[i], h = (c.v || 0) / L.vmax * vh;
          ctx.fillStyle = c.c >= c.o ? K.up : K.down; ctx.globalAlpha = 0.22;
          ctx.fillRect(X(i) - L.slot * 0.35, L.priceH - h, Math.max(1, L.slot * 0.7), h);
        }
        ctx.globalAlpha = 1;
      }
      /* fills */
      (D.fills || []).forEach(function (f) {
        ctx.beginPath(); let started = false;
        for (let i = L.i0; i <= L.i1; i++) if (f.upper[i] != null) { if (!started) { ctx.moveTo(X(i), Y(f.upper[i])); started = true; } else ctx.lineTo(X(i), Y(f.upper[i])); }
        for (let i = L.i1; i >= L.i0; i--) if (f.lower[i] != null) ctx.lineTo(X(i), Y(f.lower[i]));
        ctx.closePath(); ctx.fillStyle = f.color; ctx.globalAlpha = 0.07; ctx.fill(); ctx.globalAlpha = 1;
      });
      /* candles */
      const bw = Math.max(1, Math.min(14, L.slot * 0.66));
      for (let i = L.i0; i <= L.i1; i++) {
        const c = cs[i], col = c.c >= c.o ? K.up : K.down, x = Math.round(X(i)) + 0.5;
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, Y(c.h)); ctx.lineTo(x, Y(c.l)); ctx.stroke();
        const y1 = Y(Math.max(c.o, c.c)), y2 = Y(Math.min(c.o, c.c));
        ctx.fillRect(x - bw / 2, y1, bw, Math.max(1, y2 - y1));
      }
      /* overlays */
      (D.overlays || []).forEach(function (o) { line(o.values, Y, o.color, o.width || 1.4, o.dash, o.step); });
      /* position / order lines */
      (D.hlines || []).forEach(function (h) {
        const y = Y(h.price); ctx.strokeStyle = h.color; ctx.lineWidth = 1.2; ctx.setLineDash(h.dash === false ? [] : [6, 4]);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(L.plotW, y); ctx.stroke(); ctx.setLineDash([]);
        if (h.text) { ctx.fillStyle = h.color; ctx.textAlign = 'right'; ctx.fillText(h.text, L.plotW - 4, y - 8); }
      });
      /* markers */
      (D.markers || []).forEach(function (m) {
        const i = idxOf(m.ts); if (i < L.i0 || i > L.i1) return;
        const c = cs[i], x = X(i), y = m.below ? Y(c.l) + 12 : Y(c.h) - 12;
        ctx.fillStyle = m.color; ctx.beginPath();
        if (m.below) { ctx.moveTo(x, y - 7); ctx.lineTo(x - 5, y + 1); ctx.lineTo(x + 5, y + 1); } else { ctx.moveTo(x, y + 7); ctx.lineTo(x - 5, y - 1); ctx.lineTo(x + 5, y - 1); }
        ctx.fill(); ctx.textAlign = 'center'; ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.fillText(m.text, x, m.below ? y + 9 : y - 9); ctx.font = '11px system-ui, sans-serif';
      });
      /* user drawings */
      (D.drawings || []).forEach(function (d) { drawShape(d, K, false); });
      if (pending && hover) drawShape({ type: pending.type, pts: [pending.pt, { t: cs[Math.min(L.n - 1, Math.max(0, hover.i))].ts, p: hover.p }] }, K, true);
      ctx.restore();

      /* axis labels for lines */
      (D.hlines || []).forEach(function (h) { axisTag(Y(h.price), fmtP(h.price), h.color, '#fff'); });
      const last = cs[L.n - 1];
      axisTag(Y(last.c), fmtP(last.c), last.c >= last.o ? K.up : K.down, '#fff');

      /* sub panes */
      (D.panes || []).forEach(function (p, k) { pane(p, L.paneTops[k], K); });

      /* crosshair */
      if (hover && hover.i >= 0 && hover.i < L.n && !drag) {
        const x = Math.round(X(hover.i)) + 0.5;
        ctx.strokeStyle = K.cross; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H - L.timeH); ctx.stroke();
        if (hover.y < L.priceH) { ctx.beginPath(); ctx.moveTo(0, hover.y); ctx.lineTo(L.plotW, hover.y); ctx.stroke(); }
        ctx.setLineDash([]);
        if (hover.y < L.priceH) axisTag(hover.y, fmtP(hover.p), K.ink, K.bg);
        const tl = timeLabel(cs[hover.i].ts, true);
        ctx.font = '11px system-ui, sans-serif';
        const tw = ctx.measureText(tl).width + 10;
        ctx.fillStyle = K.ink; ctx.fillRect(Math.min(L.plotW - tw, Math.max(0, x - tw / 2)), H - L.timeH, tw, L.timeH);
        ctx.fillStyle = K.bg; ctx.textAlign = 'center'; ctx.fillText(tl, Math.min(L.plotW - tw / 2, Math.max(tw / 2, x)), H - L.timeH / 2);
      }
      legend(K);
    }
    function line(vals, Yf, col, w, dash, stepped) {
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash ? [5, 4] : []);
      ctx.beginPath(); let on = false;
      for (let i = Math.max(0, L.i0 - 1); i <= Math.min(L.n - 1, L.i1 + 1); i++) {
        const v = vals[i];
        if (v == null || (stepped && i > 0 && stepped[i] !== stepped[i - 1])) { if (v == null) { on = false; continue; } on = false; }
        if (!on) { ctx.moveTo(X(i), Yf(v)); on = true; } else ctx.lineTo(X(i), Yf(v));
      }
      ctx.stroke(); ctx.setLineDash([]);
    }
    function axisTag(y, text, bg, fg) {
      if (y < 0 || y > L.priceH) return;
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = bg; ctx.fillRect(L.plotW, y - 8, L.axisW, 16);
      ctx.fillStyle = fg; ctx.textAlign = 'left'; ctx.fillText(text, L.plotW + 4, y);
    }
    function niceStep(raw) {
      const p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
      return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
    }
    function timeLabel(ts, full) {
      const d = ist(ts), dm = d.getUTCDate() + ' ' + MON[d.getUTCMonth()];
      const yr = opts.hidden && opts.hidden() ? '' : ' \'' + String(d.getUTCFullYear()).slice(2);
      if (D.intraday) { const hm = String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); return full ? dm + yr + ' ' + hm : hm; }
      return dm + yr;
    }
    function timeAxis(K) {
      const cs = D.candles, y = H - L.timeH;
      ctx.strokeStyle = K.line; ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke();
      ctx.fillStyle = K.muted; ctx.textAlign = 'center';
      const every = Math.max(1, Math.ceil(80 / L.slot));
      let lastX = -999;
      for (let i = L.i0; i <= L.i1; i++) {
        const prev = cs[i - 1]; if (!prev) continue;
        const a = ist(prev.ts), b = ist(cs[i].ts);
        let lab = null;
        if (D.intraday) { if (a.getUTCDate() !== b.getUTCDate()) lab = b.getUTCDate() + ' ' + MON[b.getUTCMonth()]; }
        else if (a.getUTCMonth() !== b.getUTCMonth()) lab = b.getUTCMonth() === 0 && !(opts.hidden && opts.hidden()) ? String(b.getUTCFullYear()) : MON[b.getUTCMonth()];
        if (!lab && i % every === 0 && L.slot * every > 60 && D.intraday) lab = timeLabel(cs[i].ts);
        const x = X(i);
        if (lab && x - lastX > 56 && x < L.plotW - 20) { ctx.fillText(lab, x, y + L.timeH / 2); lastX = x; ctx.strokeStyle = K.line; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, y); ctx.stroke(); ctx.globalAlpha = 1; }
      }
    }
    function legend(K) {
      const cs = D.candles, i = hover && hover.i >= 0 && hover.i < L.n ? hover.i : L.n - 1, c = cs[i], p = cs[i - 1];
      ctx.font = '11.5px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      const chg = p ? (c.c - p.c) / p.c * 100 : 0;
      const parts = [['O', c.o], ['H', c.h], ['L', c.l], ['C', c.c]];
      let x = 6; const y = 5;
      const put = function (t, col) { ctx.fillStyle = K.bg; ctx.globalAlpha = 0.75; const w = ctx.measureText(t).width; ctx.fillRect(x - 2, y - 1, w + 4, 15); ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.fillText(t, x, y); x += w + 6; };
      parts.forEach(function (q) { put(q[0] + ' ' + fmtP(q[1]), c.c >= c.o ? K.up : K.down); });
      put((chg >= 0 ? '+' : '') + chg.toFixed(2) + '%', chg >= 0 ? K.up : K.down);
      if (D.volume) put('Vol ' + fmtV(c.v || 0), K.muted);
      let ly = 22;
      (D.legend || []).forEach(function (lg) {
        const t = lg.text; ctx.fillStyle = K.bg; ctx.globalAlpha = 0.75; const w = ctx.measureText(t).width; ctx.fillRect(4, ly - 1, w + 4, 15); ctx.globalAlpha = 1;
        ctx.fillStyle = lg.color; ctx.fillText(t, 6, ly); ly += 15;
      });
      ctx.textBaseline = 'middle';
    }
    function pane(p, top, K) {
      const h = L.ph;
      ctx.save(); ctx.translate(0, top);
      ctx.strokeStyle = K.line; ctx.strokeRect(0.5, 0.5, L.plotW - 1, h - 1);
      let lo, hi;
      if (p.type === 'rsi') { lo = 0; hi = 100; }
      else {
        lo = Infinity; hi = -Infinity;
        for (let i = L.i0; i <= L.i1; i++) [p.macd, p.signal, p.hist].forEach(function (a) { if (a && a[i] != null) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } });
        if (!isFinite(lo)) { lo = -1; hi = 1; }
        const m = Math.max(Math.abs(lo), Math.abs(hi)) * 1.1 || 1; lo = -m; hi = m;
      }
      const Yp = function (v) { return (hi - v) / (hi - lo) * h; };
      ctx.beginPath(); ctx.rect(0, 0, L.plotW, h); ctx.save(); ctx.clip();
      if (p.type === 'rsi') {
        [p.lo || 30, p.hi || 70].forEach(function (v) { ctx.strokeStyle = K.muted; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(0, Yp(v)); ctx.lineTo(L.plotW, Yp(v)); ctx.stroke(); ctx.setLineDash([]); });
        line(p.values, Yp, p.color || '#7c3aed', 1.4);
      } else {
        ctx.strokeStyle = K.muted; ctx.beginPath(); ctx.moveTo(0, Yp(0)); ctx.lineTo(L.plotW, Yp(0)); ctx.stroke();
        for (let i = L.i0; i <= L.i1; i++) { const v = p.hist[i]; if (v == null) continue; ctx.fillStyle = v >= 0 ? K.up : K.down; ctx.globalAlpha = 0.45; ctx.fillRect(X(i) - L.slot * 0.33, Math.min(Yp(v), Yp(0)), Math.max(1, L.slot * 0.66), Math.abs(Yp(v) - Yp(0))); }
        ctx.globalAlpha = 1;
        line(p.macd, Yp, '#2563eb', 1.3); line(p.signal, Yp, '#ea580c', 1.3);
      }
      ctx.restore();
      ctx.fillStyle = K.muted; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(p.title || '', 5, 3); ctx.textBaseline = 'middle';
      if (p.type === 'rsi') { ctx.fillText('70', L.plotW + 5, Yp(70)); ctx.fillText('30', L.plotW + 5, Yp(30)); }
      const i = hover && hover.i >= 0 && hover.i < L.n ? hover.i : L.n - 1;
      const val = p.type === 'rsi' ? (p.values[i] != null ? p.values[i].toFixed(1) : '') : (p.macd[i] != null ? p.macd[i].toFixed(2) + ' / ' + (p.signal[i] != null ? p.signal[i].toFixed(2) : '') : '');
      ctx.textAlign = 'right'; ctx.fillStyle = K.ink; ctx.textBaseline = 'top'; ctx.fillText(val, L.plotW - 5, 3); ctx.textBaseline = 'middle';
      ctx.restore();
    }
    function drawShape(d, K, preview) {
      const col = d.color || K.draw;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.6; ctx.setLineDash(preview ? [4, 3] : []);
      const a = d.pts[0], b = d.pts[1];
      const xa = X(idxOf(a.t)), ya = Y(a.p);
      if (d.type === 'h') {
        ctx.beginPath(); ctx.moveTo(0, ya); ctx.lineTo(L.plotW, ya); ctx.stroke();
        ctx.textAlign = 'right'; ctx.fillText(fmtP(a.p), L.plotW - 4, ya - 8);
      } else if (b) {
        const xb = X(idxOf(b.t)), yb = Y(b.p);
        if (d.type === 'trend') { ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.stroke(); }
        if (d.type === 'rect') { ctx.globalAlpha = 0.12; ctx.fillRect(Math.min(xa, xb), Math.min(ya, yb), Math.abs(xb - xa), Math.abs(yb - ya)); ctx.globalAlpha = 1; ctx.strokeRect(Math.min(xa, xb), Math.min(ya, yb), Math.abs(xb - xa), Math.abs(yb - ya)); }
        if (d.type === 'fib') {
          const x0 = Math.min(xa, xb);
          ctx.setLineDash([]); ctx.textAlign = 'left';
          FIBS.forEach(function (f) {
            const p = b.p - (b.p - a.p) * f, y = Y(p);
            ctx.globalAlpha = f === 0 || f === 1 ? 0.9 : 0.65;
            ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(L.plotW, y); ctx.stroke();
            ctx.fillText((f * 100).toFixed(1) + '%  ' + fmtP(p), x0 + 3, y - 7);
          });
          ctx.globalAlpha = 1;
          ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.stroke();
        }
      }
      [a, b].forEach(function (pt) { if (!pt || d.type === 'h' && pt === b) return; ctx.beginPath(); ctx.arc(X(idxOf(pt.t)), Y(pt.p), 3, 0, Math.PI * 2); ctx.fill(); });
      ctx.setLineDash([]);
    }
    /* distance from (x,y) to a drawing, in px */
    function distTo(d, x, y) {
      const a = d.pts[0], b = d.pts[1];
      const xa = X(idxOf(a.t)), ya = Y(a.p);
      if (d.type === 'h') return Math.abs(y - ya);
      const xb = X(idxOf(b.t)), yb = Y(b.p);
      if (d.type === 'rect') return x >= Math.min(xa, xb) && x <= Math.max(xa, xb) && y >= Math.min(ya, yb) && y <= Math.max(ya, yb) ? 0 : 99;
      if (d.type === 'fib') { if (x < Math.min(xa, xb)) return 99; return Math.min.apply(null, FIBS.map(function (f) { return Math.abs(y - Y(b.p - (b.p - a.p) * f)); })); }
      const dx = xb - xa, dy = yb - ya, t = Math.max(0, Math.min(1, ((x - xa) * dx + (y - ya) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - (xa + t * dx), y - (ya + t * dy));
    }

    /* ---------- input ---------- */
    function local(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function setHover(pt) {
      if (!L) return;
      hover = { x: pt.x, y: pt.y, i: Math.max(0, Math.min(L.n - 1, I(pt.x))), p: P(pt.y) };
    }
    cv.addEventListener('pointerdown', function (e) {
      cv.setPointerCapture(e.pointerId);
      const pt = local(e); pointers[e.pointerId] = pt;
      const ids = Object.keys(pointers);
      if (ids.length === 2) { const a = pointers[ids[0]], b = pointers[ids[1]]; drag = { pinch: Math.abs(a.x - b.x) || 1, count: view.count }; return; }
      if (tool === 'pan' || e.button === 1) { drag = { x: pt.x, right: view.right, moved: false }; return; }
      setHover(pt);
      if (pt.y > L.priceH || pt.x > L.plotW || hover.i < 0 || hover.i >= L.n) return;
      const here = { t: D.candles[hover.i].ts, p: hover.p };
      if (tool === 'erase') {
        let best = -1, bd = 10;
        (D.drawings || []).forEach(function (d, k) { const dd = distTo(d, pt.x, pt.y); if (dd < bd) { bd = dd; best = k; } });
        if (best >= 0 && opts.onErase) opts.onErase(best);
        return;
      }
      if (tool === 'h') { if (opts.onAdd) opts.onAdd({ type: 'h', pts: [here] }); return; }
      if (!pending) { pending = { type: tool, pt: here }; draw(); return; }
      const d = { type: tool, pts: [pending.pt, here] }; pending = null;
      if (opts.onAdd) opts.onAdd(d);
    });
    cv.addEventListener('pointermove', function (e) {
      const pt = local(e);
      if (pointers[e.pointerId]) pointers[e.pointerId] = pt;
      const ids = Object.keys(pointers);
      if (drag && drag.pinch && ids.length === 2) {
        const a = pointers[ids[0]], b = pointers[ids[1]];
        view.count = Math.max(15, Math.min(600, drag.count * drag.pinch / (Math.abs(a.x - b.x) || 1))); draw(); return;
      }
      if (drag && !drag.pinch) {
        const dx = pt.x - drag.x; if (Math.abs(dx) > 3) drag.moved = true;
        view.right = drag.right - dx / L.slot; hover = null; draw(); return;
      }
      if (e.pointerType === 'mouse' || pending) { setHover(pt); draw(); }
    });
    function up(e) {
      const wasTap = drag && !drag.pinch && !drag.moved;
      delete pointers[e.pointerId];
      if (Object.keys(pointers).length === 0) drag = null;
      if (wasTap) { setHover(local(e)); }
      draw();
    }
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !drag) { hover = null; draw(); } });
    cv.addEventListener('wheel', function (e) {
      e.preventDefault();
      const pt = local(e), at = L ? pt.x / L.slot - 0.5 + L.left : 0;
      const k = Math.exp((e.deltaY || 0) * 0.0015);
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { view.right += e.deltaX / (L ? L.slot : 5); draw(); return; }
      const nc = Math.max(15, Math.min(600, view.count * k));
      view.right = at + (view.right - at) * nc / view.count; view.count = nc; draw();
    }, { passive: false });
    cv.addEventListener('dblclick', function () { view.right = null; draw(); });

    function resize() {
      const r = host.getBoundingClientRect();
      W = Math.max(200, Math.floor(r.width)); H = Math.max(240, Math.floor(r.height));
      dpr = window.devicePixelRatio || 1;
      cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
      draw();
    }
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(host); else window.addEventListener('resize', resize);
    const themeObs = new MutationObserver(draw); themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const api = {
      setData: function (d, keepView) {
        const docked = view.right == null || !L || view.right >= L.n - 1 + Math.round(L.count * 0.08) + 1.5;
        const prevN = D.candles.length;
        D = d;
        if (!keepView || docked || !prevN) view.right = null;
        draw();
      },
      setTool: function (t) { tool = t; pending = null; cv.style.cursor = t === 'pan' ? 'grab' : t === 'erase' ? 'not-allowed' : 'crosshair'; draw(); },
      tool: function () { return tool; },
      reset: function () { view.right = null; draw(); },
      zoom: function (k) { view.count = Math.max(15, Math.min(600, view.count * k)); draw(); },
      count: function (n) { if (n) { view.count = n; draw(); } return view.count; },
      destroy: function () { if (ro) ro.disconnect(); themeObs.disconnect(); }
    };
    api.setTool('pan');
    resize();
    return api;
  };
})();
