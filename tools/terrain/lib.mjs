/**
 * Sdílené funkce pro předpočet terénu: Web Mercator, stahování Terrain Tiles,
 * stínování reliéfu, vrstevnice a vzorkování profilů.
 * Data: Terrain Tiles (Mapzen, AWS Open Data), kódování Terrarium.
 */
import { writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import sharp from 'sharp';
import { contours } from 'd3-contour';

export const TILE = 256;
export const tileUrl = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

// --- Web Mercator v pixelech pro daný zoom ---------------------------------
export const worldSize = (z) => TILE * 2 ** z;
export const lonToPx = (lon, z) => ((lon + 180) / 360) * worldSize(z);
export const latToPx = (lat, z) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * worldSize(z);
};
export const pxToLon = (px, z) => (px / worldSize(z)) * 360 - 180;
export const pxToLat = (py, z) => {
  const n = Math.PI - (2 * Math.PI * py) / worldSize(z);
  return (180 / Math.PI) * Math.atan(Math.sinh(n));
};

async function fetchTile(z, x, y) {
  const res = await fetch(tileUrl(z, x, y));
  if (!res.ok) throw new Error(`Dlaždice ${z}/${x}/${y}: HTTP ${res.status}`);
  const png = PNG.sync.read(Buffer.from(await res.arrayBuffer()));
  const out = new Float32Array(TILE * TILE);
  for (let i = 0; i < out.length; i++) {
    const r = png.data[i * 4], g = png.data[i * 4 + 1], b = png.data[i * 4 + 2];
    out[i] = r * 256 + g + b / 256 - 32768;
  }
  return out;
}

/** Stáhne dlaždice a vyřízne okno width × height tak, aby vrchol ležel na `anchor`. */
export async function loadWindow({ peak, anchor, zoom: z, width, height }) {
  const left = Math.round(lonToPx(peak.lon, z) - anchor.x * width);
  const top = Math.round(latToPx(peak.lat, z) - anchor.y * height);
  const tx0 = Math.floor(left / TILE), ty0 = Math.floor(top / TILE);
  const tx1 = Math.floor((left + width - 1) / TILE), ty1 = Math.floor((top + height - 1) / TILE);

  const grid = new Float32Array(width * height);
  const jobs = [];
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      jobs.push(fetchTile(z, tx, ty).then((tile) => {
        for (let py = 0; py < TILE; py++) {
          const gy = ty * TILE + py - top;
          if (gy < 0 || gy >= height) continue;
          for (let px = 0; px < TILE; px++) {
            const gx = tx * TILE + px - left;
            if (gx < 0 || gx >= width) continue;
            grid[gy * width + gx] = tile[py * TILE + px];
          }
        }
      }));
    }
  }
  await Promise.all(jobs);
  console.log(`Staženo ${jobs.length} dlaždic (z${z}).`);

  const bbox = {
    west: pxToLon(left, z),
    east: pxToLon(left + width, z),
    north: pxToLat(top, z),
    south: pxToLat(top + height, z),
  };
  return { grid, bbox };
}

export function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const xx = Math.min(w - 1, Math.max(0, x + k)); s += src[y * w + xx]; n++; }
      tmp[y * w + x] = s / n;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const yy = Math.min(h - 1, Math.max(0, y + k)); s += tmp[yy * w + x]; n++; }
      out[y * w + x] = s / n;
    }
  }
  return out;
}

/**
 * Vícesměrné stínování (Horn). Vrací osvětlení relativně k rovině:
 * 0 = rovina, kladné = osvětlený svah, záporné = stín.
 */
