/* Bar Replay data: candidate lists and candles for every market.
   - NSE: bundled files (data/market/1h|1d, data/replay/nse/5m|15m), loaded by script tag.
   - Futures: data/replay/fut/<SYM>.js (daily).
   - Crypto: Binance public klines, fetched in the browser and kept in IndexedDB.
   All candles here are {t: unix seconds of bar open, o, h, l, c, v}. */
window.MP = window.MP || {};
(function () {
  'use strict';
  const G = MP.replayAgg;
  const files = {}, waiting = {}, cands = {};

  /* The bundled NSE files call MP.market.add; the replay page has its own decoder. */
  MP.market = MP.market || {};
  const prevAdd = MP.market.add;
  MP.market.add = function (sym, tf, d) {
    if (prevAdd && !MP.replayPage) return prevAdd.apply(this, arguments);
    const cs = []; let t = 0;
    for (let i = 0; i < d.t.length; i++) {
      t += d.t[i];
      cs.push({ t: tf === '1d' ? t * 86400 + 555 * 60 - 19800 : t * 60, o: d.o[i], h: d.h[i], l: d.l[i], c: d.c[i], v: d.v[i] || 0 });
    }
    done('nse/' + sym + '/' + tf, cs);
  };
  MP.replayData = {
    add: function (sym, tf, d) {
      const cs = []; let t = 0;
      for (let i = 0; i < d.t.length; i++) { t += d.t[i]; cs.push({ t: t * 86400, o: d.o[i], h: d.h[i], l: d.l[i], c: d.c[i], v: d.v[i] || 0 }); }
      done('fut/' + sym + '/' + tf, cs);
    }
  };
  MP.replayCands = { add: function (market, tf, list) { done('cands/' + market + '/' + tf, list); } };

  function done(key, v) {
    files[key] = v;
    (waiting[key] || []).forEach(function (w) { w[0](v); });
    delete waiting[key];
  }
  function script(key, src) {
    if (files[key]) return Promise.resolve(files[key]);
    return new Promise(function (ok, fail) {
      if (!waiting[key]) {
        waiting[key] = [];
        const s = document.createElement('script');
        s.src = src;
        s.onerror = function () { (waiting[key] || []).forEach(function (w) { w[1](new Error('Could not load ' + src)); }); delete waiting[key]; s.remove(); };
        document.head.appendChild(s);
      }
      waiting[key].push([ok, fail]);
    });
  }

  /* ---------- IndexedDB cache (crypto candles, screenshots) ---------- */
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (ok) {
      try {
        const r = indexedDB.open('mp-replay', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
        r.onsuccess = function () { ok(r.result); };
        r.onerror = function () { ok(null); };
      } catch (e) { ok(null); }
    });
    return dbp;
  }
  function idbGet(k) {
    return db().then(function (d) {
      if (!d) return null;
      return new Promise(function (ok) { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { ok(q.result || null); }; q.onerror = function () { ok(null); }; });
    });
  }
  function idbSet(k, v) {
    return db().then(function (d) {
      if (!d) return;
      return new Promise(function (ok) { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = ok; tx.onerror = ok; });
    });
  }

  /* ---------- crypto ---------- */
  /* 1000 bars ending at endSec (inclusive) or starting at startSec. Finished chunks are cached. */
  function cryptoChunk(sym, tf, o) {
    const q = o.end != null ? '&endTime=' + Math.floor(o.end * 1000) : '&startTime=' + Math.floor(o.start * 1000);
    const url = 'https://data-api.binance.vision/api/v3/klines?symbol=' + sym + '&interval=' + tf + '&limit=1000' + q;
    return idbGet('k:' + url).then(function (hit) {
      if (hit) return hit;
      return fetch(url).then(function (r) { if (!r.ok) throw new Error('Binance ' + r.status); return r.json(); }).then(function (k) {
        const now = Date.now();
        const cs = k.filter(function (x) { return x[6] < now; }).map(function (x) { return { t: x[0] / 1000, o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5] }; });
        if (cs.length === 1000) idbSet('k:' + url, cs);
        return cs;
      });
    });
  }

  /* ---------- public API ---------- */
  const NSE_INDICES = ['NIFTY', 'BANKNIFTY'];
  MP.replayDataApi = {
    NSE_INDICES: NSE_INDICES,
    kind: function (market) { return market === 'crypto' ? 'crypto' : market === 'nse' ? 'nse' : 'fut'; },
    cands: function (market, tf) { return script('cands/' + market + '/' + tf, 'data/replay/cands-' + market + '-' + tf + '.js'); },
    /* Whole series for NSE / futures (bundled files). Resolves [] if the file is missing. */
    full: function (market, sym, tf) {
      const kind = this.kind(market);
      if (market === 'nse') {
        const src = tf === '4h' ? '1h' : tf === '1w' ? '1d' : tf;
        const path = (src === '5m' || src === '15m') ? 'data/replay/nse/' + src + '/' : 'data/market/' + src + '/';
        return script('nse/' + sym + '/' + src, path + encodeURIComponent(sym) + '.js').then(function (cs) {
          return src === tf ? cs : G.aggregate(cs, tf, kind);
        }, function () { return []; });
      }
      if (tf !== '1d' && tf !== '1w') return Promise.resolve([]);
      return script('fut/' + sym + '/1d', 'data/replay/fut/' + encodeURIComponent(sym) + '.js').then(function (cs) {
        return tf === '1d' ? cs : G.aggregate(cs, tf, kind);
      }, function () { return []; });
    },
    cryptoChunk: cryptoChunk,
    shotGet: function (id) { return idbGet('shot:' + id); },
    shotSet: function (id, url) { return idbSet('shot:' + id, url); }
  };
})();
