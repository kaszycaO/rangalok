import type { Action, InputState } from '../core/input';

export interface TouchControls {
  setVisible(visible: boolean): void;
  setInteractVisible(visible: boolean): void;
  /** Only once she has the dash. */
  setDashVisible(visible: boolean): void;
  /** Buttons of the Multiplayer: Błękit and Zmień, once bought, and Blok, with the Miecz in her hand. */
  setActionVisible(action: 'vanish' | 'swap' | 'block', visible: boolean): void;
  /** cooldown: 1 right after a breath, 0 when ready. */
  setBreath(available: boolean, cooldown: number): void;
  /** The picture of the attack in her hand; null for the Czosnek. */
  setAttackIcon(key: string | null, build?: () => HTMLElement): void;
  /** What Interakcja does here, read off its button (Kup, Wskrześ, Postaw…); null for the plain one. */
  setInteractLook(look: InteractLook | null): void;
  /** The attack Zmień switches to. */
  setSwapLabel(text: string): void;
  /** Seconds until Błękit is back, or null when it is ready. */
  setVanishWait(seconds: number | null): void;
  /** The same of the Blok. */
  setBlockWait(seconds: number | null): void;
  /** Drops every active touch, e.g. when the game pauses. */
  reset(): void;
}

export interface InteractLook {
  label: string;
  /** An icon of assets/ui. */
  icon: string;
  /** Wskrześ: held, its progress fills the button from below. */
  hold?: number;
  revive?: boolean;
}

const PLAIN_INTERACT: InteractLook = { label: 'Interakcja', icon: 'hello' };

/** DOM buttons over the canvas: they follow safe areas and stay sharp at any zoom. */
export function createTouchControls(root: HTMLElement, input: InputState): TouchControls {
  const supported = matchMedia('(any-pointer: coarse)').matches;
  // Until a game starts there is nothing to steer.
  root.hidden = true;
  const dpad = root.querySelector<HTMLElement>('#dpad')!;
  const interact = root.querySelector<HTMLButtonElement>('[data-action="interact"]')!;
  const breath = root.querySelector<HTMLButtonElement>('[data-action="breath"]')!;
  const dash = root.querySelector<HTMLButtonElement>('[data-action="dash"]')!;
  const swapLabel = root.querySelector<HTMLElement>('[data-action="swap"] .label')!;
  const vanishWait = root.querySelector<HTMLElement>('[data-action="vanish"] .wait')!;
  const blockWait = root.querySelector<HTMLElement>('[data-action="block"] .wait')!;
  const showWait = (node: HTMLElement, seconds: number | null): void => {
    const text = seconds === null ? '' : String(Math.ceil(seconds));
    if (node.textContent !== text) node.textContent = text;
  };
  let interactLook = '';
  let attackIcon: string | null = null;
  const releases = new Set<() => void>();
  const actionReleases = new Map<Action, () => void>();
  let breathLook = '';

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
    actionReleases.set(action, release);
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
    setVisible(visible) {
      root.hidden = !supported || !visible;
      if (!visible) for (const release of releases) release();
    },
    setInteractVisible(visible) {
      if (interact.hidden === !visible) return;
      interact.hidden = !visible;
      // A hidden button never hears the finger lift.
      if (!visible) actionReleases.get('interact')!();
    },
    setDashVisible(visible) {
      if (dash.hidden === !visible) return;
      dash.hidden = !visible;
      if (!visible) actionReleases.get('dash')!();
    },
    setActionVisible(action, visible) {
      const button = root.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
      if (!button || button.hidden === !visible) return;
      button.hidden = !visible;
      if (!visible) actionReleases.get(action)?.();
    },
    setBreath(available, cooldown) {
      const look = `${available}/${Math.ceil(cooldown * 50)}`;
      if (look === breathLook) return;
      breathLook = look;
      // Not the disabled attribute: it would swallow the event that releases a held button.
      breath.setAttribute('aria-disabled', String(!available || cooldown > 0));
      breath.style.setProperty('--cooldown', `${cooldown * 360}deg`);
    },
    setAttackIcon(key, build) {
      if (key === attackIcon) return;
      attackIcon = key;
      breath.querySelector('.attack-icon')?.remove();
      breath.querySelector<HTMLElement>('.icon')!.hidden = key !== null;
      if (key === null || !build) return;
      const icon = build();
      icon.classList.add('attack-icon');
      breath.append(icon);
    },
    setInteractLook(look) {
      const shown = look ?? PLAIN_INTERACT;
      const key = JSON.stringify(shown);
      if (key === interactLook) return;
      interactLook = key;
      interact.setAttribute('aria-label', shown.label);
      interact.querySelector('.label')!.textContent = shown.label;
      const image = interact.querySelector<HTMLImageElement>('.icon')!;
      const source = `assets/ui/${shown.icon}.png`;
      if (image.getAttribute('src') !== source) image.setAttribute('src', source);
      interact.classList.toggle('context', look !== null && !look.revive);
      interact.classList.toggle('revive', Boolean(look?.revive));
      interact.style.setProperty('--hold', `${Math.round((shown.hold ?? 0) * 100)}%`);
    },
    setSwapLabel(text) {
      if (swapLabel.textContent !== text) swapLabel.textContent = text;
    },
    setVanishWait: (seconds) => showWait(vanishWait, seconds),
    setBlockWait: (seconds) => showWait(blockWait, seconds),
    reset() {
      for (const release of releases) release();
    },
  };
}