export function hillshade(dem, w, h, cellSize, { exaggeration = 1.6 } = {}) {
  const lights = [
    { az: 315, alt: 45, weight: 0.6 },
    { az: 270, alt: 45, weight: 0.2 },
    { az: 360, alt: 45, weight: 0.2 },
  ].map((l) => {
    const az = ((360 - l.az + 90) * Math.PI) / 180, zen = ((90 - l.alt) * Math.PI) / 180;
    return { ...l, az, zen, flat: Math.cos(zen) };
  });
  const out = new Float32Array(w * h);
  const at = (x, y) => dem[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = at(x - 1, y - 1), b = at(x, y - 1), c = at(x + 1, y - 1);
      const d = at(x - 1, y), f = at(x + 1, y);
      const g = at(x - 1, y + 1), hh = at(x, y + 1), i = at(x + 1, y + 1);
      const dzdx = ((c + 2 * f + i) - (a + 2 * d + g)) / (8 * cellSize);
      const dzdy = ((g + 2 * hh + i) - (a + 2 * b + c)) / (8 * cellSize);
      const slope = Math.atan(exaggeration * Math.hypot(dzdx, dzdy));
      const aspect = Math.atan2(dzdy, -dzdx);
      let v = 0;
      for (const l of lights) {
        const lit = Math.cos(l.zen) * Math.cos(slope) + Math.sin(l.zen) * Math.sin(slope) * Math.cos(l.az - aspect);
        v += l.weight * (lit - l.flat);
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

/** Obarví reliéf: rovina = papír, světlo zesvětluje, stín ztmavuje (měkké nasycení). */
export function colorize(shade, dem, w, h, { base, light, shadow, minZ, maxZ }) {
  const rgb = Buffer.alloc(w * h * 3);
  const soft = (s, k) => 1 - Math.exp(-k * s);
  for (let i = 0; i < w * h; i++) {
    const s = shade[i];
    // vzdušná perspektiva: výš = kontrastnější
    const t = Math.min(1, Math.max(0, (dem[i] - minZ) / (maxZ - minZ)));
    const contrast = 0.55 + 0.45 * t;
    const target = s >= 0 ? light : shadow;
    const amount = (s >= 0 ? soft(s, 3.2) : soft(-s, 1.9)) * contrast;
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.round(base[c] + (target[c] - base[c]) * amount);
  }
  return rgb;
}

export function percentile(arr, p) {
  const sorted = Float32Array.from(arr).sort();
  return sorted[Math.floor((sorted.length - 1) * p)];
}

/** Zjednodušení lomené čáry (Ramer–Douglas–Peucker), tolerance v buňkách gridu. */
export function simplify(points, tol) {
  if (points.length < 4) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a], [bx, by] = points[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * points[i][0] - dx * points[i][1] + bx * ay - by * ax) / len;
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

/** SVG cesty vrstevnic pro všechny fáze. Okraj gridu je vyplněn nízkou hodnotou, aby se nekreslily okraje. */
export function buildContours(dem, w, h, minZ, maxZ, CONTOURS) {
  const pw = w + 2, ph = h + 2;
  const padded = new Array(pw * ph).fill(-1e4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) padded[(y + 1) * pw + x + 1] = dem[y * w + x];
  const gen = contours().size([pw, ph]).smooth(true);
  const { interval, indexEvery, phases } = CONTOURS;
  const r = (v) => Math.round((v - 1) * 10) / 10;
  const result = [];
  for (let k = 0; k < phases; k++) {
    const offset = (k * interval) / phases;
    const thresholds = [];
    for (let v = Math.ceil((minZ - offset) / interval) * interval + offset; v <= maxZ; v += interval) thresholds.push(v);
    let normal = '', index = '';
    for (const c of gen.thresholds(thresholds)(padded)) {
      const isIndex = Math.round(c.value - offset) % (interval * indexEvery) === 0;
      let d = '';
      for (const polygon of c.coordinates) for (const ring of polygon) {
        // vynech kroužky ležící jen v okrajovém pásu
        if (ring.every(([x, y]) => x < 1.5 || y < 1.5 || x > pw - 1.5 || y > ph - 1.5)) continue;
        // uzavřený kroužek: rozdělit v nejvzdálenějším bodě, jinak RDP nemá úsečku
        let far = 0, farD = 0;
        ring.forEach(([x, y], i) => { const d = (x - ring[0][0]) ** 2 + (y - ring[0][1]) ** 2; if (d > farD) { farD = d; far = i; } });
        const pts = [...simplify(ring.slice(0, far + 1), CONTOURS.simplify), ...simplify(ring.slice(far), CONTOURS.simplify).slice(1, -1)];
        if (pts.length < 3) continue;
        d += 'M' + pts.map(([x, y]) => `${r(x)} ${r(y)}`).join('L') + 'Z';
      }
      if (isIndex) index += d; else normal += d;
    }
    result.push({ offset, normal, index });
  }
  return result;
}

/** Přichytí místo k nejvyššímu bodu gridu v okruhu `radius` buněk. */
export function snapPlace(place, dem, w, h, toGrid, radius) {
  const g = toGrid(place.lat, place.lon);
  if (place.kind !== 'peak') return g;
  let best = g, bestZ = -Infinity;
  for (let y = Math.round(g.y) - radius; y <= Math.round(g.y) + radius; y++) {
    for (let x = Math.round(g.x) - radius; x <= Math.round(g.x) + radius; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      if (dem[y * w + x] > bestZ) { bestZ = dem[y * w + x]; best = { x, y }; }
    }
  }
  return best;
}

export function sampleProfile(dem, w, h, a, b, n = 240) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = Math.min(w - 1, Math.max(0, a.x + (b.x - a.x) * t));
    const y = Math.min(h - 1, Math.max(0, a.y + (b.y - a.y) * t));
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
    const fx = x - x0, fy = y - y0;
    const z = dem[y0 * w + x0] * (1 - fx) * (1 - fy) + dem[y0 * w + x1] * fx * (1 - fy) + dem[y1 * w + x0] * (1 - fx) * fy + dem[y1 * w + x1] * fx * fy;
    out.push(Math.round(z));
  }
  return out;
}


// --- Cache dlaždic (profily sdílejí dlaždice) -------------------------------
const tileCache = new Map();
export function getTile(z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (!tileCache.has(key)) tileCache.set(key, fetchTile(z, x, y));
  return tileCache.get(key);
}

/** Výška v bodě (bilineárně) přímo z dlaždic daného zoomu. */
export async function elevationAt(lat, lon, z) {
  const px = lonToPx(lon, z) - 0.5, py = latToPx(lat, z) - 0.5;
  const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
  const at = async (x, y) => {
    const tile = await getTile(z, Math.floor(x / TILE), Math.floor(y / TILE));
    return tile[(y % TILE) * TILE + (x % TILE)];
  };
  const [a, b, c, d] = await Promise.all([at(x0, y0), at(x0 + 1, y0), at(x0, y0 + 1), at(x0 + 1, y0 + 1)]);
  return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
}

/** Vzdálenost dvou bodů v km (haversine). */
export function distanceKm(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const THEMES = {
  light: { base: [246, 246, 243], light: [255, 255, 255], shadow: [150, 156, 162] },
  dark: { base: [15, 17, 19], light: [74, 80, 86], shadow: [3, 4, 5] },
};

/** Spočítá stínovaný reliéf okna a zapíše světlou i tmavou variantu jako WebP. */
export async function writeRelief(grid, bbox, { width: w, height: h, zoom, exaggeration = 1.6 }, outBase) {
  const smooth = boxBlur(boxBlur(grid, w, h, 1), w, h, 1);
  const midLat = (bbox.north + bbox.south) / 2;
  const cellSize = (40075016.686 * Math.cos((midLat * Math.PI) / 180)) / worldSize(zoom);
  const shade = hillshade(smooth, w, h, cellSize, { exaggeration });
  const minZ = percentile(smooth, 0.02), maxZ = percentile(smooth, 0.995);
  for (const [theme, colors] of Object.entries(THEMES)) {
    const rgb = colorize(shade, smooth, w, h, { ...colors, minZ, maxZ });
    const file = `${outBase}-${theme}.webp`;
    await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 82 }).toFile(file);
    console.log(`  zapsáno ${file.split('/').slice(-3).join('/')}`);
  }
  return smooth;
}

/** Převod WGS84 → relativní poloha v okně (0–1). */
export function toFraction(bbox, lat, lon) {
  const mercY = (v) => Math.log(Math.tan(Math.PI / 4 + (v * Math.PI) / 360));
  return {
    x: (lon - bbox.west) / (bbox.east - bbox.west),
    y: (mercY(bbox.north) - mercY(lat)) / (mercY(bbox.north) - mercY(bbox.south)),
  };
}

export const round = (v, d = 4) => +v.toFixed(d);
export const writeJson = (file, data, pretty = true) => writeFile(file, JSON.stringify(data, null, pretty ? 2 : 0) + '\n');
