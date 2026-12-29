// Runs before the page is first painted, so a dark app never starts white. The app itself
// loads later and takes over (useTheme in src/App.tsx).
(function () {
  var theme, simple;
  try {
    var prefs = JSON.parse(localStorage.getItem('ot.prefs') || '{}');
    theme = prefs.theme;
    simple = prefs.simple === true;
  } catch (e) {
    // no storage or a damaged value: follow the system
  }
  var dark = simple || theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (simple) document.documentElement.dataset.mode = 'simple';
})();
