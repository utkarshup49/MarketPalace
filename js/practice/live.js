/* Live daily candles for any NSE stock, from Yahoo through the site's price proxy
   (worker/price-proxy.js; the address is in js/trade/proxy-config.js, or the one set
   in Trade > Prices and backup). Used by the screener's charts and by Replay for
   stocks outside the bundled Nifty 50 files.

   MP.live.daily(sym, fromDay) -> Promise of [{t:'YYYY-MM-DD', o, h, l, c, v}, ...]
   fromDay (optional, 'YYYY-MM-DD') fixes the first candle, so a saved replay keeps
   the same candle numbers on another day. Default: 3 years back. */
window.MP = window.MP || {};
(function () {
  const cache = {};
  const INDEX = { NIFTY: '^NSEI', BANKNIFTY: '^NSEBANK' };
  function proxy() {
    const d = MP.store && MP.store.get('ptrade', null);
    const s = (d && d.settings) || {};
    return (s.proxy || (MP.tr && MP.tr.PROXY_DEFAULT) || '').replace(/\/+$/, '');
  }
  function ymd(sec) { return new Date((sec + 330 * 60) * 1000).toISOString().slice(0, 10); } /* IST date */
  function threeYearsBack() { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - 3); return d.toISOString().slice(0, 10); }
  MP.live = {
    has: function () { return !!proxy(); },
    yahoo: function (sym) { return INDEX[sym] || sym + '.NS'; },
    daily: function (sym, fromDay) {
      const p = proxy();
      if (!p) return Promise.reject(new Error('No price proxy is set up, so live charts cannot load.'));
      fromDay = fromDay || threeYearsBack();
      const key = sym + '|' + fromDay;
      if (cache[key]) return cache[key];
      const from = Math.floor(Date.parse(fromDay + 'T00:00:00Z') / 1000), to = Math.ceil(Date.now() / 1000) + 3600;
      const url = p + '/yahoo/chart?symbol=' + encodeURIComponent(MP.live.yahoo(sym)) + '&interval=1d&period1=' + from + '&period2=' + to;
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(function () { if (ctl) ctl.abort(); }, 15000);
      cache[key] = fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) {
        clearTimeout(timer);
        if (!r.ok) throw new Error('The price proxy answered ' + r.status);
        return r.json();
      }).then(function (j) {
        const r = j && j.chart && j.chart.result && j.chart.result[0];
        if (!r || !r.timestamp) throw new Error('Yahoo has no daily prices for ' + sym);
        const q = r.indicators.quote[0], out = [];
        r.timestamp.forEach(function (ts, i) {
          const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
          if (o == null || h == null || l == null || c == null) return;
          const t = ymd(ts);
          if (out.length && out[out.length - 1].t === t) out.pop(); /* Yahoo can repeat today's bar */
          out.push({ t: t, o: o, h: Math.max(h, o, c), l: Math.min(l, o, c), c: c, v: q.volume[i] || 0 });
        });
        if (out.length < 30) throw new Error('Too little price history for ' + sym);
        return out;
      }).catch(function (e) {
        delete cache[key];
        clearTimeout(timer);
        throw e.name === 'AbortError' ? new Error('The price proxy did not answer in time.') : e;
      });
      return cache[key];
    }
  };
})();
