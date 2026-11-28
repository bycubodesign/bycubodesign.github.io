/**
 * Hlavička: plná výplň až po odscrollování a výška hlavičky do CSS (--header-h),
 * aby úvodní mapa mohla začínat až pod průhlednou hlavičkou.
 */
let header: HTMLElement | null = null;
let frame = 0;

const update = () => {
  frame = 0;
  header?.classList.toggle('is-scrolled', window.scrollY > 8);
};

const resizeObserver = new ResizeObserver(([entry]) => {
  document.documentElement.style.setProperty('--header-h', `${Math.round(entry.borderBoxSize[0].blockSize)}px`);
});

window.addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });

export function initHeader() {
  resizeObserver.disconnect();
  header = document.querySelector<HTMLElement>('[data-header]');
  if (!header) return;
  resizeObserver.observe(header);
  update();
}
