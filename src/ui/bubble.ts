/** Where the bubble points, in CSS pixels of the screen. */
export interface ScreenPoint {
  x: number;
  y: number;
}

const MIN_TIME = 2200;
const TIME_PER_LETTER = 50;

/** One speech bubble at a time, above a character, without stopping the game. */
export class SpeechBubble {
  private readonly root: HTMLElement;
  private left = 0;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  get visible(): boolean {
    return this.left > 0;
  }

  say(text: string): void {
    this.root.textContent = text;
    this.left = MIN_TIME + text.length * TIME_PER_LETTER;
  }

  update(deltaMs: number, { x, y }: ScreenPoint): void {
    if (this.left <= 0) return;
    this.left -= deltaMs;
    this.root.hidden = this.left <= 0;
    if (this.root.hidden) return;
    const half = this.root.offsetWidth / 2 + 8;
    const clampedX = Math.min(window.innerWidth - half, Math.max(half, x));
    const clampedY = Math.max(this.root.offsetHeight + 8, y);
    this.root.style.transform = `translate(${Math.round(clampedX)}px, ${Math.round(clampedY)}px) translate(-50%, -100%)`;
  }

  clear(): void {
    this.left = 0;
    this.root.hidden = true;
  }
}
