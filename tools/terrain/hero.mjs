/** Hero: stínovaný reliéf, vrstevnice pro animaci a popisy vrcholů → public/terrain/hero* */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { HERO } from './config.mjs';
import { buildContours, loadWindow, round, snapPlace, toFraction, writeJson, writeRelief } from './lib.mjs';

const OUT = new URL('../../public/terrain/', import.meta.url);

export async function buildHero() {
  console.log('Hero:', HERO.label);
  const { name, width: w, height: h, demScale } = HERO;
  const { grid, bbox } = await loadWindow(HERO);
  await mkdir(OUT, { recursive: true });
  const smooth = await writeRelief(grid, bbox, HERO, new URL(name, OUT).pathname);

  // Hrubší grid pro vrstevnice (průměr bloků demScale × demScale)
  const dw = Math.floor(w / demScale), dh = Math.floor(h / demScale);
  const dem = new Int16Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      let s = 0;
      for (let yy = 0; yy < demScale; yy++) for (let xx = 0; xx < demScale; xx++) s += smooth[(y * demScale + yy) * w + x * demScale + xx];
      dem[y * dw + x] = Math.round(s / demScale ** 2);
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of dem) { lo = Math.min(lo, v); hi = Math.max(hi, v); }

  const phases = buildContours(dem, dw, dh, lo, hi, HERO.contours);
  const json = JSON.stringify({ width: dw, height: dh, ...HERO.contours, phases });
  await writeFile(new URL(`${name}-contours.json`, OUT), json);
  await rm(new URL(`${name}-dem.bin`, OUT), { force: true });
  console.log(`  vrstevnice: ${HERO.contours.phases} fází, ${(json.length / 1024).toFixed(0)} kB`);

  const toGrid = (lat, lon) => { const f = toFraction(bbox, lat, lon); return { x: f.x * dw - 0.5, y: f.y * dh - 0.5 }; };
  const places = HERO.places
    .map((p) => {
      const g = snapPlace(p, dem, dw, dh, toGrid, 3);
      return { name: p.name, elevation: p.elevation, kind: p.kind, x: round(g.x / dw), y: round(g.y / dh) };
    })
    .filter((p) => p.x > 0.02 && p.x < 0.98 && p.y > 0.02 && p.y < 0.98);

  await writeJson(new URL(`${name}.json`, OUT), {
    label: HERO.label,
    peak: HERO.peak,
    image: { width: w, height: h, focus: HERO.anchor },
    width: dw,
    height: dh,
    bbox: Object.fromEntries(Object.entries(bbox).map(([k, v]) => [k, round(v, 6)])),
    elevation: { min: lo, max: hi },
    places,
    source: `Terrain Tiles (Mapzen, AWS Open Data), Terrarium, z${HERO.zoom}`,
  });
}
