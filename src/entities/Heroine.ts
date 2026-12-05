import Phaser from 'phaser';
import { HEROINE, WALK } from '../config/gameplay';
import { animationKey } from '../core/assets';
import type { Box } from '../core/box';
import type { InputState } from '../core/input';
import { JumpController } from '../core/jump';
import type { Point } from '../level/types';
import { emitSound } from '../world/effects';

export interface HeroineLook {
  breathing: boolean;
  stakes: boolean;
  invulnerable: boolean;
}

const BLINK_TIME = 90;

export class Heroine extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;
  /** Walks in her own clothes: the prologue. */
  private readonly calm: boolean;
  private readonly jump = new JumpController();
  /** The haunted poster slows her running on the ground; in the air she is as fast as ever, so every jump still reaches. */
  runFactor = 1;

  /** x and y point at the feet. */
  constructor(scene: Phaser.Scene, x: number, y: number, calm = false) {
    super(scene, x, y, calm ? 'heroine-modern' : 'heroine');
    this.calm = calm;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, 1);
    const { width, height } = HEROINE.body;
    this.body.setSize(width, height, false);
    this.body.setOffset((this.width - width) / 2, this.height - height);
    this.body.setGravityY(HEROINE.gravity);
    this.body.setMaxVelocity(calm ? WALK.speed : HEROINE.runSpeed, HEROINE.maxFallSpeed);
  }

  get facing(): -1 | 1 {
    return this.flipX ? -1 : 1;
  }

  get box(): Box {
    const { left, right, top, bottom } = this.body;
    return { left, right, top, bottom };
  }

  /** The sprite follows the body only after the frame, so rules read the body. */
  get feet(): Point {
    return { x: this.body.center.x, y: this.body.bottom };
  }

  step(input: InputState, deltaMs: number, { breathing, stakes, invulnerable }: HeroineLook): void {
    const onGround = this.body.blocked.down;
    const direction = input.direction;
    if (!this.calm) this.body.setMaxVelocityX(HEROINE.runSpeed * (onGround ? this.runFactor : 1));

    if (direction !== 0) {
      this.setFlipX(direction < 0);
      const turning = this.body.velocity.x * direction < 0;
      const acceleration = turning
        ? HEROINE.deceleration
        : onGround ? HEROINE.groundAcceleration : HEROINE.airAcceleration;
      this.body.setAccelerationX(direction * acceleration);
      this.body.setDragX(0);
    } else {
      this.body.setAccelerationX(0);
      this.body.setDragX(HEROINE.deceleration);
    }

    const velocityY = this.jump.update({
      onGround,
      // Consumed even when not used, so it does not wait for later.
      pressed: input.consume('jump') && !this.calm,
      held: input.isHeld('jump'),
      velocityY: this.body.velocity.y,
      deltaMs,
    });
    if (velocityY !== null) {
      this.body.setVelocityY(velocityY);
      if (velocityY === -HEROINE.jumpSpeed) emitSound(this.scene, 'jump');
    }

    let animation = direction !== 0 ? 'run' : breathing ? 'breath' : 'idle';
    if (!onGround && !this.calm) animation = stakes ? 'stomp' : this.body.velocity.y < 0 ? 'jump' : 'fall';
    this.setAlpha(invulnerable && this.scene.time.now % (2 * BLINK_TIME) < BLINK_TIME ? 0.3 : 1);
    this.play(animationKey(this.texture.key, animation), true);
  }

  /** Rebound after a stomp; releasing jump must not cut it. */
  bounce(speed: number): void {
    this.jump.reset();
    this.body.setVelocityY(-speed);
  }

  showIdle(): void {
    this.setAlpha(1);
    this.play(animationKey(this.texture.key, 'idle'));
  }

  showEating(mouthOpen: boolean): void {
    this.play(animationKey(this.texture.key, mouthOpen ? 'breath' : 'idle'));
  }

  showBitten(): void {
    this.setAlpha(1);
    this.play(animationKey(this.texture.key, 'bitten'));
  }

  respawn(x: number, y: number): void {
    this.body.reset(x, y);
    this.body.setAccelerationX(0);
    this.jump.reset();
    this.setFlipX(false);
  }
}
