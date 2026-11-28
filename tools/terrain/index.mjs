#!/usr/bin/env node
/**
 * Předpočet mapových dat (Terrain Tiles, OpenStreetMap). Vše náročné se počítá tady, web jen kreslí hotová data.
 *
 *   npm run terrain              vše
 *   npm run terrain -- hero      jen hero (reliéf, vrstevnice, vrcholy)
 *   npm run terrain -- profiles  jen výškové profily
 *   npm run terrain -- city      jen mapka města z OpenStreetMap (sekce O mně)
 *   npm run terrain -- strips    jen městské pásy (předěly sekcí)
 *
 * Nastavení míst a řezů: tools/terrain/config.mjs
 */
import { buildHero } from './hero.mjs';
import { buildProfiles } from './profiles.mjs';
import { buildCity, buildStrips } from './city.mjs';

const tasks = { hero: buildHero, profiles: buildProfiles, city: buildCity, strips: buildStrips };
const selected = process.argv.slice(2).filter((a) => a in tasks);

for (const name of selected.length ? selected : Object.keys(tasks)) await tasks[name]();
