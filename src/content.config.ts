import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * Projekty = produkty na Gumroadu. Jeden soubor Markdown na jazyk:
 * src/content/projects/<cs|en>/<slug>.md. Stejný název souboru = stejný projekt.
 */
const projects = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      /** Krátký popis na kartu (max. 140 znaků). */
      summary: z.string().max(140),
      group: z.enum(['prints', 'cities', 'components']),
      cover: image(),
      coverAlt: z.string(),
      /** Volitelný výřez pro malou kartu (4 : 3), když se hlavní obrázek do karty nehodí */
      thumb: image().optional(),
      gallery: z.array(z.object({ src: image(), alt: z.string() })).default([]),
      gumroad: z.url(),
      demo: z.url().optional(),
      facts: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
      /** Poloha pro mapu projektů (WGS84). Bez polohy se na mapě nezobrazí. */
      location: z
        .object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), label: z.string() })
        .optional(),
      order: z.number().default(100),
      draft: z.boolean().default(false),
    }),
});

const text = z.string().min(1);

/** Značka, popis webu a odkazy na sítě (src/content/settings/site.yaml). */
const settings = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/settings' }),
  schema: z.object({
    name: text,
    handle: text,
    description: z.object({ cs: text, en: text }),
    shop: z.url(),
    links: z.array(z.object({ label: text, handle: text, url: z.url(), icon: z.string().default('link') })).min(1),
  }),
});

/** Úvodní stránka – jeden soubor, blok pro každý jazyk (src/content/pages/home.yaml). */
const home = defineCollection({
  loader: file('./src/content/pages/home.yaml'),
  schema: z.object({
    hero: z.object({ eyebrow: text, lead: text }),
    products: z.object({
      title: text,
      intro: text,
      shopLabel: text,
      groups: z.object({
        prints: z.object({ title: text, intro: text }),
        cities: z.object({ title: text, intro: text }),
        components: z.object({ title: text, intro: text }),
      }),
    }),
    map: z.object({
      title: text,
      intro: text,
      /** 3D modely míst plakátů v modalu (tlačítko u mapy projektů) */
      model: z.object({ button: text, title: text, intro: text }),
    }),
  }),
});

/** Sekce O mně – jeden soubor, blok pro každý jazyk (src/content/pages/about.yaml). */
const about = defineCollection({
  loader: file('./src/content/pages/about.yaml'),
  schema: ({ image }) =>
    z.object({
      title: text,
      statement: text,
      lead: text,
      body: text,
      portrait: image(),
      portraitAlt: text,
      /** Ikona faktu: pin, compass, pen, tool, map, frame, user (src/components/ui/Icon.astro). */
      facts: z.array(z.object({ label: text, value: text, icon: z.enum(['pin', 'compass', 'pen', 'tool', 'map', 'frame', 'user']).optional() })),
      toolsLabel: text,
      tools: z.array(text),
      originTitle: text,
      originText: text,
      linksTitle: text,
    }),
});

export const collections = { projects, settings, home, about };
