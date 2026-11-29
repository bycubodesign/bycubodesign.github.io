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
  peak: { name: string; elevation: number; x: number; y: number };
  peaks: { name: string; ele: number; x: number; y: number }[];
  heights: string;
  surface: string;
  lines: { road: number[][]; path: number[][]; stream: number[][] };
  buildings: number[][];
  /** Ručně dostavěné útvary (věže Tre Cime): střed a poloosy v buňkách, výšky v metrech. */
  landmarks?: { name: string; x: number; y: number; rx: number; ry: number; rot: number; base: number; top: number }[];
}

export interface ViewerOptions {
  /** Zobrazený název hlavního vrcholu (např. přeložený). */
  peakLabel?: string;
  onView?: (view: { northDeg: number; metersPer100px: number }) => void;
  /** Místo nahoře zabrané ovládáním (CSS px); model se vejde pod něj. */
  insetTop?: () => number;
}

const SURFACE = { meadow: 1, scree: 2, rock: 3, forest: 4, glacier: 5, water: 6, scrub: 7 } as const;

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
};
const INK = '#2b241c';
const TONES = 5;
const WALL: [RGB, RGB] = [hex('#e2c79c'), hex('#b8956a')];
const ROOF = '#b9573f';
const HOUSE: [string, string] = ['#f6efe0', '#d8c9ac'];
const TREE: [string, string] = ['#7fa35c', '#4c6b3e'];
const SCRUB: [string, string] = ['#93b36a', '#5d7d45'];
const ROAD = '#f7f1e3';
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
interface Building { ring: number[]; z: number; h: number }
/** Věž: stupně (půdorys v buňkách, výšky v metrech) od paty k vrcholu. */
interface Tower { ring: [number, number][][]; z: number[] }
interface Tree { x: number; y: number; z: number; size: number; kind: 'conifer' | 'bush' }

