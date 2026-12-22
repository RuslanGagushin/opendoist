// Runs before the page is first painted, so a dark app never starts white. The app itself
// loads later and takes over (useTheme in src/App.tsx).
(function () {
  var theme;
  try {
    theme = JSON.parse(localStorage.getItem('ot.prefs') || '{}').theme;
  } catch (e) {
    // no storage or a damaged value: follow the system
  }
  var dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
