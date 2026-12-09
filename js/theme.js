/* Light / dark theme. Choice is 'auto' (follow the phone or laptop setting),
   'light' or 'dark', saved in the 'settings' doc of MP.store.
   The <head> of index.html applies the saved theme before the page draws, to avoid a flash. */
(function () {
  const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function choice() { return (MP.store.get('settings', {}) || {}).theme || 'auto'; }
  function apply() {
    const c = choice(), dark = c === 'dark' || (c === 'auto' && media && media.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = dark ? '#060b16' : '#0f172a';
    const b = document.getElementById('theme');
    if (b) { b.textContent = dark ? '☀' : '☾'; b.title = 'Theme: ' + c + ' (tap to change)'; b.setAttribute('aria-label', 'Switch theme, now ' + c); }
  }
  MP.theme = {
    apply: apply, choice: choice,
    /* auto -> the opposite of what is showing -> back to auto */
    cycle: function () {
      const c = choice(), showingDark = document.documentElement.dataset.theme === 'dark';
      const next = c === 'auto' ? (showingDark ? 'light' : 'dark') : 'auto';
      MP.store.update('settings', {}, function (s) { s = s || {}; s.theme = next; return s; });
      apply();
      if (MP.ui) MP.ui.toast(next === 'auto' ? 'Theme follows your device setting' : next === 'dark' ? 'Dark mode on' : 'Light mode on');
    }
  };
  if (media && media.addEventListener) media.addEventListener('change', apply);
  MP.store.onChange(function (n) { if (n === 'settings') apply(); });
  document.addEventListener('DOMContentLoaded', function () {
    const b = document.getElementById('theme'); if (b) b.addEventListener('click', MP.theme.cycle);
    apply();
  });
  apply();
})();
