/* MP.tr.feeds: delayed market prices and candles for paper trading.
   Never invents a price: when no source answers, it says so and you type the price.
     Crypto spot + perpetuals: Binance public API, straight from the browser (live).
     NSE stocks, indices, US stocks: Yahoo Finance via your price proxy (delayed).
     NSE futures/options: NSE website via the proxy, best effort (often blocked).
     MCX: no free source; type the price.
   The proxy URL is saved in ptrade.settings.proxy (see docs/price-proxy-setup.md). */
var MP = (typeof window !== 'undefined' ? window : globalThis).MP = (typeof window !== 'undefined' ? window : globalThis).MP || {};
MP.tr = MP.tr || {};
(function () {
  const R = MP.tr.rules;
  const cache = {}; /* key -> { at, val } */
  const TTL = 20000;

  /* Your own URL from Settings wins; otherwise the one the GitHub Action deployed (js/trade/proxy-config.js). */
  function proxy() { const s = (MP.tr.data && MP.tr.data.settings()) || {}; return (s.proxy || MP.tr.PROXY_DEFAULT || '').replace(/\/+$/, ''); }
  function getJSON(url, ms) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 12000);
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }, function (e) { clearTimeout(timer); throw e; });
  }
  function cached(k, fn, ttl) {
    const c = cache[k];
    if (c && Date.now() - c.at < (ttl || TTL)) return c.p;
    const p = fn().catch(function (e) { delete cache[k]; throw e; });
    cache[k] = { at: Date.now(), p: p };
    return p;
  }
  function yahooSym(inst) {
    if (inst.m === 'NSE') return inst.sym.indexOf('.') > 0 || inst.sym[0] === '^' ? inst.sym : inst.sym + '.NS';
    if (inst.m === 'US') return inst.sym;
    if (inst.m === 'CMDTY') return (R.CMDTY[inst.sym] || {}).y || null;
    return null;
  }
  function undYahoo(und) { return R.INDEX[und] ? R.INDEX[und].yahoo : und + '.NS'; }

  /* ---- Binance ---- */
  const BIN = ['https://api.binance.com', 'https://data-api.binance.vision'];
  const FAPI = 'https://fapi.binance.com';
  function binance(path) {
    return getJSON(BIN[0] + path).catch(function () { return getJSON(BIN[1] + path); });
  }

  /* ---- quote ----
     Resolves { price, ts, src, delayed, note } or rejects with a message for the user. */
  function quote(inst) {
    const k = R.key(inst);
    return cached('q:' + k, function () { return quote0(inst).catch(function (e) {
      if (e && (e.name === 'TypeError' || e.name === 'AbortError')) throw new Error('Could not reach the price source (offline, blocked or slow). Type the price yourself.');
      throw e;
    }); });
  }
  function quote0(inst) {
    {
      if (inst.m === 'CRYPTO') return binance('/api/v3/ticker/24hr?symbol=' + inst.sym).then(function (j) {
        return { price: +j.lastPrice, ts: j.closeTime || Date.now(), src: 'Binance spot', delayed: false,
          prev: +j.openPrice, high: +j.highPrice, low: +j.lowPrice, vol: +j.quoteVolume, rangeLabel: '24h' };
      });
      if (inst.m === 'PERP') return Promise.all([getJSON(FAPI + '/fapi/v1/ticker/24hr?symbol=' + inst.sym), getJSON(FAPI + '/fapi/v1/premiumIndex?symbol=' + inst.sym)]).then(function (a) {
        return { price: +a[0].lastPrice, ts: a[0].closeTime || Date.now(), mark: +a[1].markPrice, funding: +a[1].lastFundingRate, nextFunding: a[1].nextFundingTime, src: 'Binance futures', delayed: false,
          prev: +a[0].openPrice, high: +a[0].highPrice, low: +a[0].lowPrice, vol: +a[0].quoteVolume, rangeLabel: '24h' };
      }, function () {
        /* Binance futures is blocked in some countries and networks: fall back to the spot price, and say so. */
        return binance('/api/v3/ticker/24hr?symbol=' + inst.sym).then(function (j) {
          return { price: +j.lastPrice, ts: Date.now(), src: 'Binance SPOT price (the futures API could not be reached, so the perpetual price may differ slightly)', delayed: false, spotFallback: true,
            prev: +j.openPrice, high: +j.highPrice, low: +j.lowPrice, vol: +j.quoteVolume, rangeLabel: '24h' };
        });
      });
      if (inst.m === 'NSE' || inst.m === 'US') return yahooQuote(yahooSym(inst));
      if (inst.m === 'CMDTY') return cmdtyQuote(inst);
      if (inst.m === 'NFO') return nseDerivative(inst);
      return Promise.reject(new Error('No free price source for MCX. Type the price from your broker app or mcxindia.com.'));
    }
  }
  /* USD -> INR rate (Yahoo INR=X), cached 10 minutes */
  function usdInr() { return cached('fx:INR', function () { return yahooQuote('INR=X').then(function (q) { return q.price; }); }, 600000); }
  function fxFor(inst) { return inst.cur === 'INR' ? usdInr() : Promise.resolve(1); }
  function cmdtyQuote(inst) {
    const sym = yahooSym(inst);
    if (!sym) return Promise.reject(new Error('Unknown commodity'));
    return Promise.all([yahooQuote(sym), fxFor(inst)]).then(function (a) {
      const q = a[0], fx = a[1], k = function (v) { if (v == null || fx === 1) return v; const x = v * fx, d = x >= 10 ? 100 : 10000; return Math.round(x * d) / d; };
      const contract = q.name ? q.name.replace(/\s*Futures?,?/i, ' ').replace(/\s+/g, ' ').trim() : sym;
      return Object.assign({}, q, { price: k(q.price), prev: k(q.prev), high: k(q.high), low: k(q.low), h52: k(q.h52), l52: k(q.l52),
        spark: (q.spark || []).map(function (p) { return [p[0], p[1] * fx]; }), name: '', fx: fx === 1 ? null : fx, contract: contract,
        src: 'Yahoo Finance, follows ' + contract + ' futures' + (fx !== 1 ? ' × USD/INR ' + fx.toFixed(2) : '') });
    });
  }
  function needProxy() { return new Error('Prices for this market need the price proxy. Set it up in Settings, or type the price.'); }
  function yahooQuote(sym) {
    const p = proxy(); if (!p) return Promise.reject(needProxy());
    return getJSON(p + '/yahoo/chart?symbol=' + encodeURIComponent(sym) + '&range=1d&interval=1m').then(function (j) {
      const r = j.chart && j.chart.result && j.chart.result[0];
      if (!r || r.meta.regularMarketPrice == null) throw new Error('Yahoo has no price for ' + sym);
      const m = r.meta, ts = m.regularMarketTime * 1000, q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
      const spark = (r.timestamp || []).map(function (t, i) { return q.close && q.close[i] != null ? [t * 1000, q.close[i]] : null; }).filter(Boolean);
      return { price: m.regularMarketPrice, ts: ts, src: 'Yahoo Finance', delayed: true, currency: m.currency, name: m.longName || m.shortName,
        prev: m.chartPreviousClose != null ? m.chartPreviousClose : m.previousClose, high: m.regularMarketDayHigh, low: m.regularMarketDayLow,
        h52: m.fiftyTwoWeekHigh, l52: m.fiftyTwoWeekLow, vol: m.regularMarketVolume, spark: spark, rangeLabel: 'Day' };
    });
  }
  /* Last 24 hours of prices for the small chart: [[t, close], ...] */
  function spark(inst) {
    if (inst.m !== 'CRYPTO' && inst.m !== 'PERP') return Promise.resolve(null);
    return cached('s:' + R.key(inst), function () {
      return candles(inst, Date.now() - 24 * 3600e3).then(function (c) { return c.map(function (x) { return [x.t, x.c]; }); });
    }, 120000);
  }
  /* Market open or closed now (exchange holidays are not known). */
  function status(m, now) {
    now = now || Date.now();
    if (m === 'CRYPTO' || m === 'PERP') return { open: true, text: 'Open 24/7' };
    if (m === 'CMDTY') {
      /* CME Globex: Sunday 6 PM to Friday 5 PM New York time, with a 5-6 PM break each day. Softs and grains trade shorter hours. */
      const pp = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(now));
      const gg = function (t) { return (pp.filter(function (p) { return p.type === t; })[0] || {}).value; };
      const mm = +gg('hour') * 60 + +gg('minute'), d = gg('weekday');
      const o = d !== 'Sat' && !(d === 'Sun' && mm < 1080) && !(d === 'Fri' && mm >= 1020) && !(mm >= 1020 && mm < 1080);
      return { open: o, text: o ? 'Futures market open (hours differ by commodity)' : 'Futures market closed (most trade Sun 6 PM to Fri 5 PM New York time)' };
    }
    if (m === 'US') {
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(now));
      const g = function (t) { return (parts.filter(function (p) { return p.type === t; })[0] || {}).value; };
      const min = +g('hour') * 60 + +g('minute'), wd = g('weekday');
      const open = wd !== 'Sat' && wd !== 'Sun' && min >= 570 && min < 960;
      return { open: open, text: open ? 'US market open' : 'US market closed (opens 9:30 AM New York time)' };
    }
    const p = R.istParts(now), wk = p.wd !== 0 && p.wd !== 6;
    if (m === 'MCX') { const o = wk && p.min >= 540 && p.min < 23 * 60 + 30; return { open: o, text: o ? 'MCX open' : 'MCX closed (9:00 AM to 11:30 PM IST, weekdays)' }; }
    const o = wk && p.min >= 555 && p.min < 930;
    return { open: o, text: o ? 'NSE open' : 'NSE closed (9:15 AM to 3:30 PM IST, weekdays)' };
  }
  /* Index or stock value for an F&O underlying */
  function underlying(und) { return cached('u:' + und, function () { return yahooQuote(undYahoo(und)); }); }

  const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  function nseDate(s) { const m = /^(\d{1,2})-(\w{3})-(\d{4})$/.exec(s || ''); return m ? new Date(Date.UTC(+m[3], MON[m[2]], +m[1])).toISOString().slice(0, 10) : null; }
  /* All futures and options of an underlying from NSE (best effort). */
  function nseChain(und) {
    const p = proxy(); if (!p) return Promise.reject(needProxy());
    return cached('nse:' + und, function () {
      return getJSON(p + '/nse/quote-derivative?symbol=' + encodeURIComponent(und)).then(function (j) {
        if (!j || !Array.isArray(j.stocks)) throw new Error('NSE did not answer (it often blocks cloud servers). Type the price from your broker app.');
        const rows = j.stocks.map(function (x) {
          const m = x.metadata || {}, ti = (x.marketDeptOrderBook || {}).tradeInfo || {};
          const type = /Futures/.test(m.instrumentType) ? 'FUT' : m.optionType === 'Call' ? 'CE' : m.optionType === 'Put' ? 'PE' : null;
          return { type: type, expiry: nseDate(m.expiryDate), strike: +m.strikePrice || 0, price: m.lastPrice, lot: ti.marketLot || null };
        }).filter(function (r) { return r.type && r.expiry; });
        return { rows: rows, und: j.underlyingValue, ts: Date.now() };
      }, function (e) {
        throw new Error('NSE did not answer (' + (e.message || 'error') + '; it often blocks cloud servers). Type the price from your broker app.');
      });
    }, 30000);
  }
  function nseDerivative(inst) {
    return nseChain(inst.und).then(function (c) {
      const r = c.rows.filter(function (x) { return x.type === inst.type && x.expiry === inst.expiry && (inst.type === 'FUT' || Math.abs(x.strike - inst.strike) < 1e-6); })[0];
      if (!r || !(r.price > 0)) throw new Error('NSE has no traded price for this contract. Type the price.');
      return { price: r.price, ts: c.ts, src: 'NSE website', delayed: true, und: c.und, lot: r.lot };
    });
  }

  /* ---- candles since a time, for pending orders and liquidations ----
     Resolves [{t,o,h,l,c}] oldest first, or [] when there is no candle source. */
  function candles(inst, since) {
    const age = Date.now() - since;
    if (inst.m === 'CRYPTO' || inst.m === 'PERP') {
      const iv = age < 15 * 3600e3 ? '1m' : age < 9 * 86400e3 ? '15m' : '1h';
      const path = (inst.m === 'PERP' ? '/fapi/v1/klines' : '/api/v3/klines') + '?symbol=' + inst.sym + '&interval=' + iv + '&limit=1000&startTime=' + since;
      const spotPath = '/api/v3/klines' + path.slice(path.indexOf('?'));
      const get = inst.m === 'PERP' ? getJSON(FAPI + path).catch(function () { return binance(spotPath); }) : binance(path);
      return get.then(function (a) { return a.map(function (k) { return { t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] }; }); });
    }
    const sym = yahooSym(inst);
    if (!sym || !proxy()) return Promise.resolve([]);
    const cs = yahooCandles(sym, since, Date.now(), age < 6 * 86400e3 ? '1m' : age < 55 * 86400e3 ? '5m' : '1h');
    if (inst.m !== 'CMDTY' || inst.cur !== 'INR') return cs;
    return Promise.all([cs, usdInr()]).then(function (a) { return a[0].map(function (c) { return { t: c.t, o: c.o * a[1], h: c.h * a[1], l: c.l * a[1], c: c.c * a[1] }; }); });
  }
  function yahooCandles(sym, from, to, iv) {
    const p = proxy(); if (!p) return Promise.reject(needProxy());
    return cached('c:' + sym + from + iv, function () {
      return getJSON(p + '/yahoo/chart?symbol=' + encodeURIComponent(sym) + '&interval=' + iv + '&period1=' + Math.floor(from / 1000) + '&period2=' + Math.ceil(to / 1000));
    }, 30000).then(function (j) {
      const r = j.chart && j.chart.result && j.chart.result[0];
      if (!r || !r.timestamp) return [];
      const q = r.indicators.quote[0], out = [];
      r.timestamp.forEach(function (t, i) { if (q.open[i] != null && q.high[i] != null) out.push({ t: t * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] }); });
      return out;
    });
  }
  /* ---- candles for the order-screen chart ----
     tf: 5m 15m 1h 4h 1d 1w. Resolves { bars: [{t,o,h,l,c,v}], note, noLines }. */
  const YTF = { '5m': ['5m', '5d'], '15m': ['15m', '1mo'], '1h': ['60m', '6mo'], '4h': ['60m', '1y'], '1d': ['1d', '2y'], '1w': ['1wk', '10y'] };
  function agg4h(bars) {
    const out = [], H4 = 4 * 3600e3, IST_MS = 5.5 * 3600e3;
    bars.forEach(function (b) {
      const k = Math.floor((b.t + IST_MS) / H4), last = out[out.length - 1];
      if (last && last.k === k) { last.h = Math.max(last.h, b.h); last.l = Math.min(last.l, b.l); last.c = b.c; last.v += b.v || 0; }
      else out.push({ k: k, t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 });
    });
    return out;
  }
  function chart(inst, tf) {
    if (inst.m === 'CRYPTO' || inst.m === 'PERP') {
      const qs = '?symbol=' + inst.sym + '&interval=' + tf + '&limit=500';
      const map = function (a) { return a.map(function (k) { return { t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[7] }; }); };
      if (inst.m === 'CRYPTO') return cached('ch:' + inst.sym + tf, function () { return binance('/api/v3/klines' + qs); }, 30000).then(function (a) { return { bars: map(a), note: 'Binance spot, live' }; });
      return cached('chp:' + inst.sym + tf, function () {
        return getJSON(FAPI + '/fapi/v1/klines' + qs).then(function (a) { return { bars: map(a), note: 'Binance futures, live' }; }, function () {
          return binance('/api/v3/klines' + qs).then(function (a) { return { bars: map(a), note: 'Binance SPOT candles (futures API not reachable)' }; });
        });
      }, 30000);
    }
    if (inst.m === 'MCX') return Promise.reject(new Error('No free MCX candles, so no chart here. Use your broker app\'s chart.'));
    const sym = inst.m === 'NFO' ? undYahoo(inst.und) : yahooSym(inst);
    const p = proxy(); if (!p) return Promise.reject(needProxy());
    const y = YTF[tf] || YTF['15m'];
    const get = cached('ych:' + sym + tf, function () { return getJSON(p + '/yahoo/chart?symbol=' + encodeURIComponent(sym) + '&interval=' + y[0] + '&range=' + y[1]); }, 60000).then(function (j) {
      const r = j.chart && j.chart.result && j.chart.result[0];
      if (!r || !r.timestamp) return [];
      const q = r.indicators.quote[0], out = [];
      r.timestamp.forEach(function (t, i) { if (q.open[i] != null && q.high[i] != null && q.close[i] != null) out.push({ t: t * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume ? q.volume[i] || 0 : 0 }); });
      return tf === '4h' ? agg4h(out) : out;
    });
    return Promise.all([get, inst.m === 'CMDTY' ? fxFor(inst) : Promise.resolve(1)]).then(function (a) {
      const fx = a[1], bars = fx === 1 ? a[0] : a[0].map(function (b) { return { t: b.t, o: b.o * fx, h: b.h * fx, l: b.l * fx, c: b.c * fx, v: b.v }; });
      if (inst.m === 'NFO') return { bars: bars, noLines: true, note: 'Chart of the underlying ' + (R.INDEX[inst.und] ? R.INDEX[inst.und].name : inst.und) + ' (no free F&O candles). Your stop and target are in the contract\'s price, so they are not drawn here.' };
      return { bars: bars, note: 'Yahoo Finance, delayed' + (inst.m === 'CMDTY' ? ', front-month future' + (fx !== 1 ? ' × USD/INR (today\'s rate)' : '') : '') };
    });
  }
  /* Price at an IST time on a date (the open of the candle starting then), for square-off. */
  function priceAt(inst, date, minutes) {
    const sym = inst.m === 'NFO' ? null : yahooSym(inst);
    if (!sym) return Promise.reject(new Error('no candles'));
    const t = R.istTs(date, minutes);
    return yahooCandles(sym, t - 30 * 60e3, t + 30 * 60e3, Date.now() - t < 6 * 86400e3 ? '1m' : '5m').then(function (cs) {
      const c = cs.filter(function (x) { return x.t >= t; })[0] || cs[cs.length - 1];
      if (!c) throw new Error('no candle');
      return { price: c.t >= t ? c.o : c.c, ts: c.t };
    });
  }
  /* Underlying close on an expiry date (for settling index/stock options and futures). */
  function closeOn(und, date) {
    const t = R.istTs(date, 0);
    return yahooCandles(undYahoo(und), t, t + 86400e3, '1d').then(function (cs) {
      const c = cs[cs.length - 1];
      if (!c || R.istDate(c.t) !== date) throw new Error('no close yet');
      return c.c;
    });
  }
  /* Binance funding history: [{t, rate, mark}] */
  function funding(sym, since) {
    return getJSON(FAPI + '/fapi/v1/fundingRate?symbol=' + sym + '&startTime=' + since + '&limit=1000').then(function (a) {
      return a.map(function (f) { return { t: f.fundingTime, rate: +f.fundingRate, mark: +f.markPrice }; }).filter(function (f) { return f.mark > 0; });
    });
  }
  /* Symbol search. market: NSE | US | CRYPTO | PERP */
  function search(market, q) {
    q = (q || '').trim();
    if (!q) return Promise.resolve([]);
    if (market === 'CRYPTO' || market === 'PERP') {
      return cached('ex:' + market, function () {
        /* the all-prices list is much smaller than exchangeInfo */
        return (market === 'PERP' ? getJSON(FAPI + '/fapi/v1/ticker/price') : binance('/api/v3/ticker/price')).then(function (a) {
          return a.filter(function (s) { return /USDT$/.test(s.symbol) && !/_/.test(s.symbol); }).map(function (s) { return { sym: s.symbol, name: s.symbol.replace(/USDT$/, '') + ' / USDT' }; });
        });
      }, 3600e3).then(function (all) {
        const u = q.toUpperCase();
        return all.filter(function (s) { return s.sym.indexOf(u) === 0; }).concat(all.filter(function (s) { return s.sym.indexOf(u) > 0; })).slice(0, 10);
      });
    }
    const p = proxy(); if (!p) return Promise.reject(needProxy());
    return getJSON(p + '/yahoo/search?q=' + encodeURIComponent(q)).then(function (j) {
      return (j.quotes || []).filter(function (x) {
        if (market === 'NSE') return x.exchange === 'NSI';
        return ['NMS', 'NYQ', 'NGM', 'NCM', 'ASE', 'PCX', 'BTS'].indexOf(x.exchange) >= 0 && (x.quoteType === 'EQUITY' || x.quoteType === 'ETF');
      }).map(function (x) { return { sym: market === 'NSE' ? x.symbol.replace(/\.NS$/, '') : x.symbol, name: x.longname || x.shortname || x.symbol }; });
    });
  }
  function testProxy(url) {
    return getJSON(url.replace(/\/+$/, '') + '/yahoo/chart?symbol=%5ENSEI&range=1d&interval=5m', 15000).then(function (j) {
      const m = j.chart.result[0].meta; return 'Working: NIFTY 50 = ' + m.regularMarketPrice;
    });
  }

  MP.tr.feeds = { quote: quote, chart: chart, spark: spark, status: status, underlying: underlying, nseChain: nseChain, candles: candles, priceAt: priceAt, closeOn: closeOn,
    funding: funding, search: search, testProxy: testProxy, hasProxy: function () { return !!proxy(); }, clear: function () { Object.keys(cache).forEach(function (k) { delete cache[k]; }); } };
})();
