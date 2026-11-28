/**
 * Živé vrstevnice nad stínovaným reliéfem v hero sekci.
 *
 * Výkon: vrstevnice (několik fází posunu hladin) připraví `npm run terrain` jako SVG cesty.
 * Parsování i kreslení běží ve Web Workeru (OffscreenCanvas), hlavní vlákno jen přepíná
 * průhlednost dvou pláten (GPU) – scroll tak nezadrhává. Bez OffscreenCanvas se kreslí
 * na stránce stejnou třídou. Pohyb kurzoru mění jen text souřadnic a transform zaměřovače.
 */
import { ContourRenderer, type ContourPhase, type Layout } from './contour-renderer';

/** Stejné rozhraní pro worker i kreslení na stránce. */
interface Painter {
  layout(l: Layout): void;
  colors(c: { contour: string; index: string }): void;
  draw(canvas: number, phase: number): void;
}

async function createPainter(canvases: HTMLCanvasElement[], url: string): Promise<{ painter: Painter; phases: number }> {
  if ('transferControlToOffscreen' in HTMLCanvasElement.prototype && typeof Worker !== 'undefined') {
    const worker = new Worker(new URL('./contour-worker.ts', import.meta.url), { type: 'module' });
    const offscreen = canvases.map((c) => c.transferControlToOffscreen());
    const phases = await new Promise<number>((resolve) => {
      worker.onmessage = (e) => e.data?.type === 'ready' && resolve(e.data.phases);
      worker.postMessage({ type: 'init', canvases: offscreen, url }, offscreen);
    });
    return {
      phases,
      painter: {
        layout: (layout) => worker.postMessage({ type: 'layout', layout }),
        colors: (colors) => worker.postMessage({ type: 'colors', colors }),
        draw: (canvas, phase) => worker.postMessage({ type: 'draw', canvas, phase }),
      },
    };
  }
  const renderer = new ContourRenderer(canvases);
  const data = (await fetch(url).then((r) => r.json())) as { phases: ContourPhase[] };
  renderer.setPhases(data.phases);
  return {
    phases: data.phases.length,
    painter: {
      layout: (l) => renderer.setLayout(l),
      colors: (c) => renderer.setColors(c),
      draw: (canvas, phase) => renderer.draw(canvas, phase),
    },
  };
}

interface TerrainMeta {
  /** Rozměr obrázku reliéfu a ohnisko ořezu (jako object-position), drží hlavní vrchol v záběru. */
  image: { width: number; height: number; focus: { x: number; y: number } };
  width: number;
  height: number;
  bbox: { west: number; east: number; north: number; south: number };
}

interface ContourHeroOptions {
  /** URL bez přípony, např. /terrain/hero → hero.json a hero-contours.json */
  source: string;
  locale: string;
}

const CYCLE_MS = 2600; // jak často se přejde na další fázi (prolnutí trvá stejně, viz CSS)

const controllers = new WeakMap<HTMLElement, { setLocale(locale: string): void }>();

