import { HEROINE } from '../config/gameplay.ts';

export interface DashInput {
  /** She has the dash in this game. */
  enabled: boolean;
  pressed: boolean;
  onGround: boolean;
  facing: -1 | 1;
  deltaMs: number;
}

/** Rules of the dash independent of the engine: how long, how often, once in the air. */
export class DashController {
  private left = 0;
  private cooldownLeft = 0;
  /** Spent in the air; landing or a stomp gives it back. */
  private spent = false;
  direction: -1 | 1 = 1;
  /** Longer, and sooner again, with Czerwień II in Fale. */
  time: number = HEROINE.dash.time;
  cooldown: number = HEROINE.dash.cooldown;

  get active(): boolean {
    return this.left > 0;
  }

  /** True when a dash has just begun. */
  update({ enabled, pressed, onGround, facing, deltaMs }: DashInput): boolean {
    this.left = Math.max(0, this.left - deltaMs);
    this.cooldownLeft = Math.max(0, this.cooldownLeft - deltaMs);
    if (onGround && !this.active) this.spent = false;
    if (!enabled || !pressed || this.active || this.cooldownLeft > 0 || this.spent) return false;
    this.direction = facing;
    this.left = this.time;
    this.cooldownLeft = this.time + this.cooldown;
    this.spent = !onGround;
    return true;
  }

  /** A stomp rebound gives the dash back in the air. */
  refill(): void {
    this.spent = false;
  }

  stop(): void {
    this.left = 0;
  }

  reset(): void {
    this.left = 0;
    this.cooldownLeft = 0;
    this.spent = false;
  }
}
