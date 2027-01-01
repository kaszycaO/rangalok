/** Stops iOS gestures that would interrupt play: pinch, double-tap zoom, loupe and the context menu. */
export function blockBrowserGestures(): void {
  const prevent = (event: Event): void => {
    // Text fields need them to paste a code or a password.
    if (event.target instanceof HTMLInputElement) return;
    // Who sees less may enlarge the menus; the game itself is steered with those fingers.
    if (event.type.startsWith('gesture') && event.target instanceof Element && event.target.closest('#screen')) return;
    event.preventDefault();
  };
  for (const type of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart']) {
    document.addEventListener(type, prevent, { passive: false });
  }
  document.addEventListener(
    'touchmove',
    (event) => {
      // Menus may be longer than a small phone screen, and so may the window of Ulepszenia in the HUD of a match.
      if (!(event.target as Element).closest('#screen, .fh-ups-list')) event.preventDefault();
    },
    { passive: false },
  );
}

// Not in TypeScript's DOM types: Safari does not implement it.
type LockableOrientation = ScreenOrientation & { lock?: (orientation: 'landscape') => Promise<void> };

async function enterLandscapeFullscreen(): Promise<void> {
  try {
    // Browsers allow the orientation lock only in fullscreen.
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    await (screen.orientation as LockableOrientation).lock?.('landscape');
  } catch {
    // Refused: the player can still rotate the phone by hand.
  }
}

/** A switch for the settings, where the browser can go fullscreen. */
export function fullscreenSwitch(): { on: () => boolean; toggle: () => void } | null {
  if (!document.fullscreenEnabled) return null;
  return {
    on: () => document.fullscreenElement !== null,
    toggle: () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else void enterLandscapeFullscreen();
    },
  };
}

/** Offers a button that turns the screen, where the browser is able to do it. */
export function setupRotateButton(button: HTMLButtonElement): void {
  const orientation = screen.orientation as LockableOrientation | undefined;
  button.hidden = !document.fullscreenEnabled || typeof orientation?.lock !== 'function';
  button.addEventListener('click', () => void enterLandscapeFullscreen());
}

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Keys of `storage` under `prefix`, so builds on one site (/garlic/, /garlic-test/) keep apart saves of accounts that share an id. */
export function prefixedStorage(storage: KeyValueStorage, prefix: string): KeyValueStorage {
  if (prefix === '') return storage;
  return {
    getItem: (key) => storage.getItem(prefix + key),
    setItem: (key, value) => storage.setItem(prefix + key, value),
    removeItem: (key) => storage.removeItem(prefix + key),
  };
}

/** Reading localStorage itself may throw when the browser blocks storage. */
export function getStorage(): KeyValueStorage | null {
  try {
    return prefixedStorage(window.localStorage, __STORAGE_PREFIX__);
  } catch {
    return null;
  }
}

const HINT_KEY = 'garlic-girl:install-hint-closed';

/** Android gets a fullscreen button; iOS without fullscreen support gets a one-time install hint. */
export function setupFullscreen(button: HTMLButtonElement, hint: HTMLElement, storage: KeyValueStorage | null): void {
  const touch = matchMedia('(any-pointer: coarse)').matches;
  const installed =
    matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  if (!touch || installed) return;

  if (document.fullscreenEnabled) {
    button.hidden = false;
    button.addEventListener('click', () => void enterLandscapeFullscreen());
    document.addEventListener('fullscreenchange', () => {
      button.hidden = document.fullscreenElement !== null;
    });
    return;
  }
  let closed = false;
  try {
    closed = storage?.getItem(HINT_KEY) === '1';
  } catch {
    // Private mode may forbid storage: show the hint every time.
  }
  hint.hidden = closed;
  hint.querySelector('button')!.addEventListener('click', () => {
    hint.hidden = true;
    try {
      storage?.setItem(HINT_KEY, '1');
    } catch {
      // Nothing to remember.
    }
  });
}
