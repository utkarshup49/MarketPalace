/* MP.tr.engine: rebuilds each paper trading account from its event log.

   Store doc 'ptrade' (saved through MP.store, merged across devices by js/sync.js):
     { v: 1,
       accounts: { <id>: { id, name, kind, start, created, charges, stamp, deleted } },
       events:   [ { id, a: accountId, t: ms, k: kind, ... } ],   append only, sorted by t then id
       notes:    { <tradeId>: { exit, mistakes: [], rating, lesson, strat, why, stamp } },
       settings: { proxy, stamp } }
   Event kinds:
     dep   { amt }                       add funds (negative = withdraw)
     ord   { oid, inst, side, qty, ot: MKT|LMT|SL|SLM, px, trg, prod, lev, mpct, stop, tgt, strat, why, oco, ro }
     fill  { oid, px, qty, src, maker }  src: you | quote | trigger
     cxl   { oid }                       cancel an open order
     mod   { oid, px, trg }              change an open order
     fund  { pk, rate, mark }            perpetual funding at its funding time
     sq    { pk, px }                    broker's intraday square-off
     liq   { pk, px }                    liquidation
     exp   { pk, px, und }               expiry settlement (px = settlement price per unit)
     reset {}                            start the account again from its starting balance
   Events with fixed ids (sq:, liq:, exp:, fund:) are made the same way on every
   device, so merging two devices never doubles them. Pure: no DOM, no network. */