/** Spustí hero. Prvek přežívá přepnutí jazyka (transition:persist), pak se jen změní formát čísel. */
export async function initContourHero(root: HTMLElement, opts: ContourHeroOptions) {
  const existing = controllers.get(root);
  if (existing) {
    existing.setLocale(opts.locale);
    return;
  }
  let fmt = new Intl.NumberFormat(opts.locale, { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  controllers.set(root, { setLocale: (l) => { fmt = new Intl.NumberFormat(l, { minimumFractionDigits: 4, maximumFractionDigits: 4 }); } });
  const canvases = [...root.querySelectorAll<HTMLCanvasElement>('canvas')];
  const places = root.querySelector<HTMLElement>('[data-places]');
  const readout = root.querySelector<HTMLElement>('[data-readout]');
  const crosshair = root.querySelector<HTMLElement>('[data-crosshair]');
  if (canvases.length < 2) return;

  const contoursUrl = new URL(`${opts.source}-contours.json`, location.href).href;
  const [meta, { painter, phases }] = await Promise.all([
    fetch(`${opts.source}.json`).then((r) => r.json() as Promise<TerrainMeta>),
    createPainter(canvases, contoursUrl),
  ]);
  const { width: w, height: h } = meta; // grid vrstevnic = grid v hero.json

  // --- Transformace grid → obrazovka (stejně jako object-fit: cover, střed) ---
  let cssW = 0, cssH = 0, dpr = 1, scale = 1, ox = 0, oy = 0;
  const layout = () => {
    const rect = root.getBoundingClientRect();
    cssW = rect.width;
    cssH = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5); // tenké čáry, vyšší rozlišení nemá smysl a stojí výkon
    const { width: iw, height: ih, focus } = meta.image;
    const s = Math.max(cssW / iw, cssH / ih);
    scale = s * (iw / w);
    ox = (cssW - iw * s) * focus.x;
    oy = (cssH - ih * s) * focus.y;
    painter.layout({ cssW, cssH, dpr, scale, ox, oy });
    if (places) {
      places.style.setProperty('--map-x', `${ox}px`);
      places.style.setProperty('--map-y', `${oy}px`);
      places.style.setProperty('--map-w', `${w * scale}px`);
      places.style.setProperty('--map-h', `${h * scale}px`);
    }
  };

  const readColors = () => {
    const css = getComputedStyle(document.documentElement);
    painter.colors({ contour: css.getPropertyValue('--color-contour').trim(), index: css.getPropertyValue('--color-contour-index').trim() });
  };

  // --- Animace: střídání dvou pláten ---
  let phase = 0, front = 0;
  const redrawAll = () => {
    painter.draw(front, phase);
    painter.draw(1 - front, phase + 1);
  };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let visible = true;
  const step = () => {
    if (visible && !reduceMotion.matches && !document.hidden) {
      phase = (phase + 1) % phases;
      front = 1 - front;
      canvases[front].classList.add('is-front');
      canvases[1 - front].classList.remove('is-front');
      // zadní plátno připravit na další fázi až po skončení prolnutí
      window.setTimeout(() => painter.draw(1 - front, phase + 1), CYCLE_MS * 0.6);
    }
  };

  // --- Souřadnice pod kurzorem (jen text a transform, žádné překreslení) ---
  const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const toLatLon = (px: number, py: number) => {
    const fx = (px - ox) / (w * scale), fy = (py - oy) / (h * scale);
    const lon = meta.bbox.west + fx * (meta.bbox.east - meta.bbox.west);
    const n = mercY(meta.bbox.north), s = mercY(meta.bbox.south);
    const lat = (Math.atan(Math.sinh(n - fy * (n - s))) * 180) / Math.PI;
    return { lat, lon };
  };
  let pending: { x: number; y: number } | null = null;
  const flush = () => {
    if (!pending || !readout || !crosshair) return;
    const { x, y } = pending;
    const { lat, lon } = toLatLon(x, y);
    readout.textContent = `${fmt.format(lat)}° N  ${fmt.format(lon)}° E`;
    crosshair.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    readout.classList.toggle('is-flipped', x > cssW - 240);
    pending = null;
  };
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const rect = root.getBoundingClientRect();
    if (!pending) requestAnimationFrame(flush);
    pending = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    root.classList.add('is-pointing');
  });
  root.addEventListener('pointerleave', () => root.classList.remove('is-pointing'));

  // --- Start ---
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(root);
  let resizeFrame = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => { layout(); redrawAll(); });
  }).observe(root);
  const onTheme = () => requestAnimationFrame(() => { readColors(); redrawAll(); });
  document.addEventListener('themechange', onTheme);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', onTheme);

  layout();
  readColors();
  canvases[front].classList.add('is-front');
  redrawAll();
  root.dataset.ready = 'true';
  window.setInterval(step, CYCLE_MS);
}
