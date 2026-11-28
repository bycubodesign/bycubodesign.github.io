#!/usr/bin/env node
/**
 * Ikony webu z loga (stejná geometrie jako src/components/layout/LogoMark.astro):
 *   public/favicon.svg          – logo bez pozadí, v tmavém režimu prohlížeče světlé
 *   public/favicon-32.png       – záloha pro prohlížeče bez SVG ikon
 *   public/apple-touch-icon.png – iPhone / iPad (Safari SVG ikony nezobrazuje)
 * Spuštění: node tools/brand/icons.mjs
 */
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const MOUNTAIN = 'M1 21 L8.5 7 L12.5 13.5 L15.5 9.5 L23 21 Z';
const DOT = { cx: 8.5, cy: 3.4, r: 2.1 };
const INK = '#141414', PAPER = '#f6f6f3', ACCENT = '#d52b1e';
const out = (f) => new URL(`../../public/${f}`, import.meta.url);

const mark = (fill) =>
  `<path d="${MOUNTAIN}" fill="${fill}" stroke="${fill}" stroke-width="1" stroke-linejoin="round"/>` +
  `<circle cx="${DOT.cx}" cy="${DOT.cy}" r="${DOT.r}" fill="${ACCENT}"/>`;

// SVG: barva siluety podle světlého/tmavého režimu prohlížeče
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><style>path{fill:${INK};stroke:${INK}}@media (prefers-color-scheme:dark){path{fill:${PAPER};stroke:${PAPER}}}</style>${mark(INK)}</svg>\n`;
await writeFile(out('favicon.svg'), svg);

// PNG 32 px: průhledné pozadí, tuš
const png32 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="32" height="32">${mark(INK)}</svg>`;
await sharp(Buffer.from(png32)).png().toFile(out('favicon-32.png').pathname);

// Apple touch icon 180 px: papír a logo s okrajem (iOS si zaoblí rohy sám)
const apple = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="180" height="180"><rect width="24" height="24" fill="${PAPER}"/><g transform="translate(3.6 3.4) scale(0.7)">${mark(INK)}</g></svg>`;
await sharp(Buffer.from(apple)).png().toFile(out('apple-touch-icon.png').pathname);

console.log('Ikony zapsány do public/');
