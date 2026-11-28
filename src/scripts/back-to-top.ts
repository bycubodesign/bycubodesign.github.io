/** Tlačítko „nahoru“: viditelné po odscrollování o víc než jednu výšku okna. */
let button: HTMLButtonElement | null = null;
let frame = 0;

const update = () => {
  frame = 0;
  button?.classList.toggle('is-visible', window.scrollY > window.innerHeight);
};

window.addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });

export function initBackToTop() {
  button = document.querySelector<HTMLButtonElement>('[data-to-top]');
  if (!button) return;
  button.addEventListener('click', () => {
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'instant' });
    // fokus na začátek stránky, ať klávesnice pokračuje odtud
    document.querySelector<HTMLElement>('.brand')?.focus({ preventScroll: true });
  });
  update();
}
