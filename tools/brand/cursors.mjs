#!/usr/bin/env node
/**
 * Kurzory webu odvozené z jednoho tvaru: plný hrot se zaoblenými rohy a lemem.
 * Výstup: src/styles/cursors.css (SVG jako data URI, aby fungovaly i při jiném `base`).
 *
 *   výchozí      hrot tuší                     odkaz/tlačítko  hrot v akcentu
 *   text         svislá čára s patkami         zaměřovač       kruh, rysky, červený střed (hero mapa)
 *   posun        čtyři hroty kolem středu      při tažení      hroty u středu, střed v akcentu
 *   načítání     hrot + oblouk                 nedostupné      hrot + přeškrtnutý kroužek
 *
 * Světlý režim: tuš s bílým lemem; tmavý: papír s tmavým lemem. Celá sada je o 5 % menší
 * než původní návrh (zmenšuje se kolem bodu kliknutí, ten zůstává na celých pixelech).
 * Plátno 24 px (hroty a text) / 32 px (zaměřovač, posun) – do 32 px je bezpečné všude
 * (Windows větší kurzory zmenšuje, Chrome nad 32 px u okraje okna kurzor zahodí).
 * Spuštění: node tools/brand/cursors.mjs
 */
import { writeFile } from 'node:fs/promises';

const SCALE = 0.95;
const THEMES = {
  light: { ink: '#141414', halo: '#ffffff', accent: '#d52b1e', track: '#c9c9c3' },
  dark: { ink: '#ecebe6', halo: '#0f1113', accent: '#ff5b4a', track: '#5a5f63' },
};
const TIP = 'M4 3 L20 9.6 L12.4 12.4 L9.6 20 Z';

const tip = (fill, t) =>
  `<path d='${TIP}' fill='${fill}' stroke='${t.halo}' stroke-width='3.2' stroke-linejoin='round'/>` +
  `<path d='${TIP}' fill='${fill}' stroke='${fill}' stroke-width='1.6' stroke-linejoin='round'/>`;

// zmenšený hrot (šipka) pro posun, natočený ve směru `angle`
const chevron = (cx, cy, angle, fill, t) => {
  const d = 'M0 -4.6 L3.6 1.8 L0 0.4 L-3.6 1.8 Z';
  const tr = `translate(${cx} ${cy}) rotate(${angle})`;
  return `<path d='${d}' transform='${tr}' fill='${fill}' stroke='${t.halo}' stroke-width='3' stroke-linejoin='round'/>` +
    `<path d='${d}' transform='${tr}' fill='${fill}' stroke='${fill}' stroke-width='1.2' stroke-linejoin='round'/>`;
};

const move = (r, center, t) =>
  chevron(16, 16 - r, 0, t.ink, t) + chevron(16 + r, 16, 90, t.ink, t) +
  chevron(16, 16 + r, 180, t.ink, t) + chevron(16 - r, 16, 270, t.ink, t) +
  `<circle cx='16' cy='16' r='2.2' fill='${center}' stroke='${t.halo}' stroke-width='1.6'/>`;

const CURSORS = [
  { name: 'default', fallback: 'default', size: 24, hot: [4, 3], draw: (t) => tip(t.ink, t) },
  { name: 'pointer', fallback: 'pointer', size: 24, hot: [4, 3], draw: (t) => tip(t.accent, t) },
  {
    name: 'text', fallback: 'text', size: 24, hot: [12, 12],
    draw: (t) => {
      const d = 'M8.6 4.2 Q12 4.2 12 6.8 Q12 4.2 15.4 4.2 M12 6.8 V17.2 M8.6 19.8 Q12 19.8 12 17.2 Q12 19.8 15.4 19.8';
      return `<path d='${d}' fill='none' stroke='${t.halo}' stroke-width='4.2' stroke-linecap='round' stroke-linejoin='round'/>` +
        `<path d='${d}' fill='none' stroke='${t.ink}' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/>`;
    },
  },
  {
    name: 'crosshair', fallback: 'crosshair', size: 32, hot: [16, 16],
    draw: (t) => {
      const d = 'M16 2.5 V9.5 M16 22.5 V29.5 M2.5 16 H9.5 M22.5 16 H29.5';
      return `<g fill='none' stroke='${t.halo}' stroke-width='3.6' stroke-linecap='round'><circle cx='16' cy='16' r='6.5'/><path d='${d}'/></g>` +
        `<g fill='none' stroke='${t.ink}' stroke-width='1.4' stroke-linecap='round'><circle cx='16' cy='16' r='6.5'/><path d='${d}'/></g>` +
        `<circle cx='16' cy='16' r='1.9' fill='${t.accent}' stroke='${t.halo}' stroke-width='1.2'/>`;
    },
  },
  { name: 'grab', fallback: 'grab', size: 32, hot: [16, 16], draw: (t) => move(9.5, t.ink, t) },
  { name: 'grabbing', fallback: 'grabbing', size: 32, hot: [16, 16], draw: (t) => move(6.5, t.accent, t) },
  {
    name: 'progress', fallback: 'progress', size: 24, hot: [4, 3],
    draw: (t) => tip(t.ink, t) +
      `<circle cx='18.2' cy='18.2' r='3.6' fill='${t.halo}'/>` +
      `<circle cx='18.2' cy='18.2' r='3' fill='none' stroke='${t.track}' stroke-width='1.5'/>` +
      `<path d='M18.2 15.2 A3 3 0 1 1 15.2 18.2' fill='none' stroke='${t.accent}' stroke-width='1.6' stroke-linecap='round'/>`,
  },
  {
    name: 'not-allowed', fallback: 'not-allowed', size: 24, hot: [4, 3],
    draw: (t) => tip(t.ink, t) +
      `<circle cx='18.2' cy='18.2' r='4.4' fill='${t.halo}'/>` +
      `<circle cx='18.2' cy='18.2' r='3.2' fill='none' stroke='${t.accent}' stroke-width='1.5'/>` +
      `<path d='M16 20.4 L20.4 16' stroke='${t.accent}' stroke-width='1.5' stroke-linecap='round'/>`,
  },
];

