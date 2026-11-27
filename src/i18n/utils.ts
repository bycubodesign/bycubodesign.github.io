import { DEFAULT_LOCALE, LOCALES, ROUTES, type Locale, type RouteKey } from './config';
import { ui, type UiKey } from './ui';

export function isLocale(value: string | undefined): value is Locale {
  return LOCALES.includes(value as Locale);
}

export function useTranslations(locale: Locale) {
  return (key: UiKey): string => ui[locale][key] ?? ui[DEFAULT_LOCALE][key];
}

/** Sestaví adresu s ohledem na `base` z astro.config a prefix jazyka. */
export function localizedPath(locale: Locale, route: RouteKey, slug?: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const parts = [locale === DEFAULT_LOCALE ? '' : locale, ROUTES[route][locale], slug]
    .filter(Boolean)
    .join('/');
  return `${base}/${parts}${parts ? '/' : ''}`;
}

export function otherLocale(locale: Locale): Locale {
  return locale === 'cs' ? 'en' : 'cs';
}
