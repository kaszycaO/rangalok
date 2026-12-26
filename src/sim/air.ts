import { TILE } from '../config/gameplay.ts';
import { bodyBox, type Body } from './body.ts';
import type { TileGrid } from './grid.ts';

/** px between the places tried along a straight flight. */
const PROBE = 5;
/** How many tiles ahead on its way a flier looks for a straight line, so it cuts corners instead of flying in steps. */
const AHEAD = 12;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

interface Point {
  x: number;
  y: number;
}

/**
 * How many free tiles every tile is from one goal, e.g. a player, through the open air: one search serves every
 * Nietoperek after her. The Teren and whole Szare bloki are in the way.
 */
export class AirField {
  /** The middle of what they fly at. */
  readonly goal: Point;
  private readonly grid: TileGrid;
  private readonly steps: Int32Array;

  constructor(grid: TileGrid, goal: Point) {
    this.grid = grid;
    this.goal = goal;
    this.steps = new Int32Array(grid.columns * grid.rows).fill(-1);
    const column = Math.floor(goal.x / TILE);
    const row = Math.floor(goal.y / TILE);
    if (!this.free(column, row)) return;
    const queue = [row * grid.columns + column];
    this.steps[queue[0]!] = 0;
    for (let at = 0; at < queue.length; at++) {
      const tile = queue[at]!;
      const c = tile % grid.columns;
      const r = (tile - c) / grid.columns;
      for (const [dc, dr] of SIDES) {
        const next = (r + dr) * grid.columns + c + dc;
        if (!this.free(c + dc, r + dr) || this.steps[next] !== -1) continue;
        this.steps[next] = this.steps[tile]! + 1;
        queue.push(next);
      }
    }
  }

  private free(column: number, row: number): boolean {
    return column >= 0 && column < this.grid.columns && row >= 0 && row < this.grid.rows && !this.grid.isSolid(column, row);
  }

  private at(column: number, row: number): number {
    return this.free(column, row) ? this.steps[row * this.grid.columns + column]! : -1;
  }

  /** Length of the way from here, in px; null when there is none. */
  distance({ x, y }: Point): number | null {
    const steps = this.at(Math.floor(x / TILE), Math.floor(y / TILE));
    if (steps < 0) return null;
    // On her own tile, and in a straight line, it is as near as it looks.
    return Math.max(steps - 1, 0) * TILE + Math.min(TILE, Math.hypot(this.goal.x - x, this.goal.y - y));
  }

  /** Where this body flies straight at now, for its middle: `goal` itself once nothing is in between; null without a way. */
  aim(body: Body, goal: Point = this.goal): Point | null {
    const from = { x: body.x, y: body.y - body.height / 2 };
    if (this.clear(body, from, goal)) return goal;
    let column = Math.floor(from.x / TILE);
    let row = Math.floor(from.y / TILE);
    let left = this.at(column, row);
    if (left < 0) return null;
    // The middle of its own tile first: from there every next one is free to fly to.
    let best: Point = middleOf(column, row);
    for (let ahead = 0; ahead < AHEAD && left > 0; ahead++) {
      let next: { column: number; row: number; away: number } | null = null;
      for (const [dc, dr] of SIDES) {
        if (this.at(column + dc, row + dr) !== left - 1) continue;
        const { x, y } = middleOf(column + dc, row + dr);
        const away = Math.hypot(goal.x - x, goal.y - y);
        if (!next || away < next.away) next = { column: column + dc, row: row + dr, away };
      }
      if (!next) break;
      ({ column, row } = next);
      left--;
      const point = middleOf(column, row);
      if (!this.clear(body, from, point)) break;
      best = point;
    }
    return best;
  }

  /** Whether the body gets from one place to the other in a straight line without touching the Teren. */
  private clear(body: Body, from: Point, to: Point): boolean {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const count = Math.max(1, Math.ceil(length / PROBE));
    for (let at = 1; at <= count; at++) {
      const x = from.x + ((to.x - from.x) * at) / count;
      const y = from.y + ((to.y - from.y) * at) / count;
      const { left, right, top, bottom } = bodyBox({ ...body, x, y: y + body.height / 2 });
      for (let row = Math.floor(top / TILE); row <= Math.ceil(bottom / TILE) - 1; row++) {
        for (let column = Math.floor(left / TILE); column <= Math.ceil(right / TILE) - 1; column++) {
          if (this.grid.isSolid(column, row)) return false;
        }
      }
    }
    return true;
  }
}

const middleOf = (column: number, row: number): Point => ({ x: (column + 0.5) * TILE, y: (row + 0.5) * TILE });
