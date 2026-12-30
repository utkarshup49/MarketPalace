/* Sync saved data across devices with Google sign-in (Firebase Auth + Firestore).
   Offline first: the site always reads and writes this browser (MP.store,
   js/store.js). When signed in, every change is pushed to Firestore
   users/{uid} a moment later, and changes from other devices are merged in
   live. Nothing here runs unless js/firebase-config.js has a config.

   Cloud doc users/{uid}: { data: JSON string of {docs: {<name>: value}, stamps: {<name>: ms}}, updated }

   Merge rules (so nothing earned on any device is lost):
   - progress XP: kept per device (dev.<id>), newest copy of each device wins, total = sum.
   - Ticked steps, badges, revision dates: union (dates sorted).
   - Best scores and other counters: the higher number. [right, total] pairs: higher of each.
   - Dates such as "last dismissed": the later date.
   - mistakes: one entry per key; the copy with more activity (times + reviews) wins.
   - ptrade (paper trading): every device's trades are kept (event log union).
   - forward (forward-test calls): every call is kept, by id; deleted or graded copies win.
   - Any other doc (settings, risk calculator inputs): the latest change wins.
   Limits: un-ticking a step or deleting a mistake can come back if another
   device still has it. */
window.MP = window.MP || {};
(function () {
  const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
  const DIRTY = 'marketpractice-sync-dirty';
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const isObj = function (x) { return x && typeof x === 'object' && !Array.isArray(x); };

  function union(a, b) {
    const out = (a || []).slice();
    (b || []).forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    return out;
  }
  /* Lists of objects: one per key; when both have it, the more-used copy wins. */
  function byKey(a, b, keyOf) {
    const out = [], idx = {};
    const score = function (m) { return isObj(m) ? (m.times || 0) + ((m.reviews || []).length) : 0; };
    a.concat(b).forEach(function (x) {
      const k = keyOf(x);
      if (!(k in idx)) { idx[k] = out.length; out.push(x); }
      else if (score(x) > score(out[idx[k]])) out[idx[k]] = x;
    });
    return out;
  }
  function mergeAny(a, b) {
    if (a === undefined || a === null) return b;
    if (b === undefined || b === null) return a;
    if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
    if (typeof a === 'boolean' && typeof b === 'boolean') return a || b;
    if (typeof a === 'string' && typeof b === 'string') return DATE.test(a) && DATE.test(b) ? (a > b ? a : b) : a;
    if (Array.isArray(a) && Array.isArray(b)) {
      const num = function (x) { return x.length && x.every(function (v) { return typeof v === 'number'; }); };
      if (num(a) && num(b) && a.length === b.length) return a.map(function (v, i) { return Math.max(v, b[i]); });
      if (a.concat(b).some(isObj)) return byKey(a, b, function (x) { return isObj(x) && x.key != null ? x.key : JSON.stringify(x); });
      return union(a, b);
    }
    if (isObj(a) && isObj(b)) {
      const out = {};
      Object.keys(a).concat(Object.keys(b)).forEach(function (k) { if (!(k in out)) out[k] = mergeAny(a[k], b[k]); });
      return out;
    }
    return a;
  }
  function mergeTopic(a, b) {
    const t = mergeAny(a, b);
    t.revs = union(a.revs, b.revs).sort();
    ['quiz', 'drill'].forEach(function (k) {
      const ab = a[k + 'Best'], bb = b[k + 'Best'];
      if (ab == null && bb == null) return;
      t[k + 'Total'] = (ab == null ? -1 : ab) >= (bb == null ? -1 : bb) ? (a[k + 'Total'] != null ? a[k + 'Total'] : b[k + 'Total']) : b[k + 'Total'];
    });
    return t;
  }
  /* Same data always gives the same JSON (sorted keys, sorted string lists,
     mistakes newest first), so devices agree on when nothing changed. */
  function canon(x) {
    if (Array.isArray(x)) {
      x = x.map(canon);
      if (x.every(function (v) { return typeof v === 'string'; })) return x.sort();
      if (x.length && x.every(function (v) { return isObj(v) && v.key != null; })) {
        return x.sort(function (p, q) { return (q.last || '').localeCompare(p.last || '') || String(p.key).localeCompare(String(q.key)); });
      }
      return x;
    }
    if (isObj(x)) { const o = {}; Object.keys(x).sort().forEach(function (k) { o[k] = canon(x[k]); }); return o; }
    return x;
  }
  /* Lesson progress doc. a = this device, b = cloud. Returns a new object. */
  function mergeProgress(a, b) {
    a = a || {}; b = b || {};
    const out = mergeAny(a, b);
    const ta = a.topics || {}, tb = b.topics || {};
    out.topics = {};
    Object.keys(ta).concat(Object.keys(tb)).forEach(function (id) {
      out.topics[id] = ta[id] && tb[id] ? mergeTopic(ta[id], tb[id]) : JSON.parse(JSON.stringify(ta[id] || tb[id]));
    });
    const da = a.dev || {}, db = b.dev || {};
    out.dev = {};
    Object.keys(da).concat(Object.keys(db)).forEach(function (id) {
      const x = da[id], y = db[id];
      out.dev[id] = JSON.parse(JSON.stringify(!y ? x : !x ? y : (x.v || 0) >= (y.v || 0) ? x : y));
    });
    if (Object.keys(out.dev).length) {
      out.xp = 0; out.daily = {};
      Object.keys(out.dev).forEach(function (id) {
        const d = out.dev[id];
        out.xp += d.xp || 0;
        Object.keys(d.daily || {}).forEach(function (day) { out.daily[day] = (out.daily[day] || 0) + d.daily[day]; });
      });
      out.xp = Math.max(0, out.xp);
      Object.keys(out.daily).forEach(function (day) { out.daily[day] = Math.max(0, out.daily[day]); });
    }
    return out;
  }
  /* Whole cloud payload {docs: {...}}: merge doc by doc. */
  /* Docs that collect history are combined; any other doc (settings, the
     risk calculator's inputs, ...) is a plain setting: the latest change wins. */
  /* Paper trading (js/trade/engine.js): accounts, notes and settings by their own
     stamps; events are an append-only log, so both devices' events are kept. */
  function newer(x, y) { return !x ? y : !y ? x : (y.stamp || 0) > (x.stamp || 0) ? y : x; }
  function mergeTrade(a, b) {
    const out = { v: 1, accounts: {}, notes: {}, events: [], settings: newer(a.settings, b.settings) || {} };
    ['accounts', 'notes'].forEach(function (f) {
      const x = a[f] || {}, y = b[f] || {};
      Object.keys(x).concat(Object.keys(y)).forEach(function (k) { out[f][k] = newer(x[k], y[k]); });
    });
    const seen = {};
    (a.events || []).concat(b.events || []).forEach(function (e) { if (e && !seen[e.id]) { seen[e.id] = 1; out.events.push(e); } });
    out.events.sort(function (x, y) { return x.t - y.t || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); });
    return out;
  }
  /* forward (forward-test calls): one entry per call id. A call is never edited after it is
     locked in, only graded or deleted: a deleted copy wins, then a graded one. */
  function mergeForward(a, b) {
    const out = [], idx = {};
    const rank = function (c) { return c.del ? 2 : c.res ? 1 : 0; };
    (a.calls || []).concat(b.calls || []).forEach(function (c) {
      if (!c || !c.id) return;
      if (!(c.id in idx)) { idx[c.id] = out.length; out.push(c); }
      else if (rank(c) > rank(out[idx[c.id]])) out[idx[c.id]] = c;
    });
    out.sort(function (x, y) { return x.made < y.made ? -1 : x.made > y.made ? 1 : 0; });
    return { calls: out };
  }
  /* barReplay (Bar Replay reps): one entry per rep id; a finished rep is never edited. */
  function mergeBarReplay(a, b) {
    const out = [], idx = {};
    (a.reps || []).concat(b.reps || []).forEach(function (r) { if (r && r.id && !(r.id in idx)) { idx[r.id] = 1; out.push(r); } });
    out.sort(function (x, y) { return (x.done || x.at || 0) - (y.done || y.at || 0); });
    return { reps: out.slice(-3000) };
  }
  const COMBINE = { progress: mergeProgress, answers: mergeAny, mistakes: mergeAny, ptrade: mergeTrade, forward: mergeForward, barReplay: mergeBarReplay };
  function merge(a, b) {
    const da = (a && a.docs) || {}, db = (b && b.docs) || {}, docs = {};
    const sa = (a && a.stamps) || {}, sb = (b && b.stamps) || {}, stamps = {};
    Object.keys(da).concat(Object.keys(db)).forEach(function (n) {
      if (n in docs) return;
      const x = da[n], y = db[n];
      if (x == null || y == null) docs[n] = x == null ? y : x;
      else if (COMBINE[n]) docs[n] = COMBINE[n](x, y);
      else docs[n] = (sb[n] || 0) > (sa[n] || 0) ? y : x;
      docs[n] = JSON.parse(JSON.stringify(docs[n]));
      stamps[n] = Math.max(sa[n] || 0, sb[n] || 0);
    });
    return canon({ docs: docs, stamps: stamps });
  }
  MP.mergeSync = merge;
  if (typeof module !== 'undefined') module.exports = { merge: merge, mergeForward: mergeForward, mergeProgress: function (a, b) { return canon(mergeProgress(a, b)); } };
  if (typeof document === 'undefined' || !MP.FIREBASE) return;

  const S = MP.store;
  let applying = false;
  function local() { const e = S.exportAll(); return { docs: e.docs, stamps: e.stamps || {} }; }
  /* Write merged docs that differ from this device's copy (fires onChange 'sync'). */
  function apply(merged) {
    const mine = local().docs, docs = {};
    /* Compare in canonical form: the merged copy has sorted keys, so a plain
       compare saw a "change" after every push and re-drew the page (which
       sent lesson quizzes back to question 1). */
    Object.keys(merged.docs).forEach(function (n) { if (!same(merged.docs[n], canon(mine[n]))) docs[n] = merged.docs[n]; });
    if (!Object.keys(docs).length) return;
    applying = true;
    try { S.importAll({ docs: docs, stamps: merged.stamps }, 'sync'); } finally { applying = false; }
  }
  let auth, db, user = null, timer = null, unsub = null;
  let state = 'off'; /* off | loading | syncing | synced | offline | error */
  let lastError = '', retryTimer = null, retryDelay = 0;
  /* Plain-words reason for a failed sync, shown in the account menu. */
  function why(e) {
    const c = (e && e.code) || '';
    if (c === 'permission-denied') return 'The database refused access (permission-denied). The Firestore rules in firestore.rules need to be published in the Firebase console.';
    if (c === 'too-big') return 'Your saved data is too large to sync (' + (e.size / 1000 | 0) + ' KB).';
    if (c === 'unavailable' || c === 'deadline-exceeded') return 'Could not reach the database (' + c + ').';
    if (c === 'failed-precondition') return 'Firestore is not set up for this project (failed-precondition).';
    return (c ? c + ': ' : '') + ((e && e.message) || String(e)).slice(0, 160);
  }
  function retryLater() {
    clearTimeout(retryTimer);
    retryDelay = Math.min(retryDelay ? retryDelay * 2 : 15000, 300000);
    retryTimer = setTimeout(function () { if (user) push(); }, retryDelay);
  }

  function loadScript(src) {
    return new Promise(function (ok, fail) {
      const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.head.appendChild(s);
    });
  }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function setDirty(on) { try { on ? localStorage.setItem(DIRTY, '1') : localStorage.removeItem(DIRTY); } catch (e) {} }

  /* Read cloud, merge with this device, write both back, in one transaction. */
  function push() {
    if (!user) return Promise.resolve();
    clearTimeout(timer); timer = null;
    if (!navigator.onLine) { setState('offline'); return Promise.resolve(); }
    setState('syncing');
    const ref = db.collection('users').doc(user.uid);
    let merged;
    return db.runTransaction(function (tx) {
      return tx.get(ref).then(function (snap) {
        const cloud = snap.exists && snap.data().data ? JSON.parse(snap.data().data) : {};
        merged = merge(local(), cloud);
        const body = JSON.stringify(merged);
        if (body.length >= 900000) { const big = new Error('too big'); big.code = 'too-big'; big.size = body.length; throw big; }
        if (!same(merged, cloud)) tx.set(ref, { data: JSON.stringify(merged), updated: firebase.firestore.FieldValue.serverTimestamp() });
      });
    }).then(function () {
      setDirty(false);
      apply(merge(local(), merged));
      lastError = ''; retryDelay = 0; clearTimeout(retryTimer);
      setState('synced');
    }).catch(function (e) {
      console.warn('Sync failed', e);
      lastError = why(e);
      setState(navigator.onLine ? 'error' : 'offline');
      if (e && e.code !== 'permission-denied' && e.code !== 'too-big') retryLater();
    });
  }
  function schedule() { setDirty(true); if (user) { clearTimeout(timer); timer = setTimeout(push, 1500); } }

  function listen() {
    if (unsub) unsub();
    unsub = db.collection('users').doc(user.uid).onSnapshot(function (snap) {
      if (snap.metadata.hasPendingWrites || !snap.exists || !snap.data().data) return;
      const cloud = JSON.parse(snap.data().data);
      const merged = merge(local(), cloud);
      apply(merged);
      /* This device has something the cloud lacks: send it. */
      if (!same(merged, cloud)) schedule();
    }, function (e) { console.warn('Sync listener', e); lastError = why(e); setState('error'); });
  }

  /* ---------- header button ---------- */
  const LABEL = { loading: 'Loading…', syncing: 'Syncing…', synced: 'Synced', offline: 'Offline, will sync later', error: 'Not synced: sync failed' };
  function setState(s) {
    const el = document.getElementById('acct'), m = el && el.querySelector('.acct-menu');
    const open = m && !m.hidden;
    state = s; draw();
    if (open) { const n = el.querySelector('.acct-menu'); if (n) n.hidden = false; }
  }
  function draw() {
    const el = document.getElementById('acct');
    if (!el) return;
    if (!user) {
      el.innerHTML = '<button class="signin" data-in>' + (state === 'loading' ? 'Loading…' : 'Sign in<span class="long"> to sync</span>') + '</button>';
      return;
    }
    const name = user.displayName || user.email || 'You';
    const pic = user.photoURL ? '<img src="' + user.photoURL + '" alt="" referrerpolicy="no-referrer">' : '<b>' + name.charAt(0).toUpperCase() + '</b>';
    el.innerHTML = '<button class="me" data-menu aria-label="Account" title="' + name.replace(/"/g, '&quot;') + '">' + pic +
      '<i class="dot ' + state + '"></i></button>' +
      '<div class="acct-menu" hidden><p><b>' + name.replace(/</g, '&lt;') + '</b><br><span class="st ' + state + '">' + (LABEL[state] || '') + '</span></p>' +
      (state === 'error' && lastError ? '<p class="err">' + lastError.replace(/</g, '&lt;') + '</p>' : '') +
      '<p class="small">Your progress is saved to your Google account and shows up on every device you sign in on.</p>' +
      '<button data-sync>Sync now</button> <button data-out>Sign out</button></div>';
  }
  function wireButton() {
    const el = document.getElementById('acct');
    if (!el) return;
    el.addEventListener('click', function (e) {
      if (e.target.closest('[data-in]')) signIn();
      else if (e.target.closest('[data-menu]')) { const m = el.querySelector('.acct-menu'); m.hidden = !m.hidden; }
      else if (e.target.closest('[data-sync]')) push();
      else if (e.target.closest('[data-out]')) { auth.signOut(); }
    });
    document.addEventListener('click', function (e) {
      const m = el.querySelector('.acct-menu');
      if (m && !m.hidden && !el.contains(e.target)) m.hidden = true;
    });
  }
  function signIn() {
    if (!auth) return;
    const p = new firebase.auth.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    auth.signInWithPopup(p).catch(function (e) {
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') return auth.signInWithRedirect(p);
      if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
        console.warn('Sign-in failed', e); alert('Sign-in failed: ' + (e.message || e.code));
      }
    });
  }

  function start() {
    setState('loading'); wireButton();
    Promise.all([loadScript(SDK + 'firebase-app-compat.js')])
      .then(function () { return Promise.all([loadScript(SDK + 'firebase-auth-compat.js'), loadScript(SDK + 'firebase-firestore-compat.js')]); })
      .then(function () {
        firebase.initializeApp(MP.FIREBASE);
        auth = firebase.auth(); db = firebase.firestore();
        S.onChange(function (name, value, source) { if (!applying && source !== 'sync') schedule(); });
        auth.onAuthStateChanged(function (u) {
          user = u;
          if (unsub) { unsub(); unsub = null; }
          if (!u) { setState('off'); return; }
          push().then(listen); /* merge this device with the cloud on sign-in */
        });
        window.addEventListener('online', function () { if (user) push(); });
        window.addEventListener('offline', function () { if (user) setState('offline'); });
      })
      .catch(function (e) {
        console.warn('Could not load sign-in', e);
        const el = document.getElementById('acct'); if (el) el.innerHTML = '';
      });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
