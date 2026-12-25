/**
 * A boss up as a bat before its dive (Vladimir's flight, the bat of Trytytka): it is seen flying over the nearest player,
 * and the ground it comes down on is marked long enough before for her to get off it. Fale and the Wyprawa alike.
 */
import { TILE } from '../config/gameplay.ts';
import type { TileGrid } from './grid.ts';
import type { WaveVampire } from './vampire.ts';

export interface DiveRules {
  /** The ground is marked this long before the dive, in ms. */
  mark: number;
  /** How high over it the bat flies, in px, and how fast, in px/s. */
  above: number;
  speed: number;
}

type Point = { x: number; y: number };

/** The ground under a point, where a body standing there has its feet; the point itself over a Dziura. */
export function groundUnder(grid: TileGrid, { x, y }: Point): Point {
  const column = Math.floor(x / TILE);
  for (let row = Math.max(0, Math.floor((y - 1) / TILE) + 1); row < grid.rows; row++) {
    if (grid.isSolid(column, row) && !grid.isSolid(column, row - 1)) return { x: Math.round(x), y: row * TILE };
  }
  return { x: Math.round(x), y: Math.round(y) };
}

/** One step up as a bat, harmless: over `aim` until `remaining` of its flight is down to the mark, then over the mark. */
export function flyOver(vampire: WaveVampire, grid: TileGrid, aim: Point | null, remaining: number, rules: DiveRules, deltaMs: number): void {
  const { body } = vampire;
  if (!vampire.mark && aim && remaining <= rules.mark) vampire.mark = groundUnder(grid, aim);
  const over = vampire.mark ?? aim;
  body.allowGravity = false;
  body.velocityX = 0;
  body.velocityY = 0;
  if (!over) return;
  const dx = over.x - body.x;
  const dy = over.y - rules.above - body.y;
  const length = Math.hypot(dx, dy);
  const most = (rules.speed * deltaMs) / 1000;
  const part = length <= most ? 1 : most / length;
  body.x += dx * part;
  body.y += dy * part;
  if (dx !== 0) vampire.facing = dx < 0 ? -1 : 1;
}

/** Down on the marked ground, not on whoever is there now; false when nothing was marked, as nobody was in sight. */
export function diveDown(vampire: WaveVampire): boolean {
  const { body } = vampire;
  const spot = vampire.mark;
  vampire.mark = null;
  body.allowGravity = true;
  if (!spot) return false;
  Object.assign(body, { x: spot.x, y: spot.y, velocityX: 0, velocityY: 0 });
  return true;
}
