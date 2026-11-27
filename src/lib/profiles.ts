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
  const marks: ProfileMark[] = p.marks.map((m) => ({
    ...m,
    top: (y(p.elevations[Math.round(m.t * (n - 1))]) / H) * 100,
    flip: m.t > 0.8,
  }));
  return { W, H, line, area, marks };
}
