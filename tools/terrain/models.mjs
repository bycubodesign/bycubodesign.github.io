/**
 * 3D modely míst plakátů → public/models/<slug>.json (čte src/scripts/model-viewer.ts).
 *
 * Výšky: Terrain Tiles (Mapzen, AWS Open Data). Povrch, cesty, chaty a vrcholy:
 * OpenStreetMap (Overpass API), © přispěvatelé OpenStreetMap, ODbL.
 *
 * Model je čtverec CELLS × CELLS buněk. Výšky jsou ve vrcholech mřížky ((CELLS+1)²),
 * typ povrchu v buňkách. Souřadnice všech prvků jsou v jednotkách buněk:
 * x roste na východ, y na jih (jako v obrázku), počátek v severozápadním rohu.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { MODELS } from './config.mjs';
import { buildCityModel } from './city-models.mjs';
import { loadWindow, simplify, snapPlace, toFraction, writeJson } from './lib.mjs';

export const CELLS = 144;

/** Typy povrchu (kódy čte i src/scripts/model-viewer.ts). */
export const SURFACE = { meadow: 1, scree: 2, rock: 3, forest: 4, glacier: 5, water: 6, scrub: 7 };
/** Pořadí vyplňování ploch z OSM: pozdější přepisuje dřívější. */
const PRIORITY = [SURFACE.meadow, SURFACE.scrub, SURFACE.scree, SURFACE.rock, SURFACE.forest, SURFACE.glacier, SURFACE.water];

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export async function overpass(query) {
  for (const [i, endpoint] of OVERPASS.entries()) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'User-Agent': 'cubodesign-site-build/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(150_000), // zaseknutý server nesmí zablokovat celý běh
    }).catch((err) => ({ ok: false, status: err.name }));
    if (res.ok) return res.json();
    console.log(`  ${new URL(endpoint).host}: ${res.status}${i < OVERPASS.length - 1 ? ', zkouším další server…' : ''}`);
  }
  throw new Error('Overpass: žádný server neodpověděl');
}

export const metersPerPx = (lat, z) => (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);

/** Bilineární vzorek z okna DEM. */
export function sample(grid, w, h, x, y) {
  x = Math.min(w - 1.001, Math.max(0, x));
  y = Math.min(h - 1.001, Math.max(0, y));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const i = y0 * w + x0;
  return grid[i] * (1 - fx) * (1 - fy) + grid[i + 1] * fx * (1 - fy) + grid[i + w] * (1 - fx) * fy + grid[i + w + 1] * fx * fy;
}

/** Spojí části vnějších/vnitřních hranic multipolygonu do uzavřených prstenců. */
export function assembleRings(parts) {
  const rings = [];
  const open = parts.filter((p) => p.length > 1).map((p) => [...p]);
  const same = (a, b) => Math.abs(a.lat - b.lat) < 1e-9 && Math.abs(a.lon - b.lon) < 1e-9;
  while (open.length) {
    const ring = open.shift();
    let grown = true;
    while (!same(ring[0], ring.at(-1)) && grown) {
      grown = false;
      for (let i = 0; i < open.length; i++) {
        const p = open[i];
        if (same(ring.at(-1), p[0])) ring.push(...p.slice(1));
        else if (same(ring.at(-1), p.at(-1))) ring.push(...p.slice(0, -1).reverse());
        else continue;
        open.splice(i, 1);
        grown = true;
        break;
      }
    }
    rings.push(ring);
  }
  return rings;
}

/** Vyplní prstence (pravidlo sudá–lichá) do mřížky buněk hodnotou `value`. */
export function fillRings(target, rings, value) {
  for (let row = 0; row < CELLS; row++) {
    const yc = row + 0.5;
    const xs = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xa, ya] = ring[i], [xb, yb] = ring[j];
        if ((ya > yc) !== (yb > yc)) xs.push(xa + ((yc - ya) / (yb - ya)) * (xb - xa));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k] - 0.5)), to = Math.min(CELLS - 1, Math.floor(xs[k + 1] - 0.5));
      for (let col = from; col <= to; col++) target[row * CELLS + col] = value;
    }
  }
}

