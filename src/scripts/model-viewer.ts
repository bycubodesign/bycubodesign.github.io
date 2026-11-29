/**
 * 3D model místa jako izometrické „diorama“: blok terénu s bočními stěnami, ploché tóny
 * povrchu, tenká tuš, stromy, chaty, cesty a popisy vrcholů. Kreslí se do canvasu 2D
 * malířovým algoritmem (odzadu dopředu), jen při změně pohledu – nic se neanimuje.
 *
 * Data předpočítá `npm run terrain -- models` do public/models/<slug>.json.
 * Vzhled vychází z ilustrací Pocket City (papír, plochá barva, jemná tuš).
 */

export interface ModelData {
  slug: string;
  cells: number;
  cellM: number;
  minZ: number;
  maxZ: number;
  exaggeration: number;
  azimuth: number;
  /** Výchozí pohled: přiblížení a střed otáčení (v buňkách), jinak celý blok. */
  view?: { zoom: number; x: number; y: number };
  /** Hory: vrchol s výškou. Města: známé místo, `top` = výška střechy/terénu v metrech. */
  peak: { name: string; elevation?: number; x: number; y: number; top?: number };
  peaks: { name: string; ele?: number; x: number; y: number; top?: number }[];
  heights: string;
  surface: string;
  lines: { road?: number[][]; path: number[][]; stream: number[][]; major?: number[][]; minor?: number[][]; rail?: number[][] };
  /** Hory: obrys chaty. Města: [výška, spodek, střecha (0 plochá, 1 šikmá, 2 kopule), výška střechy, ...obrys]. */
  buildings: number[][];
  /** Město (budovy, ulice, parky) nebo hory. */
  kind?: 'city' | 'mountain';
  /** Tloušťka podstavce pod nejnižším bodem (m). */
  slab?: number;
  contours?: { interval: number; index: number; on: boolean };
  /** Barvy fasád a střech (města). */
  palette?: { walls: string[]; roofs: string[] };
  /** Stromy z OSM (města): dvojice x, y v buňkách. */
  trees?: number[];
  /** Ručně dostavěné útvary (věže Tre Cime): střed a poloosy v buňkách, výšky v metrech. */
  landmarks?: { name: string; x: number; y: number; rx: number; ry: number; rot: number; base: number; top: number }[];
  /**
   * Ručně dostavěné stavby (Transamerica Pyramid): komolý jehlan se špičkou. Střed v buňkách,
   * poloviční šířka u země a u střechy v buňkách, výšky v metrech (pata, střecha, špička).
   */
  solids?: { name: string; type: 'frustum'; x: number; y: number; base: number; top: number; rot: number; z0: number; roof: number; spire: number }[];
}

export interface ViewerOptions {
  /** Zobrazený název hlavního vrcholu (např. přeložený). */
  peakLabel?: string;
  onView?: (view: { northDeg: number; metersPer100px: number }) => void;
  /** Místo nahoře zabrané ovládáním (CSS px); model se vejde pod něj. */
  insetTop?: () => number;
}

const SURFACE = { meadow: 1, scree: 2, rock: 3, forest: 4, glacier: 5, water: 6, scrub: 7, urban: 8, park: 9, plaza: 10 } as const;

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Povrch: [světlá, stinná] barva; mezi nimi několik plochých tónů. */
export const PALETTE: Record<number, [RGB, RGB]> = {
  [SURFACE.meadow]: [hex('#cfdc98'), hex('#7d9658')],
  [SURFACE.scrub]: [hex('#a9c27c'), hex('#5f7a45')],
  [SURFACE.forest]: [hex('#9dba78'), hex('#56744a')],
  [SURFACE.scree]: [hex('#f1eadb'), hex('#bcae98')],
  [SURFACE.rock]: [hex('#e4d9c6'), hex('#9b8c7d')],
  [SURFACE.glacier]: [hex('#fbfcf9'), hex('#b4c9d4')],
  [SURFACE.water]: [hex('#8fcbd9'), hex('#6aaabd')],
  // město: dlažba a ulice světlé, parky zelené
  [SURFACE.urban]: [hex('#ebe5d8'), hex('#bdb3a2')],
  [SURFACE.park]: [hex('#c9da93'), hex('#7f9b5c')],
  [SURFACE.plaza]: [hex('#f4efe4'), hex('#cbc2b2')],
};
const INK = '#2b241c';
const TONES = 5;
const WALL: [RGB, RGB] = [hex('#e2c79c'), hex('#b8956a')];
const ROOF = '#b9573f';
const HOUSE: [string, string] = ['#f6efe0', '#d8c9ac'];
const TREE: [string, string] = ['#7fa35c', '#4c6b3e'];
const SCRUB: [string, string] = ['#93b36a', '#5d7d45'];
const ROAD = '#f7f1e3';
const STREET = '#f8f5ee';
const STREAM = '#6aaabd';

const decode = <T extends Uint8Array | Uint16Array>(b64: string, Type: { new (buf: ArrayBuffer): T }): T => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Type(bytes.buffer);
};

