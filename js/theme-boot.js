(function () {
  var theme = 'system';
  try {
    theme = localStorage.getItem('garage-theme') || 'system';
  } catch (error) {
    theme = 'system';
  }
  if (theme !== 'light' && theme !== 'dark' && theme !== 'system') theme = 'system';
  var dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-resolved', dark ? 'dark' : 'light');
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#141311' : '#f3efe7');
})();
