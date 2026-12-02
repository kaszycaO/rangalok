import { HEROINE } from '../config/gameplay';

export interface JumpInput {
  onGround: boolean;
  pressed: boolean;
  held: boolean;
  velocityY: number;
  deltaMs: number;
}

/** Jump rules independent of the engine: coyote time, input buffer and variable height. */
export class JumpController {
  private coyoteLeft = 0;
  private bufferLeft = 0;
  private rising = false;

  /** Returns the new vertical velocity, or null when it should not change. */
  update({ onGround, pressed, held, velocityY, deltaMs }: JumpInput): number | null {
    this.coyoteLeft = onGround ? HEROINE.coyoteTime : Math.max(0, this.coyoteLeft - deltaMs);
    this.bufferLeft = pressed ? HEROINE.jumpBufferTime : Math.max(0, this.bufferLeft - deltaMs);

    if (this.bufferLeft > 0 && this.coyoteLeft > 0) {
      this.bufferLeft = 0;
      this.coyoteLeft = 0;
      this.rising = true;
      return -HEROINE.jumpSpeed;
    }
    if (this.rising && velocityY >= 0) this.rising = false;
    if (this.rising && !held) {
      this.rising = false;
      return velocityY * HEROINE.jumpCutFactor;
    }
    return null;
  }

  reset(): void {
    this.coyoteLeft = 0;
    this.bufferLeft = 0;
    this.rising = false;
  }
}
