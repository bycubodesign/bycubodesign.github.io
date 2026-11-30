/**
 * Výškové profily pro komponenty (běží při buildu). Data: src/data/profiles.json,
 * generuje `npm run terrain -- profiles`.
 */
import profiles from '@/data/profiles.json';

export type Profile = (typeof profiles)[number];
export type ProfileMark = Profile['marks'][number] & { top: number; flip: boolean };

export function getProfile(id: string): Profile {
  const p = profiles.find((x) => x.id === id);
  if (!p) throw new Error(`Neznámý profil „${id}“ (src/data/profiles.json)`);
  return p;
}

/**
 * SVG cesty profilu ve viewBoxu W × H. `top` = rezerva nahoře pro popisy (v jednotkách H),
 * `floor` = kolik procent výšky zabere samotný reliéf.
 */
export function profilePaths(p: Profile, { W = 1000, H = 100, top = 18 } = {}) {
  const n = p.elevations.length;
  const span = Math.max(1, p.max - p.min);
  const y = (z: number) => top + (1 - (z - p.min) / span) * (H - top);
  const line = p.elevations.map((z, i) => `${i ? 'L' : 'M'}${((i / (n - 1)) * W).toFixed(1)} ${y(z).toFixed(1)}`).join('');
  const area = `${line}L${W} ${H}L0 ${H}Z`;
  const marks: ProfileMark[] = p.marks.map((m) => {
    const i = Math.round(m.t * (n - 1));
    // Popisek vede doprava; doleva ho otočíme u pravého okraje a tam, kde terén
    // vpravo od místa brzy stoupá (text by jinak vjel do hřebene).
    const ahead = p.elevations.slice(i, i + Math.round(n * 0.22));
    const risesRight = (Math.max(...ahead) - p.elevations[i]) / span > 0.08;
    return {
      ...m,
      top: (y(p.elevations[i]) / H) * 100,
      flip: m.t > 0.8 || (risesRight && m.t > 0.12),
    };
  });
  return { W, H, line, area, marks };
}

export interface ProfileTree { x: number; y: number; size: 's' | 'm' | 'l' }
export interface ProfileLayer { line: string; area: string; tone: 'far' | 'mid' | 'near'; mist: number }

/**
 * Hloubka předělu (data `layers` v profiles.json): obzory za řezem jako cesty ve stejném
 * viewBoxu jako profilePaths a polohy stromů v procentech (stromy se kreslí v pixelech,
 * aby se při roztažení předělu nedeformovaly). Stromy jen pod horní hranicí lesa,
 * hustota a paseky z deterministického šumu – build dává vždy stejný výsledek.
 */
export function profileLayers(p: Profile, { W = 1000, H = 100, top = 18 } = {}) {
  const data = (p as Profile & { layers?: { treeline: number | null; bands: { za: number[]; real: number[] }[] } }).layers;
  if (!data) return null;
  const n = p.elevations.length;
  const span = Math.max(1, p.max - p.min);
  const y = (z: number) => top + (1 - (z - p.min) / span) * (H - top);
  const x = (i: number) => (i / (n - 1)) * W;
  const f = (v: number) => v.toFixed(1);
  const smooth = (a: number[], r: number) => a.map((_, i) => {
    let s = 0, c = 0;
    for (let k = -r; k <= r; k++) if (a[i + k] != null) { s += a[i + k]; c++; }
    return s / c;
  });
  // vzadu nic nesmí vylézt do pásu s popisky
  const line = (zs: number[]) => zs.map((z, i) => `${i ? 'L' : 'M'}${f(x(i))} ${f(Math.max(top - 6, y(z)))}`).join('');
  const tones = ['far', 'mid', 'near'] as const;
  const mists = [58, 68, 80];
  const smoothed = data.bands.map((b, k) => smooth(b.za, k === 0 ? 3 : 1));
  const layers: ProfileLayer[] = smoothed.map((zs, k) => ({
    line: line(zs),
    area: `${line(zs)}L${W} ${H}L0 ${H}Z`,
    tone: tones[k],
    mist: mists[k],
  }));

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const noise = (t: number) => Math.sin(t * 37.1) * 0.5 + Math.sin(t * 91.7 + 1.3) * 0.3 + Math.sin(t * 211.3 + 0.7) * 0.2;
  const trees = (zs: number[], real: number[], every: number, minNoise: number, sizes: ProfileTree['size'][]) => {
    const out: ProfileTree[] = [];
    if (data.treeline == null) return out;
    for (let t = 0.035; t < 0.965; t += every * (0.7 + rnd() * 0.6)) {
      const i = Math.round(t * (n - 1));
      if (real[i] > data.treeline - rnd() * 60) continue;
      if (noise(t) < minNoise) continue; // paseky
      out.push({ x: +(t * 100).toFixed(2), y: +(y(zs[i]) + 0.4).toFixed(2), size: sizes[Math.floor(rnd() * sizes.length)] });
    }
    return out;
  };
  const near = data.bands.length - 1;
  return {
    layers,
    treesBack: trees(smoothed[near], data.bands[near].real, 0.011, 0.05, ['s']),
    treesFront: trees(p.elevations, p.elevations, 0.0085, -0.1, ['s', 'm', 'm', 'l']),
  };
}
