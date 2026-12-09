/* MP.tr.rules: market rules for paper trading. Pure functions, no DOM, no
   network, so they can be tested in node (scripts/test_trade.js).

   Instrument (inst): { m: market, sym, type, und, expiry, strike, lot, name }
     m:    'NSE' (Indian cash), 'NFO' (NSE F&O), 'MCX', 'CRYPTO' (spot), 'PERP' (USDT perpetual), 'US'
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
    india:  { name: 'India (NSE, F&O, MCX)', cur: 'INR', sym: '₹', markets: ['NSE', 'NFO', 'MCX'] },
    crypto: { name: 'Crypto (spot and perpetuals)', cur: 'USDT', sym: '$', markets: ['CRYPTO', 'PERP'] },
    us:     { name: 'US stocks', cur: 'USD', sym: '$', markets: ['US'] }
  };
  const MARKETS = {
    NSE: 'NSE cash', NFO: 'NSE F&O', MCX: 'MCX commodities', CRYPTO: 'Crypto spot', PERP: 'Crypto perpetuals', US: 'US stocks'
  };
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
    US: [['CASH', 'Cash'], ['MARGIN', 'Margin']]
  };
  /* Square-off times (IST, minutes after midnight) for intraday positions, Zerodha's. */
  const SQUARE_OFF = { NSE: 15 * 60 + 20, NFO: 15 * 60 + 25, MCX: 23 * 60 + 5 };
  const MIS_LEVERAGE = 5;     /* SEBI peak margin: intraday equity needs 20% */
  const US_SHORT_MARGIN = 0.5; /* Reg T initial margin for shorts in a margin account */

  function key(i) {
    if (i.m === 'NFO') return 'NFO:' + i.und + ':' + i.expiry + ':' + i.type + (i.type === 'FUT' ? '' : ':' + i.strike);
    if (i.m === 'MCX') return 'MCX:' + i.sym + ':' + i.expiry;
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
    if (inst.m === 'US') return sideSign > 0 && product === 'CASH' ? 'paid' : sideSign > 0 ? 'paid' : 'margin';
    if (isOption(inst)) return sideSign > 0 ? 'paid' : 'margin';
    return 'margin';
  }
  /* Can this order open a position in this direction? Returns '' or the reason it is not allowed. */
  function canOpen(kind, inst, product, sideSign) {
    if (sideSign > 0) return '';
    if (inst.m === 'NSE' && product === 'CNC') return 'In India you cannot sell shares you do not hold in delivery (CNC). To short a stock, use Intraday (MIS), which is squared off by 3:20 PM, or futures or options to hold a short overnight.';
    if (inst.m === 'CRYPTO') return 'Spot crypto can only be sold if you hold it. To short, use a perpetual contract.';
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
    if (inst.m === 'NFO' || inst.m === 'MCX') {
      const pct = opts.marginPct != null ? opts.marginPct : defaultMarginPct(inst);
      const base = isOption(inst) ? Math.abs(qty) * (opts.und || inst.strike) : v;
      return base * pct / 100; /* since SEBI's peak margin rules, intraday F&O needs the full margin too */
    }
    return v;
  }
  function defaultMarginPct(inst) {
    if (inst.m === 'MCX') return (MCX[inst.sym] || {}).margin || 10;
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
    KINDS: KINDS, MARKETS: MARKETS, INDEX: INDEX, MCX: MCX, PRODUCTS: PRODUCTS, SQUARE_OFF: SQUARE_OFF,
    MIS_LEVERAGE: MIS_LEVERAGE, DP_CHARGE: DP_CHARGE, SQUARE_OFF_FEE: SQUARE_OFF_FEE,
    key: key, label: label, shortDate: shortDate, isOption: isOption, isDerivative: isDerivative, perpSpec: perpSpec,
    expiries: expiries, posClass: posClass, canOpen: canOpen, margin: margin, defaultMarginPct: defaultMarginPct,
    charges: charges, liqPrice: liqPrice, intrinsic: intrinsic, round2: round2,
    istDate: istDate, istTs: istTs, istParts: istParts
  };
})();
if (typeof module !== 'undefined') module.exports = MP.tr.rules;
