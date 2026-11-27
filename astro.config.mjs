// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

/**
 * Adresa webu. Na GitHub Pages:
 *  - uživatelský web (repo <ucet>.github.io): SITE = https://<ucet>.github.io, BASE = '/'
 *  - projektový web (repo s jiným názvem):    SITE = https://<ucet>.github.io, BASE = '/<repo>'
 * Po připojení vlastní domény stačí změnit SITE a BASE nastavit na '/'.
 * Hodnoty přebírá i GitHub Actions (proměnné SITE_URL a BASE_PATH), viz .github/workflows/deploy.yml.
 */
const SITE = process.env.SITE_URL ?? 'https://example.github.io';
const BASE = process.env.BASE_PATH ?? '/';

export default defineConfig({
  site: SITE,
  base: BASE,
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  i18n: {
    defaultLocale: 'cs',
    locales: ['cs', 'en'],
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    sitemap({
      i18n: { defaultLocale: 'cs', locales: { cs: 'cs-CZ', en: 'en-US' } },
    }),
  ],
});
