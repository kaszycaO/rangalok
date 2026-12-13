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
