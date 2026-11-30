/**
 * Modal s 3D modely míst plakátů (src/components/map/ModelDialog.astro).
 * Mapa i vykreslování modelu se načtou až při prvním otevření.
 */
import { initProjectMap, type MapPoint } from './project-map';
import type { ModelData, ModelViewer } from './model-viewer';

const NICE = [50, 100, 200, 250, 500, 1000, 2000, 5000];

export function initModelDialog(section: HTMLElement, points: MapPoint[]) {
  const dialog = section.querySelector<HTMLDialogElement>('[data-model-dialog]');
  const openBtn = section.querySelector<HTMLButtonElement>('[data-model-open]');
  if (!dialog || !openBtn) return;

  const q = <T extends Element>(sel: string) => dialog.querySelector<T>(sel)!;
  const mapEl = q<HTMLElement>('[data-model-map]');
  const pickHint = q<HTMLElement>('[data-model-pick-hint]');
  const view = q<HTMLElement>('[data-model-view]');
  const canvas = q<HTMLCanvasElement>('[data-model-canvas]');
  const status = q<HTMLElement>('[data-model-status]');
  const compass = q<SVGElement>('[data-model-compass]');
  const scaleBar = q<HTMLElement>('[data-model-scale-bar]');
  const scaleLabel = q<HTMLElement>('[data-model-scale-label]');
  const pickButtons = [...dialog.querySelectorAll<HTMLButtonElement>('[data-model-pick]')];
  const base = dialog.dataset.models!;
  const ids = new Set(pickButtons.map((b) => b.dataset.modelPick!));

  let viewer: ModelViewer | null = null;
  let current = '';
  let mapStarted = false;
  const cache = new Map<string, Promise<ModelData>>();

  const showMap = () => {
    view.hidden = true;
    mapEl.hidden = false;
    pickHint.hidden = false;
    current = '';
    pickButtons.forEach((b) => { b.setAttribute('aria-pressed', 'false'); b.parentElement!.classList.remove('is-selected'); });
    dialog.querySelectorAll<HTMLElement>('[data-model-info]').forEach((el) => (el.hidden = true));
    if (!mapStarted) {
      mapStarted = true;
      const list = dialog.querySelector<HTMLElement>('.model__places');
      initProjectMap(mapEl, points.filter((p) => ids.has(p.id)), list, { onSelect: select, freeScroll: true });
    }
  };

  const onView = ({ northDeg, metersPer100px }: { northDeg: number; metersPer100px: number }) => {
    compass.style.transform = `rotate(${northDeg}deg)`;
    const meters = NICE.find((m) => (m / metersPer100px) * 100 >= 70) ?? NICE.at(-1)!;
    scaleBar.style.width = `${Math.round((meters / metersPer100px) * 100)}px`;
    scaleLabel.textContent = meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
  };

  async function select(id: string) {
    if (!ids.has(id)) return;
    current = id;
    pickButtons.forEach((b) => {
      const on = b.dataset.modelPick === id;
      b.setAttribute('aria-pressed', String(on));
      b.parentElement!.classList.toggle('is-selected', on); // vypadá jako aktivní řádek u mapy projektů
    });
    dialog!.querySelectorAll<HTMLElement>('[data-model-info]').forEach((el) => (el.hidden = el.dataset.modelInfo !== id));
    // legenda podle druhu modelu (hory / město)
    const kind = pickButtons.find((b) => b.dataset.modelPick === id)?.dataset.modelKind ?? 'mountain';
    dialog!.querySelectorAll<HTMLElement>('[data-model-legend]').forEach((el) => (el.hidden = el.dataset.modelLegend !== kind));
    view.hidden = false;
    mapEl.hidden = true;
    pickHint.hidden = true;
    status.textContent = status.dataset.loading!;
    view.setAttribute('aria-busy', 'true'); // kurzor načítání, než se model dočte
    try {
      if (!cache.has(id)) cache.set(id, fetch(`${base}${id}.json`).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<ModelData>;
      }));
      const [{ ModelViewer }, data] = await Promise.all([import('./model-viewer'), cache.get(id)!]);
      if (current !== id) return; // mezitím vybráno jiné místo
      if (!viewer) {
        const toolbar = q<HTMLElement>('.model__toolbar');
        viewer = new ModelViewer(canvas, {
          onView,
          insetTop: () => toolbar.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top,
        });
        bindControls(viewer);
        new ResizeObserver(() => viewer!.resize()).observe(canvas);
      }
      viewer.load(data);
      viewer.resize();
      status.textContent = '';
      canvas.focus({ preventScroll: true });
    } catch (err) {
      cache.delete(id);
      status.textContent = status.dataset.error!;
      console.warn('Model se nenačetl:', err);
    } finally {
      if (current === id) view.removeAttribute('aria-busy');
    }
  }

  function bindControls(v: ModelViewer) {
    dialog!.querySelectorAll<HTMLButtonElement>('[data-model-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.modelAction;
        if (action === 'rotate-left') v.rotate(-45);
        else if (action === 'rotate-right') v.rotate(45);
        else if (action === 'zoom-in') v.zoomBy(1.3);
        else if (action === 'zoom-out') v.zoomBy(1 / 1.3);
        else if (action === 'reset') v.reset();
        else if (action === 'contours') {
          v.showContours = !v.showContours;
          btn.setAttribute('aria-pressed', String(v.showContours));
          v.render();
        }
      });
    });

    // tažení: otáčení a naklonění; pravé tlačítko nebo Shift posouvá; dva prsty přibližují
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    let mode: 'orbit' | 'pan' = 'orbit';
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      mode = e.button === 2 || e.shiftKey ? 'pan' : 'orbit';
      if (pointers.size === 2) pinch = distance();
    });
    const distance = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const midpoint = () => {
      const [a, b] = [...pointers.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    canvas.addEventListener('pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      if (pointers.size === 1) {
        const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
        if (mode === 'pan') v.pan(dx, dy);
        else {
          v.rotate(-dx * 0.35);
          v.tilt(dy * 0.25);
        }
      } else if (pointers.size === 2) {
        const before = midpoint();
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const after = midpoint();
        const rect = canvas.getBoundingClientRect();
        const d = distance();
        if (pinch) v.zoomBy(d / pinch, after.x - rect.left, after.y - rect.top);
        v.pan(after.x - before.x, after.y - before.y);
        pinch = d;
        return;
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    const end = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinch = 0;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      v.zoomBy(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
    }, { passive: false });
    canvas.addEventListener('dblclick', () => v.reset());
    canvas.addEventListener('keydown', (e) => {
      const keys: Record<string, () => void> = {
        ArrowLeft: () => v.rotate(-15),
        ArrowRight: () => v.rotate(15),
        ArrowUp: () => v.tilt(5),
        ArrowDown: () => v.tilt(-5),
        '+': () => v.zoomBy(1.25),
        '=': () => v.zoomBy(1.25),
        '-': () => v.zoomBy(1 / 1.25),
        '0': () => v.reset(),
      };
      const fn = keys[e.key];
      if (!fn) return;
      e.preventDefault();
      fn();
    });
    // barvy popisků se berou z motivu
    document.addEventListener('themechange', () => v.render());
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => v.render());
  }

  pickButtons.forEach((b) => b.addEventListener('click', () => select(b.dataset.modelPick!)));
  q<HTMLButtonElement>('[data-model-back]').addEventListener('click', showMap);
  q<HTMLButtonElement>('[data-model-close]').addEventListener('click', () => dialog.close());
  // klik na pozadí mimo modal zavře
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    document.documentElement.style.removeProperty('overflow');
    openBtn.focus({ preventScroll: true });
  });

  openBtn.addEventListener('click', () => {
    document.documentElement.style.overflow = 'hidden';
    dialog.showModal();
    if (!current) showMap();
  });
}
