/* Playbook & review: the trader's own setups, mistake tags, discipline rules,
   costs, and the review of every bar-replay trade (process score, stats by
   setup and market mood, exit review, skill-or-luck, go-live scorecard).

   Store doc 'playbook' (latest edit wins across devices):
     { v:1, setups:[{id, name, side:'long'|'short'|'both', rules:[text]}],
       guard:{ maxTrades, maxLossPct, cooldown },   0 = off; cooldown = candles to wait after 2 losses in a row
       costs:{ on, slip } }                          slip = % worse fill on market orders
   Replay trades live in the doc 'paper' (js/practice/replay.js) and carry
   setup, setupName, ticked, total, conf, tags[], mfe, mae, regime, gross, costs, post. */
(function () {
  const PR = MP.practice;
  const esc = function (s) { return MP.ui.esc(s); };

  /* Mistakes to tag after a trade. The ones marked auto are also detected by the replay. */
  const MISTAKES = [
    ['No setup', 'Took a trade that matches none of your setups', true],
    ['Skipped rules', 'Entered with some setup rules not met', true],
    ['Chased entry', 'Entered late, after the move had run'],
    ['Stop too tight', 'Stop inside normal noise, hit before the idea played out'],
    ['Widened stop', 'Moved the stop further away to avoid a loss', true],
    ['Exited early (fear)', 'Closed a working trade before stop or target'],
    ['Held too long (greed)', 'Ignored the target or a clear exit signal'],
    ['Size too big', 'Risked more than your plan allows'],
    ['Revenge trade', 'Traded soon after a loss, often bigger, to win it back', true],
    ['Against bigger trend', 'Fought the weekly or daily trend']
  ];
  const DEFAULT_SETUPS = [
    { id: 's1', name: 'Bullish candle at support', side: 'long', rules: ['Prior downtrend is clear', 'Candle meets the textbook rules', 'Support is near: stop within about 4%', 'Volume above its 10-day average', 'Reward to risk at least 1.5'] },
    { id: 's2', name: 'Breakout with volume', side: 'long', rules: ['Resistance tested at least twice', 'Candle closes above resistance', 'Volume at least 1.5× average', 'Stop below the breakout candle or the old resistance', 'Reward to risk at least 1.5'] },
    { id: 's3', name: 'Trend pullback', side: 'both', rules: ['Weekly and daily trend agree (price vs 50 SMA)', 'Price pulls back to the 20 SMA or a support/resistance level', 'Reversal candle in the trend direction', 'Reward to risk at least 1.5'] }
  ];
  function get() {
    const d = MP.store.get('playbook', null);
    const o = d && d.v === 1 ? d : { v: 1, setups: JSON.parse(JSON.stringify(DEFAULT_SETUPS)) };
    o.guard = Object.assign({ maxTrades: 0, maxLossPct: 0, cooldown: 0 }, o.guard || {});
    o.costs = Object.assign({ on: true, slip: 0.05 }, o.costs || {});
    return o;
  }
  function save(o) { MP.store.set('playbook', o); }
  function setup(id) { return get().setups.find(function (s) { return s.id === id; }) || null; }

  /* Zerodha equity charges (same figures as the Trade space, js/trade/rules.js).
     product 'CNC' = delivery, 'MIS' = intraday. side +1 buy, -1 sell. */
  function charges(product, side, qty, price) {
    const v = Math.abs(qty) * price, buy = side > 0, sell = side < 0;
    let brok = 0, stt = 0, stamp = 0, dp = 0;
    const txn = v * 0.0000307, sebi = v * 10 / 1e7;
    if (product === 'CNC') { stt = v * 0.001; if (buy) stamp = v * 0.00015; if (sell) dp = 15.34; }
    else { brok = Math.min(20, v * 0.0003); if (sell) stt = v * 0.00025; if (buy) stamp = v * 0.00003; }
    return Math.round((brok + stt + txn + sebi + stamp + (brok + txn + sebi) * 0.18 + dp) * 100) / 100;
  }

  function trades() { const a = MP.store.get('paper', null); return a && a.trades ? a.trades : []; }

  /* ---------- the page ---------- */
  PR.register({
    id: 'playbook', section: 'trade', icon: '📒', name: 'Playbook & review',
    desc: 'Your setups, mistake tags and discipline rules, plus a review of every replay trade: process score, exit review, skill or luck, and a go-live scorecard.',
    statLine: function () { const t = trades(); return t.length ? t.length + ' replay trades reviewed' : 'Set up your playbook'; },
    intro: 'Write your setups once; the replay asks which one you are trading and which rules are met. After each trade you tag any mistakes. This page then shows what is working, what is costing you, and whether your results are skill or luck.',
    render: function (el, args) { draw(el, args[0] || 'review'); }
  });

  function draw(el, tab) {
    const TABS = [['review', 'Review'], ['setups', 'My setups'], ['rules', 'Rules & costs'], ['streaks', 'Streak simulator']];
    el.innerHTML = '<div class="pbar"><div class="seg" id="pbt">' + TABS.map(function (t) { return '<button data-tab="' + t[0] + '"' + (t[0] === tab ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div></div><div id="pbb"></div>';
    MP.ui.$('#pbt', el).onclick = function (e) { const b = e.target.closest('[data-tab]'); if (b) draw(el, b.dataset.tab); };
    const box = MP.ui.$('#pbb', el);
    ({ review: review, setups: setupsTab, rules: rulesTab, streaks: streaksTab })[tab](box, el);
  }

  function rOf(ts) { return ts.map(function (t) { return t.r; }).filter(function (r) { return r != null; }); }
  function avg(xs) { return xs.length ? xs.reduce(function (s, x) { return s + x; }, 0) / xs.length : null; }
  function fR(x) { return x == null ? '–' : (x >= 0 ? '+' : '') + x.toFixed(2) + 'R'; }
  function clean(t) { return !!t.setup && !(t.tags || []).length; }
  function table(title, rows, cols, note) {
    if (!rows.length) return '';
    return '<h2>' + title + '</h2><div class="tscroll"><table class="tlog"><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>' + (note ? '<p class="small muted">' + note + '</p>' : '');
  }
  function groupRows(ts, key) {
    const g = {};
    ts.forEach(function (t) { const k = key(t) || '(none)'; (g[k] = g[k] || []).push(t); });
    return Object.keys(g).sort(function (a, b) { return g[b].length - g[a].length; }).map(function (k) {
      const x = g[k], rs = rOf(x), w = rs.filter(function (r) { return r > 0; }).length;
      const tot = rs.reduce(function (s, r) { return s + r; }, 0);
      return [esc(k), x.length, rs.length ? Math.round(w / rs.length * 100) + '%' : '–', '<span class="' + (avg(rs) >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + fR(avg(rs)) + '</span>', fR(tot), Math.round(x.filter(clean).length / x.length * 100) + '%'];
    });
  }

  function review(box, el) {
    const ts = trades();
    if (!ts.length) {
      box.innerHTML = '<p class="muted">No replay trades yet. Start a <a href="#replay">bar replay</a>, pick a setup when you place a trade, and your review builds up here.</p>' + MP.edge.readinessHtml([]);
      return;
    }
    const rs = rOf(ts), cl = ts.filter(clean), messy = ts.filter(function (t) { return !clean(t); });
    let h = MP.edge.readinessHtml(ts);
    h += '<div class="kpis">' + [
      ['Process score', Math.round(cl.length / ts.length * 100) + '%', cl.length + ' of ' + ts.length + ' trades had a setup and no mistakes'],
      ['Clean trades', fR(avg(rOf(cl))), 'average per trade'],
      ['Trades with mistakes', fR(avg(rOf(messy))), 'average per trade'],
      ['Charges paid', PR.money(ts.reduce(function (s, t) { return s + (t.costs || 0); }, 0)), 'brokerage, STT, slippage']
    ].map(function (k) { return '<div class="kpi"><span>' + k[0] + '</span><b>' + k[1] + '</b><em>' + k[2] + '</em></div>'; }).join('') + '</div>';
    h += '<p class="small muted">A trade that followed your rules and still lost is a good trade. The process score counts those as wins; the market decides the rest.</p>';
    h += MP.edge.luckHtml(rs);

    /* mistakes: what each one costs */
    const mk = {};
    ts.forEach(function (t) { (t.tags || []).forEach(function (m) { (mk[m] = mk[m] || []).push(t); }); });
    const cleanAvg = avg(rOf(cl));
    h += table('What your mistakes cost', Object.keys(mk).sort(function (a, b) { return mk[b].length - mk[a].length; }).map(function (m) {
      const a = avg(rOf(mk[m]));
      return [esc(m), mk[m].length, '<span class="' + (a >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + fR(a) + '</span>', cleanAvg != null && a != null ? fR(a - cleanAvg) : '–'];
    }), ['Mistake', 'Trades', 'Average R', 'vs clean trades'], 'Fix the top row first: it is the habit that costs you most often.');

    h += table('By setup', groupRows(ts, function (t) { return t.setupName || (t.setup ? 'Deleted setup' : 'No setup'); }), ['Setup', 'Trades', 'Win rate', 'Average R', 'Total', 'Process']);
    h += table('By market mood', groupRows(ts.filter(function (t) { return t.regime; }), function (t) { return MP.regime ? MP.regime.name(t.regime) : t.regime; }), ['Mood of the replay', 'Trades', 'Win rate', 'Average R', 'Total', 'Process'],
      'The mood is measured over the whole replay window and stays hidden while you trade. A setup that only works in one mood needs a filter for the others.');

    /* exit review */
    const rev = ts.filter(function (t) { return t.post; });
    if (rev.length) {
      const manual = rev.filter(function (t) { return t.why === 'Closed by you'; });
      const stopped = rev.filter(function (t) { return t.why === 'Stop'; });
      const recovered = stopped.filter(function (t) { return t.post.hitTarget; });
      const cap = rev.filter(function (t) { return t.mfe > 0.2 && t.r != null; }).map(function (t) { return Math.max(-1, Math.min(1, t.r / t.mfe)); });
      h += '<h2>Exit review</h2><div class="kpis">' + [
        ['Closed by hand', manual.length ? fR(avg(rOf(manual))) : '–', manual.length ? 'if left to stop and target: ' + fR(avg(manual.map(function (t) { return t.post.keep; }))) : 'no manual exits yet'],
        ['Stopped, then target hit', stopped.length ? recovered.length + ' of ' + stopped.length : '–', 'price came back and reached your target later'],
        ['Move captured', cap.length ? Math.round(avg(cap) * 100) + '%' : '–', 'of the best open profit (MFE) you kept'],
        ['Fixed 2R exit', fR(avg(rev.map(function (t) { return t.post.fixed2; }))), 'what a plain 2R target with your first stop would have made']
      ].map(function (k) { return '<div class="kpi"><span>' + k[0] + '</span><b>' + k[1] + '</b><em>' + k[2] + '</em></div>'; }).join('') + '</div>' +
        '<p class="small muted">MFE = the most a trade was ever in profit; MAE = the most it was ever in loss, both in R. Many stopped trades that later hit target can mean stops sit inside normal noise; many manual exits below "left alone" means fear is closing good trades. Practise this in <a href="#holdexit">Hold or exit</a>.</p>';
    }

    /* recent trades with tags */
    const recent = ts.map(function (t, i) { return [t, i]; }).reverse().slice(0, 40);
    h += '<h2>Your trades</h2><p class="small muted">Tap a trade to add or change its mistake tags.</p><div class="pb-trades">' + recent.map(function (p) {
      const t = p[0];
      return '<details class="pb-tr" data-i="' + p[1] + '"><summary><span class="' + (t.pnl >= 0 ? 'pnl-up' : 'pnl-dn') + '">' + fR(t.r) + '</span> ' + esc(t.sym) + ' · ' + esc(t.inT) + ' · ' + (t.side > 0 ? 'Long' : 'Short') + ' · ' + esc(t.setupName || 'No setup') +
        (t.mfe != null ? ' <span class="small muted">MFE ' + fR(t.mfe) + ' · MAE ' + fR(-t.mae) + '</span>' : '') +
        ((t.tags || []).length ? '<br>' + t.tags.map(function (g) { return '<span class="tagc bad">' + esc(g) + '</span>'; }).join(' ') : clean(t) ? ' <span class="tagc good">Clean</span>' : '') + '</summary>' +
        tagBoxes(t.tags || []) + (t.plan ? '<p class="small">Why: ' + esc(t.plan) + '</p>' : '') + '</details>';
    }).join('') + '</div>';
    box.innerHTML = h;
    box.onchange = function (e) {
      const cb = e.target.closest('[data-tag]'); if (!cb) return;
      const i = +cb.closest('.pb-tr').dataset.i;
      MP.store.update('paper', null, function (a) {
        if (!a || !a.trades) return a;
        const t = a.trades[i]; if (!t) return a;
        const set = (t.tags || []).filter(function (g) { return g !== cb.dataset.tag; });
        if (cb.checked) set.push(cb.dataset.tag);
        t.tags = set; return a;
      });
    };
  }
  function tagBoxes(tags) {
    return '<div class="tags pb-tags">' + MISTAKES.map(function (m) {
      return '<label title="' + esc(m[1]) + '"><input type="checkbox" data-tag="' + esc(m[0]) + '"' + (tags.indexOf(m[0]) >= 0 ? ' checked' : '') + '> ' + esc(m[0]) + '</label>';
    }).join('') + '</div>';
  }

  function setupsTab(box, el) {
    const pb = get();
    box.innerHTML = '<p class="muted">A setup is a trade you take again and again, with rules you can tick before entering. Keep each rule short and checkable on the chart. Up to 8 setups.</p>' +
      pb.setups.map(function (s, k) {
        return '<div class="card pb-setup" data-k="' + k + '"><div class="rp-form"><label>Name<input type="text" maxlength="40" data-f="name" value="' + esc(s.name) + '"></label>' +
          '<label>Direction<select data-f="side">' + [['long', 'Long only'], ['short', 'Short only'], ['both', 'Long or short']].map(function (o) { return '<option value="' + o[0] + '"' + (s.side === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
          '<label class="full">Rules, one per line<textarea rows="5" maxlength="600" data-f="rules">' + esc(s.rules.join('\n')) + '</textarea></label></div>' +
          '<button class="btn ghost small" data-del="' + k + '">Delete setup</button></div>';
      }).join('') +
      (pb.setups.length < 8 ? '<p><button class="btn ghost" data-add="1">+ Add a setup</button></p>' : '') +
      '<p class="small muted">Saved as you type. Trades keep the name they were taken with, so renaming does not rewrite history. The starter setups follow the Varsity checklist; change them to your own.</p>';
    box.oninput = function (e) {
      const f = e.target.closest('[data-f]'); if (!f) return;
      const k = +f.closest('.pb-setup').dataset.k, o = get(), s = o.setups[k];
      if (f.dataset.f === 'rules') s.rules = f.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12);
      else s[f.dataset.f] = f.value.trim() || s[f.dataset.f];
      save(o);
    };
    box.onclick = function (e) {
      const d = e.target.closest('[data-del]'), a = e.target.closest('[data-add]');
      if (d) {
        if (d.dataset.sure !== '1') { d.dataset.sure = '1'; d.textContent = 'Tap again to delete'; return; }
        const o = get(); o.setups.splice(+d.dataset.del, 1); save(o); setupsTab(box, el);
      }
      if (a) { const o = get(); o.setups.push({ id: 's' + Date.now().toString(36), name: 'New setup', side: 'both', rules: ['Rule 1'] }); save(o); setupsTab(box, el); }
    };
  }

  function rulesTab(box) {
    const pb = get(), g = pb.guard, c = pb.costs;
    const num = function (id, label, v, min, max, step, hint) { return '<label>' + label + '<input type="number" data-g="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '"><span class="small muted">' + hint + '</span></label>'; };
    box.innerHTML = '<h2>Discipline rules</h2><p class="muted">Limits you set for yourself. The replay blocks new trades when one is reached, the way a good risk manager would. 0 turns a rule off.</p>' +
      '<div class="rp-form">' + num('maxTrades', 'Max trades per replay', g.maxTrades, 0, 50, 1, 'stops overtrading') +
      num('maxLossPct', 'Max loss per replay (% of account)', g.maxLossPct, 0, 20, 0.5, 'stop for the day after this loss') +
      num('cooldown', 'Cool-down after 2 losses in a row (candles)', g.cooldown, 0, 50, 1, 'a pause before the next trade') + '</div>' +
      '<p class="small muted">Whatever you set here, a trade opened within 3 candles of a loss with more risk than the losing trade is tagged "Revenge trade" automatically.</p>' +
      '<h2>Costs and slippage</h2><p class="muted">Paper results look better than live ones partly because fills are perfect and free. Turn these on to see the real numbers.</p>' +
      '<div class="rp-form"><label><span><input type="checkbox" data-c="on"' + (c.on ? ' checked' : '') + '> Charge Zerodha brokerage, STT and fees</span><span class="small muted">delivery for daily replays, intraday for hourly and short trades</span></label>' +
      '<label>Slippage on market orders<select data-c="slip">' + [[0, 'None'], [0.02, '0.02% (liquid large caps)'], [0.05, '0.05% (typical Nifty 50)'], [0.1, '0.1%'], [0.25, '0.25% (small caps, fast markets)']].map(function (o) { return '<option value="' + o[0] + '"' + (+c.slip === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<span class="small muted">entries at the open, stops and manual exits fill this much worse; targets are limit orders and fill exactly</span></label></div>';
    box.oninput = box.onchange = function (e) {
      const o = get(), t = e.target;
      if (t.dataset.g) { const v = Math.max(+t.min, Math.min(+t.max, +t.value || 0)); o.guard[t.dataset.g] = v; }
      else if (t.dataset.c === 'on') o.costs.on = t.checked;
      else if (t.dataset.c === 'slip') o.costs.slip = +t.value;
      else return;
      save(o);
    };
  }

  function streaksTab(box) {
    const o = MP.edge.rStats(rOf(trades()));
    const d = o.n >= 10 ? { win: o.win, avgWin: Math.max(0.1, o.avgWin), avgLoss: Math.max(0.1, o.avgLoss) } : { win: 0.45, avgWin: 2, avgLoss: 1 };
    box.innerHTML = '<p class="muted">Every method has losing streaks. Knowing how long they get before they happen stops you from dropping a good method after a normal bad run, or doubling size to win it back. ' +
      (o.n >= 10 ? 'Filled in from your ' + o.n + ' replay trades.' : 'Filled in with a typical 45% win rate and 2R winners; change the numbers to yours.') + '</p>' + MP.edge.simHtml(d);
    MP.edge.wireSim(box);
  }

  MP.playbook = { get: get, save: save, setup: setup, charges: charges, MISTAKES: MISTAKES, tagBoxes: tagBoxes };
})();
