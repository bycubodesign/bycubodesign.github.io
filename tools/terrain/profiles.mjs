/** Výškové profily pro přechody sekcí a patičku → src/data/profiles.json */
import { mkdir } from 'node:fs/promises';
import { PROFILES } from './config.mjs';
import { distanceKm, elevationAt, round, writeJson } from './lib.mjs';

const OUT = new URL('../../src/data/', import.meta.url);
const SAMPLES = 320;

/*
 * Hloubka předělu: obzory terénu za řezem ve třech pásech vzdálenosti (km, od nejvzdálenějšího).
 * Pozorovatel stojí VIEW_KM před řezem ve výšce dna údolí; vzdálenější terén se proto
 * zdánlivě snižuje k této výšce (za = h0 + (z − h0) · V / (V + d)).
 */
const BANDS = [[6, 24], [2, 6], [0.25, 2]];
const BAND_STEP = 0.25;
const VIEW_KM = 12;
const LAYER_ZOOM = 11;

async function buildLayers(cfg, from, to, points, elevations) {
  const kx = Math.cos(((from.lat + to.lat) / 2) * (Math.PI / 180));
  const bearing = (Math.atan2((to.lon - from.lon) * kx, to.lat - from.lat) * (180 / Math.PI) + 360) % 360;
  const h0 = Math.min(...elevations);
  const maxD = BANDS[0][1];
  const sideRows = async (offset) => Promise.all(points.map(async (pt) => {
    const zs = [];
    for (let d = BAND_STEP; d <= maxD + 1e-9; d += BAND_STEP) {
      const q = destination(pt, bearing + offset, d);
      zs.push(await elevationAt(q.lat, q.lon, LAYER_ZOOM));
    }
    return cfg.seaLevel ? zs.map((z) => Math.max(0, z)) : zs;
  }));
  const bandsFor = (rows) => BANDS.map(([d0, d1]) => {
    const za = [], real = [];
    for (const zs of rows) {
      let best = -Infinity, bestReal = 0;
      zs.forEach((z, k) => {
        const d = (k + 1) * BAND_STEP;
        if (d < d0 - 1e-9 || d > d1 + 1e-9) return;
        const a = h0 + (z - h0) * (VIEW_KM / (VIEW_KM + d));
        if (a > best) { best = a; bestReal = z; }
      });
      za.push(Math.round(best));
      real.push(Math.round(bestReal));
    }
    return { from: d0, to: d1, za, real };
  });
  // strana: zadaná, jinak ta s vyšším terénem (zajímavější pozadí)
  const sides = cfg.layers.side ? [cfg.layers.side] : ['left', 'right'];
  let pick = null;
  for (const side of sides) {
    const bands = bandsFor(await sideRows(side === 'left' ? -90 : 90));
    const score = bands.reduce((s, b) => s + b.za.reduce((a, z) => a + z, 0), 0);
    if (!pick || score > pick.score) pick = { side, bands, score };
  }
  return { side: pick.side, treeline: cfg.layers.treeline ?? null, bands: pick.bands };
}

/** Bod ve vzdálenosti `km` a azimutu `bearing` (°) od `p` (sférická Země). */
function destination(p, bearing, km) {
  const R = 6371, r = Math.PI / 180, d = km / R, b = bearing * r;
  const lat1 = p.lat * r, lon1 = p.lon * r;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lon2 = lon1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: lat2 / r, lon: lon2 / r };
}

/** Poloha místa podél řezu (0–1): průmět do úsečky v lokální rovině. */
function along(from, to, p) {
  const kx = Math.cos(((from.lat + to.lat) / 2) * (Math.PI / 180));
  const ax = (to.lon - from.lon) * kx, ay = to.lat - from.lat;
  const px = (p.lon - from.lon) * kx, py = p.lat - from.lat;
  return Math.min(1, Math.max(0, (px * ax + py * ay) / (ax * ax + ay * ay)));
}

export async function buildProfiles() {
  console.log('Profily:');
  const out = [];
  for (const cfg of PROFILES) {
    const from = cfg.from ?? destination(cfg.center, cfg.bearing + 180, cfg.lengthKm / 2);
    const to = cfg.to ?? destination(cfg.center, cfg.bearing, cfg.lengthKm / 2);
    const points = Array.from({ length: SAMPLES }, (_, i) => {
      const t = i / (SAMPLES - 1);
      return { lat: from.lat + (to.lat - from.lat) * t, lon: from.lon + (to.lon - from.lon) * t };
    });
    const elevations = (await Promise.all(points.map((p) => elevationAt(p.lat, p.lon, cfg.zoom))))
      .map((z) => Math.round(cfg.seaLevel ? Math.max(0, z) : z));

    const marks = cfg.marks.map((m) => {
      let i = Math.round(along(from, to, m) * (SAMPLES - 1));
      if (m.kind === 'peak') {
        // přichytit k nejvyššímu vzorku v okolí (±2 % délky)
        const r = Math.round(SAMPLES * 0.04);
        for (let k = Math.max(0, i - r); k <= Math.min(SAMPLES - 1, i + r); k++) if (elevations[k] > elevations[i]) i = k;
      }
      return { name: m.name, elevation: m.elevation, kind: m.kind, t: round(i / (SAMPLES - 1)), data: elevations[i] };
    });

    out.push({
      id: cfg.id,
      name: cfg.name,
      region: cfg.region,
      lengthKm: round(distanceKm(from, to), 1),
      from: { lat: round(from.lat), lon: round(from.lon) },
      to: { lat: round(to.lat), lon: round(to.lon) },
      min: Math.min(...elevations),
      max: Math.max(...elevations),
      marks,
      elevations,
      ...(cfg.layers ? { layers: await buildLayers(cfg, from, to, points, elevations) } : {}),
    });
    const l = out.at(-1).layers;
    console.log(`  ${cfg.id}: ${out.at(-1).lengthKm} km, ${out.at(-1).min}–${out.at(-1).max} m${l ? `, vrstvy: ${l.side}, les do ${l.treeline ?? '–'} m` : ''}`);
  }
  await mkdir(OUT, { recursive: true });
  await writeJson(new URL('profiles.json', OUT), out, false);
}
