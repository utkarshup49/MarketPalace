/* Offline support. Network first (so you always get the newest version when
   online), falling back to the saved copy when offline or the network is slow.
   Every file the site loads is saved as it is used, so new files need no list.
   Bump VERSION only to force-clear old copies. */
const VERSION = 'mp-v1';
const CORE = ['./', 'index.html', 'trade.html', 'replay.html', 'lab.html', 'css/style.css', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return Promise.all(CORE.map(function (u) { return c.add(u).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; /* sign-in, APIs, other sites: untouched */
  e.respondWith(new Promise(function (resolve) {
    let done = false;
    const fromCache = function () {
      return caches.match(req, { ignoreSearch: true }).then(function (r) {
        return r || (req.mode === 'navigate' ? caches.match('index.html') : null);
      });
    };
    /* Slow network: show the saved copy after 4 s, keep updating in the background. */
    const timer = setTimeout(function () { fromCache().then(function (r) { if (r && !done) { done = true; resolve(r); } }); }, 4000);
    fetch(req).then(function (res) {
      if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
      clearTimeout(timer);
      if (!done) { done = true; resolve(res); }
    }).catch(function () {
      clearTimeout(timer);
      fromCache().then(function (r) { if (!done) { done = true; resolve(r || new Response('Offline and this page is not saved yet.', { status: 503, headers: { 'Content-Type': 'text/plain' } })); } });
    });
  }));
});
