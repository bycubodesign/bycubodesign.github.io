/** Výchozí jazyk (bez prefixu v adrese) je angličtina, čeština je pod /cs/. */
export const LOCALES = ['en', 'cs'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

export const HTML_LANG: Record<Locale, string> = { cs: 'cs-CZ', en: 'en' };

/**
 * Logické stránky webu a jejich adresa v každém jazyce.
 * Přepínač jazyka podle tohoto klíče najde odpovídající stránku.
 */
export const ROUTES = {
  home: { cs: '', en: '' },
  about: { cs: 'o-mne', en: 'about' },
  projects: { cs: 'projekty', en: 'projects' },
} as const satisfies Record<string, Record<Locale, string>>;

export type RouteKey = keyof typeof ROUTES;
