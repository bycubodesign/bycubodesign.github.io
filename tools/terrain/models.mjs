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
import { mkdir, writeFile } from 'node:fs/promises';
import { MODELS } from './config.mjs';
import { loadWindow, simplify, snapPlace, toFraction, writeJson } from './lib.mjs';

const CELLS = 144;

/** Typy povrchu (kódy čte i src/scripts/model-viewer.ts). */
export const SURFACE = { meadow: 1, scree: 2, rock: 3, forest: 4, glacier: 5, water: 6, scrub: 7 };
/** Pořadí vyplňování ploch z OSM: pozdější přepisuje dřívější. */
const PRIORITY = [SURFACE.meadow, SURFACE.scrub, SURFACE.scree, SURFACE.rock, SURFACE.forest, SURFACE.glacier, SURFACE.water];

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

async function overpass(query) {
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

const metersPerPx = (lat, z) => (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);

/** Bilineární vzorek z okna DEM. */
function sample(grid, w, h, x, y) {
  x = Math.min(w - 1.001, Math.max(0, x));
  y = Math.min(h - 1.001, Math.max(0, y));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const i = y0 * w + x0;
  return grid[i] * (1 - fx) * (1 - fy) + grid[i + 1] * fx * (1 - fy) + grid[i + w] * (1 - fx) * fy + grid[i + w + 1] * fx * fy;
}

/** Spojí části vnějších/vnitřních hranic multipolygonu do uzavřených prstenců. */
function assembleRings(parts) {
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
function fillRings(target, rings, value) {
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
  const snapped = snapPlace({ ...cfg.peak, kind: 'peak' }, heights, N, N, (lat, lon) => {
    const [x, y] = toCell({ lat, lon });
    return { x: Math.round(x), y: Math.round(y) };
  }, Math.max(1, Math.round(150 / cellM)));
  // vrchol mřížky na hlavním vrcholu = nejvyšší bod dat pod ním (vzorkování by špičku usekl)
  {
    const cx = (snapped.x / CELLS) * (px - 1), cy = (snapped.y / CELLS) * (px - 1), r = Math.ceil(px / CELLS);
    let top = -Infinity;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) if (x >= 0 && y >= 0 && x < px && y < px) top = Math.max(top, grid[y * px + x]);
    }
    heights[snapped.y * N + snapped.x] = top;
    maxZ = Math.max(maxZ, top);
  }
  const others = peaks
    .filter((p) => Math.hypot(p.x - snapped.x, p.y - snapped.y) * cellM > 350)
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
    center,
    peak: { name: cfg.peak.name, elevation: cfg.peak.elevation, x: snapped.x, y: snapped.y },
    peaks: others.slice(0, 8),
    heights: enc(dm),
    surface: enc(surface),
    lines,
    buildings,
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
  const index = [];
  for (const cfg of MODELS) index.push(await buildModel(cfg));
  // seznam modelů pro web (které projekty mají model, hlavní vrchol, velikost čtverce)
  await writeJson(new URL('../../src/data/models.json', import.meta.url), index);
}
