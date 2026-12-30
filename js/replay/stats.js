/* Bar Replay journal (#journal), stats (#stats) and the rules page text (#rules). */
window.MP = window.MP || {};
(function () {
  'use strict';
  const A = function () { return MP.replayApp; };
  const D = MP.replayDetect;
  function pctS(a, b) { return b ? Math.round(a / b * 100) + '%' : '–'; }
  function avg(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : 0; }
  function fR(x) { return (x >= 0 ? '+' : '') + x.toFixed(2) + ' R'; }
  function month(ms) { return new Date(ms).toISOString().slice(0, 7); }
  function isTrade(r) { return r.call && r.call !== 'none' && r.call !== 'chop' && !r.nocall; }
  function answerKey(lab) { const a = D.ANSWER[lab]; return lab === 'decoy' || lab === 'chop' ? 'none' : a.call + ' ' + a.dir; }
  function convName(k) { const c = A().CONV.find(function (x) { return x.k === k; }); return c ? c.name : 'No call'; }

  /* ---------------- journal ---------------- */
  MP.replayJournal = function (el) {
    const app = A(), esc = app.esc;
    const all = app.reps().slice().reverse();
    const f = MP.replayJournal.f || (MP.replayJournal.f = { res: 'all', lab: 'all', tf: 'all' });
    const list = all.filter(function (r) {
      return (f.res === 'all' || (f.res === 'ok') === !!r.ok) && (f.lab === 'all' || r.lab === f.lab) && (f.tf === 'all' || r.tf === f.tf);
    });
    const opt = function (k, v, name) { return '<option value="' + v + '"' + (f[k] === v ? ' selected' : '') + '>' + name + '</option>'; };
    el.innerHTML = '<div class="br-pad"><h1>Journal</h1>' +
      '<p class="muted">Every rep you finish, newest first. Screenshots are kept on this device only; the rest syncs when you are signed in.</p>' +
      '<div class="br-filters">' +
      '<select data-f="res">' + opt('res', 'all', 'All results') + opt('res', 'ok', 'Right') + opt('res', 'bad', 'Wrong') + '</select>' +
      '<select data-f="lab">' + opt('lab', 'all', 'All scenarios') + Object.keys(app.LABEL).map(function (k) { return opt('lab', k, app.LABEL[k]); }).join('') + '</select>' +
      '<select data-f="tf">' + opt('tf', 'all', 'All timeframes') + Object.keys(app.TFNAME).map(function (k) { return opt('tf', k, app.TFNAME[k]); }).join('') + '</select>' +
      '<span class="muted">' + list.length + ' reps</span></div>' +
      (list.length ? '' : '<p class="empty">No reps yet. <a href="#setup">Start one</a>.</p>') +
      '<div class="br-jlist">' + list.slice(0, 200).map(function (r) {
        return '<div class="br-jrow ' + (r.ok ? 'ok' : 'bad') + '">' +
          '<img data-shot="' + r.id + '" alt="Chart at the reveal" loading="lazy">' +
          '<div class="br-jtxt">' +
          '<div><b>' + (r.ok ? '✓' : '✗') + ' ' + esc(app.LABEL[r.lab]) + '</b> · ' + app.TFNAME[r.tf] + ' · ' + esc(app.symName(r.m, r.s)) + ' · ' + esc(app.fmtDate(r.ev, r.m, r.tf)) + '</div>' +
          '<div class="small">You: ' + (r.nocall ? 'no call' : esc(app.CALLS[r.call]) + (r.dir ? ' ' + r.dir : '')) + ' · ' + esc(convName(r.conv)) +
          (isTrade(r) ? ' · <b>' + fR(r.r) + '</b> (' + esc(r.exit || '') + (r.rr ? ', planned ' + r.rr + ':1' : '') + ')' : '') + (r.late ? ' · late' : '') + '</div>' +
          (r.note ? '<div class="small muted">“' + esc(r.note) + '”</div>' : '') +
          '<div class="small muted">Practised ' + new Date(r.done || r.at).toLocaleString() + (r.scen && r.scen !== 'random' ? ' · picked: ' + esc(app.SCEN[r.scen]) : '') +
          ' · <a href="' + app.tvLink(r.m, r.s) + '" target="_blank" rel="noopener">TradingView</a> · <button class="linkbtn" data-del="' + r.id + '">delete</button></div>' +
          '</div></div>';
      }).join('') + '</div></div>';
    el.querySelectorAll('select[data-f]').forEach(function (s) { s.onchange = function () { f[s.dataset.f] = s.value; MP.replayJournal(el); }; });
    el.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () {
        if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'tap again to delete'; return; }
        app.saveAll(app.reps().filter(function (r) { return r.id !== b.dataset.del; }));
        MP.replayJournal(el);
      };
    });
    el.querySelectorAll('img[data-shot]').forEach(function (img) {
      MP.replayDataApi.shotGet(img.dataset.shot).then(function (u) { if (u) { img.src = u; img.onclick = function () { window.open().document.write('<img src="' + u + '" style="max-width:100%">'); }; } else img.replaceWith(Object.assign(document.createElement('div'), { className: 'br-noshot', textContent: 'no screenshot on this device' })); });
    });
  };

  /* ---------------- stats ---------------- */
  function table(head, rows) {
    return '<div class="br-tablewrap"><table class="br-table"><thead><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function groupRows(list, keyFn, names) {
    const g = {};
    list.forEach(function (r) { const k = keyFn(r); (g[k] = g[k] || []).push(r); });
    return Object.keys(g).sort(function (a, b) { return g[b].length - g[a].length; }).map(function (k) {
      const l = g[k], t = l.filter(isTrade);
      return [names ? names(k) : k, l.length, pctS(l.filter(function (r) { return r.ok; }).length, l.length), t.length ? fR(avg(t.map(function (r) { return r.r; }))) : '–', t.length ? fR(t.reduce(function (s, r) { return s + r.r; }, 0)) : '–'];
    });
  }
  function spark(vals) {
    if (vals.length < 2) return '';
    const w = 320, h = 60;
    const pts = vals.map(function (v, i) { return (i / (vals.length - 1) * w).toFixed(1) + ',' + (h - v * h).toFixed(1); }).join(' ');
    return '<svg class="br-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" role="img" aria-label="Rolling 20-rep hit rate">' +
      '<line x1="0" x2="' + w + '" y1="' + h / 2 + '" y2="' + h / 2 + '" class="mid"/><polyline points="' + pts + '"/></svg>';
  }
  MP.replayStats = function (el) {
    const app = A();
    const list = app.reps().slice().sort(function (a, b) { return (a.done || a.at) - (b.done || b.at); });
    if (!list.length) { el.innerHTML = '<div class="br-pad"><h1>Stats</h1><p class="empty">No reps yet. <a href="#setup">Start one</a>.</p></div>'; return; }
    const ok = list.filter(function (r) { return r.ok; }).length;
    const trades = list.filter(isTrade);
    const last20 = list.slice(-20), roll = [];
    for (let i = 19; i < list.length; i++) roll.push(list.slice(i - 19, i + 1).filter(function (r) { return r.ok; }).length / 20);
    /* baseline: always giving the most common right answer */
    const keys = {}; list.forEach(function (r) { const k = answerKey(r.lab); keys[k] = (keys[k] || 0) + 1; });
    const top = Object.keys(keys).sort(function (a, b) { return keys[b] - keys[a]; })[0];
    const topName = top === 'none' ? 'No trade' : app.CALLS[top.split(' ')[0]] + ' ' + top.split(' ')[1];

    let h = '<div class="br-pad"><h1>Stats</h1>' +
      '<div class="br-tiles">' +
      tile('Reps', list.length) + tile('Hit rate', pctS(ok, list.length)) + tile('Last 20', pctS(last20.filter(function (r) { return r.ok; }).length, last20.length)) +
      tile('Trades', trades.length) + tile('Average R', trades.length ? fR(avg(trades.map(function (r) { return r.r; }))) : '–') + tile('Total R', trades.length ? fR(trades.reduce(function (s, r) { return s + r.r; }, 0)) : '–') +
      '</div>' +
      '<p class="small">Baseline: always answering <b>' + app.esc(topName) + '</b> would have scored <b>' + pctS(keys[top], list.length) + '</b> on these same reps. Beat that to show real skill.</p>' +
      (roll.length > 1 ? '<h3>Rolling 20-rep hit rate</h3>' + spark(roll) + '<p class="muted small">Middle line = 50%. ' + roll.length + ' windows.</p>' : '<p class="muted small">The rolling 20-rep chart appears after 21 reps.</p>');

    h += '<h2>How convinced you were</h2><p class="muted small">Each level shows how many reps it has: below about 10, a couple of lucky trades can swing the numbers.</p>' +
      table(['Conviction', 'Reps', 'Hit rate', 'Avg R (trades)', 'Total R'], groupRows(list, function (r) { return r.conv || 0; }, function (k) { return app.esc(convName(+k)); }).sort(function (a, b) { return order(b[0]) - order(a[0]); }));
    function order(name) { const c = app.CONV.find(function (x) { return app.esc(x.name) === name; }); return c ? c.k : 0; }
    /* conviction by month */
    const months = Array.from(new Set(list.map(function (r) { return month(r.done || r.at); }))).sort();
    h += '<h3>Conviction over time</h3>' + table(['Month'].concat(app.CONV.map(function (c) { return app.esc(c.name); })), months.map(function (mo) {
      const l = list.filter(function (r) { return month(r.done || r.at) === mo; });
      return [mo].concat(app.CONV.map(function (c) {
        const x = l.filter(function (r) { return r.conv === c.k; }), t = x.filter(isTrade);
        return x.length ? x.length + ' · ' + pctS(x.filter(function (r) { return r.ok; }).length, x.length) + (t.length ? ' · ' + fR(avg(t.map(function (r) { return r.r; }))) : '') : '–';
      }));
    }));
    h += '<p class="muted small">Each cell: reps · hit rate · average R.</p>';
    /* setup by month: average conviction and hit rate */
    h += '<h3>Each setup by month</h3>' + table(['Setup'].concat(months), Object.keys(app.LABEL).map(function (lab) {
      return [app.esc(app.LABEL[lab])].concat(months.map(function (mo) {
        const l = list.filter(function (r) { return r.lab === lab && month(r.done || r.at) === mo; });
        const cv = l.filter(function (r) { return r.conv; });
        return l.length ? l.length + ' · ' + pctS(l.filter(function (r) { return r.ok; }).length, l.length) + (cv.length ? ' · conv ' + avg(cv.map(function (r) { return r.conv; })).toFixed(1) : '') : '–';
      }));
    }).filter(function (r) { return r.slice(1).some(function (c) { return c !== '–'; }); }));
    h += '<p class="muted small">Each cell: reps · hit rate · average conviction (5 = very convinced, 1 = just a guess).</p>';

    h += '<h2>By scenario</h2>' + table(['True outcome', 'Reps', 'Hit rate', 'Avg R', 'Total R'], groupRows(list, function (r) { return r.lab; }, function (k) { return app.esc(app.LABEL[k]); }));
    h += '<h2>By setup timeframe</h2>' + table(['Found on', 'Reps', 'Hit rate', 'Avg R', 'Total R'], groupRows(list, function (r) { return r.tf; }, function (k) { return app.TFNAME[k]; }));
    h += '<h2>By market</h2>' + table(['Market', 'Reps', 'Hit rate', 'Avg R', 'Total R'], groupRows(list, function (r) { return r.m; }, function (k) { return { nse: 'NSE', crypto: 'Crypto', fut: 'Futures' }[k] || k; }));
    /* what you called vs what happened */
    const calls = ['sweep long', 'sweep short', 'breakout long', 'breakout short', 'fail long', 'fail short', 'chop', 'none'];
    const callKey = function (r) { return r.nocall || r.call === 'none' ? 'none' : r.call === 'chop' ? 'chop' : r.call + ' ' + r.dir; };
    h += '<h2>What you called vs what happened</h2>' + table(['True outcome'].concat(calls.map(function (c) { return c === 'none' ? 'No trade' : c === 'chop' ? 'Chop' : app.CALLS[c.split(' ')[0]] + ' ' + c.split(' ')[1]; })),
      Object.keys(app.LABEL).map(function (lab) {
        const l = list.filter(function (r) { return r.lab === lab; });
        if (!l.length) return null;
        return [app.esc(app.LABEL[lab])].concat(calls.map(function (c) { const n = l.filter(function (r) { return callKey(r) === c; }).length; return n ? '<b' + (D.isRight(lab, c.split(' ')[0] === 'none' ? 'none' : c.split(' ')[0], c.split(' ')[1] || null) ? ' class="good"' : '') + '>' + n + '</b>' : ''; }));
      }).filter(Boolean));
    h += '</div>';
    el.innerHTML = h;
  };
  function tile(k, v) { return '<div class="br-tile"><span>' + k + '</span><b>' + v + '</b></div>'; }

  /* ---------------- rules ---------------- */
  MP.replayRulesHtml = function () {
    return '<h1>How the scenarios are found</h1>' +
      '<p>A program scans the history once (scripts/build_replay.js) and stores the bars where a scenario happened. The code is js/replay/detect.js, and scripts/test_replay_detect.js checks it on hand-made charts. ATR = Wilder ATR(14). N = 10 bars.</p>' +
      '<h3>Levels where stops pile up (pools)</h3><ul>' +
      '<li><b>Equal highs or lows:</b> two swing points (3 bars each side) within 0.1-0.3% of each other. The band is 0.25 × ATR%, kept between 0.1% and 0.3%. This also covers a swing high or low touched twice.</li>' +
      '<li><b>Prior period high or low:</b> the prior day on 5m-4H charts, the prior week on 1D, the prior month on 1W.</li>' +
      '<li>Only levels known before the bar that tests them are used. Once price trades beyond a level it is used up.</li></ul>' +
      '<h3>Outcomes</h3><ul>' +
      '<li><b>Sweep:</b> the wick goes beyond the level, the candle closes back inside, and within 10 bars price moves 1+ ATR the other way from the level (before any close beyond the sweep candle\'s extreme). Right call: sweep, trading back inside (sweep of a low = long).</li>' +
      '<li><b>Breakout / breakdown:</b> a close beyond the level, the next 3 closes stay beyond, and within 10 bars price reaches 1.5+ ATR beyond. Right call: breakout in that direction.</li>' +
      '<li><b>Failed breakout:</b> a close beyond the level, then a close back inside within 3 bars. Right call: failed breakout, trading back inside.</li>' +
      '<li><b>Range / chop:</b> 30+ bars inside a range no wider than 2.5 ATR. Your spec said about 2 ATR; at exactly 2, only 3 NSE daily charts in 6 years qualified, so it is 2.5. Right call: chop or no trade.</li>' +
      '<li><b>Look-alike (nothing tradeable):</b> price touched a level (within the band, not beyond) and did nothing for 10 bars, or crossed it in a way that is none of the above. Right call: no trade.</li></ul>' +
      '<h3>Each rep</h3><ul>' +
      '<li>The replay starts 20-60 bars (random) before the event bar, so you have to spot the setup.</li>' +
      '<li>Every event has at least a year of history before it (NSE 5m/15m: only what has been archived so far, marked "short history").</li>' +
      '<li>Charts with a gap over 20% near the event are skipped (Yahoo NSE data is not adjusted for splits and bonuses).</li>' +
      '<li>A call made after the event bar is shown counts as late, and a late directional call counts as wrong.</li>' +
      '<li>Every chart can switch between all timeframes at any time (futures: daily and weekly; NSE 5m/15m only for recent days). Next and Back move one bar of the timeframe on screen. The bar that is still running is built only from smaller bars up to the current moment, so no timeframe shows the future.</li><li>NSE charts come only from the last ~2 years, where hourly data exists, so 1H to 1W always work.</li><li>Stats group reps by the timeframe the setup was found on.</li></ul>' +
      '<h3>How trades fill</h3><ul>' +
      '<li><b>Market:</b> the next bar\'s open. <b>Limit</b> (buy below / sell above the price now): fills when price trades back to it. <b>Stop</b> (buy above / sell below): fills when price breaks through it. A gap past the entry fills at the open.</li>' +
      '<li>Fills and exits are checked on the setup\'s timeframe, or on 1H bars for 4H, 1D and 1W setups (futures: daily).</li><li>If a bar touches both the stop and the target, the stop counts. A gap past the stop exits at the open (worse than -1 R).</li>' +
      '<li>Orders not filled within the bars you set are cancelled (0 R). A trade still open at the reveal is closed at the last close.</li>' +
      '<li>R = profit ÷ (fill − stop). No brokerage or slippage.</li></ul>' +
      '<h3>Data</h3><ul><li>Crypto: Binance public candles, loaded by your browser and kept on this device.</li>' +
      '<li>NSE: Yahoo Finance via the site\'s bundled files (1H about 2 years, 1D about 6 years; 4H and 1W are built from them). 5m and 15m are archived nightly from Yahoo\'s last 60 days.</li>' +
      '<li>Futures: Yahoo front-month daily (sugar, cocoa, cotton, coffee, crude). Contract rolls can show as jumps.</li></ul>';
  };
})();