/** Deterministický „náhodný“ šum pro rozmístění stromů (stejný při každém vykreslení). */
const hash = (i: number, k: number) => {
  let h = (i * 374761393 + k * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

interface Piece { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; kind: number }
interface Building {
  ring: number[]; z: number; h: number; minH: number; roof: number; roofH: number; wall: RGB; roofColor: RGB; root?: Building;
  /** předpočítané: těžiště, vnější normály stěn, normály střešních ploch, tóny barev (9 stupňů) */
  cx: number; cy: number; nx: Float32Array; ny: Float32Array; rn: Float32Array; wallTones: string[]; roofTones: string[];
}
/** Věž: stupně (půdorys v buňkách, výšky v metrech) od paty k vrcholu. */
interface Tower { ring: [number, number][][]; z: number[] }
interface Tree { x: number; y: number; z: number; size: number; kind: 'conifer' | 'bush' | 'round' }
type Solid = NonNullable<ModelData['solids']>[number];

export class ModelViewer {
  private ctx: CanvasRenderingContext2D;
  private low: HTMLCanvasElement | null = null;
  private data!: ModelData;
  private N = 0; // vrcholů na stranu
  private C = 0; // buněk na stranu
  private z!: Float32Array; // výšky vrcholů v metrech nad středem modelu (s převýšením)
  private surface!: Uint8Array;
  private zBase = 0;
  private zMid = 0;
  private cellsByPiece = new Map<number, Piece[]>();
  private contours = new Map<number, Piece[]>();
  private trees = new Map<number, Tree[]>();
  private houses: Building[] = [];
  private fast = false;
  private scratchA = new Float32Array(4096);
  private scratchB = new Float32Array(4096);
  private idle = 0;
  private towers: Tower[] = [];
  private light: [number, number, number] = [0, 0, 1];
  /** Bod, kolem kterého se model otáčí (buňky); u přiblíženého výchozího pohledu cíl, jinak střed bloku. */
  private pivot: [number, number] = [0, 0];
  private pivotZ = 0;
  private sx!: Float32Array;
  private sy!: Float32Array;
  private order!: Uint32Array;
  private depthKey!: Float32Array;

  // kamera
  azimuth = 45;
  pitch = 32;
  zoom = 1;
  panX = 0;
  panY = 0;
  showContours = true;

  private frame = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private scale = 1;
  private inset = 0;

  constructor(private canvas: HTMLCanvasElement, private options: ViewerOptions = {}) {
    this.ctx = canvas.getContext('2d')!;
  }

  load(data: ModelData) {
    this.data = data;
    this.C = data.cells;
    this.N = data.cells + 1;
    const dm = decode(data.heights, Uint16Array);
    const ex = data.exaggeration;
    this.zMid = (data.maxZ + data.minZ) / 2;
    this.z = new Float32Array(dm.length);
    for (let i = 0; i < dm.length; i++) this.z[i] = (data.minZ + dm[i] / 10 - this.zMid) * ex;
    const slab = data.slab ?? Math.max(80, (data.maxZ - data.minZ) * 0.12);
    this.zBase = (data.minZ - this.zMid - slab) * ex;
    this.showContours = data.contours?.on ?? true;
    this.surface = decode(data.surface, Uint8Array);
    this.sx = new Float32Array(this.N * this.N);
    this.sy = new Float32Array(this.N * this.N);
    this.order = new Uint32Array(this.C * this.C).map((_, i) => i);
    this.depthKey = new Float32Array(this.C * this.C);
    this.prepareLines();
    this.prepareContours();
    this.prepareTrees();
    this.prepareBuildings();
    this.prepareTowers();
    this.reset();
  }

  reset() {
    this.azimuth = this.data?.azimuth ?? 45;
    this.pitch = 32;
    this.zoom = this.data?.view?.zoom ?? 1;
    this.pivot = this.data?.view ? [this.data.view.x, this.data.view.y] : [this.C / 2, this.C / 2];
    // přiblížený pohled míří na terén v cíli (+ polovina výšky věží), celý blok na jeho střed
    this.pivotZ = this.data?.view ? this.heightAt(...this.pivot) + 150 * this.data.exaggeration : 0;
    this.panX = this.panY = 0;
    this.render();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    this.render();
  }

  /** Vykreslení na příští snímek (víc změn během jednoho snímku = jedno vykreslení). */
  render() {
    if (this.frame || !this.data) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  /**
   * Překreslení během otáčení a přibližování: bez tuše na budovách, stromů a vrstevnic
   * (města mají tisíce budov). Plná kresba se doplní, jakmile se pohyb na chvíli zastaví.
   */
  private renderFast() {
    this.fast = this.houses.length > 300;
    this.render();
    clearTimeout(this.idle);
    if (this.fast) this.idle = window.setTimeout(() => { this.fast = false; this.render(); }, 200);
  }

  // --- souřadnice --------------------------------------------------------

  /** Výška terénu (bilineárně) v bodě v jednotkách buněk. */
  heightAt(x: number, y: number) {
    const C = this.C, N = this.N;
    x = Math.min(C - 1e-3, Math.max(0, x));
    y = Math.min(C - 1e-3, Math.max(0, y));
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const i = y0 * N + x0;
    return this.z[i] * (1 - fx) * (1 - fy) + this.z[i + 1] * fx * (1 - fy) + this.z[i + N] * (1 - fx) * fy + this.z[i + N + 1] * fx * fy;
  }

  private cam() {
    const a = (this.azimuth * Math.PI) / 180, p = (this.pitch * Math.PI) / 180;
    const cellM = this.data.cellM;
    const [px0, py0] = this.pivot;
    const pz = this.pivotZ;
    // x na východ, y na sever (m); t = směr k divákovi, r = doprava na obrazovce
    const tx = Math.sin(a), ty = Math.cos(a), rx = -Math.cos(a), ry = Math.sin(a);
    const sp = Math.sin(p), cp = Math.cos(p);
    const s = this.scale * this.zoom;
    const ox = this.width / 2 + this.panX, oy = (this.height + this.inset) / 2 + this.panY;
    return {
      tx, ty, rx, ry, sp, cp, s, ox, oy,
      /** buňkové souřadnice (x, y dolů) + výška → obrazovka */
      project: (cx: number, cy: number, z: number): [number, number] => {
        const X = (cx - px0) * cellM, Y = (py0 - cy) * cellM;
        return [ox + s * (X * rx + Y * ry), oy + s * ((X * tx + Y * ty) * sp - (z - pz) * cp)];
      },
      depth: (cx: number, cy: number) => (cx - px0) * cellM * tx + (py0 - cy) * cellM * ty,
    };
  }

  // --- příprava dat ------------------------------------------------------

  private cellOf(x: number, y: number) {
    const C = this.C;
    if (x < 0 || y < 0 || x >= C || y >= C) return -1;
    return Math.floor(y) * C + Math.floor(x);
  }

  private push<T>(map: Map<number, T[]>, key: number, value: T) {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  }

  /** Cesty a potoky rozdělit na krátké kousky, každý patří jedné buňce (kvůli zakrývání). */
  private prepareLines() {
    this.cellsByPiece.clear();
    const kinds = { road: 0, path: 1, stream: 2, major: 3, minor: 4, rail: 5 } as const;
    for (const [name, kind] of Object.entries(kinds) as [keyof typeof kinds, number][]) {
      for (const line of this.data.lines[name] ?? []) {
        for (let i = 0; i + 3 < line.length; i += 2) {
          const ax = line[i], ay = line[i + 1], bx = line[i + 2], by = line[i + 3];
          const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.5));
          for (let k = 0; k < steps; k++) {
            const x0 = ax + ((bx - ax) * k) / steps, y0 = ay + ((by - ay) * k) / steps;
            const x1 = ax + ((bx - ax) * (k + 1)) / steps, y1 = ay + ((by - ay) * (k + 1)) / steps;
            const cell = this.cellOf((x0 + x1) / 2, (y0 + y1) / 2);
            if (cell < 0) continue;
            this.push(this.cellsByPiece, cell, { x0, y0, z0: this.heightAt(x0, y0), x1, y1, z1: this.heightAt(x1, y1), kind });
          }
        }
      }
    }
  }

  /** Vrstevnice po 100 m (marching squares po buňkách); kind 1 = zesílená po 500 m. */
  private prepareContours() {
    this.contours.clear();
    const { C, N } = this;
    const ex = this.data.exaggeration;
    const toM = (z: number) => z / ex + this.zMid;
    const step = this.data.contours?.interval ?? 100, index = this.data.contours?.index ?? 500;
    for (let y = 0; y < C; y++) {
      for (let x = 0; x < C; x++) {
        const v = [this.z[y * N + x], this.z[y * N + x + 1], this.z[(y + 1) * N + x + 1], this.z[(y + 1) * N + x]];
        const lo = Math.ceil(toM(Math.min(...v)) / step) * step, hi = toM(Math.max(...v));
        const corners: [number, number][] = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
        for (let level = lo; level <= hi; level += step) {
          const zl = (level - this.zMid) * ex;
          const pts: [number, number][] = [];
          for (let e = 0; e < 4; e++) {
            const a = v[e], b = v[(e + 1) % 4];
            if ((a < zl) === (b < zl) || a === b) continue;
            const t = (zl - a) / (b - a);
            const [ax, ay] = corners[e], [bx, by] = corners[(e + 1) % 4];
            pts.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
          }
          for (let k = 0; k + 1 < pts.length; k += 2) {
            this.push(this.contours, y * C + x, { x0: pts[k][0], y0: pts[k][1], z0: zl, x1: pts[k + 1][0], y1: pts[k + 1][1], z1: zl, kind: level % index === 0 ? 1 : 0 });
          }
        }
      }
    }
  }

  /** Stromy v lese (jehličnany) a keře v kosodřevině, rozmístěné pseudonáhodně. */
  private prepareTrees() {
    this.trees.clear();
    const { C } = this;
    const cellM = this.data.cellM;
    for (let i = 0; i < C * C; i++) {
      const s = this.surface[i];
      if (s === SURFACE.park) {
        // park: listnaté stromy řidčeji (asi každá třetí buňka)
        if (hash(i, 31) > 0.33) continue;
        const x = (i % C) + 0.2 + hash(i, 32) * 0.6, y = Math.floor(i / C) + 0.2 + hash(i, 33) * 0.6;
        this.push(this.trees, i, { x, y, z: this.heightAt(x, y), size: (7 + hash(i, 34) * 3) / cellM, kind: 'round' });
        continue;
      }
      if (s !== SURFACE.forest && s !== SURFACE.scrub) continue;
      for (let k = 0; k < 2; k++) {
        if (s === SURFACE.scrub && hash(i, k + 7) < 0.35) continue;
        const x = (i % C) + 0.15 + hash(i, k * 2) * 0.7, y = Math.floor(i / C) + 0.15 + hash(i, k * 2 + 1) * 0.7;
        const size = (s === SURFACE.forest ? 26 : 9) * (0.8 + hash(i, k + 3) * 0.45);
        const kind = s === SURFACE.forest ? (this.data.kind === 'city' ? 'round' : 'conifer') : 'bush';
        this.push(this.trees, i, { x, y, z: this.heightAt(x, y), size: (kind === 'round' ? 8 : size) / cellM, kind });
      }
    }
    // stromy zmapované v OSM (uliční stromořadí)
    const t = this.data.trees ?? [];
    for (let k = 0; k + 1 < t.length; k += 2) {
      const cell = this.cellOf(t[k], t[k + 1]);
      if (cell < 0) continue;
      this.push(this.trees, cell, { x: t[k], y: t[k + 1], z: this.heightAt(t[k], t[k + 1]), size: (6 + hash(k, 35) * 2) / cellM, kind: 'round' });
    }
  }

  /**
   * Věže (ruční „landmark“): tři stupně, každý užší než předchozí – kolmé stěny se skalními
   * římsami a mírně nepravidelným obrysem, jako na fotkách Tre Cime.
   */
  private prepareTowers() {
    this.towers = [];
    // stěna, římsy a klenutý vrchol z ustupujících stupňů
    const tiers = [
      { scale: 1, height: 0.5 },
      { scale: 0.9, height: 0.78 },
      { scale: 0.78, height: 0.9 },
      { scale: 0.6, height: 0.97 },
      { scale: 0.36, height: 1 },
    ];
    (this.data.landmarks ?? []).forEach((lm, n) => {
      const a = (lm.rot * Math.PI) / 180;
      // hranatý, nepravidelný obrys (skála, ne válec): málo vrcholů, náhodný poloměr i úhel
      const steps = 11;
      const outline = Array.from({ length: steps }, (_, k) => {
        const th = ((k + (hash(n * 97 + k, 5) - 0.5) * 0.5) / steps) * Math.PI * 2;
        const c = Math.cos(th), s = Math.sin(th);
        const p = 3;
        const jitter = 1 + (hash(n * 97 + k, 11) - 0.5) * 0.3;
        return [Math.sign(c) * Math.abs(c) ** (2 / p) * lm.rx * jitter, Math.sign(s) * Math.abs(s) ** (2 / p) * lm.ry * jitter];
      });
      const h = lm.top - lm.base;
      const ring = tiers.map((t, ti) =>
        outline.map(([u0, v0], k) => {
          const wob = 1 + (hash(n * 131 + k, ti + 21) - 0.5) * 0.14; // každá římsa trochu jinak
          const u = u0 * wob, v = v0 * wob;
          // u podél hřbetu, v kolmo; natočení proti směru hodinek od východu; y buněk roste na jih
          const e = u * t.scale * Math.cos(a) - v * t.scale * Math.sin(a);
          const nn = u * t.scale * Math.sin(a) + v * t.scale * Math.cos(a);
          return [lm.x + e, lm.y - nn] as [number, number];
        }),
      );
      const z = [lm.base, ...tiers.map((t) => lm.base + h * t.height)];
      this.towers.push({ ring, z });
    });
  }

  /** Leží bod (v buňkách) v půdorysu některé věže? */
  private towerAtPoint(x: number, y: number) {
    return this.towers.find((t) => {
      const ring = t.ring[0];
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    });
  }

  /** Čtverec půdorysu stavby (poloviční šířka `half` v buňkách) natočený o rot. */
  private solidSquare(so: Solid, half: number): [number, number][] {
    const a = (so.rot * Math.PI) / 180;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
      const e = (u * Math.cos(a) - v * Math.sin(a)) * half, n = (u * Math.sin(a) + v * Math.cos(a)) * half;
      return [so.x + e, so.y - n] as [number, number];
    });
  }

  /**
   * Komolý jehlan se špičkou (Transamerica Pyramid). Konvexní těleso: stačí kreslit všechny
   * plochy odzadu dopředu, přední překryjí zadní.
   */
  private drawSolid(so: Solid, cam: ReturnType<ModelViewer['cam']>) {
    const { ctx } = this;
    const { project } = cam;
    const ex = this.data.exaggeration;
    const zm = (m: number) => (m - this.zMid) * ex;
    const [lx, ly, lz] = this.light;
    const bottom = this.solidSquare(so, so.base), top = this.solidSquare(so, so.top);
    const z0 = zm(so.z0), z1 = zm(so.z0 + so.roof), z2 = zm(so.z0 + so.roof + so.spire);
    const cellM = this.data.cellM;
    const fl = Math.hypot(-cam.rx * 0.55 + cam.tx * 0.85, -cam.ry * 0.55 + cam.ty * 0.85) || 1;
    const fx = (-cam.rx * 0.55 + cam.tx * 0.85) / fl, fy = (-cam.ry * 0.55 + cam.ty * 0.85) / fl;
    const faces: { pts: [number, number, number][]; depth: number; light: number }[] = [];
    const face = (pts: [number, number, number][]) => {
      // normála plochy (východ, sever, nahoru) pro tón
      const m = pts.map(([x, y, z]) => [x * cellM, -y * cellM, z]);
      const e1 = m[1].map((v, k) => v - m[0][k]), e2 = m[2].map((v, k) => v - m[0][k]);
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      // normála ven z tělesa (od středu stavby)
      if (nx * (cx - so.x) * cellM - ny * (cy - so.y) * cellM < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const len = Math.hypot(nx, ny, nz) || 1;
      const light = 0.55 + ((nx * fx + ny * fy) / len) * 0.55 + (nz / len) * lz * 0.2 + ((nx * lx + ny * ly) / len) * 0.1;
      faces.push({ pts, depth: cam.depth(cx, cy), light });
    };
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = bottom[k], [bx, by] = bottom[(k + 1) % 4], [cx2, cy2] = top[(k + 1) % 4], [dx, dy] = top[k];
      face([[ax, ay, z0], [bx, by, z0], [cx2, cy2, z1], [dx, dy, z1]]);
      face([[dx, dy, z1], [cx2, cy2, z1], [so.x, so.y, z2]]);
    }
    faces.sort((p, q) => p.depth - q.depth);
    const [r, g, b] = hex('#efebe3');
    for (const f of faces) {
      const k = 0.68 + 0.32 * Math.min(1, Math.max(0, f.light));
      ctx.beginPath();
      for (const [x, y, z] of f.pts) ctx.lineTo(...project(x, y, z));
      ctx.closePath();
      ctx.fillStyle = `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(43,36,28,.7)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }

  private toneColor(kind: number, light: number) {
    const tone = Math.round(Math.min(1, Math.max(0, (light - 0.3) / 0.62)) * (TONES - 1));
    const [hi, lo] = PALETTE[kind];
    const t = tone / (TONES - 1);
    return `rgb(${hi.map((v, k) => Math.round(lo[k] + (v - lo[k]) * t)).join(',')})`;
  }

  private drawTower(t: Tower, cam: ReturnType<ModelViewer['cam']>) {
    const { ctx } = this;
    const { project } = cam;
    const ex = this.data.exaggeration;
    const zm = (m: number) => (m - this.zMid) * ex;
    const [lx, ly, lz] = this.light;
    for (let k = 0; k < t.ring.length; k++) {
      const pts = t.ring[k];
      const n = pts.length;
      const z0 = zm(k === 0 ? t.z[0] - 40 : t.z[k]), z1 = zm(t.z[k + 1]);
      // stěny přivrácené k divákovi, odzadu dopředu
      const faces: { i: number; nx: number; ny: number; depth: number }[] = [];
      for (let i = 0; i < n; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n];
        // obrys běží proti směru hodinek v (východ, sever) → vnější normála vpravo od hrany
        const de = bx - ax, dn = -(by - ay);
        const len = Math.hypot(de, dn) || 1;
        const nx = dn / len, ny = -de / len;
        if (nx * cam.tx + ny * cam.ty <= 0) continue;
        faces.push({ i, nx, ny, depth: cam.depth((ax + bx) / 2, (ay + by) / 2) });
      }
      faces.sort((a, b) => a.depth - b.depth);
      for (const f of faces) {
        const [ax, ay] = pts[f.i], [bx, by] = pts[(f.i + 1) % n];
        ctx.beginPath();
        ctx.moveTo(...project(ax, ay, z0));
        ctx.lineTo(...project(bx, by, z0));
        ctx.lineTo(...project(bx, by, z1));
        ctx.lineTo(...project(ax, ay, z1));
        ctx.closePath();
        const fill = this.toneColor(SURFACE.rock, 0.3 + (f.nx * lx + f.ny * ly) * 0.95 + lz * 0.3);
        ctx.fillStyle = fill;
        ctx.strokeStyle = fill;
        ctx.lineWidth = 0.6;
        ctx.fill();
        ctx.stroke();
        // svislé spáry ve skále (jemná tuš na každé třetí hraně)
        if (k < 2) {
          ctx.beginPath();
          ctx.moveTo(...project(ax, ay, z0));
          ctx.lineTo(...project(ax, ay, z1));
          ctx.strokeStyle = 'rgba(43,36,28,.28)';
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
      // horní plocha stupně (římsa / vrchol) a obrys tuší
      ctx.beginPath();
      for (const [x, y] of pts) ctx.lineTo(...project(x, y, z1));
      ctx.closePath();
      ctx.fillStyle = this.toneColor(k === t.ring.length - 1 ? SURFACE.scree : SURFACE.rock, lz * 1.05);
      ctx.fill();
      ctx.strokeStyle = 'rgba(43,36,28,.75)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      // obrys stěn: levý a pravý okraj siluety
      let left = 0, right = 0;
      const sx = pts.map(([x, y]) => project(x, y, z1)[0]);
      sx.forEach((v, i) => { if (v < sx[left]) left = i; if (v > sx[right]) right = i; });
      for (const i of [left, right]) {
        ctx.beginPath();
        ctx.moveTo(...project(pts[i][0], pts[i][1], z0));
        ctx.lineTo(...project(pts[i][0], pts[i][1], z1));
        ctx.strokeStyle = 'rgba(43,36,28,.75)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }
  }

  private prepareBuildings() {
    this.houses = [];
    const city = this.data.kind === 'city';
    const pal = this.data.palette;
    this.data.buildings.forEach((raw, i) => {
      // hory: jen obrys chaty (9 m, plochá červená střecha); města: výška, spodek, střecha, obrys
      const [h, minH, roof, roofH] = city ? raw : [9 * this.data.exaggeration, 0, 0, 0];
      const ring = city ? raw.slice(4) : raw;
      let zMin = Infinity;
      for (let k = 0; k < ring.length; k += 2) zMin = Math.min(zMin, this.heightAt(ring[k], ring[k + 1]));
      const wall = pal ? hex(pal.walls[Math.floor(hash(i, 41) * pal.walls.length)]) : hex(HOUSE[0]);
      const roofColor = pal ? hex(pal.roofs[Math.floor(hash(i, 42) * pal.roofs.length)]) : hex(ROOF);
      this.houses.push(this.shapeBuilding(ring, zMin, h, minH, roof, roofH, wall, roofColor));
    });
    // patro stavby (část s min_height) patří k části pod sebou: kreslí se s ní, odspodu nahoru
    const inside = (r: number[], x: number, y: number) => {
      let hit = false;
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        if ((r[i + 1] > y) !== (r[j + 1] > y) && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) hit = !hit;
      }
      return hit;
    };
    for (const b of this.houses) {
      if (b.minH <= 0) continue;
      let cx = 0, cy = 0;
      for (let k = 0; k < b.ring.length; k += 2) { cx += b.ring[k]; cy += b.ring[k + 1]; }
      cx /= b.ring.length / 2; cy /= b.ring.length / 2;
      const below = this.houses.find((o) => o !== b && Math.abs(o.h - b.minH) < 1.5 && inside(o.ring, cx, cy));
      if (below) b.root = below;
    }
    for (const b of this.houses) {
      let r = b.root;
      while (r?.root) r = r.root;
      if (r) b.root = r;
    }
  }

  // --- kreslení ----------------------------------------------------------

  private draw() {
    // během tažení se kreslí v polovičním rozlišení do skryté vrstvy a ta se zvětší (rychlejší vyplňování)
    const main = this.ctx;
    if (this.fast) {
      const w = Math.max(1, Math.round(this.canvas.width / 2)), h = Math.max(1, Math.round(this.canvas.height / 2));
      if (!this.low || this.low.width !== w || this.low.height !== h) {
        this.low = document.createElement('canvas');
        this.low.width = w;
        this.low.height = h;
      }
      this.ctx = this.low.getContext('2d')!;
      this.drawScene(this.dpr / 2);
      this.ctx = main;
      main.setTransform(1, 0, 0, 1, 0, 0);
      main.clearRect(0, 0, this.canvas.width, this.canvas.height);
      main.drawImage(this.low, 0, 0, this.canvas.width, this.canvas.height);
    } else {
      this.drawScene(this.dpr);
    }
  }

  private drawScene(dpr: number) {
    const { ctx, C, N, data } = this;
    if (!this.width) return;
    const cellM = data.cellM;
    // měřítko tak, aby se blok vešel při libovolném natočení (při otáčení se „nenafukuje“)
    const half = (C * cellM) / 2;
    const p = (this.pitch * Math.PI) / 180;
    const zTop = (data.maxZ - this.zMid) * data.exaggeration;
    // nahoře místo pro ovládání a pro popisek hlavního vrcholu (štítek nad vodicí čarou)
    this.inset = Math.min(this.height * 0.3, this.options.insetTop?.() ?? 0) + 70;
    const fitW = this.width / (2 * half * Math.SQRT2);
    const fitH = (this.height - this.inset) / (2 * half * Math.SQRT2 * Math.sin(p) + (zTop - this.zBase) * Math.cos(p));
    this.scale = Math.min(fitW, fitH) * 0.9;
    const cam = this.cam();
    const { project } = cam;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.lineCap = ctx.lineJoin = 'round';

    // průmět vrcholů mřížky
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const [px, py] = project(x, y, this.z[y * N + x]);
        this.sx[y * N + x] = px;
        this.sy[y * N + x] = py;
      }
    }

    this.drawShadow(project);

    // světlo z levého horního rohu obrazovky (od diváka vlevo a dozadu), 50° nad obzorem
    const lh = Math.cos((50 * Math.PI) / 180), lz = Math.sin((50 * Math.PI) / 180);
    let lx = -cam.rx * 0.7 - cam.tx * 0.7, ly = -cam.ry * 0.7 - cam.ty * 0.7;
    const ln = Math.hypot(lx, ly);
    lx = (lx / ln) * lh;
    ly = (ly / ln) * lh;
    this.light = [lx, ly, lz];

    // věže se kreslí s buňkou, která je z jejich půdorysu nejblíž divákovi
    // budovy: kreslí se s buňkou svého rohu nejblíž divákovi (velké bloky přes víc buněk)
    const houseAt = new Map<number, Building[]>();
    for (const b of this.houses) {
      // patra se řadí podle své základny (root), aby se kreslila hned po ní
      const base = b.root ?? b;
      let best = -1, bestDepth = -Infinity;
      for (let k = 0; k < base.ring.length; k += 2) {
        const d = cam.depth(base.ring[k], base.ring[k + 1]);
        if (d > bestDepth) { bestDepth = d; best = this.cellOf(Math.min(C - 0.01, Math.max(0, base.ring[k])), Math.min(C - 0.01, Math.max(0, base.ring[k + 1]))); }
      }
      if (best >= 0) this.push(houseAt, best, b);
    }
    const solidAt = new Map<number, Solid[]>();
    for (const so of this.data.solids ?? []) {
      let best = -1, bestDepth = -Infinity;
      for (const [x, y] of this.solidSquare(so, so.base)) {
        const d = cam.depth(x, y);
        if (d > bestDepth) { bestDepth = d; best = this.cellOf(Math.min(C - 0.01, Math.max(0, x)), Math.min(C - 0.01, Math.max(0, y))); }
      }
      if (best >= 0) this.push(solidAt, best, so);
    }
    const towerAt = new Map<number, Tower[]>();
    for (const t of this.towers) {
      let best = -1, bestDepth = -Infinity;
      for (const [x, y] of t.ring[0]) {
        const d = cam.depth(x, y);
        if (d > bestDepth) { bestDepth = d; best = this.cellOf(Math.min(C - 0.01, Math.max(0, x)), Math.min(C - 0.01, Math.max(0, y))); }
      }
      if (best >= 0) this.push(towerAt, best, t);
    }

    // pořadí buněk odzadu dopředu
    for (let i = 0; i < C * C; i++) this.depthKey[i] = cam.depth((i % C) + 0.5, Math.floor(i / C) + 0.5);
    const key = this.depthKey;
    this.order.sort((a, b) => key[a] - key[b]);

    const s = cam.s;
    const pad = 0.45; // px: překryv sousedních ploch, aby mezi nimi neprosvítaly švy
    const colors = new Map<number, string>();
    for (const i of this.order) {
      const x = i % C, y = (i - x) / C;
      const a = y * N + x, b = a + 1, c = a + N + 1, d = a + N;
      const kind = this.surface[i] || SURFACE.scree;
      // normála (x na východ, y na sever)
      const dzdx = (this.z[b] + this.z[c] - this.z[a] - this.z[d]) / (2 * cellM);
      const dzdy = (this.z[a] + this.z[b] - this.z[c] - this.z[d]) / (2 * cellM);
      const nl = Math.hypot(dzdx, dzdy, 1);
      let light = (-dzdx * lx - dzdy * ly + lz) / nl;
      if (kind === SURFACE.water) light = 0.85;
      const tone = Math.round(Math.min(1, Math.max(0, (light - 0.3) / 0.62)) * (TONES - 1));
      const ck = kind * 16 + tone;
      let fill = colors.get(ck);
      if (!fill) {
        const [hi, lo] = PALETTE[kind];
        const t = tone / (TONES - 1);
        fill = `rgb(${hi.map((v, k) => Math.round(lo[k] + (v - lo[k]) * t)).join(',')})`;
        colors.set(ck, fill);
      }
      const mx = (this.sx[a] + this.sx[b] + this.sx[c] + this.sx[d]) / 4, my = (this.sy[a] + this.sy[b] + this.sy[c] + this.sy[d]) / 4;
      ctx.beginPath();
      for (const v of [a, b, c, d]) {
        const dx = this.sx[v] - mx, dy = this.sy[v] - my, dl = Math.hypot(dx, dy) || 1;
        ctx.lineTo(this.sx[v] + (dx / dl) * pad, this.sy[v] + (dy / dl) * pad);
      }
      ctx.fillStyle = fill;
      ctx.fill();

      if (this.showContours && !this.fast) {
        const lines = this.contours.get(i);
        if (lines) {
          for (const l of lines) {
            ctx.beginPath();
            ctx.moveTo(...project(l.x0, l.y0, l.z0));
            ctx.lineTo(...project(l.x1, l.y1, l.z1));
            ctx.strokeStyle = l.kind ? 'rgba(43,36,28,.34)' : 'rgba(43,36,28,.15)';
            ctx.lineWidth = l.kind ? 0.8 : 0.6;
            ctx.stroke();
          }
        }
      }
      const pieces = this.cellsByPiece.get(i);
      if (pieces) this.drawPieces(pieces, project, s);
      const houses = houseAt.get(i);
      if (houses) {
        if (houses.length > 1) {
          // odzadu dopředu podle základny, patra jedné stavby odspodu nahoru
          const key = (h: Building) => { const r = h.root ?? h; return cam.depth(r.ring[0], r.ring[1]); };
          houses.sort((a, b) => key(a) - key(b) || a.minH - b.minH);
        }
        for (const h of houses) this.drawBuilding(h, cam);
      }
      const trees = this.trees.get(i);
      if (trees && !this.fast) for (const t of trees) this.drawTree(t, project, s * cellM);
      const towers = towerAt.get(i);
      if (towers) for (const t of towers) this.drawTower(t, cam);
      const solids = solidAt.get(i);
      if (solids) for (const so of solids) this.drawSolid(so, cam);
    }

    this.drawWalls(cam);
    this.drawLabels(project);

    // sever na obrazovce a měřítko pro ovládací prvky
    const north = [cam.ry, cam.ty * cam.sp];
    this.options.onView?.({
      northDeg: (Math.atan2(north[0], -north[1]) * 180) / Math.PI,
      metersPer100px: 100 / s,
    });
  }

  private drawShadow(project: (x: number, y: number, z: number) => [number, number]) {
    const { ctx, C } = this;
    for (let k = 5; k > 0; k--) {
      const grow = k * 0.012 * C;
      const corners = [[-grow, -grow], [C + grow, -grow], [C + grow, C + grow], [-grow, C + grow]].map(([x, y]) => project(x, y, this.zBase));
      ctx.beginPath();
      corners.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.fillStyle = 'rgba(60,52,44,.035)';
      ctx.fill();
    }
  }

  private drawPieces(pieces: Piece[], project: (x: number, y: number, z: number) => [number, number], s: number) {
    const { ctx } = this;
    const w = Math.max(0.6, Math.min(2.2, s * 6));
    const pxPerM = s;
    const city = this.data.kind === 'city';
    for (const p of pieces) {
      const [ax, ay] = project(p.x0, p.y0, p.z0 + 2);
      const [bx, by] = project(p.x1, p.y1, p.z1 + 2);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      if (p.kind === 0) {
        // cesta pro auta: světlý pás s tuší po okraji
        ctx.strokeStyle = 'rgba(43,36,28,.55)';
        ctx.lineWidth = w + 1.2;
        ctx.stroke();
        ctx.strokeStyle = ROAD;
        ctx.lineWidth = w;
        ctx.stroke();
      } else if (p.kind === 1 && city) {
        // pěší cesta ve městě: úzký světlý pás
        ctx.strokeStyle = STREET;
        ctx.lineWidth = Math.max(0.5, 3 * pxPerM);
        ctx.stroke();
      } else if (p.kind === 1) {
        // pěšina: jemná přerušovaná tuš
        ctx.setLineDash([2.2, 2]);
        ctx.strokeStyle = 'rgba(120,45,30,.7)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (p.kind === 3 || p.kind === 4) {
        // městská ulice: světlý pás ve skutečné šířce (hlavní 14 m, ostatní 8 m)
        ctx.strokeStyle = STREET;
        ctx.lineWidth = Math.max(0.8, (p.kind === 3 ? 14 : 8) * pxPerM);
        ctx.stroke();
      } else if (p.kind === 5) {
        // tramvaj / železnice: tenká tuš
        ctx.strokeStyle = 'rgba(43,36,28,.45)';
        ctx.lineWidth = Math.max(0.5, 1.4 * pxPerM);
        ctx.stroke();
      } else {
        ctx.strokeStyle = STREAM;
        ctx.lineWidth = Math.max(0.8, w * 0.6);
        ctx.stroke();
      }
    }
  }

  private drawTree(t: Tree, project: (x: number, y: number, z: number) => [number, number], pxPerCell: number) {
    const { ctx } = this;
    const [x, y] = project(t.x, t.y, t.z);
    // stromy jsou stylizované: kreslí se ~2,5× větší, jinak by v měřítku modelu zmizely
    const scale = Math.max(1.6, t.size * pxPerCell * 2.5 * (0.45 + 0.55 * Math.cos((this.pitch * Math.PI) / 180)));
    if (t.kind === 'conifer') {
      const w = scale * 0.42, h = scale * 1.15;
      // levá (světlá) a pravá (stinná) polovina, obrys tuší
      ctx.beginPath();
      ctx.moveTo(x, y - h);
      ctx.lineTo(x - w, y);
      ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fillStyle = TREE[0];
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fillStyle = TREE[1];
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, y - h);
      ctx.lineTo(x - w, y);
      ctx.lineTo(x + w, y);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(43,36,28,.6)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    } else if (t.kind === 'round') {
      // listnatý strom: kmen, koruna ze dvou tónů, obrys tuší
      const r = scale * 0.42;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - r * 0.9);
      ctx.strokeStyle = 'rgba(80,60,40,.8)';
      ctx.lineWidth = Math.max(0.6, r * 0.18);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y - r * 1.5, r, 0, Math.PI * 2);
      ctx.fillStyle = TREE[1];
      ctx.fill();
      ctx.strokeStyle = 'rgba(43,36,28,.5)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x - r * 0.3, y - r * 1.75, r * 0.58, 0, Math.PI * 2);
      ctx.fillStyle = TREE[0];
      ctx.fill();
    } else {
      const r = scale * 0.7;
      ctx.beginPath();
      ctx.ellipse(x, y - r * 0.5, r, r * 0.7, 0, 0, Math.PI * 2);
      ctx.fillStyle = SCRUB[1];
      ctx.fill();
      ctx.strokeStyle = 'rgba(43,36,28,.45)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x - r * 0.25, y - r * 0.7, r * 0.55, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fillStyle = SCRUB[0];
      ctx.fill();
    }
  }

  /** Neměnné údaje budovy spočítané jednou při načtení (kreslí se tisíce budov každý snímek). */
  private shapeBuilding(ring: number[], z: number, h: number, minH: number, roof: number, roofH: number, wall: RGB, roofColor: RGB): Building {
    const n = ring.length / 2;
    const cellM = this.data.cellM;
    let area = 0, cx = 0, cy = 0;
    for (let k = 0; k < n; k++) {
      const ax = ring[2 * k], ay = ring[2 * k + 1], bx = ring[(2 * k + 2) % ring.length], by = ring[(2 * k + 3) % ring.length];
      area += ax * by - bx * ay;
      cx += ax / n; cy += ay / n;
    }
    const nx = new Float32Array(n), ny = new Float32Array(n), rn = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const ax = ring[2 * k], ay = ring[2 * k + 1], bx = ring[(2 * k + 2) % ring.length], by = ring[(2 * k + 3) % ring.length];
      // vnější normála stěny v (východ, sever); y buněk roste na jih
      let ex = by - ay, ey = bx - ax;
      if (area < 0) { ex = -ex; ey = -ey; }
      const len = Math.hypot(ex, ey) || 1;
      nx[k] = ex / len; ny[k] = ey / len;
      if (roof && roofH > 0) {
        // střešní plocha okap → vrchol nad těžištěm
        const e1 = [(bx - ax) * cellM, -(by - ay) * cellM, 0], e2 = [(cx - ax) * cellM, -(cy - ay) * cellM, roofH];
        let fx = e1[1] * e2[2] - e1[2] * e2[1], fy = e1[2] * e2[0] - e1[0] * e2[2], fz = e1[0] * e2[1] - e1[1] * e2[0];
        if (fz < 0) { fx = -fx; fy = -fy; fz = -fz; }
        const l = Math.hypot(fx, fy, fz) || 1;
        rn[3 * k] = fx / l; rn[3 * k + 1] = fy / l; rn[3 * k + 2] = fz / l;
      }
    }
    const tones = (c: RGB) => Array.from({ length: 9 }, (_, step) => {
      // plochý tón: osvětlená plocha = barva, odvrácená až o 30 % tmavší
      const f = 0.7 + 0.3 * (step / 8);
      return `rgb(${Math.round(c[0] * f)},${Math.round(c[1] * f)},${Math.round(c[2] * f)})`;
    });
    return { ring, z, h, minH, roof, roofH, wall, roofColor, cx, cy, nx, ny, rn, wallTones: tones(wall), roofTones: tones(roofColor) };
  }

  private drawBuilding(b: Building, cam: ReturnType<ModelViewer['cam']>) {
    const { ctx } = this;
    const { project } = cam;
    const [lx, ly, lz] = this.light;
    const ring = b.ring, n = ring.length / 2;
    const z0 = b.z + b.minH, eave = b.z + b.h - b.roofH, top = b.z + b.h;
    const tone = (light: number) => Math.round(Math.min(1, Math.max(0, light)) * 8);
    const stroke = !this.fast;
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = this.data.kind === 'city' ? 'rgba(43,36,28,.55)' : INK;
    // fasády svítí zepředu zleva (jako v Pocket City), aby byla vidět jejich barva
    const fl = Math.hypot(-cam.rx * 0.55 + cam.tx * 0.85, -cam.ry * 0.55 + cam.ty * 0.85) || 1;
    const fx = (-cam.rx * 0.55 + cam.tx * 0.85) / fl, fy = (-cam.ry * 0.55 + cam.ty * 0.85) / fl;
    // každý roh se promítne jednou (pata, okap)
    const lo = this.scratchA, hi = this.scratchB;
    for (let k = 0; k < n; k++) {
      const [ax, ay] = project(ring[2 * k], ring[2 * k + 1], z0);
      const [bx, by] = project(ring[2 * k], ring[2 * k + 1], eave);
      lo[2 * k] = ax; lo[2 * k + 1] = ay; hi[2 * k] = bx; hi[2 * k + 1] = by;
    }
    if (eave > z0) {
      // viditelné stěny; u obdélníku se nepřekrývají, u složitějších obrysů odzadu dopředu
      const order: number[] = [];
      for (let k = 0; k < n; k++) if (b.nx[k] * cam.tx + b.ny[k] * cam.ty > 0) order.push(k);
      if (n > 4 && order.length > 2) {
        const d = (k: number) => cam.depth((ring[2 * k] + ring[(2 * k + 2) % ring.length]) / 2, (ring[2 * k + 1] + ring[(2 * k + 3) % ring.length]) / 2);
        order.sort((p, q) => d(p) - d(q));
      }
      for (const k of order) {
        const j = (k + 1) % n;
        ctx.beginPath();
        ctx.moveTo(lo[2 * k], lo[2 * k + 1]);
        ctx.lineTo(lo[2 * j], lo[2 * j + 1]);
        ctx.lineTo(hi[2 * j], hi[2 * j + 1]);
        ctx.lineTo(hi[2 * k], hi[2 * k + 1]);
        ctx.closePath();
        ctx.fillStyle = b.wallTones[tone(0.55 + (b.nx[k] * fx + b.ny[k] * fy) * 0.6)];
        ctx.fill();
        if (stroke) ctx.stroke();
      }
    }
    if (b.roof && b.roofH > 0) {
      // šikmá střecha: plochy od okapu k vrcholu nad těžištěm, odzadu dopředu
      const [px, py] = project(b.cx, b.cy, top);
      const order = Array.from({ length: n }, (_, k) => k);
      const d = (k: number) => cam.depth((ring[2 * k] + ring[(2 * k + 2) % ring.length] + b.cx) / 3, (ring[2 * k + 1] + ring[(2 * k + 3) % ring.length] + b.cy) / 3);
      order.sort((p, q) => d(p) - d(q));
      for (const k of order) {
        const j = (k + 1) % n;
        ctx.beginPath();
        ctx.moveTo(hi[2 * k], hi[2 * k + 1]);
        ctx.lineTo(hi[2 * j], hi[2 * j + 1]);
        ctx.lineTo(px, py);
        ctx.closePath();
        ctx.fillStyle = b.roofTones[tone(0.2 + (b.rn[3 * k] * lx + b.rn[3 * k + 1] * ly + b.rn[3 * k + 2] * lz) * 1.1)];
        ctx.fill();
        if (stroke) ctx.stroke();
      }
    } else {
      ctx.beginPath();
      for (let k = 0; k < n; k++) ctx.lineTo(hi[2 * k], hi[2 * k + 1]);
      ctx.closePath();
      ctx.fillStyle = b.roofTones[7];
      ctx.fill();
      if (stroke) ctx.stroke();
    }
  }

  /** Boční stěny bloku (řez terénem) – jen ty přivrácené k divákovi. */
  private drawWalls(cam: ReturnType<ModelViewer['cam']>) {
    const { ctx, C, N } = this;
    const { project } = cam;
    const edges = [
      { normal: [0, 1], vertex: (k: number) => [k, 0] }, // sever
      { normal: [1, 0], vertex: (k: number) => [C, k] }, // východ
      { normal: [0, -1], vertex: (k: number) => [C - k, C] }, // jih
      { normal: [-1, 0], vertex: (k: number) => [0, C - k] }, // západ
    ];
    const ex = this.data.exaggeration;
    for (const e of edges) {
      const facing = e.normal[0] * cam.tx + e.normal[1] * cam.ty;
      if (facing <= 1e-6) continue;
      const lit = -(e.normal[0] * cam.rx + e.normal[1] * cam.ry) > 0;
      const top = Array.from({ length: N }, (_, k) => {
        const [x, y] = e.vertex(k);
        return project(x, y, this.z[y * N + x]);
      });
      const [x0, y0] = e.vertex(0), [x1, y1] = e.vertex(C);
      const outline = new Path2D();
      top.forEach(([x, y], k) => (k ? outline.lineTo(x, y) : outline.moveTo(x, y)));
      outline.lineTo(...project(x1, y1, this.zBase));
      outline.lineTo(...project(x0, y0, this.zBase));
      outline.closePath();
      const [hi, lo] = WALL;
      const base = lit ? hi : lo.map((v, k) => Math.round((v + hi[k]) / 2));
      ctx.fillStyle = `rgb(${base.join(',')})`;
      ctx.fill(outline);
      // vrstvy horniny po 200 m
      ctx.save();
      ctx.clip(outline);
      ctx.strokeStyle = 'rgba(43,36,28,.16)';
      ctx.lineWidth = 0.6;
      const first = Math.ceil((this.zBase / ex + this.zMid) / 200) * 200;
      for (let level = first; level < this.data.maxZ; level += 200) {
        const zl = (level - this.zMid) * ex;
        ctx.beginPath();
        ctx.moveTo(...project(x0, y0, zl));
        ctx.lineTo(...project(x1, y1, zl));
        ctx.stroke();
      }
      // tenký pás půdy pod povrchem
      ctx.beginPath();
      top.forEach(([x, y], k) => (k ? ctx.lineTo(x, y + 3) : ctx.moveTo(x, y + 3)));
      ctx.strokeStyle = 'rgba(109,88,60,.35)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.9;
      ctx.stroke(outline);
    }
  }

  private drawLabels(project: (x: number, y: number, z: number) => [number, number]) {
    const { ctx, data } = this;
    const css = getComputedStyle(this.canvas);
    const text = css.getPropertyValue('--color-text').trim() || '#141414';
    const bg = css.getPropertyValue('--color-bg').trim() || '#f6f6f3';
    const accent = css.getPropertyValue('--color-accent').trim() || '#d52b1e';
    const font = css.getPropertyValue('--font-sans').trim() || 'sans-serif';
    const boxes: [number, number, number, number][] = [];
    const overlaps = (b: [number, number, number, number]) => boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);

    const label = (x: number, y: number, name: string, ele: number | undefined, main: boolean, top?: number) => {
      // vrchol na dostavěné věži leží na její skále, ve městě na střeše budovy, jinak na terénu
      const solid = (data.solids ?? []).find((so) => Math.hypot(so.x - x, so.y - y) < so.base * 1.2);
      if (solid) top = solid.z0 + solid.roof + solid.spire;
      const z = top != null ? (top - this.zMid) * data.exaggeration
        : this.towerAtPoint(x, y) && ele != null ? (ele - this.zMid) * data.exaggeration : this.heightAt(x, y);
      const [px, py] = project(x, y, z);
      ctx.font = `${main ? 600 : 500} ${main ? 14 : 11.5}px ${font}`;
      // město: jen název (nadmořská výška u budov nedává smysl)
      const title = name, sub = ele != null ? `${ele.toLocaleString('cs-CZ')} m` : '';
      const tw = ctx.measureText(title).width;
      ctx.font = `400 11px ${font}`;
      const sw = sub ? ctx.measureText(sub).width : 0;
      const w = Math.max(tw, sw) + 14, h = sub ? (main ? 38 : 32) : (main ? 26 : 22);
      const at = (l: number): [number, number, number, number] => [px - w / 2, py - l - h, px + w / 2, py - l];
      // vedlejší štítek při kolizi zkusí vyšší vodicí čáru, teprve pak se vynechá
      const fits = (b: [number, number, number, number]) => !overlaps(b) && b[0] >= 4 && b[2] <= this.width - 4 && b[1] >= this.inset - 70;
      const lift = main ? 46 : [26, 64, 102].find((l) => fits(at(l)));
      if (lift === undefined) return;
      const box = at(lift);
      boxes.push(box);
      // vodicí čára a bod
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, py - lift);
      ctx.strokeStyle = main ? accent : text;
      ctx.globalAlpha = main ? 1 : 0.6;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(px, py, main ? 3.5 : 2.2, 0, Math.PI * 2);
      ctx.fillStyle = main ? accent : text;
      ctx.fill();
      ctx.strokeStyle = bg;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // štítek
      ctx.beginPath();
      ctx.roundRect(box[0], box[1], w, h, 4);
      ctx.fillStyle = bg;
      ctx.globalAlpha = 0.92;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = main ? accent : 'rgba(127,127,127,.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = text;
      ctx.font = `${main ? 600 : 500} ${main ? 14 : 11.5}px ${font}`;
      ctx.fillText(title, px, box[1] + (main ? 17 : 14) + (sub ? 0 : main ? 1 : 1.5));
      if (sub) {
        ctx.font = `400 11px ${font}`;
        ctx.globalAlpha = 0.7;
        ctx.fillText(sub, px, box[1] + (main ? 31 : 26));
        ctx.globalAlpha = 1;
      }
    };

    label(data.peak.x, data.peak.y, this.options.peakLabel ?? data.peak.name, data.peak.elevation, true, data.peak.top);
    for (const p of data.peaks) label(p.x, p.y, p.name, p.ele, false, p.top);
  }

  // --- ovládání ----------------------------------------------------------

  rotate(deg: number) {
    this.azimuth = (((this.azimuth + deg) % 360) + 360) % 360;
    this.renderFast();
  }

  tilt(deg: number) {
    this.pitch = Math.min(70, Math.max(18, this.pitch + deg));
    this.renderFast();
  }

  /** Přiblížení kolem bodu obrazovky (mx, my v CSS px). */
  zoomBy(factor: number, mx = this.width / 2, my = this.height / 2) {
    const next = Math.min(5, Math.max(0.7, this.zoom * factor));
    const k = next / this.zoom;
    const cx = this.width / 2, cy = (this.height + this.inset) / 2; // stejný střed jako v cam()
    this.panX = mx - cx - (mx - cx - this.panX) * k;
    this.panY = my - cy - (my - cy - this.panY) * k;
    this.zoom = next;
    if (this.zoom <= 1) {
      // při oddálení vracet model do středu
      this.panX *= this.zoom;
      this.panY *= this.zoom;
    }
    this.renderFast();
  }

  pan(dx: number, dy: number) {
    this.panX += dx;
    this.panY += dy;
    this.renderFast();
  }

  destroy() {
    if (this.frame) cancelAnimationFrame(this.frame);
  }
}
