import { BLOCK } from '../config/expedition.ts';
import { HEROINE, STOMP, UPGRADE_EFFECTS, WAVES } from '../config/gameplay.ts';
import { isStomp, type Box } from '../core/box.ts';
import { BreathController } from '../core/breath.ts';
import { DashController } from '../core/dash.ts';
import { JumpController } from '../core/jump.ts';
import { bodyBox, createBody, shiftBody, stepBody, type Body } from './body.ts';
import type { TileGrid } from './grid.ts';

/** Buttons held in one step, as the client sends them. Presses are told from the previous step. */
export interface PlayerInput {
  direction: -1 | 0 | 1;
  jump: boolean;
  dash: boolean;
  breath: boolean;
  /** Held: a Wskrzeszenie of a fallen player near her. */
  interact: boolean;
  /** Fale: Zniknięcie of Błękit (§7.3). */
  vanish?: boolean;
  /** Fale: Zmień, between the breath and Ząbki (§7.4). */
  swap?: boolean;
  /** Wyprawa: Blok of the Miecz. */
  block?: boolean;
}

export const NO_INPUT: PlayerInput = { direction: 0, jump: false, dash: false, breath: false, interact: false };

/** Movement of a Postać gracza in Fale: the same rules and numbers as the heroine in the story. */
export interface Player {
  body: Body;
  facing: -1 | 1;
  jump: JumpController;
  dash: DashController;
  /** Czerwień bought: Zryw is allowed. */
  canDash: boolean;
  /** Faster with Lekkie stopy in Fale. */
  runSpeed: number;
  /** Buttons of the previous step. */
  held: PlayerInput;
}