function surfaceOf(t) {
  if (t.natural === 'water' || t.water) return SURFACE.water;
  if (t.natural === 'glacier') return SURFACE.glacier;
  if (t.natural === 'wood' || t.landuse === 'forest') return SURFACE.forest;
  if (t.natural === 'bare_rock' || t.natural === 'cliff') return SURFACE.rock;
  if (t.natural === 'scree' || t.natural === 'shingle') return SURFACE.scree;
  if (t.natural === 'scrub') return SURFACE.scrub; // v Tatrách kosodřevina
  if (t.natural === 'grassland' || t.natural === 'heath' || t.landuse === 'meadow') return SURFACE.meadow;
  return 0;
}

const LINE_KIND = {
  tertiary: 'road', unclassified: 'road', service: 'road', track: 'road',
  path: 'path', footway: 'path', bridleway: 'path', steps: 'path', via_ferrata: 'path',
};

/**
 * Ručně dostavěný útvar (jako „landmark“ v Pocket City): štíhlé věže, které výšková data
 * s rozlišením ~30 m nezachytí (Tre Cime di Lavaredo).
 *   1. sokl: terén uvnitř elipsy se sníží na úroveň sedel mezi věžemi (s úzkým plynulým okrajem),
 *   2. pod půdorysem věží se terén srovná na sokl,
 *   3. věže samotné kreslí prohlížeč jako tělesa se stěnami (src/scripts/model-viewer.ts).
 * Výšky vrcholů jsou oficiální, polohy z OSM, půdorysy přibližné podle fotografií.
 * Vrací věže v jednotkách buněk pro data modelu.
 */
function buildLandmark(lm, heights, N, cellM, toCell) {
  const local = (x, y, cx, cy, rot) => {
    // vrchol mřížky → metry od středu (u podél hřbetu, v kolmo), rot = ° od východu proti směru hodinek
    const e = (x - cx) * cellM, n = -(y - cy) * cellM;
    const a = (rot * Math.PI) / 180;
    return [e * Math.cos(a) + n * Math.sin(a), -e * Math.sin(a) + n * Math.cos(a)];
  };
  const shape = (u, v, rx, ry, p) => (Math.abs(u / rx) ** p + Math.abs(v / ry) ** p) ** (1 / p);

  const [pcx, pcy] = toCell(lm.plinth.center);
  const towers = lm.towers.map((t) => ({ ...t, rot: t.rot ?? lm.plinth.rot, cell: toCell(t), base: Infinity }));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const [pu, pv] = local(x, y, pcx, pcy, lm.plinth.rot);
      const rp = shape(pu, pv, lm.plinth.rx, lm.plinth.ry, 2);
      if (rp < 1.2) {
        const w = rp < 1 ? 1 : 1 - (rp - 1) / 0.2; // úzký okraj: vedlejší vrcholy (Croda degli Alpini) zůstanou
        const clamped = Math.min(heights[i], lm.plinth.level);
        heights[i] = heights[i] + (clamped - heights[i]) * w * w * (3 - 2 * w);
      }
      for (const t of towers) {
        const [u, v] = local(x, y, t.cell[0], t.cell[1], t.rot);
        if (shape(u, v, t.rx * 1.15, t.ry * 1.15, 2.6) > 1) continue;
        heights[i] = Math.min(heights[i], lm.plinth.level);
        t.base = Math.min(t.base, heights[i]);
      }
    }
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  return towers.map((t) => ({
    name: t.name, x: r2(t.cell[0]), y: r2(t.cell[1]),
    rx: r2(t.rx / cellM), ry: r2(t.ry / cellM), rot: t.rot,
    base: Math.round(t.base === Infinity ? lm.plinth.level : t.base), top: t.ele,
  }));
}

