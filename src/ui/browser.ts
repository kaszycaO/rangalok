/** Stops iOS gestures that would interrupt play: pinch, double-tap zoom, loupe and the context menu. */
export function blockBrowserGestures(): void {
  const prevent = (event: Event): void => event.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart']) {
    document.addEventListener(type, prevent, { passive: false });
  }
  document.addEventListener('touchmove', prevent, { passive: false });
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

/** Offers a button that turns the screen, where the browser is able to do it. */
export function setupRotateButton(button: HTMLButtonElement): void {
  const orientation = screen.orientation as LockableOrientation | undefined;
  button.hidden = !document.fullscreenEnabled || typeof orientation?.lock !== 'function';
  button.addEventListener('click', () => void enterLandscapeFullscreen());
}

const HINT_KEY = 'garlic-girl:install-hint-closed';

/** Android gets a fullscreen button; iOS without fullscreen support gets a one-time install hint. */
export function setupFullscreen(button: HTMLButtonElement, hint: HTMLElement): void {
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
    closed = localStorage.getItem(HINT_KEY) === '1';
  } catch {
    // Private mode may forbid storage: show the hint every time.
  }
  hint.hidden = closed;
  hint.querySelector('button')!.addEventListener('click', () => {
    hint.hidden = true;
    try {
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      // Nothing to remember.
    }
  });
}
