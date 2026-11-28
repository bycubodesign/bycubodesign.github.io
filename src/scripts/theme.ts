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
      const apply = () => {
        root.dataset.theme = next;
        try { localStorage.setItem('theme', next); } catch {}
        sync();
        document.dispatchEvent(new CustomEvent('themechange', { detail: next }));
      };
      switchWithReveal(button, apply);
    });
  });
}

/**
 * Přechod mezi motivy: nový motiv se rozlije kruhem od tlačítka přes celou stránku
 * (View Transitions API, oběma směry). Prohlížeče bez podpory nebo s omezeným pohybem
 * přepnou okamžitě. Třída .theme-switching odliší tento přechod od přechodu mezi stránkami.
 */
function switchWithReveal(button: HTMLElement, apply: () => void) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('startViewTransition' in document)) {
    apply();
    return;
  }
  const r = button.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.style.setProperty('--vt-x', `${x}px`);
  root.style.setProperty('--vt-y', `${y}px`);
  root.style.setProperty('--vt-r', `${radius}px`);
  root.classList.add('theme-switching');
  const transition = (document as Document & { startViewTransition(cb: () => void): { finished: Promise<void> } })
    .startViewTransition(apply);
  transition.finished.finally(() => root.classList.remove('theme-switching'));
}
