/** Snapshots as they came, to draw the others a little in the past, always between two of them (§11.1). */
export class SnapshotBuffer<T> {
  private readonly items: { at: number; value: T }[] = [];
  private readonly size: number;

  constructor(size = 20) {
    this.size = size;
  }

  get latest(): T | undefined {
    return this.items.at(-1)?.value;
  }

  push(at: number, value: T): void {
    this.items.push({ at, value });
    if (this.items.length > this.size) this.items.shift();
  }

  clear(): void {
    this.items.length = 0;
  }

  /** The two snapshots around a moment, and how far between them it is; before the first, the first. */
  around(time: number): { from: T; to: T; part: number } | null {
    const { items } = this;
    if (items.length === 0) return null;
    for (let index = items.length - 1; index > 0; index--) {
      const before = items[index - 1]!;
      const after = items[index]!;
      if (before.at <= time) return { from: before.value, to: after.value, part: Math.min(1, (time - before.at) / Math.max(1, after.at - before.at)) };
    }
    return { from: items[0]!.value, to: items[0]!.value, part: 0 };
  }
}

/** ms of arrivals the ServerClock judges the line by. */
const REMEMBERED = 5000;
/** The others are drawn at least and at most this far in the past. */
const DELAY = { least: 70, most: 240, spare: 12 } as const;

/**
 * When each snapshot was made, told by its frame and not by when it came: on a mobile network they come in bursts,
 * and drawn by their arrival the vampires would jerk. The delay grows only on a line that needs it.
 */
export class ServerClock {
  private readonly stepMs: number;
  /** How late each of the last snapshots came, against a clock that began with the match. */
  private arrivals: { at: number; late: number }[] = [];
  /** How far in the past to draw. */
  delay = 100;

  constructor(stepMs: number) {
    this.stepMs = stepMs;
  }

  /** A snapshot of this frame came now: the moment to put it at, on the page's own clock. */
  arrived(now: number, frame: number): number {
    const late = now - frame * this.stepMs;
    this.arrivals = this.arrivals.filter(({ at }) => now - at < REMEMBERED);
    this.arrivals.push({ at: now, late });
    const sorted = this.arrivals.map((one) => one.late).sort((a, b) => a - b);
    const least = sorted[0]!;
    // One snapshot in twenty may still come too late: waiting for the worst would keep everyone in the past.
    const usual = sorted[Math.floor((sorted.length - 1) * 0.95)]!;
    const between = 3 * this.stepMs;
    const wanted = Math.min(DELAY.most, Math.max(DELAY.least, between + usual - least + DELAY.spare));
    // In small steps, or everything on screen would skip.
    this.delay += Math.max(-1, Math.min(6, wanted - this.delay));
    return frame * this.stepMs + least;
  }
}
