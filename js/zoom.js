/* Tap to enlarge: any chart inside a .zoomable box opens full screen, where
   it can be pinched (or wheel/+ -) to zoom in and dragged to pan. Zoom never
   goes below the fitted size; Reset or double-tap goes back to it. */
(function () {
  'use strict';
  const MAX = 6;
  let box = null, stage, inner, title, s = 1, tx = 0, ty = 0;
  const pts = new Map();
  let pinch = null, drag = null, lastTap = 0, moved = false;

  function apply() {
    const w = inner.offsetWidth, h = inner.offsetHeight;
    if (s <= 1) { s = 1; tx = 0; ty = 0; }
    tx = Math.min(0, Math.max(w - w * s, tx));
    ty = Math.min(0, Math.max(h - h * s, ty));
    inner.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
  }
  function origin() {
    const r = stage.getBoundingClientRect();
    return { x: r.left + inner.offsetLeft, y: r.top + inner.offsetTop };
  }
  // zoom to scale ns keeping screen point (fx, fy) still
  function zoomAt(ns, fx, fy) {
    ns = Math.max(1, Math.min(MAX, ns));
    const o = origin();
    const lx = (fx - o.x - tx) / s, ly = (fy - o.y - ty) / s;
    s = ns; tx = fx - o.x - s * lx; ty = fy - o.y - s * ly;
    apply();
  }
  function centre() { const r = stage.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

  function build() {
    box = document.createElement('div');
    box.className = 'zbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.innerHTML = '<div class="zbar"><span class="zt"></span>' +
      '<button type="button" data-z="out" aria-label="Zoom out">−</button>' +
      '<button type="button" data-z="in" aria-label="Zoom in">+</button>' +
      '<button type="button" class="zreset" data-z="reset">Reset</button>' +
      '<button type="button" data-z="close" aria-label="Close">✕</button></div>' +
      '<div class="zstage"><div class="zinner"></div></div>' +
      '<div class="zhint">Pinch or use + to zoom in, drag to move, double-tap to reset.</div>';
    document.body.appendChild(box);
    stage = box.querySelector('.zstage'); inner = box.querySelector('.zinner'); title = box.querySelector('.zt');

    box.querySelector('.zbar').addEventListener('click', function (e) {
      const b = e.target.closest('button'); if (!b) return;
      const c = centre(), z = b.getAttribute('data-z');
      if (z === 'in') zoomAt(s * 1.6, c.x, c.y);
      else if (z === 'out') zoomAt(s / 1.6, c.x, c.y);
      else if (z === 'reset') { s = 1; apply(); }
      else close();
    });
    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoomAt(s * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
    }, { passive: false });
    stage.addEventListener('pointerdown', function (e) {
      stage.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = false;
      if (pts.size === 2) {
        const p = Array.from(pts.values());
        pinch = { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, s: s };
        drag = null;
      } else if (pts.size === 1) {
        drag = { x: e.clientX, y: e.clientY, tx: tx, ty: ty };
        stage.classList.add('drag');
      }
    });
    stage.addEventListener('pointermove', function (e) {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size >= 2) {
        const p = Array.from(pts.values());
        const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        zoomAt(pinch.s * d / pinch.d, (p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2);
        moved = true;
      } else if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
        tx = drag.tx + dx; ty = drag.ty + dy; apply();
      }
    });
    function up(e) {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      stage.classList.remove('drag');
      if (pts.size < 2) pinch = null;
      if (pts.size === 1) { const p = Array.from(pts.values())[0]; drag = { x: p.x, y: p.y, tx: tx, ty: ty }; }
      else drag = null;
      if (e.type === 'pointerup' && !moved && pts.size === 0) {
        const now = Date.now();
        if (now - lastTap < 320) { if (s > 1) { s = 1; apply(); } else zoomAt(2.5, e.clientX, e.clientY); lastTap = 0; }
        else lastTap = now;
      }
    }
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    document.addEventListener('keydown', function (e) {
      if (!box.hidden && e.key === 'Escape') close();
    });
  }

  function open(svgEl, label) {
    if (!box) build();
    inner.innerHTML = '';
    const c = svgEl.cloneNode(true);
    if (!c.getAttribute('viewBox') && svgEl.width && svgEl.width.baseVal) c.setAttribute('viewBox', '0 0 ' + svgEl.width.baseVal.value + ' ' + svgEl.height.baseVal.value);
    c.removeAttribute('width'); c.removeAttribute('height'); c.removeAttribute('style');
    inner.appendChild(c);
    title.textContent = label || 'Chart';
    s = 1; tx = 0; ty = 0; pts.clear(); pinch = drag = null;
    box.hidden = false;
    document.body.classList.add('zoom-open');
    apply();
    box.querySelector('[data-z="close"]').focus({ preventScroll: true });
  }
  function close() {
    if (!box) return;
    box.hidden = true;
    inner.innerHTML = '';
    document.body.classList.remove('zoom-open');
  }

  document.addEventListener('click', function (e) {
    const z = e.target.closest('.zoomable');
    if (!z || e.target.closest('a, button, input, label')) return;
    const svgEl = z.querySelector('svg');
    if (!svgEl) return;
    const fig = z.closest('figure');
    const cap = fig && fig.querySelector('figcaption b');
    open(svgEl, cap ? cap.textContent : '');
  });
  window.addEventListener('hashchange', close);
  window.MP = window.MP || {};
  window.MP.zoom = { open: open, close: close };
})();