const svg = (c, t) => {
  const [hx, hy] = c.hot;
  const body = `<g transform='translate(${hx} ${hy}) scale(${SCALE}) translate(${-hx} ${-hy})'>${c.draw(t)}</g>`;
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${c.size}' height='${c.size}' viewBox='0 0 ${c.size} ${c.size}'>${body}</svg>`;
};
// Data URI: kódují se jen znaky, které v URL vadí (Safari a Firefox chtějí # a < > zakódované)
const uri = (s) => `url("data:image/svg+xml,${s.replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/"/g, '%22')}")`;
const vars = (t, indent) => CURSORS
  .map((c) => `${indent}--cursor-${c.name}: ${uri(svg(c, THEMES[t]))} ${c.hot[0]} ${c.hot[1]}, ${c.fallback};`)
  .join('\n');

const css = `/*
 * Kurzory webu – GENEROVÁNO, needitovat ručně. Zdroj: tools/brand/cursors.mjs
 * Proměnné --cursor-* používají komponenty (hero mapa, 3D model, mapa projektů).
 * Za každým obrázkem je systémový kurzor jako záloha. Dotyková zařízení kurzor nemají,
 * iPadOS s trackpadem obrázky ignoruje a ukáže svůj kurzor.
 */
:root {
${vars('light', '  ')}
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) {
${vars('dark', '    ')}
  }
}

:root[data-theme='dark'] {
${vars('dark', '  ')}
}

@media (pointer: fine) {
  html { cursor: var(--cursor-default); }

  /* Text, který jde vybrat (ne uvnitř odkazů a tlačítek) */
  :is(p, h1, h2, h3, h4, h5, h6, li, dt, dd, blockquote, figcaption, td, th, small, code):not(a *, button *, summary *, label *, [role='button'] *),
  input:not([type='checkbox'], [type='radio'], [type='range'], [type='button'], [type='submit'], [type='reset'], [type='color'], [type='file']),
  textarea,
  [contenteditable='true'] { cursor: var(--cursor-text); }

  /* Ovládací prvky */
  a[href], a[href] *, button, button *, summary, summary *, label[for], select, [role='button'],
  input:is([type='checkbox'], [type='radio'], [type='button'], [type='submit'], [type='reset'], [type='file']) { cursor: var(--cursor-pointer); }

  :is(button, input, select, textarea):disabled, [aria-disabled='true'], [aria-disabled='true'] * { cursor: var(--cursor-not-allowed); }
  [aria-busy='true'], [aria-busy='true'] * { cursor: var(--cursor-progress); }

  /* Mapa projektů: MapLibre načítá vlastní CSS až později, proto :root kvůli přednosti */
  :root .maplibregl-canvas-container.maplibregl-interactive { cursor: var(--cursor-grab); }
  :root .maplibregl-canvas-container.maplibregl-interactive:active { cursor: var(--cursor-grabbing); }
  :root .maplibregl-ctrl button:not(:disabled), :root .maplibregl-marker, :root .maplibregl-marker * { cursor: var(--cursor-pointer); }
}
`;

await writeFile(new URL('../../src/styles/cursors.css', import.meta.url), css);
console.log('src/styles/cursors.css: %d kurzorů, %d kB', CURSORS.length, Math.round(css.length / 1024));
