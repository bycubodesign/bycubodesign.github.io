/**
 * Jediný vstupní bod skriptů v prohlížeči. S ClientRouterem se stránky mění bez reloadu,
 * proto se vše inicializuje na `astro:page-load` (první načtení i každá navigace).
 */
import { initContourHero } from './contour-hero';
import { initHeader } from './header';
import { initBackToTop } from './back-to-top';
import './spotlight';
import { initLanguageSwitch, restoreScrollAfterLanguageSwitch } from './language';
import { initProfiles } from './profile-scroll';
import { initProjectMap, type MapPoint } from './project-map';
import { initModelDialog } from './model-dialog';
import { initThemeToggles, restoreTheme } from './theme';

// Motiv přenést do nové stránky ještě před výměnou, aby neblikla
document.addEventListener('astro:before-swap', (e) => {
  const theme = document.documentElement.dataset.theme;
  if (theme) (e as Event & { newDocument: Document }).newDocument.documentElement.dataset.theme = theme;
});

document.addEventListener('astro:after-swap', () => {
  restoreTheme();
  restoreScrollAfterLanguageSwitch();
});

document.addEventListener('astro:page-load', () => {
  const lang = document.documentElement.lang || 'cs';
  initHeader();
  initBackToTop();
  initThemeToggles();
  initLanguageSwitch();
  initProfiles();

  const hero = document.querySelector<HTMLElement>('[data-contour-hero]');
  if (hero) {
    initContourHero(hero, { source: hero.dataset.source!, locale: lang })
      .catch((err) => console.warn('Vrstevnice se nenačetly:', err));
  }

  const map = document.querySelector<HTMLElement>('[data-project-map]');
  const data = document.querySelector<HTMLScriptElement>('[data-map-points]');
  if (map && data) {
    const points = JSON.parse(data.textContent ?? '[]') as MapPoint[];
    if (points.length) initProjectMap(map, points, document.querySelector<HTMLElement>('[data-map-list]'));
    const section = map.closest<HTMLElement>('section');
    if (section && points.length) initModelDialog(section, points);
  }
});
