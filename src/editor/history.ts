/** Undo history of immutable states. Changes sharing a gesture form one step. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private gesture: symbol | null = null;
  private present: T;
  private readonly limit: number;

  constructor(initial: T, limit = 200) {
    this.present = initial;
    this.limit = limit;
  }

  get current(): T {
    return this.present;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  apply(next: T, gesture: symbol | null = null): void {
    if (next === this.present) return;
    if (gesture === null || gesture !== this.gesture) {
      this.past.push(this.present);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.gesture = gesture;
    this.future = [];
    this.present = next;
  }

  undo(): void {
    const previous = this.past.pop();
    if (previous === undefined) return;
    this.future.push(this.present);
    this.present = previous;
    this.gesture = null;
  }

  redo(): void {
    const next = this.future.pop();
    if (next === undefined) return;
    this.past.push(this.present);
    this.present = next;
    this.gesture = null;
  }
}
