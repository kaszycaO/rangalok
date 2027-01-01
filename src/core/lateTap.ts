/** A tap a little before it can be used counts as soon as it can, instead of being lost. */
export class LateTap {
  private left = 0;
  private held = false;

  private readonly keeps: number;

  /** `keeps`: how long before, in ms. */
  constructor(keeps: number) {
    this.keeps = keeps;
  }

  /** One step of the button: whether it counts as pressed now. `waiting`: pressed now it would do nothing yet. */
  step(pressed: boolean, waiting: boolean, deltaMs: number): boolean {
    // Only from where it begins: a button held for long and let go means no more.
    this.left = pressed && !this.held ? this.keeps : Math.max(0, this.left - deltaMs);
    this.held = pressed;
    return pressed || (waiting && this.left > 0);
  }

  /** It has been used. */
  clear(): void {
    this.left = 0;
  }
}
