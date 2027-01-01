export type Action = 'jump' | 'breath' | 'interact' | 'dash' | 'vanish' | 'swap' | 'block';
export type Source = string;

/**
 * Combines touch and keyboard. Each source holds its own inputs, so releasing
 * one finger never cancels another finger or key on the same action.
 */
export class InputState {
  private readonly held = new Map<Action, Set<Source>>();
  private readonly pressed = new Set<Action>();
  private readonly directions = new Map<Source, -1 | 1>();

  press(action: Action, source: Source): void {
    const sources = this.held.get(action) ?? new Set<Source>();
    if (sources.has(source)) return;
    sources.add(source);
    this.held.set(action, sources);
    this.pressed.add(action);
  }

  release(action: Action, source: Source): void {
    this.held.get(action)?.delete(source);
  }

  setDirection(source: Source, direction: -1 | 0 | 1): void {
    this.directions.delete(source);
    if (direction !== 0) this.directions.set(source, direction);
  }

  /** The most recently used direction wins. */
  get direction(): -1 | 0 | 1 {
    return [...this.directions.values()].at(-1) ?? 0;
  }

  isHeld(action: Action): boolean {
    return (this.held.get(action)?.size ?? 0) > 0;
  }

  /** True once per press, even if the press was released before this frame. */
  consume(action: Action): boolean {
    return this.pressed.delete(action);
  }

  /** Forgets unused presses but keeps what is still held. */
  discardPresses(): void {
    this.pressed.clear();
  }

  clear(): void {
    this.held.clear();
    this.pressed.clear();
    this.directions.clear();
  }
}
