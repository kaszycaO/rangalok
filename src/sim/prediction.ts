import { MATCH, TILE } from '../config/gameplay.ts';
import type { District } from '../district/types.ts';
import { blockTile, districtGrid, greyBlocks } from '../district/zones.ts';
import type { TileGrid } from './grid.ts';
import { characterFrom, stepCharacter, type Character, type CharacterData, type CharacterEvents, type PlayerInput, type PlayerState } from './player.ts';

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
  private pending: { frame: number; input: PlayerInput; frozen: boolean }[] = [];
  private readonly broken = new Set<string>();
  private readonly district: District;
  /** Where the drawn character still is, from the predicted one, after a correction; it fades away. */
  offsetX = 0;
  offsetY = 0;
  /** Size of the last correction, in px. */
  lastCorrection = 0;

  constructor(district: District) {
    this.district = district;
    this.grid = districtGrid(district, this.broken);
  }

  /** One step of her own at the client's frame. */
  step(frame: number, input: PlayerInput, frozen: boolean): CharacterEvents | null {
    if (!this.character) return null;
    this.pending.push({ frame, input: { ...input }, frozen });
    return stepCharacter(this.character, input, this.grid, MATCH.stepMs, frozen);
  }

  /** The server's word on her after input `ack`. */
  reconcile(ack: number, data: CharacterData, garlic: number, state: PlayerState, broken: readonly string[]): void {
    this.breakBlocks(broken);
    const before = this.character ? { x: this.character.mover.body.x, y: this.character.mover.body.y } : null;
    this.pending = this.pending.filter(({ frame }) => frame > ack);
    const character = characterFrom(data, garlic, state);
    for (const { input, frozen } of this.pending) stepCharacter(character, input, this.grid, MATCH.stepMs, frozen);
    this.character = character;
    if (!before) return;
    const dx = before.x - character.mover.body.x;
    const dy = before.y - character.mover.body.y;
    this.lastCorrection = Math.hypot(dx, dy);
    if (this.lastCorrection > SNAP) {
      this.offsetX = 0;
      this.offsetY = 0;
    } else {
      this.offsetX += dx;
      this.offsetY += dy;
    }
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
    for (const id of broken) {
      if (this.broken.has(id)) continue;
      this.broken.add(id);
      const block = greyBlocks(this.district).find((one) => one.id === id);
      if (block) this.grid.set(...blockTile(block), false);
    }
  }
}
