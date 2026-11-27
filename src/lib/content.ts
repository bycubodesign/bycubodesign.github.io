/**
 * Načítání upravitelného obsahu (src/content/settings, src/content/pages).
 * Komponenty berou texty odsud; v kódu (src/i18n/ui.ts) zůstávají jen popisky rozhraní.
 */
import { getEntry } from 'astro:content';
import type { Locale } from '@/i18n/config';

function required<T>(value: T | undefined, what: string): T {
  if (!value) throw new Error(`Chybí obsah: ${what}`);
  return value;
}

export async function getSite() {
  return required(await getEntry('settings', 'site'), 'src/content/settings/site.yaml').data;
}

export async function getHome(locale: Locale) {
  return required(await getEntry('home', locale), `src/content/pages/home.yaml → ${locale}`).data;
}

export async function getAbout(locale: Locale) {
  return required(await getEntry('about', locale), `src/content/pages/about.yaml → ${locale}`).data;
}
