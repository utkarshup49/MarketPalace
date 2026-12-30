/* MP.tr.rules: market rules for paper trading. Pure functions, no DOM, no
   network, so they can be tested in node (scripts/test_trade.js).

   Instrument (inst): { m: market, sym, type, und, expiry, strike, lot, name }
     m:    'NSE' (Indian cash), 'NFO' (NSE F&O), 'MCX', 'CRYPTO' (spot), 'PERP' (USDT perpetual), 'US',
           'CMDTY' (commodities with no expiry: priced from the front-month US future; inst.cur = account currency)
     type: 'EQ' | 'FUT' | 'CE' | 'PE' | 'SPOT' | 'PERP'
     lot:  quantity per lot, in the units the price is quoted in
           (GOLD is quoted per 10 g and one lot is 1 kg, so lot = 100). Qty is always in these units.
   Sources (checked 2026-12-09):
     Charges: zerodha.com/charges (STT 0.05% futures and 0.15% options sell side from 1 Apr 2026, Budget 2026-27).
     Index lot sizes: NSE revision from the January 2026 series (NIFTY 65, BANKNIFTY 30, FINNIFTY 60, MIDCPNIFTY 120).
     Expiry: NSE moved weekly and monthly expiries to Tuesday from Sept 2025; only NIFTY keeps weekly options.
     Crypto: Binance USDT-M regular tier fees and tier-1 maintenance margin; liquidation formula from Binance's docs. */
