import { clashes, type TouchLayout, type TouchPlace } from '../core/touchLayout';
import { create } from './dom';
import { button } from './menu/kit';

/** Puts each moved button in its place, and the others back where the game has them. */
export function applyLayout(controls: HTMLElement, layout: TouchLayout): void {
  const put = (node: HTMLElement, place: TouchPlace): void => {
    const point = layout[place];
    node.classList.toggle('placed', Boolean(point));
    if (!point) return;
    node.style.setProperty('--x', String(point.x));
    node.style.setProperty('--y', String(point.y));
  };
  for (const node of controls.querySelectorAll<HTMLElement>('[data-place]')) put(node, node.dataset['place'] as TouchPlace);
  // The button of the Pingi belongs to the HUD of a match, which comes and goes.
  const { style, classList } = document.documentElement;
  classList.toggle('wheel-placed', Boolean(layout.wheel));
  if (layout.wheel) {
    style.setProperty('--wheel-x', String(layout.wheel.x));
    style.setProperty('--wheel-y', String(layout.wheel.y));
  }
}

/**
 * Every button of the touch screen at once, over a dark screen: dragged, each stays where it is let go. The real
 * buttons, so what she sees is what she gets; the game does not hear them meanwhile.
 */
export function arrangeButtons(controls: HTMLElement, layout: TouchLayout, onDone: (layout: TouchLayout | null) => void): void {
  let current: TouchLayout = { ...layout };
  const status = create('p', { role: 'status' });
  const wheel = create('div', { className: 'button arrange-wheel', ariaLabel: 'Pingi i emotki' }, create('img', { className: 'icon', src: 'assets/ui/pin.png', alt: '' }));
  wheel.dataset['place'] = 'wheel';
  controls.append(wheel);
  const places = [...controls.querySelectorAll<HTMLElement>('[data-place]')];

  const draw = (): void => {
    applyLayout(controls, current);
    const shown = places.filter((node) => getComputedStyle(node).display !== 'none');
    const over = clashes(shown.map((node) => [node.dataset['place']!, node.getBoundingClientRect()] as const));
    for (const node of places) node.classList.toggle('clash', over.has(node.dataset['place']!));
    status.textContent = over.size > 0 ? 'Czerwone przyciski nachodzą na siebie.' : 'Przeciągnij przyciski tam, gdzie ci wygodnie.';
    status.classList.toggle('bad', over.size > 0);
  };

  let drag: { pointer: number; node: HTMLElement; dx: number; dy: number; before: TouchLayout } | null = null;
  const onPointer = (event: PointerEvent): void => {
    // Before the buttons themselves, so nothing jumps.
    event.stopPropagation();
    event.preventDefault();
    if (event.type === 'pointerdown') {
      const node = (event.target as Element).closest<HTMLElement>('[data-place]');
      if (!node || drag) return;
      const box = node.getBoundingClientRect();
      drag = { pointer: event.pointerId, node, dx: box.left + box.width / 2 - event.clientX, dy: box.top + box.height / 2 - event.clientY, before: current };
      node.classList.add('dragged');
      return;
    }
    if (!drag || event.pointerId !== drag.pointer) return;
    const { node, dx, dy, before } = drag;
    if (event.type === 'pointermove') {
      const part = (at: number, whole: number): number => Math.min(1, Math.max(0, at / whole));
      current = { ...current, [node.dataset['place']!]: { x: part(event.clientX + dx, innerWidth), y: part(event.clientY + dy, innerHeight) } };
    } else {
      // Kept as it lies, held inside the screen by the styles; over „Zapisz” she could not save.
      const box = node.getBoundingClientRect();
      if (clashes([['bar', veil.firstElementChild!.getBoundingClientRect()], ['button', box]]).size > 0) current = before;
      else if (node.classList.contains('placed')) current = { ...current, [node.dataset['place']!]: { x: (box.left + box.width / 2) / innerWidth, y: (box.top + box.height / 2) / innerHeight } };
      node.classList.remove('dragged');
      drag = null;
    }
    draw();
  };
  const onStart = (event: PointerEvent): void => {
    if (controls.contains(event.target as Node)) onPointer(event);
  };
  const onMove = (event: PointerEvent): void => {
    if (drag) onPointer(event);
  };
  const onKey = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (event.code === 'Escape') close(null);
  };
  const close = (result: TouchLayout | null): void => {
    window.removeEventListener('pointerdown', onStart, true);
    for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const) window.removeEventListener(type, onMove, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', draw);
    for (const node of places) node.classList.remove('clash', 'dragged');
    wheel.remove();
    veil.remove();
    controls.classList.remove('arranging');
    applyLayout(controls, result ?? layout);
    onDone(result);
  };
  const veil = create(
    'div',
    { className: 'arrange' },
    create(
      'div',
      { className: 'arrange-bar' },
      status,
      create(
        'div',
        { className: 'arrange-row' },
        button('Anuluj', { className: 'quiet', onClick: () => close(null) }),
        button('Domyślne', {
          className: 'quiet',
          onClick: () => {
            current = {};
            draw();
          },
        }),
        button('Zapisz', { kind: 'main', onClick: () => close(current) }),
      ),
    ),
  );
  veil.setAttribute('role', 'dialog');
  veil.setAttribute('aria-label', 'Rozłożenie przycisków');
  document.body.append(veil);
  controls.classList.add('arranging');
  window.addEventListener('pointerdown', onStart, true);
  for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const) window.addEventListener(type, onMove, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', draw);
  draw();
}
