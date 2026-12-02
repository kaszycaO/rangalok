/** Stops iOS gestures that would interrupt play: pinch, double-tap zoom, loupe and the context menu. */
export function blockBrowserGestures(): void {
  const prevent = (event: Event): void => event.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart']) {
    document.addEventListener(type, prevent, { passive: false });
  }
  document.addEventListener('touchmove', prevent, { passive: false });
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
    button.addEventListener('click', () => {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    });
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
