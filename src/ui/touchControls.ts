import type { Action, InputState } from '../core/input';

export interface TouchControls {
  setInteractVisible(visible: boolean): void;
  /** Drops every active touch, e.g. when the game pauses. */
  reset(): void;
}

/** DOM buttons over the canvas: they follow safe areas and stay sharp at any zoom. */
export function createTouchControls(root: HTMLElement, input: InputState): TouchControls {
  root.hidden = !matchMedia('(any-pointer: coarse)').matches;
  const dpad = root.querySelector<HTMLElement>('#dpad')!;
  const interact = root.querySelector<HTMLButtonElement>('[data-action="interact"]')!;
  const releases = new Set<() => void>();

  // One surface for both arrows, so a sliding thumb changes direction without lifting.
  let dpadPointer: number | null = null;
  const steer = (event: PointerEvent): void => {
    const box = dpad.getBoundingClientRect();
    const direction = event.clientX < box.left + box.width / 2 ? -1 : 1;
    input.setDirection('dpad', direction);
    paint(direction);
  };
  const paint = (direction: -1 | 0 | 1): void => {
    dpad.querySelector('[data-direction="left"]')!.classList.toggle('pressed', direction === -1);
    dpad.querySelector('[data-direction="right"]')!.classList.toggle('pressed', direction === 1);
  };
  const releaseDpad = (): void => {
    dpadPointer = null;
    input.setDirection('dpad', 0);
    paint(0);
  };
  releases.add(releaseDpad);
  dpad.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    dpadPointer = event.pointerId;
    dpad.setPointerCapture(event.pointerId);
    steer(event);
  });
  dpad.addEventListener('pointermove', (event) => {
    if (event.pointerId === dpadPointer) steer(event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    dpad.addEventListener(type, (event) => {
      if (event.pointerId === dpadPointer) releaseDpad();
    });
  }

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-action]')) {
    const action = button.dataset['action'] as Action;
    let pointer: number | null = null;
    const release = (): void => {
      pointer = null;
      input.release(action, 'touch');
      button.classList.remove('pressed');
    };
    releases.add(release);
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (pointer !== null) return;
      pointer = event.pointerId;
      button.setPointerCapture(event.pointerId);
      input.press(action, 'touch');
      button.classList.add('pressed');
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(type, (event) => {
        if (event.pointerId === pointer) release();
      });
    }
  }

  return {
    setInteractVisible(visible) {
      if (interact.hidden === !visible) return;
      interact.hidden = !visible;
    },
    reset() {
      for (const release of releases) release();
    },
  };
}
