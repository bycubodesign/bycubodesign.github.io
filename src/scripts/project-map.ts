/**
 * Mapa projektů: MapLibre GL + OpenFreeMap (bez API klíče) + stínovaný reliéf z Terrain Tiles.
 * Knihovna se načte až ve chvíli, kdy se mapa blíží do zorného pole.
 *
 * Mapa přežívá přepnutí jazyka (transition:persist), proto se při každém načtení
 * stránky jen aktualizují odkazy bodů a propojení se seznamem.
 */
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';

export interface MapPoint {
  id: string;
  title: string;
  label: string;
  href: string;
  lat: number;
  lon: number;
}

const STYLES = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const;

const HILLSHADE = {
  light: { shadow: '#8e959c', highlight: '#ffffff', accent: '#b9bec3', exaggeration: 0.55 },
  dark: { shadow: '#000000', highlight: '#5a6168', accent: '#2a2e32', exaggeration: 0.6 },
} as const;

type Theme = keyof typeof STYLES;

const currentTheme = (): Theme => {
  const set = document.documentElement.dataset.theme;
  if (set === 'light' || set === 'dark') return set;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

interface Controller {
  update(points: MapPoint[], list: HTMLElement | null): void;
}
const controllers = new WeakMap<HTMLElement, Controller>();

function addRelief(map: MapLibreMap, theme: Theme) {
  if (map.getSource('terrain')) return;
  map.addSource('terrain', {
    type: 'raster-dem',
    tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
    encoding: 'terrarium',
    tileSize: 256,
    maxzoom: 12,
    attribution: 'Terrain Tiles (Mapzen, AWS Open Data)',
  });
  const c = HILLSHADE[theme];
  map.addLayer(
    {
      id: 'relief',
      type: 'hillshade',
      source: 'terrain',
      paint: {
        'hillshade-shadow-color': c.shadow,
        'hillshade-highlight-color': c.highlight,
        'hillshade-accent-color': c.accent,
        'hillshade-exaggeration': c.exaggeration,
        'hillshade-illumination-direction': 315,
      },
    },
    map.getLayer('waterway') ? 'waterway' : undefined,
  );
}

export interface MapOptions {
  /** Klik na bod nevede na stránku projektu, ale zavolá funkci (modal s 3D modely). */
  onSelect?: (id: string) => void;
  /** Kolečko myši přibližuje i bez Ctrl (mapa v modalu nemusí ustupovat scrollu stránky). */
  freeScroll?: boolean;
}

export function initProjectMap(container: HTMLElement, points: MapPoint[], list: HTMLElement | null, options: MapOptions = {}) {
  const existing = controllers.get(container);
  if (existing) {
    existing.update(points, list);
    return;
  }

  let markers = new Map<string, HTMLAnchorElement>();
  let pending = { points, list };
  let ready = false;

  const bindList = (items: HTMLElement | null) => {
    items?.querySelectorAll<HTMLElement>('[data-id]').forEach((item) => {
      const marker = markers.get(item.dataset.id!);
      if (!marker) return;
      const on = () => { marker.classList.add('is-active'); item.classList.add('is-active'); };
      const off = () => { marker.classList.remove('is-active'); item.classList.remove('is-active'); };
      item.addEventListener('mouseenter', on);
      item.addEventListener('mouseleave', off);
      item.addEventListener('focusin', on);
      item.addEventListener('focusout', off);
      marker.onmouseenter = on;
      marker.onmouseleave = off;
    });
  };

  const apply = (next: typeof pending) => {
    for (const p of next.points) {
      const marker = markers.get(p.id);
      if (!marker) continue;
      marker.href = p.href;
      marker.setAttribute('aria-label', `${p.title} – ${p.label}`);
    }
    bindList(next.list);
  };

  controllers.set(container, {
    update(nextPoints, nextList) {
      const next = { points: nextPoints, list: nextList };
      if (ready) apply(next);
      else pending = next;
    },
  });

  const start = async () => {
    // Styly MapLibre jsou v ProjectMap.astro (staticky), aby přežily výměnu stránky
    const { default: maplibregl } = await import('maplibre-gl');

    let theme = currentTheme();
    const map = new maplibregl.Map({
      container,
      style: STYLES[theme],
      bounds: boundsOf(points),
      fitBoundsOptions: { padding: 80 },
      attributionControl: { compact: true },
      cooperativeGestures: !options.freeScroll,
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('style.load', () => {
      addRelief(map, theme);
      muteLabels(map);
    });

    markers = new Map();
    for (const p of points) {
      const el = document.createElement('a');
      el.className = 'map-marker';
      el.href = p.href;
      el.dataset.id = p.id;
      el.tabIndex = -1; // klávesnicí se projekty vybírají v seznamu vedle mapy
      el.innerHTML = `<span class="map-marker__dot"></span><span class="map-marker__label">${escapeHtml(p.title)}</span>`;
      if (options.onSelect) {
        el.addEventListener('click', (e) => {
          e.preventDefault();
          options.onSelect!(p.id);
        });
      }
      new maplibregl.Marker({ element: el, anchor: 'left', offset: [-6, 0] }).setLngLat([p.lon, p.lat]).addTo(map);
      markers.set(p.id, el);
    }
    ready = true;
    apply(pending);

    const onTheme = () => {
      const next = currentTheme();
      if (next === theme) return;
      theme = next;
      map.setStyle(STYLES[theme] as unknown as StyleSpecification);
    };
    document.addEventListener('themechange', onTheme);
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', onTheme);
    container.dataset.ready = 'true';
  };

  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        start().catch((err) => console.warn('Mapa se nenačetla:', err));
      }
    },
    { rootMargin: '400px' },
  );
  io.observe(container);
}

/** Popisky podkladové mapy ztlumit, aby vynikly body projektů a míst. */
function muteLabels(map: MapLibreMap) {
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.type !== 'symbol') continue;
    map.setPaintProperty(layer.id, 'text-opacity', 0.4);
    map.setPaintProperty(layer.id, 'icon-opacity', 0.3);
  }
}

function boundsOf(points: { lat: number; lon: number }[]): [[number, number], [number, number]] {
  const lons = points.map((p) => p.lon), lats = points.map((p) => p.lat);
  return [
    [Math.min(...lons) - 1.5, Math.min(...lats) - 1],
    [Math.max(...lons) + 1.5, Math.max(...lats) + 1],
  ];
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
