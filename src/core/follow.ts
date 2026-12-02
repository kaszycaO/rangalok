/** Smallest change of the distance between the camera and its target that is shown. */
const HYSTERESIS = 0.75;

/**
 * One axis of a camera that follows a moving target.
 *
 * Both the target and the view are drawn on whole pixels. Rounding them separately makes the target
 * tremble on the screen, so the distance between them is rounded instead, and only when it clearly changes.
 * The result does not depend on the frame rate.
 */
export class FollowAxis {
  private readonly speed: number;
  private goal = 0;
  private position = 0;
  private shownDistance = 0;

  /** The share of the distance covered per 1/60 s. */
  constructor(lerp: number) {
    this.speed = (-Math.log(1 - lerp) * 60) / 1000;
  }

  /** Goes there at once. */
  snap(goal: number): void {
    this.goal = goal;
    this.position = goal;
    this.shownDistance = 0;
  }

  /** Returns the whole pixel the camera should look at. `lead` moves the view ahead of the target. */
  update(target: number, lead: number, deltaMs: number): number {
    const goal = target + lead;
    if (deltaMs > 0) {
      // Exact for a target in steady motion, so uneven frames do not change the distance.
      const lag = (goal - this.goal) / deltaMs / this.speed;
      this.position = goal - lag + (this.position - this.goal + lag) * Math.exp(-this.speed * deltaMs);
      this.goal = goal;
    }
    const distance = this.position - target;
    if (Math.abs(distance - this.shownDistance) > HYSTERESIS) this.shownDistance = Math.round(distance);
    return Math.round(target) + this.shownDistance;
  }
}
