/** Less motion for those who ask for it: in the system, or in Ustawienia → Obraz, which goes first. */
const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** What she has chosen; null follows the system. */
let chosen: { shake: boolean | null; fewFlashes: boolean | null } = { shake: null, fewFlashes: null };

/** Of the system alone: things that move by themselves. */
export const calmMotion = (): boolean => still?.matches ?? false;
/** May the screen shake. */
export const mayShake = (): boolean => chosen.shake ?? !calmMotion();
/** May the whole screen, or a vampire, flash in white. */
export const mayFlash = (): boolean => !(chosen.fewFlashes ?? calmMotion());

const mark = (): void => void document.documentElement.classList.toggle('few-flashes', !mayFlash());
still?.addEventListener('change', mark);

export function setCalm(next: typeof chosen): void {
  chosen = next;
  mark();
}
