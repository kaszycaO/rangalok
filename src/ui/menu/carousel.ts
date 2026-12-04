import { create } from '../dom';
import { button } from './kit';

export interface Carousel {
  element: HTMLElement;
  go: (index: number) => void;
  /** Arrows turn the cards. */
  onKey: (event: KeyboardEvent) => boolean;
}

const SWIPE = 50;

/** Full-screen cards turned sideways: arrows, swipes and the keyboard. */
export function carousel(slides: HTMLElement[], start: number, names: { previous: string; next: string }, onChange: (index: number) => void): Carousel {
  let index = Math.min(slides.length - 1, Math.max(0, start));
  const track = create('div', { className: 'carousel-track' }, ...slides);
  const previous = button(null, { icon: 'back', label: names.previous, className: 'carousel-arrow previous', onClick: () => go(index - 1) });
  const next = button(null, { icon: 'next', label: names.next, className: 'carousel-arrow next', onClick: () => go(index + 1) });
  const element = create('div', { className: 'carousel' }, track, previous, next);

  const show = (animate: boolean): void => {
    track.classList.toggle('still', !animate);
    track.style.transform = `translateX(${-index * 100}%)`;
    slides.forEach((slide, at) => (slide.inert = at !== index));
    previous.classList.toggle('faint', index === 0);
    next.classList.toggle('faint', index === slides.length - 1);
  };
  const go = (to: number): void => {
    const target = Math.min(slides.length - 1, Math.max(0, to));
    if (target === index) return;
    // Focus in a card turned away would be lost with it.
    const lost = slides[index]!.contains(document.activeElement);
    index = target;
    show(true);
    onChange(index);
    if (lost) (slides[index]!.querySelector<HTMLElement>('.ui-main') ?? next).focus({ preventScroll: true });
  };

  let swipe: { pointer: number; x: number } | null = null;
  track.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse') swipe = { pointer: event.pointerId, x: event.clientX };
  });
  track.addEventListener('pointerup', (event) => {
    if (swipe?.pointer !== event.pointerId) return;
    const moved = event.clientX - swipe.x;
    swipe = null;
    if (Math.abs(moved) >= SWIPE) go(index + (moved < 0 ? 1 : -1));
  });
  track.addEventListener('pointercancel', () => (swipe = null));

  show(false);
  return {
    element,
    go,
    onKey: (event) => {
      if (event.code !== 'ArrowLeft' && event.code !== 'ArrowRight') return false;
      const forward = event.code === 'ArrowRight';
      go(index + (forward ? 1 : -1));
      // The way on is the main button of the new card; a locked card has only the arrow.
      const target = slides[index]?.querySelector<HTMLElement>('.ui-main') ?? (forward ? next : previous);
      target.focus({ preventScroll: true });
      return true;
    },
  };
}