export function createPlayer(x: number, y: number): Player {
  const { width, height } = HEROINE.body;
  const body = createBody(x, y, width, height, HEROINE.gravity);
  body.maxVelocityX = HEROINE.runSpeed;
  body.maxVelocityY = HEROINE.maxFallSpeed;
  return { body, facing: 1, jump: new JumpController(), dash: new DashController(), canDash: false, runSpeed: HEROINE.runSpeed, held: NO_INPUT };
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
  body.maxVelocityX = thrown ? Infinity : player.runSpeed * (crawl ?? 1);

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

/** Stoi, Powalona, Wyłączona. */
export type PlayerState = 'standing' | 'downed' | 'out';

/** What fills a place for a Broń in a Wyprawa (docs/Wyprawa-multiplayer.md, Broń): every Broń, and the Ruchome kołki (`spikes`), which are none. */
export type WeaponId = 'breath' | 'cloves' | 'bomb' | 'boomerang' | 'censer' | 'paste' | 'stake' | 'knife' | 'torch' | 'sword' | 'spikes';

/** Breathed out for a while, not thrown. */
export const isBreathed = (weapon: WeaponId | null): boolean => weapon === 'breath' || weapon === 'torch';

/** The two places for a Broń of a Wyprawa; each waits for itself, also while the other is in her hand. */
export interface Arms {
  slots: [WeaponId | null, WeaponId | null];
  active: 0 | 1;
  /** Until each may be used again, and how long each waits after a use. */
  waits: [number, number];
  cooldowns: [number, number];
  /** In the light of an Oświetleniowiec, and a while after: no Broń works. */
  blockedLeft: number;
  /** HeadCrasher: no Broń works; the Ruchome kołki still do. */
  disarmed: boolean;
  /** Pulled by the sack of the Poborca Barw, in px/s. */
  drift: number;
  /** Blok of the Miecz: how long it lasts yet, and until she may use it again. */
  guardLeft: number;
  guardWait: number;
}

/** Her Miecz stops what touches her now. */
export const isGuarding = ({ guardLeft, slots, active }: Pick<Arms, 'guardLeft' | 'slots' | 'active'>): boolean => guardLeft > 0 && slots[active] === 'sword';

/** What of a Postać gracza her own buttons move: the same on the server and in her client's prediction (§11.1). */
export interface Character {
  mover: Player;
  breath: BreathController;
  garlic: number;
  /** Thrown back by a bite. */
  thrownLeft: number;
  state: PlayerState;
  /** Ząbki czosnku bought: Zmień switches to them (§7.4). */
  hasCloves: boolean;
  weapon: 'breath' | 'cloves';
  /** Before the next Ząbek. */
  cloveLeft: number;
  /** Only in a Wyprawa: in place of the Czosnek, the breath and the Ząbki of Fale. */
  arms?: Arms;
  /** Pulled by the sack of the Poborca Barw in Fale, in px/s; in a Wyprawa it is in `arms`. */
  drift?: number;
}

export interface CharacterEvents extends PlayerEvents {
  breathed: boolean;
  /** Ząbki thrown, by the server. */
  threw: boolean;
  swapped: boolean;
  /** Wyprawa: the Broń used in this step. */
  used: WeaponId | null;
  /** Wyprawa: a Blok begun in this step. */
  guarded: boolean;
}

/** The two places of a Wyprawa: held down, the attack repeats as soon as it may. */
function stepArms(character: Character, arms: Arms, input: PlayerInput, pressed: { swap: boolean; block: boolean }, deltaMs: number, events: CharacterEvents): void {
  arms.blockedLeft = Math.max(0, arms.blockedLeft - deltaMs);
  const free = arms.blockedLeft === 0;
  character.breath.update(deltaMs, free);
  arms.waits = [Math.max(0, arms.waits[0] - deltaMs), Math.max(0, arms.waits[1] - deltaMs)];
  // What puts a Broń out puts out its Blok too.
  arms.guardLeft = free && !arms.disarmed ? Math.max(0, arms.guardLeft - deltaMs) : 0;
  arms.guardWait = Math.max(0, arms.guardWait - deltaMs);
  const other = arms.active === 0 ? 1 : 0;
  if (pressed.swap && arms.slots[other] !== null && !character.breath.active) {
    arms.active = other;
    arms.guardLeft = 0;
    events.swapped = true;
  }
  const weapon = arms.slots[arms.active];
  if (pressed.block && weapon === 'sword' && arms.guardWait === 0 && free && !arms.disarmed) {
    arms.guardLeft = BLOCK.time;
    arms.guardWait = BLOCK.time + BLOCK.cooldown;
    events.guarded = true;
  }
  // She cannot cut and hold the blade before her at once.
  if (isGuarding(arms)) return;
  if (!input.breath || weapon === null || arms.waits[arms.active] > 0) return;
  // The Kołki go down from her feet: nowhere to go on the ground. They are no Broń, so nothing stops them.
  if (weapon === 'spikes' ? character.mover.body.blocked.down : !free || arms.disarmed) return;
  if (isBreathed(weapon)) {
    if (!character.breath.start(true)) return;
    events.breathed = true;
  }
  // The breath rests from its end, as in Fale.
  arms.waits[arms.active] = arms.cooldowns[arms.active] + (isBreathed(weapon) ? character.breath.duration : 0);
  events.used = weapon;
}

/**
 * One step of a Character. `frozen`: nothing she presses counts, e.g. in the countdown. `reviving`: she holds
 * Interakcja over a fallen player, so she neither moves nor attacks (§3.3).
 */
export function stepCharacter(character: Character, input: PlayerInput, grid: TileGrid, deltaMs: number, frozen = false, reviving = false): CharacterEvents {
  const events: CharacterEvents = { jumped: null, dashed: false, breathed: false, threw: false, swapped: false, used: null, guarded: false };
  if (character.state === 'out') return events;
  const used = frozen ? NO_INPUT : reviving ? { ...NO_INPUT, interact: true } : input;
  character.thrownLeft = Math.max(0, character.thrownLeft - deltaMs);
  if (character.state === 'downed') {
    stepPlayer(character.mover, used, grid, deltaMs, { crawl: WAVES.crawlFactor });
    return events;
  }
  const { held } = character.mover;
  const breathPressed = used.breath && !held.breath;
  const swapPressed = Boolean(used.swap) && !held.swap;
  if (character.arms) {
    stepArms(character, character.arms, used, { swap: swapPressed, block: Boolean(used.block) && !held.block }, deltaMs, events);
    const moved = stepPlayer(character.mover, used, grid, deltaMs, { thrown: character.thrownLeft > 0 });
    if (character.arms.drift !== 0) shiftBody(character.mover.body, grid, (character.arms.drift * deltaMs) / 1000);
    return { ...events, ...moved };
  }
  if (swapPressed && character.hasCloves && !character.breath.active) {
    character.weapon = character.weapon === 'breath' ? 'cloves' : 'breath';
    events.swapped = true;
  }
  if (!character.hasCloves) character.weapon = 'breath';
  character.breath.update(deltaMs, character.garlic > 0);
  character.cloveLeft = Math.max(0, character.cloveLeft - deltaMs);
  if (character.weapon === 'breath') {
    events.breathed = breathPressed && character.breath.start(character.garlic > 0);
  } else if (breathPressed && character.garlic > 0 && character.cloveLeft === 0) {
    character.cloveLeft = UPGRADE_EFFECTS.clove.cooldown;
    events.threw = true;
  }
  const moved = stepPlayer(character.mover, used, grid, deltaMs, { thrown: character.thrownLeft > 0 });
  if (character.drift) shiftBody(character.mover.body, grid, (character.drift * deltaMs) / 1000);
  return { ...events, ...moved };
}

/** A Character as plain data, for the snapshot to its own player. */
export interface CharacterData {
  body: Body;
  facing: -1 | 1;
  canDash: boolean;
  runSpeed: number;
  held: PlayerInput;
  hasCloves: boolean;
  weapon: 'breath' | 'cloves';
  cloveLeft: number;
  jump: Record<string, unknown>;
  dash: Record<string, unknown>;
  breath: Record<string, unknown>;
  thrownLeft: number;
  arms?: Arms;
  drift?: number;
}

const copyArms = (arms: Arms): Arms => ({ ...arms, slots: [...arms.slots], waits: [...arms.waits], cooldowns: [...arms.cooldowns] });

export function characterData({ mover, breath, thrownLeft, hasCloves, weapon, cloveLeft, arms, drift }: Character): CharacterData {
  return {
    body: { ...mover.body, blocked: { ...mover.body.blocked } },
    facing: mover.facing,
    canDash: mover.canDash,
    runSpeed: mover.runSpeed,
    held: { ...mover.held },
    hasCloves,
    weapon,
    cloveLeft,
    jump: { ...mover.jump } as unknown as Record<string, unknown>,
    dash: { ...mover.dash } as unknown as Record<string, unknown>,
    breath: { ...breath } as unknown as Record<string, unknown>,
    thrownLeft,
    ...(arms ? { arms: copyArms(arms) } : {}),
    ...(drift ? { drift } : {}),
  };
}

/** A Character from its data, sharing nothing with it. */
export function characterFrom(data: CharacterData, garlic: number, state: PlayerState): Character {
  return {
    mover: {
      body: { ...data.body, blocked: { ...data.body.blocked } },
      facing: data.facing,
      canDash: data.canDash,
      runSpeed: data.runSpeed,
      held: { ...data.held },
      jump: Object.assign(new JumpController(), data.jump),
      dash: Object.assign(new DashController(), data.dash),
    },
    breath: Object.assign(new BreathController(), data.breath),
    garlic,
    thrownLeft: data.thrownLeft,
    state,
    hasCloves: data.hasCloves,
    weapon: data.weapon,
    cloveLeft: data.cloveLeft,
    ...(data.arms ? { arms: copyArms(data.arms) } : {}),
    ...(data.drift ? { drift: data.drift } : {}),
  };
}

/** Whether a player standing at `reviver` may revive one lying at `downed` (both feet). */
export const reaches = (reviver: { x: number; y: number }, downed: { x: number; y: number }): boolean =>
  Math.abs(reviver.x - downed.x) <= WAVES.reviveReach.x && Math.abs(reviver.y - downed.y) <= WAVES.reviveReach.y;

/**
 * Podbicie (§9): falling onto a friend's head bounces her like a vampire's, without harm and without stakes. It does
 * not give the Zryw and the jumps in the air back, or she would get where no vampire follows. Returns the speed.
 */
export function bounceOffHeads(mover: Player, previousBottom: number, heads: readonly Box[]): number | null {
  if (mover.body.velocityY <= 0) return null;
  const box = bodyBox(mover.body);
  if (!heads.some((head) => isStomp(previousBottom, box, head))) return null;
  const speed = mover.held.jump ? STOMP.highBounceSpeed : STOMP.bounceSpeed;
  mover.dash.stop();
  mover.body.allowGravity = true;
  mover.body.velocityY = -speed;
  return speed;
}
