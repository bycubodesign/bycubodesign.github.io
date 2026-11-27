/** Světlý / tmavý režim: přepínač v hlavičce a zachování volby při navigaci bez reloadu. */
const root = document.documentElement;
const media = window.matchMedia('(prefers-color-scheme: dark)');
export const currentTheme = () => root.dataset.theme ?? (media.matches ? 'dark' : 'light');

/** Po výměně stránky (ClientRouter) vrátí uloženou volbu – <html> se při výměně přepisuje. */
export function restoreTheme() {
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;
  } catch {}
}

export function initThemeToggles() {
  document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((button) => {
    const sync = () => button.setAttribute('aria-pressed', String(currentTheme() === 'dark'));
    sync();
    button.addEventListener('click', () => {
      const next = currentTheme() === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('theme', next); } catch {}
      sync();
      document.dispatchEvent(new CustomEvent('themechange', { detail: next }));
    });
  });
}
