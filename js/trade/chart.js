/* MP.tr.chart: candle chart on the order screen (TradingView lightweight-charts, the same
   library as Bar Replay, loaded only when a chart is first shown).
   mount(box, { onPick(kind, price) }) -> { load(inst), lines({ entry, stop, tgt, trg, side }), destroy() }
   Tap the chart to set the stop, target or limit price at that level. */
var MP = (typeof window !== 'undefined' ? window : globalThis).MP = (typeof window !== 'undefined' ? window : globalThis).MP || {};
MP.tr = MP.tr || {};
(function () {
  const LIB = 'js/vendor/lightweight-charts.standalone.production.js';
  let libP = null;
  function lib() {
    if (window.LightweightCharts) return Promise.resolve(window.LightweightCharts);
    if (!libP) libP = new Promise(function (ok, bad) {
      const s = document.createElement('script'); s.src = LIB; s.async = true;
      s.onload = function () { ok(window.LightweightCharts); };
      s.onerror = function () { libP = null; bad(new Error('Could not load the chart library (offline?)')); };
      document.head.appendChild(s);
    });
    return libP;
  }
  const TFS = [['5m', '5m'], ['15m', '15m'], ['1h', '1H'], ['4h', '4H'], ['1d', '1D'], ['1w', '1W']];
  /* the library draws times as UTC: shift by your time zone so the axis shows your clock */
  function off(ms) { return -new Date(ms).getTimezoneOffset() * 60; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function mount(box, opts) {
    opts = opts || {};
    const pref = MP.store.get('ptradeChart', {}) || {};
    const st = { tf: pref.tf || '15m', pick: '', inst: null, ver: 0, open: pref.open !== false };
    let LW = null, chart = null, cs = null, vs = null, lines = {}, want = {}, ro = null;

    box.innerHTML = '<div class="tchart"><div class="tchead"><button class="tbtn sm" data-chtoggle></button><span class="seg sm" data-tfs>' +
      TFS.map(function (t) { return '<button data-tf="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</span></div>' +
      '<div class="tcbody"><div class="tcnote mut"></div><div class="tcplot"></div>' +
      '<div class="tcpick"><span class="mut">Tap the chart to set:</span><span class="seg sm">' +
      [['stop', 'Stop loss'], ['tgt', 'Target'], ['px', 'Limit / trigger']].map(function (p) { return '<button data-pk="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</span></div></div></div>';
    const $ = function (s) { return box.querySelector(s); };
    const plot = $('.tcplot'), note = $('.tcnote');

    function save() { MP.store.set('ptradeChart', { tf: st.tf, open: st.open }); }
    function head() {
      $('[data-chtoggle]').textContent = st.open ? 'Hide chart' : 'Show chart';
      $('.tcbody').style.display = st.open ? '' : 'none';
      $('[data-tfs]').style.display = st.open ? '' : 'none';
      box.querySelectorAll('[data-tf]').forEach(function (b) { b.classList.toggle('on', b.dataset.tf === st.tf); });
      box.querySelectorAll('[data-pk]').forEach(function (b) { b.classList.toggle('on', b.dataset.pk === st.pick); });
      plot.style.cursor = st.pick ? 'crosshair' : '';
    }
    function theme() {
      const dark = document.documentElement.dataset.theme === 'dark';
      return {
        autoSize: true,
        layout: { background: { color: dark ? '#0b1220' : '#ffffff' }, textColor: dark ? '#cbd5e1' : '#334155', panes: { separatorColor: dark ? '#1e293b' : '#e2e8f0' } },
        grid: { vertLines: { color: dark ? '#111b2e' : '#f1f5f9' }, horzLines: { color: dark ? '#111b2e' : '#f1f5f9' } },
        crosshair: { mode: LW.CrosshairMode.Normal },
        rightPriceScale: { borderVisible: false },
        timeScale: { borderVisible: false, rightOffset: 6, timeVisible: st.tf !== '1d' && st.tf !== '1w', secondsVisible: false }
      };
    }
    function fmtP(v) { const a = Math.abs(v); return v.toLocaleString('en-US', { minimumFractionDigits: a >= 1 ? 2 : 4, maximumFractionDigits: a >= 1 ? 2 : a >= 0.01 ? 4 : 8 }); }
    function make() {
      chart = LW.createChart(plot, theme());
      cs = chart.addSeries(LW.CandlestickSeries, { priceFormat: { type: 'custom', minMove: 0.0001, formatter: fmtP }, upColor: '#16a34a', downColor: '#e11d48', borderVisible: false, wickUpColor: '#16a34a', wickDownColor: '#e11d48' });
      vs = chart.addSeries(LW.HistogramSeries, { priceFormat: { type: 'volume' }, color: '#94a3b8', priceLineVisible: false, lastValueVisible: false }, 1);
      try { chart.panes()[1].setHeight(60); } catch (e) {}
      chart.subscribeClick(function (p) {
        if (!st.pick || !p || !p.point) return;
        const price = cs.coordinateToPrice(p.point.y);
        if (price == null || !isFinite(price)) return;
        const k = st.pick; st.pick = ''; head();
        if (opts.onPick) opts.onPick(k, price);
      });
      new MutationObserver(function () { if (chart) chart.applyOptions(theme()); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    }
    function drawLines() {
      if (!cs) return;
      Object.keys(lines).forEach(function (k) { cs.removePriceLine(lines[k]); }); lines = {};
      if (st.noLines) return;
      const add = function (k, price, color, title, style) { if (price > 0 && isFinite(price)) lines[k] = cs.createPriceLine({ price: price, color: color, lineWidth: 2, lineStyle: style, axisLabelVisible: true, title: title }); };
      add('entry', want.entry, '#2563eb', want.entryLabel || 'Entry', LW.LineStyle.Solid);
      add('trg', want.trg, '#a855f7', 'Trigger', LW.LineStyle.Dashed);
      add('stop', want.stop, '#e11d48', 'Stop', LW.LineStyle.Dashed);
      add('tgt', want.tgt, '#16a34a', 'Target', LW.LineStyle.Dashed);
    }
    function load(inst) {
      st.inst = inst; const v = ++st.ver;
      if (!inst) { box.style.display = 'none'; return; }
      box.style.display = '';
      head();
      if (!st.open) return;
      note.textContent = 'Loading chart…';
      lib().then(function (L) {
        LW = L; if (!chart) make();
        chart.applyOptions(theme());
        return MP.tr.feeds.chart(inst, st.tf);
      }).then(function (r) {
        if (v !== st.ver) return;
        if (!r.bars.length) throw new Error('No candles for this timeframe.');
        cs.setData(r.bars.map(function (b) { return { time: b.t / 1000 + off(b.t), open: b.o, high: b.h, low: b.l, close: b.c }; }));
        vs.setData(r.bars.map(function (b) { return { time: b.t / 1000 + off(b.t), value: b.v || 0, color: b.c >= b.o ? 'rgba(22,163,74,.45)' : 'rgba(225,29,72,.45)' }; }));
        chart.timeScale().fitContent();
        const n = r.bars.length; if (n > 120) chart.timeScale().setVisibleLogicalRange({ from: n - 120, to: n + 4 });
        note.textContent = r.note || '';
        st.noLines = !!r.noLines; $('.tcpick').style.display = r.noLines ? 'none' : '';
        drawLines();
      }).catch(function (e) {
        if (v !== st.ver) return;
        if (cs) { cs.setData([]); vs.setData([]); }
        note.textContent = e.message || 'No chart for this instrument.';
      });
    }
    box.addEventListener('click', function (e) {
      const t = e.target;
      const tf = t.closest('[data-tf]'); if (tf) { st.tf = tf.dataset.tf; save(); load(st.inst); return; }
      if (t.closest('[data-chtoggle]')) { st.open = !st.open; save(); load(st.inst); return; }
      const pk = t.closest('[data-pk]'); if (pk) { st.pick = st.pick === pk.dataset.pk ? '' : pk.dataset.pk; head(); }
    });
    head();
    return {
      load: load,
      lines: function (w) { want = w || {}; drawLines(); },
      destroy: function () { if (chart) chart.remove(); chart = null; }
    };
  }
  MP.tr.chart = { mount: mount, TFS: TFS };
})();
