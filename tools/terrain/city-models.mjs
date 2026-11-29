/**
 * 3D modely městských plakátů (MODELS s `kind: 'city'`) → public/models/<slug>.json.
 *
 * Na rozdíl od hor nese model zástavba: budovy z OpenStreetMap jako tělesa (výška z `height`
 * nebo `building:levels`, části budov `building:part`, tvar střechy `roof:shape`), ulice jako
 * pásy ve skutečné šířce, parky, stromy, voda. Terén z Terrain Tiles (Lisabon a San Francisco
 * stojí na kopcích), moře = buňky s výškou ≤ 0 m (data obsahují i batymetrii).
 *
 * Souřadnice jako u hor: jednotky buněk, x na východ, y na jih, počátek v SZ rohu.
 * Data © přispěvatelé OpenStreetMap, ODbL.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { loadWindow, simplify, toFraction } from './lib.mjs';
import { CELLS, SURFACE, assembleRings, fillRings, metersPerPx, overpass, sample } from './models.mjs';

/** Povrchy města (kódy čte src/scripts/model-viewer.ts). */
export const CITY_SURFACE = { urban: 8, park: 9, plaza: 10 };

const LINE_KIND = {
  motorway: 'major', trunk: 'major', primary: 'major', secondary: 'major', tertiary: 'major',
  residential: 'minor', unclassified: 'minor', service: 'minor', living_street: 'minor', pedestrian: 'minor',
  footway: 'path', steps: 'path', path: 'path', cycleway: 'path',
};

const parseM = (v) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/** Střecha: 0 plochá, 1 sedlová/valbová/jehlanová (kreslí se jako jehlan k těžišti), 2 kopule. */
function roofOf(t, areaM2, cfg) {
  const shape = t['roof:shape'];
  if (shape === 'flat') return 0;
  if (shape === 'dome' || shape === 'onion' || shape === 'cone') return 2;
  if (shape) return 1;
  // bez značení: podle města (staré centrum = šikmé střechy u menších domů)
  return cfg.roofs === 'pitched' && areaM2 < 1800 ? 1 : 0;
}

function areaOf(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return Math.abs(a) / 2;
}

