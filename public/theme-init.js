(() => {
  try {
    const saved = localStorage.getItem('ms:theme');
    const pref = saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
    const systemDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
    document.documentElement.dataset.themePreference = pref;
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    const meta = document.getElementById('theme-color');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f7f6f3' : '#131417');
  } catch {
    document.documentElement.dataset.themePreference = 'system';
    document.documentElement.dataset.theme = 'light';
  }
})();
