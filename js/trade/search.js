/* MP.tr.search: instant symbol suggestions for the order screen, like a broker's search bar.
   NSE and US lists are bundled (data/symbols/*.js, refreshed weekly by a GitHub Action) and
   loaded on first use, so typing "REL" shows Reliance straight away, offline too.
   Crypto uses Binance's live list. Yahoo search (through the price proxy) fills gaps.
   Ranking: exact symbol > symbol starts with > a word of the name starts with > symbol contains >
   name contains > one or two typos (typos like "relaince" still find RELIANCE); then popular first
   (Nifty 50, Nifty 500, big US names), then shorter symbols. */
(function () {
  const F = MP.tr.feeds;
  const FILES = { NSE: ['data/symbols/nse.js', 'NSE_SYMBOLS'], US: ['data/symbols/us.js', 'US_SYMBOLS'] };
  const loading = {};
  const prepared = {};

  function load(market) {
    const f = FILES[market];
    if (!f) return Promise.resolve(null);
    if (MP.tr[f[1]]) return Promise.resolve(prep(market, MP.tr[f[1]]));
    if (!loading[market]) loading[market] = new Promise(function (ok) {
      const s = document.createElement('script');
      s.src = f[0]; s.async = true;
      s.onload = function () { ok(MP.tr[f[1]] ? prep(market, MP.tr[f[1]]) : null); };
      s.onerror = function () { delete loading[market]; ok(null); };
      document.head.appendChild(s);
    });
    return loading[market];
  }
  const norm = function (s) { return String(s || '').toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); };
  function cleanName(n) {
    return String(n || '').replace(/\s+(-\s+)?(Class [A-Z] )?(Common Stock|Common Shares|Ordinary Shares|American Depositary Shares).*$/i, '')
      .replace(/\bLimited\b/g, 'Ltd').replace(/\s+New$/, '').replace(/\s+/g, ' ').trim();
  }
  function prep(market, rows) {
    if (prepared[market]) return prepared[market];
    prepared[market] = rows.map(function (r) {
      const name = cleanName(r[1]);
      return { sym: r[0], name: name, rank: r[2], S: norm(r[0]).replace(/ /g, ''), N: norm(name), words: norm(name).split(' ') };
    });
    return prepared[market];
  }
  /* Edit distance with swaps (Damerau), stopping early past max: typo tolerance */
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = null, p = [], c;
    for (let j = 0; j <= b.length; j++) p.push(j);
    for (let i = 1; i <= a.length; i++) {
      c = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        c.push(v); if (v < best) best = v;
      }
      if (best > max) return max + 1;
      p2 = p; p = c;
    }
    return p[b.length];
  }
  function typo(qc, it) {
    const max = qc.length >= 7 ? 2 : 1;
    const w = it.words[0] || '';
    return dist(qc, it.S, max) <= max || dist(qc, w.slice(0, qc.length + 1), max) <= max || dist(qc, w.slice(0, qc.length), max) <= max;
  }
  function score(it, q, qc) {
    if (it.S === qc) return 0;
    if (it.S.indexOf(qc) === 0) return 1;
    if (it.N.indexOf(q) === 0) return 2;
    const qw = q.split(' ');
    if (qw.every(function (w) { return it.words.some(function (x) { return x.indexOf(w) === 0; }); })) return 3;
    if (it.S.indexOf(qc) > 0) return 4;
    if (it.N.indexOf(q) > 0) return 5;
    if (qc.length >= 4 && typo(qc, it)) return 6;
    return -1;
  }
  function local(list, text, limit) {
    const q = norm(text), qc = q.replace(/ /g, '');
    if (!qc) return [];
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const s = score(list[i], q, qc);
      if (s >= 0) out.push({ it: list[i], s: s });
    }
    out.sort(function (a, b) { return a.s - b.s || a.it.rank - b.it.rank || a.it.sym.length - b.it.sym.length || (a.it.sym < b.it.sym ? -1 : 1); });
    return out.slice(0, limit || 8).map(function (x) { return { sym: x.it.sym, name: x.it.name, tag: x.it.rank === 0 ? (x.it.sym && list === prepared.NSE ? 'Nifty 50' : 'Popular') : '' }; });
  }
  /* Resolves [{sym, name, tag}] */
  function find(market, text) {
    text = (text || '').trim();
    if (!text) return Promise.resolve([]);
    if (market === 'CRYPTO' || market === 'PERP') {
      return F.search(market, text).then(function (all) { return all.slice(0, 8); }).catch(function () { return []; });
    }
    return load(market).then(function (list) {
      const res = list ? local(list, text, 8) : [];
      if (res.length >= 5 || !F.hasProxy()) return res;
      /* few local hits (new listing, ETF, typo): ask Yahoo too */
      return F.search(market, text).then(function (y) {
        const have = {}; res.forEach(function (r) { have[r.sym] = 1; });
        return res.concat(y.filter(function (r) { return !have[r.sym]; }).map(function (r) { return { sym: r.sym, name: r.name, tag: '' }; })).slice(0, 8);
      }, function () { return res; });
    });
  }
  function nameOf(market, sym) {
    const list = prepared[market]; if (!list) return '';
    for (let i = 0; i < list.length; i++) if (list[i].sym === sym) return list[i].name;
    return '';
  }
  MP.tr.search = { find: find, load: load, nameOf: nameOf, _local: local, _prep: prep };
})();