async function buildModel(cfg) {
  const { slug, center, sizeKm, zoom } = cfg;
  const mpp = metersPerPx(center.lat, zoom);
  const px = Math.round((sizeKm * 1000) / mpp);
  const { grid, bbox } = await loadWindow({ peak: center, anchor: { x: 0.5, y: 0.5 }, zoom, width: px, height: px });
  // bez vyhlazení: ostré hřebeny a vrcholy (Matterhorn by jinak ztratil přes 100 m)
  const smooth = grid;
  const sizeM = px * mpp;
  const cellM = sizeM / CELLS;

  // výšky ve vrcholech mřížky
  const N = CELLS + 1;
  const heights = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) heights[y * N + x] = sample(smooth, px, px, (x / CELLS) * (px - 1), (y / CELLS) * (px - 1));
  }
  let minZ = Infinity, maxZ = -Infinity;
  for (const z of heights) { minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }

  // OpenStreetMap
  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
  const query = `[out:json][timeout:120];
(
  way["natural"~"^(glacier|water|wood|scree|shingle|bare_rock|grassland|heath|scrub)$"](${b});
  relation["natural"~"^(glacier|water|wood|scree|shingle|bare_rock|grassland|heath|scrub)$"](${b});
  way["landuse"~"^(forest|meadow)$"](${b});
  relation["landuse"~"^(forest|meadow)$"](${b});
  way["building"](${b});
  way["highway"~"^(${Object.keys(LINE_KIND).join('|')})$"](${b});
  way["waterway"~"^(stream|river)$"](${b});
  node["natural"="peak"]["name"](${b});
);
out geom;`;
  const { elements } = await overpass(query);

  const toCell = ({ lat, lon }) => {
    const f = toFraction(bbox, lat, lon);
    return [f.x * CELLS, f.y * CELLS];
  };
  const r1 = (v) => Math.round(v * 10) / 10;
  const r2 = (v) => Math.round(v * 100) / 100; // budovy jsou menší než buňka
  const inside = ([x, y], m = 0) => x >= -m && y >= -m && x <= CELLS + m && y <= CELLS + m;

  const landmarks = cfg.landmark ? buildLandmark(cfg.landmark, heights, N, cellM, toCell) : [];
  if (landmarks.length) {
    minZ = Infinity; maxZ = -Infinity;
    for (const z of heights) { minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  }

  // povrch: nejprve značení z OSM podle priority, zbytek podle výšky a sklonu
  const surface = new Uint8Array(CELLS * CELLS);
  const areas = [];
  const lines = { road: [], path: [], stream: [] };
  const buildings = [];
  const peaks = [];
  for (const el of elements) {
    const t = el.tags ?? {};
    if (el.type === 'node') {
      const [x, y] = toCell(el);
      if (inside([x, y]) && t.ele) peaks.push({ name: t.name, ele: Math.round(parseFloat(t.ele)), x: r1(x), y: r1(y) });
      continue;
    }
    if (t.building && el.geometry) {
      const ring = el.geometry.map(toCell);
      if (ring.every((p) => inside(p))) buildings.push(ring.slice(0, -1).flatMap(([x, y]) => [r2(x), r2(y)]));
      continue;
    }
    const kind = t.waterway ? 'stream' : LINE_KIND[t.highway];
    if (kind && el.geometry) {
      const pts = simplify(el.geometry.map(toCell), 0.12);
      if (pts.some((p) => inside(p, 2)) && pts.length > 1) lines[kind].push(pts.flatMap(([x, y]) => [r1(x), r1(y)]));
      continue;
    }
    const value = surfaceOf(t);
    if (!value) continue;
    const parts = el.type === 'relation'
      ? (el.members ?? []).filter((m) => m.geometry && (m.role === 'outer' || m.role === 'inner')).map((m) => m.geometry)
      : el.geometry ? [el.geometry] : [];
    const rings = assembleRings(parts).map((ring) => ring.map(toCell));
    if (rings.length) areas.push({ value, rings });
  }
  areas.sort((a, b) => PRIORITY.indexOf(a.value) - PRIORITY.indexOf(b.value));
  for (const a of areas) fillRings(surface, a.rings, a.value);

  const ex = cfg.exaggeration ?? 1;
  let auto = 0;
  for (let y = 0; y < CELLS; y++) {
    for (let x = 0; x < CELLS; x++) {
      const i = y * CELLS + x;
      const a = heights[y * N + x], bb = heights[y * N + x + 1], c = heights[(y + 1) * N + x], d = heights[(y + 1) * N + x + 1];
      const z = (a + bb + c + d) / 4;
      const slope = (Math.atan(Math.hypot((bb + d - a - c) / 2, (c + d - a - bb) / 2) / cellM) * 180) / Math.PI;
      // strmé skály jsou skála, i když je plocha v OSM označená jinak (louka, suť)
      if (slope > 50 && (surface[i] === SURFACE.meadow || surface[i] === SURFACE.scree || surface[i] === SURFACE.scrub)) surface[i] = SURFACE.rock;
      if (surface[i]) continue;
      auto++;
      if (slope > 40) surface[i] = SURFACE.rock;
      else if (z < cfg.treeline) surface[i] = SURFACE.meadow;
      else if (z < cfg.grassline) surface[i] = slope > 32 ? SURFACE.scree : SURFACE.meadow;
      else surface[i] = slope > 30 ? SURFACE.rock : SURFACE.scree;
    }
  }

  // hlavní vrchol přichytit k nejvyššímu bodu mřížky v okolí ~150 m
  let snapped;
  const tower = landmarks.find((t) => t.top === cfg.peak.elevation) ?? null;
  if (tower) {
    // hlavní vrchol je ručně dostavěná věž: popisek na její vrchol, terén se nemění
    snapped = { x: Math.round(tower.x), y: Math.round(tower.y) };
    for (const t of landmarks) maxZ = Math.max(maxZ, t.top);
  } else {
    snapped = snapPlace({ ...cfg.peak, kind: 'peak' }, heights, N, N, (lat, lon) => {
      const [x, y] = toCell({ lat, lon });
      return { x: Math.round(x), y: Math.round(y) };
    }, Math.max(1, Math.round(150 / cellM)));
    // vrchol mřížky na hlavním vrcholu = nejvyšší bod dat pod ním (vzorkování by špičku usekl)
    const cx = (snapped.x / CELLS) * (px - 1), cy = (snapped.y / CELLS) * (px - 1), r = Math.ceil(px / CELLS);
    let top = -Infinity;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) if (x >= 0 && y >= 0 && x < px && y < px) top = Math.max(top, grid[y * px + x]);
    }
    heights[snapped.y * N + snapped.x] = top;
    maxZ = Math.max(maxZ, top);
  }
  const others = peaks
    .filter((p) => Math.hypot(p.x - snapped.x, p.y - snapped.y) * cellM > (tower ? 120 : 200))
    .sort((a, b) => b.ele - a.ele);

  const enc = (arr) => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength).toString('base64');
  const dm = new Uint16Array(N * N);
  for (let i = 0; i < dm.length; i++) dm[i] = Math.round((heights[i] - minZ) * 10);

  const out = {
    slug,
    cells: CELLS,
    cellM: Math.round(cellM * 100) / 100,
    minZ: Math.round(minZ * 10) / 10,
    maxZ: Math.round(maxZ),
    exaggeration: ex,
    azimuth: cfg.azimuth,
    ...(cfg.view && { view: (([x, y]) => ({ zoom: cfg.view.zoom, x: r1(x), y: r1(y) }))(toCell(cfg.view)) }),
    center,
    peak: { name: cfg.peak.name, elevation: cfg.peak.elevation, x: snapped.x, y: snapped.y },
    peaks: others.slice(0, 8),
    heights: enc(dm),
    surface: enc(surface),
    lines,
    buildings,
    landmarks,
  };
  const dir = new URL('../../public/models/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const json = JSON.stringify(out);
  await writeFile(new URL(`${slug}.json`, dir), json + '\n');
  const counts = Object.values(SURFACE).map((v) => surface.filter((s) => s === v).length);
  console.log(`  ${slug}: ${(sizeM / 1000).toFixed(2)} km, buňka ${cellM.toFixed(0)} m, ${Math.round(minZ)}–${Math.round(maxZ)} m, `
    + `${areas.length} ploch OSM (${auto} buněk dopočteno), ${buildings.length} budov, `
    + `${lines.road.length + lines.path.length} cest, ${others.length} dalších vrcholů, ${(json.length / 1024).toFixed(0)} kB`);
  console.log(`    povrch louka/suť/skála/les/ledovec/voda/kosodřevina: ${counts.join(' / ')}`);
  return { slug, sizeKm: Math.round(sizeM / 100) / 10, peak: cfg.peak };
}

export async function buildModels() {
  // `npm run terrain -- models <slug>` přegeneruje jen vybrané modely, ostatní se převezmou ze seznamu
  const only = process.argv.slice(2).filter((a) => MODELS.some((m) => m.slug === a));
  const previous = only.length ? JSON.parse(await readFile(new URL('../../src/data/models.json', import.meta.url), 'utf8').catch(() => '[]')) : [];
  const index = [];
  for (const cfg of MODELS) {
    const kept = only.length && !only.includes(cfg.slug) && previous.find((m) => m.slug === cfg.slug);
    index.push(kept || await (cfg.kind === 'city' ? buildCityModel(cfg) : buildModel(cfg)));
  }
  // seznam modelů pro web (které projekty mají model, hlavní vrchol, velikost čtverce)
  await writeJson(new URL('../../src/data/models.json', import.meta.url), index);
}