function pointIn(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const centroid = (ring) => ring.reduce((a, [x, y]) => [a[0] + x / ring.length, a[1] + y / ring.length], [0, 0]);

export async function buildCityModel(cfg) {
  const { slug, center, sizeKm, zoom = 14 } = cfg;
  const mpp = metersPerPx(center.lat, zoom);
  const px = Math.round((sizeKm * 1000) / mpp);
  const { grid, bbox } = await loadWindow({ peak: center, anchor: { x: 0.5, y: 0.5 }, zoom, width: px, height: px });
  const sizeM = px * mpp;
  const cellM = sizeM / CELLS;

  const N = CELLS + 1;
  const heights = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) heights[y * N + x] = sample(grid, px, px, (x / CELLS) * (px - 1), (y / CELLS) * (px - 1));
  }

  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
  const query = `[out:json][timeout:180];
(
  way["building"](${b});
  way["building:part"](${b});
  way["highway"~"^(${Object.keys(LINE_KIND).join('|')})$"](${b});
  way["railway"~"^(rail|tram|light_rail)$"](${b});
  way["natural"~"^(water|wood)$"](${b});
  relation["natural"~"^(water|wood)$"](${b});
  way["waterway"~"^(river|canal)$"](${b});
  way["leisure"~"^(park|garden|pitch)$"](${b});
  relation["leisure"~"^(park|garden)$"](${b});
  way["landuse"~"^(grass|recreation_ground|cemetery|village_green)$"](${b});
  way["place"="square"](${b});
  way["highway"="pedestrian"]["area"="yes"](${b});
  node["natural"="tree"](${b});
  nwr["name"~"${cfg.labels.join('|')}"](${b});
);
out geom;`;
  const { elements } = await overpass(query);

  const toCell = ({ lat, lon }) => {
    const f = toFraction(bbox, lat, lon);
    return [f.x * CELLS, f.y * CELLS];
  };
  const r1 = (v) => Math.round(v * 10) / 10;
  const inside = ([x, y], m = 0) => x >= -m && y >= -m && x <= CELLS + m && y <= CELLS + m;
  const heightAt = (x, y) => sample(heights, N, N, Math.min(CELLS, Math.max(0, x)), Math.min(CELLS, Math.max(0, y)));

  const surface = new Uint8Array(CELLS * CELLS).fill(CITY_SURFACE.urban);
  const areas = [];
  const lines = { major: [], minor: [], path: [], rail: [], stream: [] };
  const trees = [];
  const outlines = [];
  const parts = [];
  const named = new Map();

  for (const el of elements) {
    const t = el.tags ?? {};
    // popisky: ke každému vzoru nejlepší shoda (s wikidata, plocha před bodem)
    if (t.name) {
      for (const pattern of cfg.labels) {
        if (!new RegExp(pattern).test(t.name)) continue;
        const score = (t.wikidata ? 2 : 0) + (el.type !== 'node' ? 1 : 0) + (t.tourism || t.historic || t.building ? 1 : 0);
        if (!named.has(pattern) || named.get(pattern).score < score) named.set(pattern, { el, score });
      }
    }
    if (el.type === 'node') {
      if (t.natural === 'tree') {
        const p = toCell(el);
        if (inside(p)) trees.push(r1(p[0]), r1(p[1]));
      }
      continue;
    }
    if ((t.building || t['building:part']) && el.type === 'way' && el.geometry) {
      const ring = el.geometry.slice(0, -1).map(toCell);
      if (ring.length < 3 || !ring.every((p) => inside(p))) continue;
      const area = areaOf(ring) * cellM * cellM;
      if (area < 12) continue; // přístřešky, kiosky
      const levels = parseM(t['building:levels']);
      const roofLevels = parseM(t['roof:levels']) ?? 0;
      const height = parseM(t.height) ?? (levels != null ? levels * 3.2 + roofLevels * 2.6 : (cfg.defaultLevels ?? 4) * 3.2);
      const minH = parseM(t.min_height) ?? (parseM(t['building:min_level']) != null ? parseM(t['building:min_level']) * 3.2 : 0);
      const roof = roofOf(t, area, cfg);
      const roofH = roof ? (parseM(t['roof:height']) ?? Math.min(Math.sqrt(area) * 0.35, roof === 2 ? 12 : 7)) : 0;
      const item = { ring, height, minH, roof, roofH: Math.min(roofH, height - minH), estimated: t.height == null && levels == null };
      (t['building:part'] ? parts : outlines).push(item);
      continue;
    }
    if (t.tunnel && t.tunnel !== 'no') continue;
    const kind = t.railway ? 'rail' : t.waterway ? 'stream' : t.area === 'yes' ? null : LINE_KIND[t.highway];
    if (kind && el.geometry) {
      const pts = simplify(el.geometry.map(toCell), 0.08);
      if (pts.some((p) => inside(p, 2)) && pts.length > 1) lines[kind].push(pts.flatMap(([x, y]) => [r1(x), r1(y)]));
      continue;
    }
    let value = 0;
    if (t.natural === 'water') value = SURFACE.water;
    else if (t.natural === 'wood') value = SURFACE.forest;
    else if (t.leisure || t.landuse) value = CITY_SURFACE.park;
    else if (t.place === 'square' || t.highway === 'pedestrian') value = CITY_SURFACE.plaza;
    if (!value) continue;
    const geoms = el.type === 'relation'
      ? (el.members ?? []).filter((m) => m.geometry && (m.role === 'outer' || m.role === 'inner')).map((m) => m.geometry)
      : el.geometry ? [el.geometry] : [];
    const rings = assembleRings(geoms).map((ring) => ring.map(toCell));
    if (rings.length) areas.push({ value, rings });
  }

  // pořadí vyplňování (pozdější přepisuje): náměstí, parky, les, voda (SURFACE z models.mjs až tady – kruhový import)
  const PRIORITY = [CITY_SURFACE.plaza, CITY_SURFACE.park, SURFACE.forest, SURFACE.water];
  areas.sort((a, b2) => PRIORITY.indexOf(a.value) - PRIORITY.indexOf(b2.value));
  for (const a of areas) fillRings(surface, a.rings, a.value);
  // moře a řeka: buňky pod hladinou (Terrain Tiles obsahují batymetrii)
  let sea = 0;
  for (let y = 0; y < CELLS; y++) {
    for (let x = 0; x < CELLS; x++) {
      const z = (heights[y * N + x] + heights[y * N + x + 1] + heights[(y + 1) * N + x] + heights[(y + 1) * N + x + 1]) / 4;
      if (z <= 0.5) { surface[y * CELLS + x] = SURFACE.water; sea++; }
    }
  }
  // hladina vody rovně (batymetrie by z moře udělala údolí)
  for (let i = 0; i < heights.length; i++) heights[i] = Math.max(heights[i], 0);

  // Budova rozdělená na části (building:part) se kreslí jen po částech, obrys by je zakryl
  const partCentroids = parts.map((p) => centroid(p.ring));
  // Vnořené části od země (Transamerica: 120, 180, 240, 260 m) postavit na sebe: každá začne
  // na střeše nižší části, ve které leží – jinak by se při kreslení navzájem překrývaly.
  parts.forEach((p, i) => {
    const [x, y] = partCentroids[i];
    for (const q of parts) {
      if (q !== p && q.height < p.height && q.height > p.minH && pointIn(q.ring, x, y)) p.minH = q.height;
    }
  });
  // ručně dostavěné stavby (Transamerica Pyramid): komolý jehlan se špičkou místo částí z OSM
  const solids = (cfg.solids ?? []).map((so) => {
    const [x, y] = toCell(so);
    return {
      name: so.name, type: 'frustum', x: r1(x), y: r1(y), rot: so.rot ?? 0,
      base: Math.round((so.base / 2 / cellM) * 100) / 100, top: Math.round((so.top / 2 / cellM) * 100) / 100,
      z0: Math.round(heightAt(x, y)), roof: so.roof, spire: so.spire,
    };
  });
  const underSolid = (ring) => {
    const [x, y] = centroid(ring);
    return solids.some((so) => Math.abs(x - so.x) < so.base * 1.15 && Math.abs(y - so.y) < so.base * 1.15);
  };
  const buildings = [
    ...outlines.filter((o) => !partCentroids.some(([x, y]) => pointIn(o.ring, x, y))),
    ...parts,
  ].filter((bd) => !underSolid(bd.ring));
  let estimated = 0;
  const encoded = buildings.map((bd) => {
    if (bd.estimated) estimated++;
    const ring = simplify([...bd.ring, bd.ring[0]], 0.05).slice(0, -1);
    const use = ring.length >= 3 ? ring : bd.ring;
    return [Math.round(bd.height * 10) / 10, Math.round(bd.minH * 10) / 10, bd.roof, Math.round(bd.roofH * 10) / 10, ...use.flatMap(([x, y]) => [r1(x), r1(y)])];
  });

  // popisky: známá místa podle jména (pořadí z configu), na budově ve výšce její střechy
  const labels = [];
  for (const pattern of cfg.labels) {
    const el = named.get(pattern)?.el;
    if (!el) { console.log(`    popisek „${pattern}“ v OSM nenalezen`); continue; }
    const name = el.tags.name;
    const geom = el.type === 'node' ? [el] : el.type === 'way' ? el.geometry : (el.members ?? []).flatMap((m) => m.geometry ?? []);
    if (!geom?.length) continue;
    const [x, y] = centroid(geom.map(toCell));
    if (!inside([x, y])) continue;
    const under = buildings.filter((bd) => pointIn(bd.ring, x, y)).reduce((m, bd) => Math.max(m, bd.height), 0);
    labels.push({ name, x: r1(x), y: r1(y), top: Math.round(heightAt(x, y) + under) });
  }

  let minZ = Infinity, maxZ = -Infinity;
  for (const z of heights) { minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  const tallest = Math.max(buildings.reduce((m, bd) => Math.max(m, bd.height), 0), ...solids.map((so) => so.roof + so.spire));

  const enc = (arr) => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength).toString('base64');
  const dm = new Uint16Array(N * N);
  for (let i = 0; i < dm.length; i++) dm[i] = Math.round((heights[i] - minZ) * 10);

  const [main, ...others] = labels;
  const out = {
    slug,
    kind: 'city',
    cells: CELLS,
    cellM: Math.round(cellM * 100) / 100,
    minZ: Math.round(minZ * 10) / 10,
    // horní mez pro přizpůsobení velikosti: terén + nejvyšší budova
    maxZ: Math.round(maxZ + tallest),
    exaggeration: cfg.exaggeration ?? 1,
    slab: cfg.slab ?? 30,
    contours: { interval: 10, index: 50, on: false },
    palette: cfg.palette,
    azimuth: cfg.azimuth,
    ...(cfg.view && { view: (([x, y]) => ({ zoom: cfg.view.zoom, x: r1(x), y: r1(y) }))(toCell(cfg.view)) }),
    center,
    peak: main ? { name: main.name, x: main.x, y: main.y, top: main.top } : { name: cfg.peak.name, x: CELLS / 2, y: CELLS / 2 },
    peaks: others,
    heights: enc(dm),
    surface: enc(surface),
    lines,
    buildings: encoded,
    trees,
    landmarks: [],
    solids,
  };
  const dir = new URL('../../public/models/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const json = JSON.stringify(out);
  await writeFile(new URL(`${slug}.json`, dir), json + '\n');
  console.log(`  ${slug}: ${(sizeM / 1000).toFixed(2)} km, buňka ${cellM.toFixed(1)} m, terén ${Math.round(minZ)}–${Math.round(maxZ)} m, `
    + `${buildings.length} budov (${estimated} s odhadnutou výškou, ${parts.length} částí), nejvyšší ${Math.round(tallest)} m, `
    + `${lines.major.length + lines.minor.length} ulic, ${trees.length / 2} stromů, ${sea} buněk vody, ${labels.length} popisků, ${(json.length / 1024).toFixed(0)} kB`);
  return { slug, kind: 'city', sizeKm: Math.round(sizeM / 100) / 10, peak: { name: main?.name ?? cfg.peak.name, lat: center.lat, lon: center.lon } };
}
