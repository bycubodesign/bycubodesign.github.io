/// <reference lib="webworker" />
/** Web Worker pro vrstevnice v hero: stáhne a naparsuje cesty a kreslí do OffscreenCanvas. */
import { ContourRenderer, type Colors, type ContourPhase, type Layout } from './contour-renderer';

type Message =
  | { type: 'init'; canvases: OffscreenCanvas[]; url: string }
  | { type: 'layout'; layout: Layout }
  | { type: 'colors'; colors: Colors }
  | { type: 'draw'; canvas: number; phase: number };

let renderer: ContourRenderer | null = null;

self.onmessage = async (e: MessageEvent<Message>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    renderer = new ContourRenderer(msg.canvases);
    const data = (await fetch(msg.url).then((r) => r.json())) as { phases: ContourPhase[] };
    renderer.setPhases(data.phases);
    (self as unknown as Worker).postMessage({ type: 'ready', phases: data.phases.length });
    return;
  }
  if (!renderer) return;
  if (msg.type === 'layout') renderer.setLayout(msg.layout);
  else if (msg.type === 'colors') renderer.setColors(msg.colors);
  else if (msg.type === 'draw') renderer.draw(msg.canvas, msg.phase);
};
