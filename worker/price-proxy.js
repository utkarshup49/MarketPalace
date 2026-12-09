/* MarketPractice price proxy: a free Cloudflare Worker.
   Browsers cannot read Yahoo Finance or NSE directly (no CORS), so the paper
   trading page asks this worker, which fetches the data and adds CORS headers.
   It only forwards these read-only routes, and only to the allowed sites below.

     GET /yahoo/chart?symbol=RELIANCE.NS&range=1d&interval=1m   Yahoo chart (price + candles)
     GET /yahoo/search?q=hdfc                                     Yahoo symbol search
     GET /nse/quote-derivative?symbol=NIFTY                       NSE futures + options prices (best effort)
     GET /nse/option-chain-indices?symbol=NIFTY                   NSE option chain (best effort)
     GET /nse/option-chain-equities?symbol=RELIANCE               NSE option chain for a stock (best effort)
     GET /health                                                  "ok"

   NSE often blocks requests from cloud servers. When it does, the site asks you
   to type the price instead. Setup: docs/price-proxy-setup.md. */

const ALLOWED_ORIGINS = [
  'https://utkarshup49.github.io',
  'http://localhost:8000', 'http://127.0.0.1:8000', 'http://localhost:8080'
];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const NSE_PATHS = ['quote-derivative', 'option-chain-indices', 'option-chain-equities', 'quote-equity'];

function cors(origin) {
  const ok = ALLOWED_ORIGINS.indexOf(origin) >= 0;
  return {
    'Access-Control-Allow-Origin': ok ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Vary': 'Origin'
  };
}
function reply(body, status, origin, extra) {
  return new Response(body, { status: status, headers: Object.assign({ 'Content-Type': 'application/json' }, cors(origin), extra || {}) });
}

async function yahoo(path, params) {
  const host = 'https://query1.finance.yahoo.com';
  let url;
  if (path === 'chart') {
    const sym = params.get('symbol') || '';
    if (!/^[\w.^=\-&%]{1,40}$/.test(sym)) throw new Error('bad symbol');
    const range = /^(1d|5d|1mo|3mo|6mo|1y|2y|5y|max|60d|7d)$/.test(params.get('range')) ? params.get('range') : '1d';
    const interval = /^(1m|2m|5m|15m|30m|60m|1h|1d)$/.test(params.get('interval')) ? params.get('interval') : '5m';
    let q = 'range=' + range + '&interval=' + interval;
    if (/^\d+$/.test(params.get('period1') || '') && /^\d+$/.test(params.get('period2') || '')) q = 'period1=' + params.get('period1') + '&period2=' + params.get('period2') + '&interval=' + interval;
    url = host + '/v8/finance/chart/' + encodeURIComponent(sym) + '?' + q + '&includePrePost=false';
  } else if (path === 'search') {
    url = host + '/v1/finance/search?quotesCount=10&newsCount=0&q=' + encodeURIComponent((params.get('q') || '').slice(0, 40));
  } else throw new Error('unknown route');
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' }, cf: { cacheTtl: 20 } });
  return { status: r.status, body: await r.text() };
}

async function nse(path, params) {
  if (NSE_PATHS.indexOf(path) < 0) throw new Error('unknown route');
  const sym = (params.get('symbol') || '').toUpperCase();
  if (!/^[A-Z0-9&\-]{1,20}$/.test(sym)) throw new Error('bad symbol');
  const base = 'https://www.nseindia.com';
  const h = { 'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9', 'Referer': base + '/option-chain' };
  /* NSE wants the cookies its home page sets. */
  const home = await fetch(base + '/option-chain', { headers: h, redirect: 'follow' });
  const raw = home.headers.get('set-cookie') || '';
  const cookie = raw.split(/,(?=[^;]+?=)/).map(function (c) { return c.split(';')[0].trim(); }).filter(Boolean).join('; ');
  const r = await fetch(base + '/api/' + path + '?symbol=' + encodeURIComponent(sym), { headers: Object.assign({ Cookie: cookie }, h) });
  return { status: r.status, body: await r.text() };
}

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'GET') return reply('{"error":"GET only"}', 405, origin);
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] === 'health') return reply('"ok"', 200, origin);
      let out;
      if (parts[0] === 'yahoo') out = await yahoo(parts[1], url.searchParams);
      else if (parts[0] === 'nse') out = await nse(parts[1], url.searchParams);
      else return reply('{"error":"not found"}', 404, origin);
      return reply(out.body, out.status, origin, { 'Cache-Control': 'max-age=15' });
    } catch (e) {
      return reply(JSON.stringify({ error: String(e.message || e) }), 400, origin);
    }
  }
};
