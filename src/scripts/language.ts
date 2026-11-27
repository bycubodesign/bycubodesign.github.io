/**
 * Přepnutí jazyka bez znovunačtení: ClientRouter vymění jen obsah stránky,
 * mapy zůstanou (transition:persist) a pozice na stránce se zachová.
 */
const KEY = 'lang-switch-scroll';

export function initLanguageSwitch() {
  document.querySelectorAll<HTMLAnchorElement>('[data-lang-switch]').forEach((link) => {
    link.addEventListener('click', () => {
      try { sessionStorage.setItem(KEY, String(window.scrollY)); } catch {}
    });
  });
}

/** Volá se po výměně stránky: vrátí scroll tam, kde byl před přepnutím jazyka. */
export function restoreScrollAfterLanguageSwitch() {
  let y: string | null = null;
  try { y = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch {}
  if (y !== null) window.scrollTo({ top: Number(y), behavior: 'instant' });
}
