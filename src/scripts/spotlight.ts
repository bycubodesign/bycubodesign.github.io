/**
 * Světlo pod kurzorem pro prvky .spot: jeden společný posluchač, jen zapisuje
 * polohu kurzoru do CSS proměnných (--mx, --my) prvku, nad kterým je myš.
 */
let frame = 0;
let pending: { el: HTMLElement; x: number; y: number } | null = null;

const flush = () => {
  frame = 0;
  if (!pending) return;
  pending.el.style.setProperty('--mx', `${pending.x}px`);
  pending.el.style.setProperty('--my', `${pending.y}px`);
  pending = null;
};

document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const el = (e.target as Element | null)?.closest<HTMLElement>('.spot');
  if (!el) return;
  const r = el.getBoundingClientRect();
  pending = { el, x: e.clientX - r.left, y: e.clientY - r.top };
  if (!frame) frame = requestAnimationFrame(flush);
}, { passive: true });