var MP = (typeof window !== 'undefined' ? window : globalThis).MP = (typeof window !== 'undefined' ? window : globalThis).MP || {};
MP.tr = MP.tr || {};
(function () {
  const KINDS = {
    india:  { name: 'India (NSE, F&O, MCX)', cur: 'INR', sym: '₹', markets: ['NSE', 'NFO', 'MCX', 'CMDTY'] },
    crypto: { name: 'Crypto (spot and perpetuals)', cur: 'USDT', sym: '$', markets: ['CRYPTO', 'PERP'] },
    us:     { name: 'US stocks and commodities', cur: 'USD', sym: '$', markets: ['US', 'CMDTY'] }
  };
  const MARKETS = {
    NSE: 'NSE cash', NFO: 'NSE F&O', MCX: 'MCX commodities', CRYPTO: 'Crypto spot', PERP: 'Crypto perpetuals', US: 'US stocks', CMDTY: 'Commodities (no expiry)'
  };
  /* Commodities with no expiry. Price = Yahoo's continuous front-month US future (y), so it
     can jump when the contract rolls. Quotes keep the exchange's own numbers: where the exchange
     quotes in cents (grains, softs, livestock), 1 unit = 100 lb or 100 bushels, so
     price x quantity is still dollars. In an INR account the price is converted at USD/INR. */
  const CMDTY = {
    CRUDE:      { y: 'CL=F',  cat: 'Energy',    name: 'Crude oil (WTI)',   unit: 'barrel',           q: 'barrels',          margin: 10 },
    BRENT:      { y: 'BZ=F',  cat: 'Energy',    name: 'Brent crude',       unit: 'barrel',           q: 'barrels',          margin: 10 },
    NATGAS:     { y: 'NG=F',  cat: 'Energy',    name: 'Natural gas',       unit: 'mmBtu',            q: 'mmBtu',            margin: 15 },
    HEATOIL:    { y: 'HO=F',  cat: 'Energy',    name: 'Heating oil',       unit: 'gallon',           q: 'gallons',          margin: 10 },
    GASOLINE:   { y: 'RB=F',  cat: 'Energy',    name: 'Gasoline (RBOB)',   unit: 'gallon',           q: 'gallons',          margin: 10 },
    ETHANOL:    { y: 'CU=F',  cat: 'Energy',    name: 'Ethanol (Chicago)', unit: 'gallon',           q: 'gallons',          margin: 10 },
    GOLD:       { y: 'GC=F',  cat: 'Metals',    name: 'Gold',              unit: 'troy ounce',       q: 'ounces',           margin: 5 },
    SILVER:     { y: 'SI=F',  cat: 'Metals',    name: 'Silver',            unit: 'troy ounce',       q: 'ounces',           margin: 10 },
    PLATINUM:   { y: 'PL=F',  cat: 'Metals',    name: 'Platinum',          unit: 'troy ounce',       q: 'ounces',           margin: 10 },
    PALLADIUM:  { y: 'PA=F',  cat: 'Metals',    name: 'Palladium',         unit: 'troy ounce',       q: 'ounces',           margin: 10 },
    COPPER:     { y: 'HG=F',  cat: 'Metals',    name: 'Copper',            unit: 'lb',               q: 'lb',               margin: 10 },
    ALUMINIUM:  { y: 'ALI=F', cat: 'Metals',    name: 'Aluminium',         unit: 'tonne',            q: 'tonnes',           margin: 10 },
    CORN:       { y: 'ZC=F',  cat: 'Grains',    name: 'Corn',              unit: 'bushel', cents: 1, q: 'x 100 bushels',    margin: 5 },
    WHEAT:      { y: 'ZW=F',  cat: 'Grains',    name: 'Wheat (Chicago)',   unit: 'bushel', cents: 1, q: 'x 100 bushels',    margin: 5 },
    KCWHEAT:    { y: 'KE=F',  cat: 'Grains',    name: 'Wheat (KC hard red)', unit: 'bushel', cents: 1, q: 'x 100 bushels',  margin: 5 },
    SOYBEANS:   { y: 'ZS=F',  cat: 'Grains',    name: 'Soybeans',          unit: 'bushel', cents: 1, q: 'x 100 bushels',    margin: 5 },
    SOYMEAL:    { y: 'ZM=F',  cat: 'Grains',    name: 'Soybean meal',      unit: 'short ton',        q: 'short tons',       margin: 5 },
    SOYOIL:     { y: 'ZL=F',  cat: 'Grains',    name: 'Soybean oil',       unit: 'lb', cents: 1,     q: 'x 100 lb',         margin: 5 },
    OATS:       { y: 'ZO=F',  cat: 'Grains',    name: 'Oats',              unit: 'bushel', cents: 1, q: 'x 100 bushels',    margin: 5 },
    RICE:       { y: 'ZR=F',  cat: 'Grains',    name: 'Rough rice',        unit: '100 lb (cwt)',     q: 'x 100 lb (cwt)',   margin: 5 },
    COTTON:     { y: 'CT=F',  cat: 'Softs',     name: 'Cotton No. 2',      unit: 'lb', cents: 1,     q: 'x 100 lb',         margin: 8 },
    SUGAR:      { y: 'SB=F',  cat: 'Softs',     name: 'Sugar No. 11',      unit: 'lb', cents: 1,     q: 'x 100 lb',         margin: 8 },
    COFFEE:     { y: 'KC=F',  cat: 'Softs',     name: 'Coffee (Arabica)',  unit: 'lb', cents: 1,     q: 'x 100 lb',         margin: 10 },
    COCOA:      { y: 'CC=F',  cat: 'Softs',     name: 'Cocoa',             unit: 'tonne',            q: 'tonnes',           margin: 15 },
    OJ:         { y: 'OJ=F',  cat: 'Softs',     name: 'Orange juice',      unit: 'lb', cents: 1,     q: 'x 100 lb',         margin: 10 },
    LUMBER:     { y: 'LBR=F', cat: 'Softs',     name: 'Lumber',            unit: '1,000 board feet', q: 'x 1,000 board feet', margin: 10 },
    LIVECATTLE: { y: 'LE=F',  cat: 'Livestock', name: 'Live cattle',       unit: 'lb', cents: 1,     q: 'x 100 lb',         margin: 5 },
    FEEDERCATTLE: { y: 'GF=F', cat: 'Livestock', name: 'Feeder cattle',    unit: 'lb', cents: 1,     q: 'x 100 lb',         margin: 5 },
    LEANHOGS:   { y: 'HE=F',  cat: 'Livestock', name: 'Lean hogs',         unit: 'lb', cents: 1,     q: 'x 100 lb',         margin: 6 },
    MILK:       { y: 'DC=F',  cat: 'Livestock', name: 'Milk (Class III)',  unit: '100 lb (cwt)',     q: 'x 100 lb (cwt)',   margin: 5 }
  };
  /* "Price per ..." words for a commodity in an account currency */
  function cmdtyUnit(sym, cur) {
    const c = CMDTY[sym] || {};
    if (cur === 'INR') return '₹ per ' + (c.cents ? '100 ' + c.unit : c.unit) + ' (converted from US$)';
    return c.cents ? 'US cents per ' + c.unit + ' (= $ per 100 ' + c.unit + ')' : '$ per ' + c.unit;
  }
  /* Index derivatives. weekly: has weekly options (NSE: only NIFTY). yahoo: the index on Yahoo. */
  const INDEX = {
    NIFTY:      { lot: 65,  weekly: true,  yahoo: '^NSEI',      margin: 12, name: 'Nifty 50' },
    BANKNIFTY:  { lot: 30,  weekly: false, yahoo: '^NSEBANK',   margin: 12, name: 'Nifty Bank' },
    FINNIFTY:   { lot: 60,  weekly: false, yahoo: 'NIFTY_FIN_SERVICE.NS', margin: 12, name: 'Nifty Financial Services' },
    MIDCPNIFTY: { lot: 120, weekly: false, yahoo: 'NIFTY_MID_SELECT.NS', margin: 14, name: 'Nifty Midcap Select' },
    NIFTYNXT50: { lot: 25,  weekly: false, yahoo: '^NSMIDCP',   margin: 14, name: 'Nifty Next 50' }
  };
  /* MCX futures. lot = quote units per lot. MCX expiry dates vary by contract, so you pick the date. */
  const MCX = {
    GOLD:       { lot: 100,  unit: '₹ per 10 g',   size: '1 kg',        margin: 10, name: 'Gold' },
    GOLDM:      { lot: 10,   unit: '₹ per 10 g',   size: '100 g',       margin: 10, name: 'Gold Mini' },
    SILVER:     { lot: 30,   unit: '₹ per kg',     size: '30 kg',       margin: 12, name: 'Silver' },
    SILVERM:    { lot: 5,    unit: '₹ per kg',     size: '5 kg',        margin: 12, name: 'Silver Mini' },
    SILVERMIC:  { lot: 1,    unit: '₹ per kg',     size: '1 kg',        margin: 12, name: 'Silver Micro' },
    CRUDEOIL:   { lot: 100,  unit: '₹ per barrel', size: '100 barrels', margin: 30, name: 'Crude Oil' },
    CRUDEOILM:  { lot: 10,   unit: '₹ per barrel', size: '10 barrels',  margin: 30, name: 'Crude Oil Mini' },
    NATURALGAS: { lot: 1250, unit: '₹ per mmBtu',  size: '1,250 mmBtu', margin: 30, name: 'Natural Gas' },
    NATGASMINI: { lot: 250,  unit: '₹ per mmBtu',  size: '250 mmBtu',   margin: 30, name: 'Natural Gas Mini' },
    COPPER:     { lot: 2500, unit: '₹ per kg',     size: '2,500 kg',    margin: 10, name: 'Copper' }
  };
  /* Binance USDT-M tier 1: maintenance margin rate and max leverage. Others: a cautious default. */
  const PERP = { BTCUSDT: { mmr: 0.004, max: 125 }, ETHUSDT: { mmr: 0.005, max: 100 } };
  const PERP_DEFAULT = { mmr: 0.01, max: 50 };
  const PRODUCTS = {
    NSE: [['CNC', 'Delivery (CNC)'], ['MIS', 'Intraday (MIS)']],
    NFO: [['NRML', 'Overnight (NRML)'], ['MIS', 'Intraday (MIS)']],
    MCX: [['NRML', 'Overnight (NRML)'], ['MIS', 'Intraday (MIS)']],
    CRYPTO: [['SPOT', 'Spot']],
    PERP: [['ISO', 'Isolated margin'], ['CROSS', 'Cross margin']],
    US: [['CASH', 'Cash'], ['MARGIN', 'Margin']],
    CMDTY: [['CASH', 'Pay in full (buy only)'], ['MARGIN', 'Margin (buy or short)']]
  };
  /* Square-off times (IST, minutes after midnight) for intraday positions, Zerodha's. */
  const SQUARE_OFF = { NSE: 15 * 60 + 20, NFO: 15 * 60 + 25, MCX: 23 * 60 + 5 };
  const MIS_LEVERAGE = 5;     /* SEBI peak margin: intraday equity needs 20% */
  const US_SHORT_MARGIN = 0.5; /* Reg T initial margin for shorts in a margin account */

  function key(i) {
    if (i.m === 'NFO') return 'NFO:' + i.und + ':' + i.expiry + ':' + i.type + (i.type === 'FUT' ? '' : ':' + i.strike);
    if (i.m === 'MCX') return 'MCX:' + i.sym + ':' + i.expiry;
    if (i.m === 'CMDTY') return 'CMDTY:' + i.sym + ':' + (i.cur || 'USD');
    return i.m + ':' + i.sym;
  }
  function label(i) {
    if (i.m === 'NFO') {
      const d = shortDate(i.expiry);
      return i.und + ' ' + d + (i.type === 'FUT' ? ' FUT' : ' ' + fmtNum(i.strike) + ' ' + i.type);
    }
    if (i.m === 'MCX') return i.sym + ' ' + shortDate(i.expiry) + ' FUT';
    if (i.m === 'PERP') return i.sym + ' Perp';
    return i.sym;
  }
  function shortDate(iso) {
    const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const p = String(iso || '').split('-');
    return p.length === 3 ? (+p[2]) + ' ' + M[+p[1] - 1] + ' ' + p[0].slice(2) : String(iso);
  }
  function fmtNum(x) { return (Math.round(x * 100) / 100).toString(); }
  function isOption(i) { return i.type === 'CE' || i.type === 'PE'; }
  function isDerivative(i) { return i.m === 'NFO' || i.m === 'MCX' || i.m === 'PERP'; }
  function perpSpec(sym) { return PERP[sym] || PERP_DEFAULT; }

  /* ---- dates (IST) ---- */
  const IST = 330 * 60000;
  function istParts(ts) { const d = new Date(ts + IST); return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; }
  function istDate(ts) { const p = istParts(ts); return p.y + '-' + String(p.mo + 1).padStart(2, '0') + '-' + String(p.d).padStart(2, '0'); }
  /* ms timestamp of an IST wall-clock time on a YYYY-MM-DD date */
  function istTs(date, minutes) { const p = date.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2], 0, minutes || 0) - IST; }
  function iso(y, mo, d) { const x = new Date(Date.UTC(y, mo, d)); return x.toISOString().slice(0, 10); }
  function lastWeekday(y, mo, wd) { const last = new Date(Date.UTC(y, mo + 1, 0)); const back = (last.getUTCDay() - wd + 7) % 7; return iso(y, mo, last.getUTCDate() - back); }
  /* Coming NSE expiries for an underlying. Weekly (NIFTY options) = every Tuesday;
     monthly = last Tuesday of the month. Exchange holidays move an expiry to the
     previous trading day; that is not modelled, so check NSE near holidays. */
  function expiries(und, type, now) {
    now = now || Date.now();
    const today = istDate(now), p = istParts(now), out = [];
    const closed = p.min >= 15 * 60 + 30;
    const ok = function (d) { return d > today || (d === today && !closed); };
    for (let k = 0; k < 4; k++) { const d = lastWeekday(p.y, p.mo + k, 2); if (ok(d)) out.push(d); }
    const idx = INDEX[und];
    if (idx && idx.weekly && type !== 'FUT') {
      const base = new Date(Date.UTC(p.y, p.mo, p.d));
      for (let k = 0; k < 9; k++) {
        const x = new Date(base.getTime() + ((2 - base.getUTCDay() + 7) % 7 + 7 * k) * 86400000);
        const d = x.toISOString().slice(0, 10);
        if (ok(d) && out.indexOf(d) < 0) out.push(d);
      }
    }
    return out.sort().slice(0, idx && idx.weekly && type !== 'FUT' ? 8 : 3);
  }

  /* ---- position classes ----
     'paid': you pay the full price (delivery shares, spot crypto, US cash, option buying).
     'margin': only margin is blocked and P&L is settled on exit (intraday, futures, option selling, perps, US shorts). */
  function posClass(inst, product, sideSign) {
    if (inst.m === 'NSE') return product === 'CNC' ? 'paid' : 'margin';
    if (inst.m === 'CRYPTO') return 'paid';
    if (inst.m === 'CMDTY') return product === 'CASH' ? 'paid' : 'margin';
    if (inst.m === 'US') return sideSign > 0 && product === 'CASH' ? 'paid' : sideSign > 0 ? 'paid' : 'margin';
    if (isOption(inst)) return sideSign > 0 ? 'paid' : 'margin';
    return 'margin';
  }
  /* Can this order open a position in this direction? Returns '' or the reason it is not allowed. */
  function canOpen(kind, inst, product, sideSign) {
    if (sideSign > 0) return '';
    if (inst.m === 'NSE' && product === 'CNC') return 'In India you cannot sell shares you do not hold in delivery (CNC). To short a stock, use Intraday (MIS), which is squared off by 3:20 PM, or futures or options to hold a short overnight.';
    if (inst.m === 'CRYPTO') return 'Spot crypto can only be sold if you hold it. To short, use a perpetual contract.';
    if (inst.m === 'CMDTY' && product === 'CASH') return 'Pay in full can only buy. Choose Margin to sell short.';
    if (inst.m === 'US' && product === 'CASH') return 'A cash account cannot short. Choose Margin to short sell (50% margin).';
    return '';
  }
  /* Margin blocked when opening qty at price. opts: { lev, marginPct, und } */
  function margin(inst, product, qty, price, opts) {
    opts = opts || {};
    const v = Math.abs(qty) * price;
    if (inst.m === 'NSE') return product === 'MIS' ? v / MIS_LEVERAGE : v;
    if (inst.m === 'PERP') return v / (opts.lev || 1);
    if (inst.m === 'US') return v * US_SHORT_MARGIN;
    if (inst.m === 'CMDTY') return product === 'CASH' ? v : v * (opts.marginPct != null ? opts.marginPct : defaultMarginPct(inst)) / 100;
    if (inst.m === 'NFO' || inst.m === 'MCX') {
      const pct = opts.marginPct != null ? opts.marginPct : defaultMarginPct(inst);
      const base = isOption(inst) ? Math.abs(qty) * (opts.und || inst.strike) : v;
      return base * pct / 100; /* since SEBI's peak margin rules, intraday F&O needs the full margin too */
    }
    return v;
  }
  function defaultMarginPct(inst) {
    if (inst.m === 'MCX') return (MCX[inst.sym] || {}).margin || 10;
    if (inst.m === 'CMDTY') return (CMDTY[inst.sym] || {}).margin || 10;
    if (inst.m === 'NFO') return INDEX[inst.und] ? INDEX[inst.und].margin : 20;
    return 100;
  }

  /* ---- charges ----
     Returns { total, parts: {name: amount}, dp: bool }. side +1 buy, -1 sell. maker: limit order resting. */
  function charges(kind, inst, product, side, qty, price, o) {
    o = o || {};
    const v = Math.abs(qty) * price, parts = {};
    const add = function (n, x) { if (x) parts[n] = (parts[n] || 0) + x; };
    const buy = side > 0, sell = side < 0;
    let dp = false;
    if (inst.m === 'CRYPTO') add('Exchange fee', v * 0.001);
    else if (inst.m === 'PERP') add('Exchange fee', v * (o.maker ? 0.0002 : 0.0005));
    else if (inst.m === 'US') { if (sell) add('SEC fee', v * 0.0000206); }
    else if (inst.m === 'CMDTY') add('Broker fee / spread (est.)', v * 0.0005);
    else {
      let brok = 0, stt = 0, txn = 0, stamp = 0, sebi = v * 10 / 1e7;
      if (inst.m === 'NSE') {
        txn = v * 0.0000307;
        if (product === 'CNC') { stt = v * 0.001; if (buy) stamp = v * 0.00015; dp = sell; }
        else { brok = Math.min(20, v * 0.0003); if (sell) stt = v * 0.00025; if (buy) stamp = v * 0.00003; }
      } else if (inst.m === 'NFO') {
        if (isOption(inst)) { brok = 20; txn = v * 0.0003553; if (sell) stt = v * 0.0015; if (buy) stamp = v * 0.00003; }
        else { brok = Math.min(20, v * 0.0003); txn = v * 0.0000183; if (sell) stt = v * 0.0005; if (buy) stamp = v * 0.00002; }
      } else if (inst.m === 'MCX') {
        brok = Math.min(20, v * 0.0003); txn = v * 0.000021; if (sell) stt = v * 0.0001; if (buy) stamp = v * 0.00002;
      }
      if (o.settle) { brok = 0; txn = 0; stamp = 0; stt = o.exerciseStt || 0; }
      add('Brokerage', brok);
      add(inst.m === 'MCX' ? 'CTT' : 'STT', stt);
      add('Exchange charges', txn);
      add('SEBI fee', sebi);
      add('Stamp duty', stamp);
      add('GST', (brok + txn + sebi) * 0.18);
    }
    let total = 0;
    Object.keys(parts).forEach(function (k) { parts[k] = round2(parts[k]); total += parts[k]; });
    return { total: round2(total), parts: parts, dp: dp };
  }
  const DP_CHARGE = 15.34;            /* per scrip per day sold from delivery, incl. GST */
  const SQUARE_OFF_FEE = 50 * 1.18;   /* broker fee when the broker squares off MIS for you */
  function round2(x) { return Math.round(x * 100) / 100; }

  /* ---- crypto perpetual liquidation (Binance one-way mode, tier 1, cumB = 0) ----
     wb: wallet balance backing the position (isolated margin, or for cross: wallet minus
     other positions' maintenance plus their unrealised P&L). */
  function liqPrice(side, qty, entry, wb, mmr) {
    qty = Math.abs(qty);
    const lp = (wb - side * qty * entry) / (qty * mmr - side * qty);
    return lp > 0 && isFinite(lp) ? lp : 0;
  }

  /* Option value at expiry */
  function intrinsic(inst, und) { return Math.max(0, inst.type === 'CE' ? und - inst.strike : inst.strike - und); }

  MP.tr.rules = {
    KINDS: KINDS, MARKETS: MARKETS, INDEX: INDEX, MCX: MCX, CMDTY: CMDTY, cmdtyUnit: cmdtyUnit, PRODUCTS: PRODUCTS, SQUARE_OFF: SQUARE_OFF,
    MIS_LEVERAGE: MIS_LEVERAGE, DP_CHARGE: DP_CHARGE, SQUARE_OFF_FEE: SQUARE_OFF_FEE,
    key: key, label: label, shortDate: shortDate, isOption: isOption, isDerivative: isDerivative, perpSpec: perpSpec,
    expiries: expiries, posClass: posClass, canOpen: canOpen, margin: margin, defaultMarginPct: defaultMarginPct,
    charges: charges, liqPrice: liqPrice, intrinsic: intrinsic, round2: round2,
    istDate: istDate, istTs: istTs, istParts: istParts
  };
})();
if (typeof module !== 'undefined') module.exports = MP.tr.rules;
