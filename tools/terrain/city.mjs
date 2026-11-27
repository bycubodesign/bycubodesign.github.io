/**
 * Mapka města z OpenStreetMap (Overpass API) → public/maps/<name>-light.svg, -dark.svg
 * a src/data/city.json (rozměry a střed). Styl „figure-ground“: zástavba jako plochy,
 * hlavní ulice tuší, voda a zeleň jemně.
 * Data © přispěvatelé OpenStreetMap, ODbL.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { CITY } from './config.mjs';
import { simplify, writeJson } from './lib.mjs';

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

/** Barvy mapky (stejné tóny jako tokeny webu). */
const PALETTE = {
  light: { bg: '#f6f6f3', green: '#e4e8dc', water: '#c3d6e4', building: '#c4c4be', minor: '#9d9d97', major: '#141414' },
  dark: { bg: '#171a1d', green: '#1d2420', water: '#1f3344', building: '#353b41', minor: '#5a6168', major: '#ecebe6' },
};

const ROAD_CLASS = {
  motorway: 'major', trunk: 'major', primary: 'major', secondary: 'major',
  tertiary: 'minor', residential: 'minor', unclassified: 'minor', living_street: 'minor', pedestrian: 'minor',
};

/** Dotaz na Overpass; při chybě (429/502/504) zkusí další server. */
async function overpass(query) {
  for (const [i, endpoint] of OVERPASS.entries()) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'User-Agent': 'cubodesign-site-build/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ data: query }),
    });
    if (res.ok) return res.json();
    console.log(`  ${new URL(endpoint).host}: HTTP ${res.status}${i < OVERPASS.length - 1 ? ', zkouším další server…' : ''}`);
  }
  throw new Error('Overpass: žádný server neodpověděl');
}

export async function buildCity() {
  console.log('Město:', CITY.label);
  const { center, widthKm, heightKm, viewBox } = CITY;
  const dLat = heightKm / 2 / 111.32;
  const dLon = widthKm / 2 / (111.32 * Math.cos((center.lat * Math.PI) / 180));
  const bbox = { south: center.lat - dLat, north: center.lat + dLat, west: center.lon - dLon, east: center.lon + dLon };
  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
  const query = `[out:json][timeout:90];
(
  way["building"](${b});
  way["highway"~"^(${Object.keys(ROAD_CLASS).join('|')})$"](${b});
  way["railway"="rail"](${b});
  way["waterway"~"^(river|canal|stream)$"](${b});
  way["natural"="water"](${b});
  relation["natural"="water"](${b});
  way["leisure"="park"](${b});
  way["landuse"~"^(grass|cemetery)$"](${b});
);
out geom;`;

  const { elements } = await overpass(query);

  const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const project = ({ lat, lon }) => [
    ((lon - bbox.west) / (bbox.east - bbox.west)) * viewBox.width,
    ((mercY(bbox.north) - mercY(lat)) / (mercY(bbox.north) - mercY(bbox.south))) * viewBox.height,
  ];
  // mapka se zobrazuje malá (~ 250 px), celé jednotky viewBoxu stačí
  const r = (v) => Math.round(v);
  const toPath = (geometry, closed) => {
    const raw = geometry.map(project);
    let pts;
    if (closed) {
      // uzavřený obrys: rozdělit v nejvzdálenějším bodě, jinak RDP nemá úsečku
      let far = 0, farD = 0;
      raw.forEach(([x, y], i) => { const d = (x - raw[0][0]) ** 2 + (y - raw[0][1]) ** 2; if (d > farD) { farD = d; far = i; } });
      pts = [...simplify(raw.slice(0, far + 1), 0.6), ...simplify(raw.slice(far), 0.6).slice(1, -1)];
      if (pts.length < 3) return '';
    } else {
      pts = simplify(raw, 0.8);
      if (pts.length < 2) return '';
    }
    return 'M' + pts.map(([x, y]) => `${r(x)} ${r(y)}`).join('L') + (closed ? 'Z' : '');
  };

  const layers = { water: '', river: '', green: '', building: '', rail: '', minor: '', major: '' };
  for (const el of elements) {
    const t = el.tags ?? {};
    const geoms = el.type === 'relation'
      ? (el.members ?? []).filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry)
      : el.geometry ? [el.geometry] : [];
    for (const g of geoms) {
      if (t.building) layers.building += toPath(g, true);
      else if (t.highway) layers[ROAD_CLASS[t.highway]] += toPath(g, false);
      else if (t.railway) layers.rail += toPath(g, false);
      else if (t.waterway) layers.river += toPath(g, false);
      else if (t.natural === 'water') layers.water += toPath(g, true);
      else if (t.leisure === 'park' || t.landuse) layers.green += toPath(g, true);
    }
  }

  const outDir = new URL('../../public/maps/', import.meta.url);
  await mkdir(outDir, { recursive: true });
  for (const [theme, c] of Object.entries(PALETTE)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBox.width} ${viewBox.height}">`
      + `<rect width="100%" height="100%" fill="${c.bg}"/>`
      + `<path d="${layers.green}" fill="${c.green}"/>`
      + `<path d="${layers.water}" fill="${c.water}"/>`
      + `<path d="${layers.river}" fill="none" stroke="${c.water}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="${layers.building}" fill="${c.building}"/>`
      + `<path d="${layers.minor}" fill="none" stroke="${c.minor}" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="${layers.rail}" fill="none" stroke="${c.major}" stroke-width="0.9" stroke-dasharray="4 3"/>`
      + `<path d="${layers.major}" fill="none" stroke="${c.major}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
      + `</svg>\n`;
    await writeFile(new URL(`${CITY.name}-${theme}.svg`, outDir), svg);
  }

  await mkdir(new URL('../../src/data/', import.meta.url), { recursive: true });
  await writeJson(new URL('../../src/data/city.json', import.meta.url), {
    name: CITY.name,
    label: CITY.label,
    center: CITY.center,
    viewBox,
    widthKm,
    heightKm: CITY.heightKm,
    attribution: '© OpenStreetMap',
  });
  const size = Object.values(layers).reduce((a, l) => a + l.length, 0);
  console.log(`  ${elements.length} prvků, ${(size / 1024).toFixed(0)} kB na motiv → public/maps/`);
}
