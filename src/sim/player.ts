import { HEROINE } from '../config/gameplay.ts';
import { DashController } from '../core/dash.ts';
import { JumpController } from '../core/jump.ts';
import { createBody, stepBody, type Body } from './body.ts';
import type { TileGrid } from './grid.ts';

/** Buttons held in one step, as the client sends them. Presses are told from the previous step. */
export interface PlayerInput {
  direction: -1 | 0 | 1;
  jump: boolean;
  dash: boolean;
  breath: boolean;
}

export const NO_INPUT: PlayerInput = { direction: 0, jump: false, dash: false, breath: false };

/** Movement of a Postać gracza in Fale: the same rules and numbers as the heroine in the story. */
export interface Player {
  body: Body;
  facing: -1 | 1;
  jump: JumpController;
  dash: DashController;
  /** Czerwień bought: Zryw is allowed. */
  canDash: boolean;
  /** Buttons of the previous step. */
  held: PlayerInput;
}

export function createPlayer(x: number, y: number): Player {
  const { width, height } = HEROINE.body;
  const body = createBody(x, y, width, height, HEROINE.gravity);
  body.maxVelocityX = HEROINE.runSpeed;
  body.maxVelocityY = HEROINE.maxFallSpeed;
  return { body, facing: 1, jump: new JumpController(), dash: new DashController(), canDash: false, held: NO_INPUT };
}

/** A copy sharing nothing with the original, for rollback and replay. */
export function clonePlayer(player: Player): Player {
  const copy = <T extends object>(value: T): T => Object.assign(Object.create(Object.getPrototypeOf(value) as object) as T, value);
  const { body } = player;
  return {
    ...player,
    body: { ...body, blocked: { ...body.blocked } },
    jump: copy(player.jump),
    dash: copy(player.dash),
    held: { ...player.held },
  };
}

export const isOnGround = (player: Player): boolean => player.body.blocked.down;

/** What happened in a step, for sounds and effects. */
export interface PlayerEvents {
  jumped: 'ground' | 'air' | null;
  dashed: boolean;
}

/** Rebound off a vampire's head; releasing jump must not cut it. It gives the Zryw and the jumps in the air back. */
export function bouncePlayer(player: Player, speed: number): void {
  player.dash.stop();
  player.dash.refill();
  player.jump.reset();
  player.body.allowGravity = true;
  player.body.velocityY = -speed;
}

/** What she cannot do now. */
export interface Limits {
  /** Powalona: a slow crawl at this part of her speed, no jumping and no Zryw. */
  crawl?: number;
  /** Thrown back by a bite: she flies where it threw her, whatever is pressed. */
  thrown?: boolean;
}

/** One fixed step of movement, like Heroine.step followed by the physics step. */
export function stepPlayer(player: Player, input: PlayerInput, grid: TileGrid, deltaMs: number, limits: Limits = {}): PlayerEvents {
  const { body } = player;
  const onGround = body.blocked.down;
  const { crawl, thrown } = limits;
  const direction = thrown ? 0 : input.direction;
  const jumpPressed = input.jump && !player.held.jump && crawl === undefined && !thrown;
  const dashPressed = input.dash && !player.held.dash && crawl === undefined && !thrown;
  player.held = { ...input };
  body.maxVelocityX = thrown ? Infinity : HEROINE.runSpeed * (crawl ?? 1);

  if (direction !== 0) {
    player.facing = direction;
    const turning = body.velocityX * direction < 0;
    const acceleration = turning ? HEROINE.deceleration : onGround ? HEROINE.groundAcceleration : HEROINE.airAcceleration;
    body.accelerationX = direction * acceleration;
    body.dragX = 0;
  } else {
    body.accelerationX = 0;
    body.dragX = thrown ? 0 : HEROINE.deceleration;
  }

  const events: PlayerEvents = { jumped: null, dashed: false };
  const velocityY = player.jump.update({ onGround, pressed: jumpPressed, held: input.jump && crawl === undefined, velocityY: body.velocityY, deltaMs });
  if (velocityY !== null) {
    body.velocityY = velocityY;
    if (player.jump.began !== null) {
      events.jumped = player.jump.began;
      // A jump ends the dash and keeps its speed for a moment.
      player.dash.stop();
      body.allowGravity = true;
    }
  }

  const facing = direction === 0 ? player.facing : direction;
  events.dashed = player.dash.update({ enabled: player.canDash, pressed: dashPressed, onGround, facing, deltaMs });
  if (player.dash.active && (player.dash.direction < 0 ? body.blocked.left : body.blocked.right)) player.dash.stop();
  body.allowGravity = !player.dash.active;
  if (player.dash.active) {
    const { speed } = HEROINE.dash;
    player.facing = player.dash.direction;
    body.maxVelocityX = speed;
    body.accelerationX = 0;
    body.dragX = 0;
    body.velocityX = player.dash.direction * speed;
    body.velocityY = 0;
  }

  stepBody(body, grid, deltaMs);
  return events;
}
