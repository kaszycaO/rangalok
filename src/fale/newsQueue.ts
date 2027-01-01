/** How long a thing picked up is shown, in ms; shorter while others wait, so that the news stay fresh. */
const SHOWN = { alone: 2800, crowded: 1400 } as const;

/** News shown one at a time: what the player picked up herself goes before what the others did. */
export class NewsQueue<T> {
  private waiting: { item: T; mine: boolean }[] = [];
  private since: number | null = null;
  private readonly show: (item: T | null) => void;

  /** `show` gets the next one, or null when there is nothing more to show. */
  constructor(show: (item: T | null) => void) {
    this.show = show;
  }

  add(item: T, mine: boolean): void {
    const at = mine ? this.waiting.findIndex((other) => !other.mine) : -1;
    this.waiting.splice(at < 0 ? this.waiting.length : at, 0, { item, mine });
  }

  /** In every frame, with the time in ms. */
  update(now: number): void {
    if (this.since !== null) {
      if (now - this.since < (this.waiting.length > 0 ? SHOWN.crowded : SHOWN.alone)) return;
      this.since = null;
      if (this.waiting.length === 0) this.show(null);
    }
    const next = this.waiting.shift();
    if (!next) return;
    this.since = now;
    this.show(next.item);
  }

  clear(): void {
    this.waiting = [];
    this.since = null;
    this.show(null);
  }
}
