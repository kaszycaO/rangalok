import type { Speaker } from '../world/lines';
import type { ScreenPoint } from './bubble';

const MIN_TIME = 1800;
const TIME_PER_LETTER = 45;
/** The last part of its time, when it fades away. */
const FADE_TIME = 300;
/** Above the head, in logical pixels. */
const GAP = 3;

interface Line {
  speaker: Speaker;
  element: HTMLElement;
  left: number;
}

/** Small Dymki above characters, several at once, beside the one big Dymek; see sayAbove. */
export class SmallBubbles {
  private readonly root: HTMLElement;
  private lines: Line[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
  }

  /** A new line of the same speaker takes the place of the old one. */
  say(speaker: Speaker, text: string): void {
    const old = this.lines.find((line) => line.speaker === speaker);
    const element = old?.element ?? this.root.appendChild(document.createElement('div'));
    element.className = 'line';
    element.textContent = text;
    element.hidden = true;
    if (old) old.left = MIN_TIME + text.length * TIME_PER_LETTER;
    else this.lines.push({ speaker, element, left: MIN_TIME + text.length * TIME_PER_LETTER });
  }

  /** `toScreen`: a point of the world in CSS pixels of the screen. */
  update(deltaMs: number, toScreen: (x: number, y: number) => ScreenPoint): void {
    this.lines = this.lines.filter((line) => {
      line.left -= deltaMs;
      const { speaker, element } = line;
      if (line.left <= 0) {
        element.remove();
        return false;
      }
      element.hidden = !speaker.active;
      if (element.hidden) return true;
      element.classList.toggle('fading', line.left < FADE_TIME);
      const { x, y } = toScreen(speaker.x, speaker.y - speaker.displayHeight - GAP);
      const { offsetWidth, offsetHeight } = element;
      const half = offsetWidth / 2 + 4;
      const left = Math.min(window.innerWidth - half, Math.max(half, x)) - offsetWidth / 2;
      const top = Math.max(4, y - offsetHeight);
      // Whole screen pixels: text moved by fractions of one blurs.
      const ratio = window.devicePixelRatio || 1;
      const snap = (value: number): number => Math.round(value * ratio) / ratio;
      element.style.transform = `translate(${snap(left)}px, ${snap(top)}px)`;
      return true;
    });
  }

  clear(): void {
    for (const { element } of this.lines) element.remove();
    this.lines = [];
  }
}