export class ModelViewer {
  private ctx: CanvasRenderingContext2D;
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
  private buildings = new Map<number, Building[]>();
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
    this.zBase = (data.minZ - this.zMid - Math.max(80, (data.maxZ - data.minZ) * 0.12)) * ex;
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
    const kinds = { road: 0, path: 1, stream: 2 } as const;
    for (const [name, kind] of Object.entries(kinds) as [keyof typeof kinds, number][]) {
      for (const line of this.data.lines[name]) {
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
    for (let y = 0; y < C; y++) {
      for (let x = 0; x < C; x++) {
        const v = [this.z[y * N + x], this.z[y * N + x + 1], this.z[(y + 1) * N + x + 1], this.z[(y + 1) * N + x]];
        const lo = Math.ceil(toM(Math.min(...v)) / 100) * 100, hi = toM(Math.max(...v));
        const corners: [number, number][] = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
        for (let level = lo; level <= hi; level += 100) {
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
            this.push(this.contours, y * C + x, { x0: pts[k][0], y0: pts[k][1], z0: zl, x1: pts[k + 1][0], y1: pts[k + 1][1], z1: zl, kind: level % 500 === 0 ? 1 : 0 });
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
      if (s !== SURFACE.forest && s !== SURFACE.scrub) continue;
      for (let k = 0; k < 2; k++) {
        if (s === SURFACE.scrub && hash(i, k + 7) < 0.35) continue;
        const x = (i % C) + 0.15 + hash(i, k * 2) * 0.7, y = Math.floor(i / C) + 0.15 + hash(i, k * 2 + 1) * 0.7;
        const size = (s === SURFACE.forest ? 26 : 9) * (0.8 + hash(i, k + 3) * 0.45);
        this.push(this.trees, i, { x, y, z: this.heightAt(x, y), size: size / cellM, kind: s === SURFACE.forest ? 'conifer' : 'bush' });
      }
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
    this.buildings.clear();
    for (const ring of this.data.buildings) {
      let cx = 0, cy = 0, zMin = Infinity;
      const n = ring.length / 2;
      for (let k = 0; k < n; k++) {
        cx += ring[2 * k] / n;
        cy += ring[2 * k + 1] / n;
        zMin = Math.min(zMin, this.heightAt(ring[2 * k], ring[2 * k + 1]));
      }
      const cell = this.cellOf(cx, cy);
      if (cell < 0) continue;
      this.push(this.buildings, cell, { ring, z: zMin, h: 9 * this.data.exaggeration });
    }
  }

  // --- kreslení ----------------------------------------------------------

  private draw() {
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

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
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

      if (this.showContours) {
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
      const houses = this.buildings.get(i);
      if (houses) for (const h of houses) this.drawBuilding(h, cam);
      const trees = this.trees.get(i);
      if (trees) for (const t of trees) this.drawTree(t, project, s * cellM);
      const towers = towerAt.get(i);
      if (towers) for (const t of towers) this.drawTower(t, cam);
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
      } else if (p.kind === 1) {
        // pěšina: jemná přerušovaná tuš
        ctx.setLineDash([2.2, 2]);
        ctx.strokeStyle = 'rgba(120,45,30,.7)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.setLineDash([]);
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

  private drawBuilding(b: Building, cam: ReturnType<ModelViewer['cam']>) {
    const { ctx } = this;
    const { project } = cam;
    const n = b.ring.length / 2;
    const pts = Array.from({ length: n }, (_, k) => [b.ring[2 * k], b.ring[2 * k + 1]] as [number, number]);
    // orientace prstence (v buňkách y roste na jih)
    let area = 0;
    for (let k = 0; k < n; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[(k + 1) % n];
      area += ax * by - bx * ay;
    }
    const top = b.z + b.h;
    // stěny přivrácené k divákovi
    const walls: { k: number; nx: number; ny: number; depth: number }[] = [];
    for (let k = 0; k < n; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[(k + 1) % n];
      // vnější normála v (východ, sever)
      let nx = by - ay, ny = bx - ax;
      if (area < 0) { nx = -nx; ny = -ny; }
      const facing = nx * cam.tx + ny * cam.ty;
      if (facing <= 0) continue;
      walls.push({ k, nx, ny, depth: cam.depth((ax + bx) / 2, (ay + by) / 2) });
    }
    walls.sort((a, b) => a.depth - b.depth);
    for (const { k, nx, ny } of walls) {
      const [ax, ay] = pts[k], [bx, by] = pts[(k + 1) % n];
      const lit = -(nx * cam.rx + ny * cam.ry); // stěna natočená doleva = osvětlená
      ctx.beginPath();
      ctx.moveTo(...project(ax, ay, b.z));
      ctx.lineTo(...project(bx, by, b.z));
      ctx.lineTo(...project(bx, by, top));
      ctx.lineTo(...project(ax, ay, top));
      ctx.closePath();
      ctx.fillStyle = lit > 0 ? HOUSE[0] : HOUSE[1];
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
    ctx.beginPath();
    for (const [x, y] of pts) ctx.lineTo(...project(x, y, top));
    ctx.closePath();
    ctx.fillStyle = ROOF;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.5;
    ctx.stroke();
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

    const label = (x: number, y: number, name: string, ele: number, main: boolean) => {
      // vrchol na dostavěné věži leží na její skále, ne na terénu pod ní
      const z = this.towerAtPoint(x, y) ? (ele - this.zMid) * data.exaggeration : this.heightAt(x, y);
      const [px, py] = project(x, y, z);
      ctx.font = `${main ? 600 : 500} ${main ? 14 : 11.5}px ${font}`;
      const title = name, sub = `${ele.toLocaleString('cs-CZ')} m`;
      const tw = ctx.measureText(title).width;
      ctx.font = `400 11px ${font}`;
      const sw = ctx.measureText(sub).width;
      const w = Math.max(tw, sw) + 14, h = main ? 38 : 32;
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
      ctx.fillText(title, px, box[1] + (main ? 17 : 14));
      ctx.font = `400 11px ${font}`;
      ctx.globalAlpha = 0.7;
      ctx.fillText(sub, px, box[1] + (main ? 31 : 26));
      ctx.globalAlpha = 1;
    };

    label(data.peak.x, data.peak.y, this.options.peakLabel ?? data.peak.name, data.peak.elevation, true);
    for (const p of data.peaks) label(p.x, p.y, p.name, p.ele, false);
  }

  // --- ovládání ----------------------------------------------------------

  rotate(deg: number) {
    this.azimuth = (((this.azimuth + deg) % 360) + 360) % 360;
    this.render();
  }

  tilt(deg: number) {
    this.pitch = Math.min(70, Math.max(18, this.pitch + deg));
    this.render();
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
    this.render();
  }

  pan(dx: number, dy: number) {
    this.panX += dx;
    this.panY += dy;
    this.render();
  }

  destroy() {
    if (this.frame) cancelAnimationFrame(this.frame);
  }
}
