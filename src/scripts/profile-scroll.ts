/**
 * Předěly svázané se scrollem (výškové profily a městské pásy).
 * Výškové profily: --reveal (0–1) podle polohy profilu v okně.
 * Dolů se profil kreslí zleva, nahoru se stahuje. Popisy míst se ukážou, až k nim čára dojde.
 * Jen čte polohu a zapisuje CSS proměnnou, a to jednou za snímek.
 */
let profiles: HTMLElement[] = [];
let strips: HTMLElement[] = [];
let marks: { el: HTMLElement; at: number }[][] = [];
let frame = 0;

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function update() {
  frame = 0;
  const vh = window.innerHeight;
  profiles.forEach((el, i) => {
    const rect = el.getBoundingClientRect();
    // 0 = horní hrana profilu na spodku okna, 1 = profil v horních 40 % okna
    const start = vh, end = vh * 0.4;
    const raw = Math.min(1, Math.max(0, (start - rect.top) / (start - end)));
    const progress = reduceMotion() ? 1 : raw;
    el.style.setProperty('--reveal', progress.toFixed(4));
    for (const m of marks[i]) {
      m.el.classList.toggle('is-on', progress >= m.at);
    }
  });
  // Městské pásy: 0 = pás vstupuje do okna zdola, 1 = opouští ho nahoře
  for (const el of strips) {
    const rect = el.getBoundingClientRect();
    if (rect.bottom < -50 || rect.top > vh + 50) continue;
    const progress = Math.min(1, Math.max(0, (vh - rect.top) / (vh + rect.height)));
    el.style.setProperty('--progress', progress.toFixed(4));
  }
}

const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };

export function initProfiles() {
  profiles = [...document.querySelectorAll<HTMLElement>('[data-profile]')];
  strips = [...document.querySelectorAll<HTMLElement>('[data-city-strip]')];
  marks = profiles.map((p) =>
    [...p.querySelectorAll<HTMLElement>('.mark')].map((el) => ({ el, at: parseFloat(el.style.getPropertyValue('--at')) || 0 })),
  );
  update();
}

window.addEventListener('scroll', schedule, { passive: true });
window.addEventListener('resize', schedule);
