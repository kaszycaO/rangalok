import { MATCH, TILE } from '../config/gameplay.ts';
import type { District } from '../district/types.ts';
import { blockTile, districtGrid, greyBlocks } from '../district/zones.ts';
import { TileGrid } from './grid.ts';
import type { Box } from '../core/box.ts';
import { bounceOffHeads, characterFrom, stepCharacter, type Character, type CharacterData, type CharacterEvents, type PlayerInput, type PlayerState } from './player.ts';

/** What the client knows of the others in a step: whether she revives one, the heads she may bounce off. */
export interface Surroundings {
  reviving: boolean;
  heads: readonly Box[];
}

const ALONE: Surroundings = { reviving: false, heads: [] };

/** A correction farther than this is a jump, e.g. after coming back: no smoothing. */
const SNAP = 2 * TILE;
/** How fast the drawn character catches up with a correction. */
const SMOOTHING = 80;

/**
 * The client's own Postać gracza, ahead of the server (§11.1): it moves at once with her buttons, and when a
 * snapshot says where she was after an input, it goes back there and plays the later inputs again.
 */
export class Predictor {
  readonly grid: TileGrid;
  character: Character | null = null;
  /** Inputs the server has not used yet. */
  private pending: { frame: number; input: PlayerInput; frozen: boolean; reviving: boolean; bounce: number | null }[] = [];
  private readonly broken = new Set<string>();
  /** Null in a Kraina: nothing in it breaks. */
  private readonly district: District | null;
  /** Where the drawn character still is, from the predicted one, after a correction; it fades away. */
  offsetX = 0;
  offsetY = 0;
  /** Size of the last correction, in px. */
  lastCorrection = 0;
  /** Where she was before the last step: a drawn frame falls between two steps (see drawnAt). */
  private previousX = 0;
  private previousY = 0;

  constructor(place: District | TileGrid) {
    this.district = place instanceof TileGrid ? null : place;
    this.grid = place instanceof TileGrid ? place : districtGrid(place, this.broken);
  }

  /** One step of her own at the client's frame. */
  step(frame: number, input: PlayerInput, frozen: boolean, { reviving, heads }: Surroundings = ALONE): CharacterEvents | null {
    const character = this.character;
    if (!character) return null;
    const previousBottom = character.mover.body.y;
    this.previousX = character.mover.body.x;
    this.previousY = previousBottom;
    const events = stepCharacter(character, input, this.grid, MATCH.stepMs, frozen, reviving);
    // The bounce off a friend's head, as the server will judge it (§11.1).
    const bounce = character.state === 'standing' ? bounceOffHeads(character.mover, previousBottom, heads) : null;
    this.pending.push({ frame, input: { ...input }, frozen, reviving, bounce });
    return events;
  }

  /** The server's word on her after input `ack`. */
  reconcile(ack: number, data: CharacterData, garlic: number, state: PlayerState, broken: readonly string[]): void {
    this.breakBlocks(broken);
    const before = this.character ? { x: this.character.mover.body.x, y: this.character.mover.body.y } : null;
    this.pending = this.pending.filter(({ frame }) => frame > ack);
    const character = characterFrom(data, garlic, state);
    for (const { input, frozen, reviving, bounce } of this.pending) {
      stepCharacter(character, input, this.grid, MATCH.stepMs, frozen, reviving);
      if (bounce !== null) {
        character.mover.dash.stop();
        character.mover.body.allowGravity = true;
        character.mover.body.velocityY = -bounce;
      }
    }
    this.character = character;
    if (!before) {
      this.previousX = character.mover.body.x;
      this.previousY = character.mover.body.y;
      return;
    }
    const dx = before.x - character.mover.body.x;
    const dy = before.y - character.mover.body.y;
    this.lastCorrection = Math.hypot(dx, dy);
    if (this.lastCorrection > SNAP) {
      this.offsetX = 0;
      this.offsetY = 0;
      this.previousX = character.mover.body.x;
      this.previousY = character.mover.body.y;
    } else {
      // Drawn where she was: the correction fades out through the offset.
      this.offsetX += dx;
      this.offsetY += dy;
      this.previousX -= dx;
      this.previousY -= dy;
    }
  }

  /**
   * Where to draw her: `part` of the way from the step before to the last one, with the fading correction. A screen
   * faster or more uneven than the 60 steps a second (a phone) would otherwise see her, and the camera on her, jump.
   */
  drawnAt(part: number): { x: number; y: number } | null {
    const character = this.character;
    if (!character) return null;
    const { x, y } = character.mover.body;
    return { x: this.previousX + (x - this.previousX) * part + this.offsetX, y: this.previousY + (y - this.previousY) * part + this.offsetY };
  }

  /** The smoothing of corrections, once a drawn frame. */
  settle(deltaMs: number): void {
    const keep = Math.exp(-deltaMs / SMOOTHING);
    this.offsetX = Math.abs(this.offsetX * keep) < 0.05 ? 0 : this.offsetX * keep;
    this.offsetY = Math.abs(this.offsetY * keep) < 0.05 ? 0 : this.offsetY * keep;
  }

  /** Inputs played again at every snapshot: a few while all is well. */
  get waiting(): number {
    return this.pending.length;
  }

  private breakBlocks(broken: readonly string[]): void {
    if (!this.district) return;
    for (const id of broken) {
      if (this.broken.has(id)) continue;
      this.broken.add(id);
      const block = greyBlocks(this.district).find((one) => one.id === id);
      if (block) this.grid.set(...blockTile(block), false);
    }
  }
}