var MP = (typeof window !== 'undefined' ? window : globalThis).MP = (typeof window !== 'undefined' ? window : globalThis).MP || {};
MP.tr = MP.tr || {};
(function () {
  const R = (typeof module !== 'undefined' && !MP.tr.rules) ? require('./rules.js') : MP.tr.rules;
  const sgn = function (x) { return x > 0 ? 1 : x < 0 ? -1 : 0; };
  const EPS = 1e-9;

  function sortEvents(evs) {
    return evs.slice().sort(function (x, y) { return x.t - y.t || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); });
  }

  function newState(acct) {
    return { acct: acct, cash: acct.start || 0, deposits: 0, pos: {}, orders: {}, trades: [], open: {},
      realized: 0, charges: 0, funding: 0, curve: [{ t: acct.created || 0, eq: acct.start || 0, r: 0 }], ledger: [], season: 1, dp: {}, issues: [] };
  }

  /* Replay one account. events: all events (any account) or just this one's. */
  function build(acct, events) {
    const s = newState(acct);
    sortEvents(events.filter(function (e) { return e.a === acct.id; })).forEach(function (e) {
      try { apply(s, e); } catch (err) { s.issues.push({ id: e.id, msg: String(err && err.message || err) }); }
    });
    return s;
  }

  function led(s, e, what, amt, extra) {
    s.ledger.push(Object.assign({ t: e.t, id: e.id, what: what, amt: R.round2(amt), cash: R.round2(s.cash) }, extra || {}));
  }
  function point(s, t) { s.curve.push({ t: t, eq: R.round2(s.acct.start + s.realized), r: s.realized }); }

  function apply(s, e) {
    switch (e.k) {
      case 'dep':
        s.cash += e.amt; s.deposits += e.amt;
        led(s, e, e.amt >= 0 ? 'Funds added' : 'Funds withdrawn', e.amt); break;
      case 'reset':
        Object.keys(s.open).forEach(function (pk) { s.open[pk].abandoned = true; });
        s.cash = s.acct.start || 0; s.deposits = 0; s.pos = {}; s.open = {}; s.season++;
        Object.keys(s.orders).forEach(function (o) { if (s.orders[o].status === 'open') s.orders[o].status = 'cancelled'; });
        led(s, e, 'Account reset', 0); break;
      case 'ord': {
        const o = Object.assign({}, e, { status: 'open', placed: e.t });
        s.orders[e.oid] = o; break;
      }
      case 'cxl': {
        const o = s.orders[e.oid]; if (o && o.status === 'open') { o.status = 'cancelled'; o.closedAt = e.t; }
        /* cancelling an entry also cancels its stop and target */
        Object.keys(s.orders).forEach(function (k) { const c = s.orders[k]; if (c.parent === e.oid && c.status === 'open') { c.status = 'cancelled'; c.closedAt = e.t; } });
        break;
      }
      case 'mod': { const o = s.orders[e.oid]; if (o && o.status === 'open') { if (e.px != null) o.px = e.px; if (e.trg != null) o.trg = e.trg; } break; }
      case 'fill': {
        const o = s.orders[e.oid];
        if (!o) throw new Error('Fill for an unknown order');
        if (o.status !== 'open') return;
        if (o.parent && (!s.orders[o.parent] || s.orders[o.parent].status !== 'filled')) return; /* stop/target wait for their entry */
        const pk = pkey(o.inst, o.prod);
        let qty = e.qty != null ? e.qty : o.qty;
        if (o.ro) {
          const p = s.pos[pk];
          if (!p || sgn(p.qty) === o.side || !p.qty) { o.status = 'cancelled'; o.closedAt = e.t; return; }
          qty = Math.min(qty, Math.abs(p.qty));
        }
        o.status = 'filled'; o.fillPx = e.px; o.closedAt = e.t; o.src = e.src;
        trade(s, e, o, pk, o.side * qty, e.px, { src: e.src, maker: e.maker });
        if (o.oco) Object.keys(s.orders).forEach(function (k) {
          const x = s.orders[k]; if (x.oco === o.oco && x.oid !== o.oid && x.status === 'open') { x.status = 'cancelled'; x.closedAt = e.t; }
        });
        break;
      }
      case 'sq': case 'liq': case 'exp': {
        const p = s.pos[e.pk];
        if (!p || !p.qty) return;
        const o = { oid: e.id, inst: p.inst, prod: p.prod, side: -sgn(p.qty), qty: Math.abs(p.qty), lev: p.lev };
        trade(s, e, o, e.pk, -p.qty, e.px, { src: e.k, und: e.und });
        break;
      }
      case 'fund': {
        const p = s.pos[e.pk];
        if (!p || !p.qty) return;
        const amt = -p.qty * e.mark * e.rate;
        s.cash += amt; s.funding += amt; s.realized += amt;
        if (p.margin != null && p.prod === 'ISO') p.margin += amt; /* funding comes out of isolated margin */
        const tr = s.open[e.pk]; if (tr) tr.funding += amt;
        led(s, e, 'Funding ' + R.label(p.inst) + ' (' + (e.rate * 100).toFixed(4) + '%)', amt);
        point(s, e.t);
        break;
      }
    }
  }

  function pkey(inst, prod) { return R.key(inst) + '|' + prod; }

  /* Apply a signed quantity at a price to a position. Handles open, add, reduce, close and flip. */
  function trade(s, e, o, pk, dq, px, x) {
    const p = s.pos[pk];
    if (p && p.qty && sgn(p.qty) !== sgn(dq)) {
      const closeQ = Math.min(Math.abs(dq), Math.abs(p.qty));
      reduce(s, e, o, pk, closeQ, px, x);
      const rest = Math.abs(dq) - closeQ;
      if (rest > EPS && !o.ro) open(s, e, o, pk, sgn(dq) * rest, px, x);
    } else open(s, e, o, pk, dq, px, x);
  }

  function chargesFor(s, e, o, side, q, px, x) {
    if (s.acct.charges === false) return 0;
    let ex = 0;
    if (x.src === 'exp' && R.isOption(o.inst) && side < 0 && px > 0) ex = q * px * 0.0015; /* STT on exercised long options */
    const c = R.charges(s.acct.kind, o.inst, o.prod, side, q, px, { maker: x.maker, settle: x.src === 'exp', exerciseStt: ex });
    let total = c.total;
    if (c.dp) { const d = o.inst.sym + '|' + R.istDate(e.t); if (!s.dp[d]) { s.dp[d] = 1; total += R.DP_CHARGE; } }
    if (x.src === 'sq' && s.acct.kind === 'india') total += R.SQUARE_OFF_FEE;
    if (x.src === 'liq') { const spec = R.perpSpec(o.inst.sym); total += q * px * spec.mmr; } /* liquidation clearance fee */
    return R.round2(total);
  }

  function open(s, e, o, pk, dq, px, x) {
    const q = Math.abs(dq), side = sgn(dq);
    let p = s.pos[pk];
    if (!p || !p.qty) {
      p = s.pos[pk] = { pk: pk, inst: o.inst, prod: o.prod, qty: 0, avg: 0, margin: 0, lev: o.lev || 1, mpct: o.mpct,
        cls: R.posClass(o.inst, o.prod, side), opened: e.t, stop: o.stop, tgt: o.tgt };
      s.open[pk] = { id: 't' + e.id, a: s.acct.id, pk: pk, inst: o.inst, prod: o.prod, side: side, opened: e.t, season: s.season,
        stop: o.stop, tgt: o.tgt, strat: o.strat || '', why: o.why || '', lev: o.lev || 1, mode: o.prod,
        inQ: 0, inV: 0, outQ: 0, outV: 0, maxQ: 0, gross: 0, charges: 0, funding: 0, fills: [] };
    }
    const tr = s.open[pk];
    const ch = chargesFor(s, e, o, side, q, px, x);
    p.avg = (p.avg * Math.abs(p.qty) + px * q) / (Math.abs(p.qty) + q);
    p.qty += dq;
    if (p.cls === 'paid') s.cash -= q * px;
    else p.margin += R.margin(o.inst, o.prod, q, px, { lev: o.lev, marginPct: o.mpct });
    s.cash -= ch; s.charges += ch; s.realized -= ch;
    tr.inQ += q; tr.inV += q * px; tr.maxQ = Math.max(tr.maxQ, Math.abs(p.qty)); tr.charges += ch;
    tr.fills.push({ t: e.t, side: side, qty: q, px: px, src: x.src || 'you', ch: ch, oid: o.oid });
    led(s, e, (side > 0 ? 'Buy ' : 'Sell ') + fmtQ(q) + ' ' + R.label(o.inst) + ' @ ' + px, p.cls === 'paid' ? -q * px - ch : -ch, { charges: ch });
    point(s, e.t);
  }

  function reduce(s, e, o, pk, q, px, x) {
    const p = s.pos[pk], tr = s.open[pk], side = -sgn(p.qty);
    const ch = chargesFor(s, e, o, side, q, px, x);
    const pnl = (px - p.avg) * q * sgn(p.qty);
    const frac = q / Math.abs(p.qty);
    if (p.cls === 'paid') s.cash += q * px;
    else { s.cash += pnl; p.margin -= p.margin * frac; }
    p.qty -= sgn(p.qty) * q;
    s.cash -= ch; s.charges += ch; s.realized += pnl - ch;
    if (tr) {
      tr.outQ += q; tr.outV += q * px; tr.gross += pnl; tr.charges += ch;
      tr.fills.push({ t: e.t, side: side, qty: q, px: px, src: x.src || 'you', ch: ch, oid: o.oid });
    }
    led(s, e, (x.src === 'sq' ? 'Auto square-off: ' : x.src === 'liq' ? 'LIQUIDATED: ' : x.src === 'exp' ? 'Expiry settlement: ' : '') +
      (side > 0 ? 'Buy ' : 'Sell ') + fmtQ(q) + ' ' + R.label(o.inst) + ' @ ' + R.round2(px), (p.cls === 'paid' ? q * px : pnl) - ch, { charges: ch, pnl: R.round2(pnl) });
    if (Math.abs(p.qty) < EPS) {
      p.qty = 0;
      if (tr) { close(s, tr, e.t, x.src); delete s.open[pk]; }
      delete s.pos[pk];
      Object.keys(s.orders).forEach(function (k) { const z = s.orders[k]; if (z.ro && z.status === 'open' && pkey(z.inst, z.prod) === pk) { z.status = 'cancelled'; z.closedAt = e.t; } });
    }
    point(s, e.t);
  }

  function close(s, tr, t, src) {
    tr.closed = t;
    tr.entry = tr.inV / tr.inQ; tr.exit = tr.outQ ? tr.outV / tr.outQ : null;
    tr.net = R.round2(tr.gross - tr.charges + tr.funding);
    tr.exitBy = src || 'you';
    tr.risk = tr.stop ? Math.abs(tr.entry - tr.stop) * tr.maxQ : null;
    tr.R = tr.risk ? tr.net / tr.risk : null;
    tr.market = tr.inst.m;
    s.trades.push(tr);
  }
  function fmtQ(q) { return String(Math.round(q * 1e8) / 1e8); }

  /* Live view of an account with current prices. quotes: { <inst key>: { price } } */
  function mark(s, quotes) {
    let paidV = 0, unreal = 0, used = 0, unrealLoss = 0;
    const rows = Object.keys(s.pos).map(function (pk) {
      const p = s.pos[pk], q = quotes[R.key(p.inst)];
      const ltp = q && q.price != null ? q.price : null;
      const px = ltp != null ? ltp : p.avg;
      const u = (px - p.avg) * p.qty;
      if (p.cls === 'paid') paidV += p.qty * px; else { unreal += u; used += p.margin; if (u < 0) unrealLoss += u; }
      return { p: p, ltp: ltp, u: u, pct: p.avg ? (px / p.avg - 1) * 100 * Math.sign(p.qty) : 0, tr: s.open[pk] };
    });
    const equity = s.cash + paidV + unreal;
    /* Crypto cross margin: liquidation prices use the whole wallet. */
    rows.forEach(function (r) {
      const p = r.p;
      if (p.inst.m !== 'PERP') return;
      const spec = R.perpSpec(p.inst.sym);
      let wb = p.margin;
      if (p.prod === 'CROSS') {
        wb = s.cash - used + p.margin;
        rows.forEach(function (o) { if (o !== r && o.p.inst.m === 'PERP') { wb += o.u - (o.p.prod === 'CROSS' ? Math.abs(o.p.qty) * (o.ltp || o.p.avg) * R.perpSpec(o.p.inst.sym).mmr : 0); } });
      }
      r.liq = R.liqPrice(Math.sign(p.qty), p.qty, p.avg, wb, spec.mmr);
    });
    return { rows: rows, equity: equity, cash: s.cash, used: used, unreal: unreal, holdings: paidV,
      available: s.cash - used + unrealLoss, pnl: equity - (s.acct.start || 0) - s.deposits };
  }

  /* Order check before placing. Returns { ok, reason, cost, margin, charges, value }. */
  function preview(s, o, quotes) {
    const v = Math.abs(o.qty) * o.px;
    const pk = pkey(o.inst, o.prod), p = s.pos[pk];
    const reducing = p && p.qty && sgn(p.qty) !== o.side;
    const openQ = reducing ? Math.max(0, o.qty - Math.abs(p.qty)) : o.qty;
    const cls = R.posClass(o.inst, o.prod, o.side);
    let need = 0, marginNeed = 0;
    if (openQ > 0) {
      if (cls === 'paid') need = openQ * o.px;
      else { marginNeed = R.margin(o.inst, o.prod, openQ, o.px, { lev: o.lev, marginPct: o.mpct }); need = marginNeed; }
    }
    const ch = s.acct.charges === false ? { total: 0, parts: {} } : R.charges(s.acct.kind, o.inst, o.prod, o.side, o.qty, o.px, { maker: o.ot === 'LMT' });
    const m = mark(s, quotes || {});
    const res = { ok: true, reason: '', value: v, cost: need, margin: marginNeed, charges: ch, available: m.available, reducing: reducing };
    if (!(o.qty > 0) || !(o.px > 0)) return Object.assign(res, { ok: false, reason: 'Enter a quantity and a price above zero.' });
    if (o.inst.lot > 1 && Math.abs(o.qty / o.inst.lot - Math.round(o.qty / o.inst.lot)) > 1e-9) return Object.assign(res, { ok: false, reason: 'Quantity must be whole lots of ' + o.inst.lot + '.' });
    if (openQ > 0 && !reducing) {
      const why = R.canOpen(s.acct.kind, o.inst, o.prod, o.side);
      if (why) return Object.assign(res, { ok: false, reason: why });
    }
    if (reducing && openQ > 0) {
      const why = R.canOpen(s.acct.kind, o.inst, o.prod, o.side);
      if (why) return Object.assign(res, { ok: false, reason: 'You hold only ' + Math.abs(p.qty) + '. ' + why });
    }
    if (o.inst.m === 'PERP') {
      const spec = R.perpSpec(o.inst.sym);
      if (o.lev > spec.max) return Object.assign(res, { ok: false, reason: 'Binance allows at most ' + spec.max + 'x on ' + o.inst.sym + ' (small positions).' });
      if (p && p.qty && !reducing && p.lev !== o.lev) return Object.assign(res, { ok: false, reason: 'This position uses ' + p.lev + 'x. Add to it at the same leverage, or close it first.' });
    }
    if (need + ch.total > m.available + 1e-6) return Object.assign(res, { ok: false, reason: 'Not enough funds: this needs ' + R.round2(need + ch.total) + ' but ' + R.round2(Math.max(0, m.available)) + ' is available.' });
    return res;
  }

  /* Does a pending order trigger in this candle {t,o,h,l,c}? Returns the fill price or null.
     Gaps fill at the open (worse for stops, better for limits), like a real exchange. */
  function triggerPx(o, c) {
    const buy = o.side > 0;
    if (o.ot === 'LMT') {
      if (buy && c.l <= o.px) return Math.min(c.o, o.px);
      if (!buy && c.h >= o.px) return Math.max(c.o, o.px);
      return null;
    }
    if (o.ot === 'SLM' || o.ot === 'SL') {
      const hit = buy ? c.h >= o.trg : c.l <= o.trg;
      if (!hit) return null;
      const at = buy ? Math.max(c.o, o.trg) : Math.min(c.o, o.trg);
      if (o.ot === 'SLM') return at;
      /* stop-limit: fills at the limit price if the candle reaches it after the trigger */
      if (buy ? at <= o.px : at >= o.px) return at;
      return (buy ? c.l <= o.px : c.h >= o.px) ? o.px : null;
    }
    return null;
  }

  MP.tr.engine = { build: build, mark: mark, preview: preview, triggerPx: triggerPx, pkey: pkey, sortEvents: sortEvents };
})();
if (typeof module !== 'undefined') module.exports = MP.tr.engine;
