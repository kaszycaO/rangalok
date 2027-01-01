/** How much bigger than drawn the menus and the HUD are: pages of a fixed size would be lost on a large monitor. */

/** The layout for computers was drawn for windows of about this size… */
const DRAWN = { width: 1536, height: 864 } as const;
/** …and needs at least this much to fit. */
const LEAST = { width: 1280, height: 720 } as const;
/** A phone held sideways has a layout of its own, as large as it can be. */
const PHONE_HEIGHT = 500;

/** `size`: Wielkość interfejsu in %. Never so large that something would not fit. */
export function scaleFor(width: number, height: number, size: number): number {
  if (height <= PHONE_HEIGHT || width <= PHONE_HEIGHT) return 1;
  const own = Math.min(2, Math.max(1, Math.floor(Math.min(width / DRAWN.width, height / DRAWN.height) * 4) / 4));
  const most = Math.max(1, Math.min(width / LEAST.width, height / LEAST.height));
  return Math.floor(Math.min(most, own * (size / 100)) * 100) / 100;
}

let scale = 1;

/** The scale now: what the page says in its px, divided by it, is what the styles of a scaled part take. */
export const uiScale = (): number => scale;

/** Whether the size can be changed on this screen at all. */
export const canScale = (): boolean => window.innerHeight > PHONE_HEIGHT && window.innerWidth > PHONE_HEIGHT;

export function applyScale(size: number): void {
  scale = scaleFor(window.innerWidth, window.innerHeight, size);
  document.documentElement.style.setProperty('--ui-scale', String(scale));
}
