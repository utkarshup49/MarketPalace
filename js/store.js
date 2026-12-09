/* MP.store: the ONE place the site reads and writes saved data.
   Every feature (lessons, revision, mistakes, practice modes, settings) must
   save through this module, never through localStorage directly, so that
   device sync can plug in here.

   Data is kept as named "docs" (plain JSON values), one localStorage key each:
     MP.store.get('progress', {})        read a doc (returns a copy-safe value)
     MP.store.set('progress', value)     replace a doc
     MP.store.update('mistakes', [], fn) read, change with fn(value) -> value, save
     MP.store.onChange(fn)               fn(name, value, source) after any change;
                                         source is 'local', 'tab' (another tab) or 'sync'
   For sync:
     MP.store.names()                    names of all docs
     MP.store.stamp(name)                ms timestamp of the doc's last local change
     MP.store.exportAll()                { docs: {name: value}, stamps: {name: ms} }
     MP.store.importAll(data, source)    write docs from a sync/backup (fires onChange)
   If storage is blocked (private mode), everything still works in memory. */
window.MP = window.MP || {};
(function () {
  const PREFIX = 'mp.';
  /* Older key names kept so existing progress is not lost. */
  const LEGACY = { progress: 'marketpractice-progress-v1' };
  const META = PREFIX + 'stamps';
  const mem = {};
  const listeners = [];

  function keyOf(name) { return LEGACY[name] || PREFIX + name; }
  function readRaw(k) { try { return localStorage.getItem(k); } catch (e) { return mem[k] != null ? mem[k] : null; } }
  function writeRaw(k, s) { mem[k] = s; try { localStorage.setItem(k, s); } catch (e) { /* memory only */ } }
  function stamps() { const s = readRaw(META); try { return s ? JSON.parse(s) : {}; } catch (e) { return {}; } }
  function fire(name, value, source) {
    listeners.slice().forEach(function (fn) { try { fn(name, value, source); } catch (e) { console.error(e); } });
  }
  function write(name, value, source, stamp) {
    writeRaw(keyOf(name), JSON.stringify(value));
    const st = stamps(); st[name] = stamp || Date.now(); writeRaw(META, JSON.stringify(st));
    fire(name, value, source || 'local');
  }

  MP.store = {
    get: function (name, fallback) {
      const s = readRaw(keyOf(name));
      if (s == null) return fallback === undefined ? null : fallback;
      try { return JSON.parse(s); } catch (e) { return fallback === undefined ? null : fallback; }
    },
    set: function (name, value) { write(name, value); },
    update: function (name, fallback, fn) {
      const v = fn(this.get(name, fallback));
      write(name, v);
      return v;
    },
    onChange: function (fn) { listeners.push(fn); return function () { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    names: function () {
      const out = Object.keys(stamps());
      Object.keys(LEGACY).forEach(function (n) { if (out.indexOf(n) < 0 && readRaw(LEGACY[n]) != null) out.push(n); });
      return out;
    },
    stamp: function (name) { return stamps()[name] || 0; },
    exportAll: function () {
      const docs = {}, st = stamps(), self = this;
      this.names().forEach(function (n) { docs[n] = self.get(n); });
      return { app: 'marketpractice', version: 1, exportedAt: new Date().toISOString(), docs: docs, stamps: st };
    },
    importAll: function (data, source) {
      if (!data || !data.docs) throw new Error('Not a MarketPractice backup');
      Object.keys(data.docs).forEach(function (n) {
        write(n, data.docs[n], source || 'sync', (data.stamps || {})[n]);
      });
    }
  };

  /* Changes made in another tab of the same browser. */
  window.addEventListener('storage', function (e) {
    if (!e.key) return;
    Object.keys(LEGACY).forEach(function (n) { if (LEGACY[n] === e.key) fire(n, MP.store.get(n), 'tab'); });
    if (e.key.indexOf(PREFIX) === 0 && e.key !== META) { const n = e.key.slice(PREFIX.length); fire(n, MP.store.get(n), 'tab'); }
  });
})();
