import { getCollection, type CollectionEntry } from 'astro:content';
import type { Locale } from '@/i18n/config';

export type Project = CollectionEntry<'projects'>;

/** Slug projektu bez prefixu jazyka (cs/cubo-relief → cubo-relief). */
export const projectSlug = (p: Project) => p.id.split('/').slice(1).join('/');

export async function getProjects(locale: Locale): Promise<Project[]> {
  const all = await getCollection('projects', (p) => p.id.startsWith(`${locale}/`));
  return all
    .filter((p) => import.meta.env.DEV || !p.data.draft)
    .sort((a, b) => a.data.order - b.data.order);
}
