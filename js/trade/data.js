/* MP.tr.data: reads and writes the 'ptrade' doc through MP.store (see js/trade/engine.js
   for the doc's shape), and MP.tr.auto: turns real prices into events (pending orders
   filling, intraday square-off, expiry, funding, liquidation). */
var MP = (typeof window !== 'undefined' ? window : globalThis).MP = (typeof window !== 'undefined' ? window : globalThis).MP || {};
MP.tr = MP.tr || {};
(function () {
  const R = MP.tr.rules, E = MP.tr.engine;
  const DOC = 'ptrade';
  const blank = function () { return { v: 1, accounts: {}, events: [], notes: {}, settings: {} }; };
  let n = 0;
  function uid(p) { return (p || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + (n++).toString(36); }
  function doc() { const d = MP.store.get(DOC, null) || blank(); d.accounts = d.accounts || {}; d.events = d.events || []; d.notes = d.notes || {}; d.settings = d.settings || {}; return d; }
  function save(fn) { return MP.store.update(DOC, blank(), function (d) { d = d || blank(); d.accounts = d.accounts || {}; d.events = d.events || []; d.notes = d.notes || {}; d.settings = d.settings || {}; fn(d); return d; }); }

  const D = MP.tr.data = {
    uid: uid, doc: doc,
    accounts: function () { const a = doc().accounts; return Object.keys(a).map(function (k) { return a[k]; }).filter(function (x) { return !x.deleted; }).sort(function (x, y) { return x.created - y.created; }); },
    account: function (id) { const a = doc().accounts[id]; return a && !a.deleted ? a : null; },
    saveAccount: function (a) { a.stamp = Date.now(); save(function (d) { d.accounts[a.id] = a; }); return a; },
    events: function () { return doc().events; },
    /* Add events; ids that already exist are skipped (so automatic events never double). */
    add: function (evs) {
      if (!Array.isArray(evs)) evs = [evs];
      save(function (d) {
        const have = {}; d.events.forEach(function (e) { have[e.id] = 1; });
        evs.forEach(function (e) { if (!have[e.id]) { d.events.push(e); have[e.id] = 1; } });
        d.events = E.sortEvents(d.events);
      });
    },
    state: function (id) { const a = D.account(id); return a ? E.build(a, doc().events) : null; },
    note: function (tid) { return doc().notes[tid] || {}; },
    saveNote: function (tid, v) { v.stamp = Date.now(); save(function (d) { d.notes[tid] = v; }); },
    settings: function () { return doc().settings || {}; },
    saveSettings: function (v) { v.stamp = Date.now(); save(function (d) { d.settings = v; }); },
    importDoc: function (x) {
      if (!x || !x.accounts || !Array.isArray(x.events)) throw new Error('Not a paper trading backup');
      save(function (d) {
        Object.keys(x.accounts).forEach(function (k) { const a = x.accounts[k]; if (!d.accounts[k] || (a.stamp || 0) > (d.accounts[k].stamp || 0)) d.accounts[k] = a; });
        const have = {}; d.events.forEach(function (e) { have[e.id] = 1; });
        x.events.forEach(function (e) { if (!have[e.id]) d.events.push(e); });
        d.events = E.sortEvents(d.events);
        Object.keys(x.notes || {}).forEach(function (k) { if (!d.notes[k] || (x.notes[k].stamp || 0) > (d.notes[k].stamp || 0)) d.notes[k] = x.notes[k]; });
      });
    }
  };

  /* ---------- automation ---------- */
  const SQ = R.SQUARE_OFF;

  /* Run once for an account. Resolves { added, manual: [ {kind, pk|oid, label, why, t} ] }.
     manual lists things only you can price (no free data), e.g. MCX square-off. */
  function run(id) {
    const a = D.account(id); if (!a) return Promise.resolve({ added: 0, manual: [] });
    const now = Date.now(), manual = [];
    let added = 0;
    const s0 = D.state(id);
    const jobs = [];

    /* Funding on perpetuals (exact Binance history). */
    Object.keys(s0.pos).forEach(function (pk) {
      const p = s0.pos[pk], tr = s0.open[pk];
      if (p.inst.m !== 'PERP' || !tr) return;
      jobs.push(MP.tr.feeds.funding(p.inst.sym, tr.opened + 1).then(function (fs) {
        const evs = fs.filter(function (f) { return f.t > tr.opened && f.t <= now; }).map(function (f) {
          return { id: 'fund:' + tr.id + ':' + f.t, a: id, t: f.t, k: 'fund', pk: pk, rate: f.rate, mark: f.mark };
        });
        if (evs.length) { D.add(evs); added += evs.length; }
      }).catch(function () {}));
    });

    return Promise.all(jobs).then(function () {
      /* Intraday square-off and expiry. */
      const s = D.state(id), today = R.istDate(now), nowMin = R.istParts(now).min;
      const jobs2 = [];
      Object.keys(s.pos).forEach(function (pk) {
        const p = s.pos[pk], tr = s.open[pk]; if (!tr) return;
        if (p.prod === 'MIS' && SQ[p.inst.m] != null) {
          const day = R.istDate(tr.opened), cut = SQ[p.inst.m];
          const due = day < today || nowMin >= cut;
          if (due && R.istTs(day, cut) > tr.opened) {
            const t = R.istTs(day, cut), eid = 'sq:' + tr.id;
            jobs2.push(MP.tr.feeds.priceAt(p.inst, day, cut).then(function (q) {
              D.add({ id: eid, a: id, t: t, k: 'sq', pk: pk, px: R.round2(q.price) }); added++;
            }).catch(function () {
              manual.push({ kind: 'sq', id: eid, pk: pk, t: t, label: R.label(p.inst), why: 'Intraday (MIS) position: the broker squares it off at ' + hm(cut) + ' IST on ' + day + '. Enter the price at that time.' });
            }));
          }
        }
        if (p.inst.expiry) {
          const done = p.inst.expiry < today || (p.inst.expiry === today && nowMin >= 15 * 60 + 30);
          if (!done) return;
          const t = R.istTs(p.inst.expiry, 15 * 60 + 30), eid = 'exp:' + tr.id;
          const ask = function () {
            manual.push({ kind: 'exp', id: eid, pk: pk, t: t, label: R.label(p.inst), opt: R.isOption(p.inst),
              why: R.isOption(p.inst) ? 'Expired on ' + p.inst.expiry + '. Enter the underlying\'s closing value that day; the option settles at its intrinsic value.' : 'Expired on ' + p.inst.expiry + '. Enter the final settlement price.' });
          };
          if (p.inst.m !== 'NFO') { ask(); return; }
          jobs2.push(MP.tr.feeds.closeOn(p.inst.und, p.inst.expiry).then(function (und) {
            const px = R.isOption(p.inst) ? R.intrinsic(p.inst, und) : und;
            D.add({ id: eid, a: id, t: t, k: 'exp', pk: pk, px: R.round2(px), und: und }); added++;
          }).catch(ask));
        }
      });
      return Promise.all(jobs2);
    }).then(function () { return triggers(id, now); }).then(function (n2) {
      added += n2;
      return { added: added, manual: manual };
    });
  }
  function hm(min) { const h = Math.floor(min / 60), m = min % 60; return (h > 12 ? h - 12 : h) + ':' + String(m).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM'); }

  /* Pending orders and liquidations from real candles, earliest first. */
  function triggers(id, now) {
    let added = 0;
    const candleCache = {};
    function cs(inst, since) {
      const k = R.key(inst);
      if (!candleCache[k] || candleCache[k].since > since) candleCache[k] = { since: since, p: MP.tr.feeds.candles(inst, since).catch(function () { return []; }) };
      return candleCache[k].p;
    }
    function step(round) {
      if (round > 30) return Promise.resolve(added);
      const s = D.state(id), cands = [];
      const quotes = {};
      const jobs = [];
      Object.keys(s.orders).forEach(function (oid) {
        const o = s.orders[oid];
        if (o.status !== 'open' || o.ot === 'MKT') return;
        let since = o.placed;
        if (o.parent) { const par = s.orders[o.parent]; if (!par || par.status !== 'filled') return; since = Math.max(since, par.closedAt); }
        jobs.push(cs(o.inst, since - 60000).then(function (c) {
          for (let i = 0; i < c.length; i++) {
            if (c[i].t < since - 5000) continue; /* only candles that start after the order: earlier prices could not fill it */
            const px = E.triggerPx(o, c[i]);
            if (px != null) { cands.push({ t: Math.max(c[i].t, since + 1), ev: { id: 'trg:' + oid, a: id, k: 'fill', oid: oid, px: R.round2(px), src: 'trigger', maker: o.ot === 'LMT' }, pri: o.ot === 'LMT' ? 1 : 0 }); break; }
          }
        }));
      });
      /* Liquidation: uses the liquidation price as it stands now. */
      const m = E.mark(s, quotes);
      m.rows.forEach(function (r) {
        if (r.p.inst.m !== 'PERP' || !r.liq || !r.tr) return;
        const long = r.p.qty > 0;
        jobs.push(cs(r.p.inst, r.tr.opened - 60000).then(function (c) {
          for (let i = 0; i < c.length; i++) {
            if (c[i].t < r.tr.opened - 5000) continue;
            if (long ? c[i].l <= r.liq : c[i].h >= r.liq) {
              cands.push({ t: Math.max(c[i].t, r.tr.opened + 1), ev: { id: 'liq:' + r.tr.id, a: id, k: 'liq', pk: r.p.pk, px: R.round2(r.liq) }, pri: -1 });
              break;
            }
          }
        }));
      });
      return Promise.all(jobs).then(function () {
        if (!cands.length) return added;
        cands.sort(function (x, y) { return x.t - y.t || x.pri - y.pri; });
        const c = cands[0];
        if (c.t > now) return added;
        c.ev.t = c.t;
        D.add(c.ev); added++;
        return step(round + 1);
      });
    }
    return step(0);
  }

  MP.tr.auto = { run: run, hm: hm };
})();
