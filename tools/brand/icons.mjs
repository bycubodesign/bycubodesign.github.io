#!/usr/bin/env node
/**
 * Ikony webu z loga (stejná geometrie jako src/components/layout/LogoMark.astro):
 *   public/favicon.svg          – logo bez pozadí, v tmavém režimu prohlížeče světlé
 *   public/apple-touch-icon.png – iPhone / iPad (Safari SVG ikony nezobrazuje)
 *   public/favicon.ico          – 16/32/48 px pro prohlížeče, které se ptají přímo na /favicon.ico (Safari)
 * Po změně loga zvyš ICON_VERSION v src/layouts/BaseLayout.astro, ať prohlížeče nedrží starou ikonu.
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

// Apple touch icon 180 px: papír a logo s okrajem (iOS si zaoblí rohy sám)
const apple = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="180" height="180"><rect width="24" height="24" fill="${PAPER}"/><g transform="translate(3.6 3.4) scale(0.7)">${mark(INK)}</g></svg>`;
await sharp(Buffer.from(apple)).png().toFile(out('apple-touch-icon.png').pathname);

// favicon.ico: kontejner ICO s PNG obrázky 16, 32 a 48 px
const sizes = [16, 32, 48];
const pngs = await Promise.all(
  sizes.map((size) =>
    sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}">${mark(INK)}</svg>`)).png().toBuffer(),
  ),
);
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0); // rezervováno
header.writeUInt16LE(1, 2); // typ: ikona
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((size, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(size, e);        // šířka
  header.writeUInt8(size, e + 1);    // výška
  header.writeUInt8(0, e + 2);       // počet barev (0 = truecolor)
  header.writeUInt8(0, e + 3);
  header.writeUInt16LE(1, e + 4);    // roviny
  header.writeUInt16LE(32, e + 6);   // bitů na pixel
  header.writeUInt32LE(pngs[i].length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
await writeFile(out('favicon.ico'), Buffer.concat([header, ...pngs]));

console.log('Ikony zapsány do public/');
