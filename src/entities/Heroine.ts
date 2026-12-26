import Phaser from 'phaser';
import { HEROINE, WALK } from '../config/gameplay';
import { animationKey } from '../core/assets';
import type { Box } from '../core/box';
import type { InputState } from '../core/input';
import { JumpController } from '../core/jump';
import { DashController } from '../core/dash';
import { coloredSprite } from '../level/objects';
import type { Point } from '../level/types';
import { emitSound } from '../world/effects';

export interface HeroineLook {
  breathing: boolean;
  stakes: boolean;
  invulnerable: boolean;
}

const BLINK_TIME = 90;
/** The red of her regained colour, on the trail of the dash. */
const DASH_TINT = 0xe2243e;
const GHOST_TIME = 220;

export class Heroine extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;
  /** A walk in the prologue: no jumping. Someone else played there, e.g. Trytytka, walks and jumps, nothing more. */
  private readonly calm: boolean;
  private readonly jump = new JumpController();
  private readonly dash = new DashController();
  private ghostLeft = 0;
  /** She has the dash in this game. */
  canDash = false;

  /** Podskok radości: one more jump in the air. */
  set canDoubleJump(value: boolean) {
    this.jump.airJumps = value ? 1 : 0;
  }

  get canDoubleJump(): boolean {
    return this.jump.airJumps > 0;
  }
  /** The haunted poster slows her running on the ground; in the air she is as fast as ever, so every jump still reaches. */
  runFactor = 1;

  /** x and y point at the feet. In the prologue (`calm`) she walks in her own clothes, unless `sari`. */
  constructor(scene: Phaser.Scene, x: number, y: number, calm = false, player?: string, sari = false) {
    super(scene, x, y, player !== undefined && scene.textures.exists(player) ? player : calm && !sari ? 'heroine-modern' : 'heroine');
    this.calm = calm && player === undefined;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, 1);
    const { width, height } = HEROINE.body;
    this.body.setSize(width, height, false);
    this.body.setOffset((this.width - width) / 2, this.height - height);
    this.body.setGravityY(HEROINE.gravity);
    this.body.setMaxVelocity(calm ? WALK.speed : HEROINE.runSpeed, HEROINE.maxFallSpeed);
  }

  get dashing(): boolean {
    return this.dash.active;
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
      if (this.jump.began !== null) {
        emitSound(this.scene, 'jump');
        // A jump ends the dash and keeps its speed for a moment.
        this.dash.stop();
        this.body.setAllowGravity(true);
        if (this.jump.began === 'air') this.joyPuff();
      }
    }
    this.stepDash(input, onGround, direction, deltaMs);

    let animation = direction !== 0 || this.dash.active ? 'run' : breathing ? 'breath' : 'idle';
    if (!onGround && !this.calm) animation = stakes ? 'stomp' : this.body.velocity.y < 0 ? 'jump' : 'fall';
    this.setAlpha(invulnerable && this.scene.time.now % (2 * BLINK_TIME) < BLINK_TIME ? 0.3 : 1);
    this.play(animationKey(this.texture.key, animation), true);
  }

  /** Straight ahead, without falling; a wall stops it. */
  private stepDash(input: InputState, onGround: boolean, direction: -1 | 0 | 1, deltaMs: number): void {
    // Consumed even without the dash, so it does not wait for later.
    const pressed = input.consume('dash');
    const facing = direction === 0 ? this.facing : direction;
    const begun = this.dash.update({ enabled: this.canDash && !this.calm, pressed, onGround, facing, deltaMs });
    if (begun) {
      emitSound(this.scene, 'dash');
      this.ghostLeft = 0;
    }
    const { blocked } = this.body;
    // Not in its first frame: pushing against a grey block, she must have the time to break it.
    if (!begun && this.dash.active && (this.dash.direction < 0 ? blocked.left : blocked.right)) this.dash.stop();
    this.body.setAllowGravity(!this.dash.active);
    if (!this.dash.active) return;
    const { speed, ghostEvery } = HEROINE.dash;
    this.setFlipX(this.dash.direction < 0);
    this.body.setMaxVelocityX(speed);
    this.body.setAccelerationX(0);
    this.body.setDragX(0);
    this.body.setVelocity(this.dash.direction * speed, 0);
    this.ghostLeft -= deltaMs;
    if (this.ghostLeft <= 0) {
      this.ghostLeft = ghostEvery;
      this.leaveGhost();
    }
  }

  /** A yellow flash and pollen under her feet: the jump of joy. */
  private joyPuff(): void {
    for (let i = 0; i < 6; i++) {
      const dot = this.scene.add.rectangle(this.x + (i - 2.5) * 3, this.y, 2, 2, i % 2 === 0 ? 0xffd23f : 0xfff1a0).setDepth(this.depth - 0.1);
      this.scene.tweens.add({ targets: dot, y: this.y + 8 + Math.random() * 6, x: dot.x + (i - 2.5) * 2, alpha: 0, duration: 400, onComplete: () => dot.destroy() });
    }
    const ghost = this.scene.add.sprite(this.x, this.y, this.texture.key, this.frame.name).setOrigin(0.5, 1).setFlipX(this.flipX).setTint(0xffd23f).setAlpha(0.6).setDepth(this.depth - 0.1);
    this.scene.tweens.add({ targets: ghost, alpha: 0, duration: GHOST_TIME, onComplete: () => ghost.destroy() });
  }

  /** A red trace of her, fading where she was. */
  private leaveGhost(): void {
    const ghost = this.scene.add.sprite(this.x, this.y, this.texture.key, this.frame.name).setOrigin(0.5, 1).setFlipX(this.flipX).setTint(DASH_TINT).setAlpha(0.55).setDepth(this.depth - 0.1);
    this.scene.tweens.add({ targets: ghost, alpha: 0, duration: GHOST_TIME, onComplete: () => ghost.destroy() });
  }

  /** Rebound after a stomp; releasing jump must not cut it. A stomp gives the dash back. */
  bounce(speed: number): void {
    this.dash.stop();
    this.dash.refill();
    this.body.setAllowGravity(true);
    this.jump.reset();
    this.body.setVelocityY(-speed);
  }

  showIdle(): void {
    this.setAlpha(1);
    this.play(animationKey(this.texture.key, 'idle'));
  }

  /** Her own clothes in colour, when there is such a sheet: the ending where she goes home to rest. */
  recolor(): void {
    const key = coloredSprite(this.texture.key);
    if (!this.scene.textures.exists(key)) return;
    const animation = this.anims.currentAnim?.key.split(':')[1] ?? 'idle';
    this.setTexture(key, this.frame.name);
    this.play(animationKey(key, animation), true);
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
    this.body.setAllowGravity(true);
    this.dash.reset();
    this.jump.reset();
    this.setFlipX(false);
  }
}
