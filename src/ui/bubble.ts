/** Where the bubble points, in CSS pixels of the screen. */
export interface ScreenPoint {
  x: number;
  y: number;
}

const MIN_TIME = 2200;
const TIME_PER_LETTER = 50;
/** Movement smaller than this, in CSS pixels, leaves the bubble where it is. */
const STILL = 6;

const follow = (from: number, to: number): number => Math.min(to + STILL, Math.max(to - STILL, from));

/** One speech bubble at a time, above a character, without stopping the game. */
export class SpeechBubble {
  private readonly root: HTMLElement;
  private left = 0;
  /** Where it was drawn last; null right after it appears. */
  private drawn: ScreenPoint | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  get visible(): boolean {
    return this.left > 0;
  }

  say(text: string): void {
    this.root.textContent = text;
    this.drawn = null;
    this.left = MIN_TIME + text.length * TIME_PER_LETTER;
  }

  update(deltaMs: number, { x, y }: ScreenPoint): void {
    if (this.left <= 0) return;
    this.left -= deltaMs;
    this.root.hidden = this.left <= 0;
    if (this.root.hidden) return;
    const { offsetWidth, offsetHeight } = this.root;
    const half = offsetWidth / 2 + 8;
    const clampedX = Math.min(window.innerWidth - half, Math.max(half, x));
    const clampedY = Math.max(offsetHeight + 8, y);
    // It ignores the small trembling between the heroine and the camera, and stands on whole screen pixels:
    // moving text by fractions of a pixel blurs it.
    const last = this.drawn ?? { x: clampedX, y: clampedY };
    this.drawn = { x: follow(last.x, clampedX), y: follow(last.y, clampedY) };
    const ratio = window.devicePixelRatio || 1;
    const snap = (value: number): number => Math.round(value * ratio) / ratio;
    this.root.style.transform = `translate(${snap(this.drawn.x - offsetWidth / 2)}px, ${snap(this.drawn.y - offsetHeight)}px)`;
  }

  clear(): void {
    this.left = 0;
    this.root.hidden = true;
  }

  remove(): void {
    this.root.remove();
  }
}
