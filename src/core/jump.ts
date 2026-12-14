import { DOUBLE_JUMP, HEROINE } from '../config/gameplay.ts';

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
  /** Jumps she may make in the air, e.g. one with Podskok radości; landing or a stomp gives them back. */
  airJumps = 0;
  private airLeft = 0;
  /** Speed of a jump from the ground; higher with Sprężyna in Fale. */
  speed: number = HEROINE.jumpSpeed;
  /** What the last update began: a jump from the ground, one in the air, or nothing. */
  began: 'ground' | 'air' | null = null;

  /** Returns the new vertical velocity, or null when it should not change. */
  update({ onGround, pressed, held, velocityY, deltaMs }: JumpInput): number | null {
    this.coyoteLeft = onGround ? HEROINE.coyoteTime : Math.max(0, this.coyoteLeft - deltaMs);
    this.bufferLeft = pressed ? HEROINE.jumpBufferTime : Math.max(0, this.bufferLeft - deltaMs);
    if (onGround) this.airLeft = this.airJumps;
    this.began = null;

    if (this.bufferLeft > 0 && this.coyoteLeft > 0) {
      this.bufferLeft = 0;
      this.coyoteLeft = 0;
      this.rising = true;
      this.began = 'ground';
      return -this.speed;
    }
    // Only a fresh press in the air, not one buffered before landing.
    if (pressed && !onGround && this.airLeft > 0) {
      this.bufferLeft = 0;
      this.airLeft--;
      this.rising = true;
      this.began = 'air';
      return -this.speed * DOUBLE_JUMP.speedFactor;
    }
    if (this.rising && velocityY >= 0) this.rising = false;
    if (this.rising && !held) {
      this.rising = false;
      return velocityY * HEROINE.jumpCutFactor;
    }
    return null;
  }

  /** A stomp gives back the jumps in the air too. */
  reset(): void {
    this.coyoteLeft = 0;
    this.bufferLeft = 0;
    this.rising = false;
    this.airLeft = this.airJumps;
  }
}
