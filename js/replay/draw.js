/* Bar Replay drawing tools on top of a lightweight-charts chart: trend line, horizontal
   line, horizontal ray, rectangle zone, ruler (% and bars), text note, eraser.
   Drawings are pinned to (time, price), so they stay put while stepping and when the
   timeframe changes. They are drawn on a canvas laid over the chart.
   MP.replayDraw.attach({ el, chart, series, xOfTime, timeOfX, bars(t1,t2), label(p1,p2),
                          list(), save(list), onTool(tool) }) -> { setTool, redraw, canvas, destroy } */
window.MP = window.MP || {};
(function () {
  'use strict';
  const TWO = { trend: 1, rect: 1, ruler: 1 };
  MP.replayDraw = {
    attach: function (o) {
      const cv = document.createElement('canvas');
      cv.className = 'br-draw';
      o.el.appendChild(cv);
      const ctx = cv.getContext('2d');
      let tool = null, pending = null, hover = null, downXY = null, live = true;
      function size() {
        const w = o.chart.timeScale().width(), h = (o.chart.panes()[0] && o.chart.panes()[0].getHeight()) || o.el.clientHeight;
        return { w: w, h: h };
      }
      function pt(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
      function toTP(p) { return { t: o.timeOfX(p.x), p: o.series.coordinateToPrice(p.y) }; }
      function xy(a) { return { x: o.xOfTime(a.t), y: o.series.priceToCoordinate(a.p) }; }
      function color() { return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2563eb'; }
      function ink() { return getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#111'; }

      function drawOne(d, sz, pre) {
        const a = xy(d.a), b = d.b ? xy(d.b) : null;
        if (a.y == null || (b && b.y == null)) return;
        ctx.strokeStyle = d.c || color(); ctx.fillStyle = d.c || color(); ctx.lineWidth = 1.5;
        ctx.setLineDash(pre ? [4, 4] : []);
        ctx.beginPath();
        if (d.k === 'hline') { ctx.moveTo(0, a.y); ctx.lineTo(sz.w, a.y); ctx.stroke(); }
        else if (d.k === 'hray') { ctx.moveTo(a.x, a.y); ctx.lineTo(sz.w, a.y); ctx.stroke(); ctx.beginPath(); ctx.arc(a.x, a.y, 3, 0, 7); ctx.fill(); }
        else if (d.k === 'trend' && b) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        else if (d.k === 'rect' && b) { ctx.globalAlpha = 0.12; ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); ctx.globalAlpha = 1; ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); }
        else if (d.k === 'ruler' && b) {
          const up = d.b.p >= d.a.p;
          ctx.strokeStyle = ctx.fillStyle = up ? '#16a34a' : '#e11d48';
          ctx.globalAlpha = 0.1; ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); ctx.globalAlpha = 1;
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          label(o.label(d.a, d.b), b.x, b.y + (up ? -8 : 16), up ? '#16a34a' : '#e11d48');
        }
        else if (d.k === 'text') { label(d.txt || '', a.x, a.y, d.c || ink(), true); }
        ctx.setLineDash([]);
      }
      function label(s, x, y, c, plain) {
        ctx.font = '600 12px system-ui, sans-serif';
        const w = ctx.measureText(s).width + 10;
        if (!plain) { ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(x - w / 2, y - 13, w, 18); }
        ctx.fillStyle = c; ctx.textAlign = 'center'; ctx.fillText(s, x, y);
        ctx.textAlign = 'start';
      }
      function redraw() {
        const sz = size(), dpr = window.devicePixelRatio || 1;
        if (cv.width !== Math.round(sz.w * dpr) || cv.height !== Math.round(sz.h * dpr)) {
          cv.width = Math.round(sz.w * dpr); cv.height = Math.round(sz.h * dpr);
          cv.style.width = sz.w + 'px'; cv.style.height = sz.h + 'px';
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, sz.w, sz.h);
        o.list().forEach(function (d) { drawOne(d, sz, false); });
        if (pending && hover) drawOne({ k: pending.k, a: pending.a, b: toTP(hover) }, sz, true);
      }
      function loop() { if (!live) return; redraw(); requestAnimationFrame(loop); }
      requestAnimationFrame(loop);

      function dist(d, p) {
        const a = xy(d.a), b = d.b ? xy(d.b) : null;
        if (d.k === 'hline') return Math.abs(p.y - a.y);
        if (d.k === 'hray') return p.x >= a.x - 4 ? Math.abs(p.y - a.y) : 1e9;
        if (d.k === 'text') return Math.hypot(p.x - a.x, p.y - a.y + 4) - 10;
        if (d.k === 'rect' || d.k === 'ruler') {
          const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
          return (p.x >= x0 - 4 && p.x <= x1 + 4 && p.y >= y0 - 4 && p.y <= y1 + 4) ? 0 : 1e9;
        }
        const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
        const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L));
        return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
      }
      function add(d) { const l = o.list().slice(); l.push(d); o.save(l); }
      function finishTool() { pending = null; setTool(null); }

      cv.addEventListener('pointerdown', function (e) {
        if (!tool) return;
        e.preventDefault();
        const p = pt(e); downXY = p;
        if (tool === 'erase') {
          const l = o.list(); let best = -1, bd = 10;
          l.forEach(function (d, i) { const v = dist(d, p); if (v < bd) { bd = v; best = i; } });
          if (best >= 0) { const n = l.slice(); n.splice(best, 1); o.save(n); }
          return;
        }
        if (tool === 'hline' || tool === 'hray') { add({ k: tool, a: toTP(p) }); finishTool(); return; }
        if (tool === 'text') { askText(p); return; }
        if (TWO[tool]) {
          if (!pending) { pending = { k: tool, a: toTP(p) }; hover = p; try { cv.setPointerCapture(e.pointerId); } catch (x) {} }
          else { add({ k: pending.k, a: pending.a, b: toTP(p) }); finishTool(); }
        }
      });
      cv.addEventListener('pointermove', function (e) { if (pending) hover = pt(e); });
      cv.addEventListener('pointerup', function (e) {
        if (!pending || !downXY) return;
        const p = pt(e);
        if (Math.hypot(p.x - downXY.x, p.y - downXY.y) > 8) { add({ k: pending.k, a: pending.a, b: toTP(p) }); finishTool(); }
        downXY = null;
      });
      function askText(p) {
        const inp = document.createElement('input');
        inp.className = 'br-textin'; inp.placeholder = 'Note, then Enter';
        inp.style.left = p.x + 'px'; inp.style.top = (p.y - 14) + 'px';
        o.el.appendChild(inp); inp.focus();
        const a = toTP(p);
        let done = false;
        function fin(save) { if (done) return; done = true; if (save && inp.value.trim()) add({ k: 'text', a: a, txt: inp.value.trim().slice(0, 80) }); inp.remove(); finishTool(); }
        inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') fin(true); if (e.key === 'Escape') fin(false); });
        inp.addEventListener('blur', function () { fin(true); });
      }
      function setTool(t) {
        tool = t; pending = null;
        cv.style.pointerEvents = t ? 'auto' : 'none';
        cv.style.cursor = t === 'erase' ? 'not-allowed' : t ? 'crosshair' : '';
        if (o.onTool) o.onTool(t);
      }
      setTool(null);
      return { setTool: setTool, redraw: redraw, canvas: cv, tool: function () { return tool; }, destroy: function () { live = false; cv.remove(); } };
    }
  };
})();
