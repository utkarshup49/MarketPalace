/* Installable app + offline. Registers sw.js and shows an "Install app" button
   in the sidebar when the browser allows it (Chrome, Edge, Android). On iPhone,
   the button explains Share > Add to Home Screen instead. */
(function () {
  let deferred = null;
  const standalone = function () { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone; };
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function () {
        if (!MP.store.get('offlineReady') && MP.ui) { MP.store.set('offlineReady', true); MP.ui.toast('Saved for offline use. It also works without internet now.'); }
      }).catch(function (e) { console.warn('Offline mode unavailable', e); });
    });
  }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; draw(); });
  window.addEventListener('appinstalled', function () { deferred = null; draw(); if (MP.ui) MP.ui.toast('Installed. Open MarketPractice from your home screen or apps.'); });
  function draw() {
    const nav = document.getElementById('nav');
    if (!nav) return;
    let b = document.getElementById('install');
    const show = !standalone() && (deferred || ios);
    if (!show) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement('button'); b.id = 'install'; b.className = 'btn ghost installbtn'; b.textContent = '⬇ Install app';
      b.onclick = function () {
        if (deferred) { deferred.prompt(); deferred.userChoice.then(function () { deferred = null; draw(); }); }
        else if (MP.ui) MP.ui.toast('On iPhone: tap Share, then "Add to Home Screen".');
      };
    }
    nav.insertBefore(b, nav.firstChild);
  }
  MP.pwa = { draw: draw };
  /* The sidebar is redrawn often; put the button back each time. */
  new MutationObserver(function () { if (!document.getElementById('install')) draw(); }).observe(document.documentElement, { childList: true, subtree: true });
})();
