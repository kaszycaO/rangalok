import { TILE } from '../config/gameplay.ts';
import type { Box } from '../core/box.ts';
import type { TileGrid } from './grid.ts';

/** Snaps positions that are a rounding error away from a tile edge. */
const EPSILON = 1e-6;

export interface Contacts {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

/** A moving box that the terrain stops. Plain data, so the whole simulation can be copied for rollback. */
export interface Body {
  /** Bottom centre, the feet. */
  x: number;
  y: number;
  width: number;
  height: number;
  velocityX: number;
  velocityY: number;
  accelerationX: number;
  /** Slows the body down while there is no acceleration, in px/s². */
  dragX: number;
  maxVelocityX: number;
  maxVelocityY: number;
  gravity: number;
  allowGravity: boolean;
  /** Terrain touching each side after the last step. */
  blocked: Contacts;
}

export const createBody = (x: number, y: number, width: number, height: number, gravity: number): Body => ({
  x,
  y,
  width,
  height,
  velocityX: 0,
  velocityY: 0,
  accelerationX: 0,
  dragX: 0,
  maxVelocityX: Infinity,
  maxVelocityY: Infinity,
  gravity,
  allowGravity: true,
  blocked: { left: false, right: false, up: false, down: false },
});

export const bodyBox = ({ x, y, width, height }: Body): Box => ({
  left: x - width / 2,
  right: x + width / 2,
  top: y - height,
  bottom: y,
});

const clamp = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value));

/** Velocity as Phaser Arcade computes it: gravity and acceleration, else linear drag, then the limits. */
function computeVelocity(body: Body, seconds: number): void {
  if (body.allowGravity) body.velocityY += body.gravity * seconds;
  if (body.accelerationX !== 0) {
    body.velocityX += body.accelerationX * seconds;
  } else if (body.dragX !== 0) {
    const drag = body.dragX * seconds;
    if (body.velocityX - drag > 0) body.velocityX -= drag;
    else if (body.velocityX + drag < 0) body.velocityX += drag;
    else body.velocityX = 0;
  }
  body.velocityX = clamp(body.velocityX, body.maxVelocityX);
  body.velocityY = clamp(body.velocityY, body.maxVelocityY);
}

/** Rows a vertical span covers; a span ending on a tile edge does not reach into the next tile. */
function tilesAcross(from: number, to: number): [number, number] {
  return [Math.floor((from + EPSILON) / TILE), Math.ceil((to - EPSILON) / TILE) - 1];
}

const anySolid = (grid: TileGrid, column: number, [first, last]: [number, number], vertical: boolean): boolean => {
  for (let index = first; index <= last; index++) {
    if (vertical ? grid.isSolid(index, column) : grid.isSolid(column, index)) return true;
  }
  return false;
};

/** Moves along x and stops at the first solid column. A step never crosses a whole tile at the game's speeds. */
function moveX(body: Body, grid: TileGrid, distance: number): void {
  if (distance === 0) return;
  body.x += distance;
  const rows = tilesAcross(body.y - body.height, body.y);
  const half = body.width / 2;
  if (distance > 0) {
    const column = Math.floor((body.x + half - EPSILON) / TILE);
    if (anySolid(grid, column, rows, false)) {
      body.x = column * TILE - half;
      body.velocityX = 0;
    }
  } else {
    const column = Math.floor((body.x - half + EPSILON) / TILE);
    if (anySolid(grid, column, rows, false)) {
      body.x = (column + 1) * TILE + half;
      body.velocityX = 0;
    }
  }
}

/** Moved aside by something else, e.g. pulled: walls stop it, its own velocity stays. */
export function shiftBody(body: Body, grid: TileGrid, distance: number): void {
  const { velocityX } = body;
  moveX(body, grid, distance);
  body.velocityX = velocityX;
}

function moveY(body: Body, grid: TileGrid, distance: number): void {
  if (distance === 0) return;
  body.y += distance;
  const half = body.width / 2;
  const columns = tilesAcross(body.x - half, body.x + half);
  if (distance > 0) {
    const row = Math.floor((body.y - EPSILON) / TILE);
    if (anySolid(grid, row, columns, true)) {
      body.y = row * TILE;
      body.velocityY = 0;
    }
  } else {
    const row = Math.floor((body.y - body.height + EPSILON) / TILE);
    if (anySolid(grid, row, columns, true)) {
      body.y = (row + 1) * TILE + body.height;
      body.velocityY = 0;
    }
  }
}

const onEdge = (value: number): boolean => Math.abs(value - Math.round(value / TILE) * TILE) < EPSILON;

/** What the body touches now: read by the rules in the next step, like `body.blocked` in Arcade. */
function touching(body: Body, grid: TileGrid): Contacts {
  const { left, right, top, bottom } = bodyBox(body);
  const rows = tilesAcross(top, bottom);
  const columns = tilesAcross(left, right);
  return {
    left: onEdge(left) && anySolid(grid, Math.round(left / TILE) - 1, rows, false),
    right: onEdge(right) && anySolid(grid, Math.round(right / TILE), rows, false),
    up: onEdge(top) && anySolid(grid, Math.round(top / TILE) - 1, columns, true),
    down: onEdge(bottom) && anySolid(grid, Math.round(bottom / TILE), columns, true),
  };
}

/** One fixed step: x first, then y, so a body slides along walls and floors. */
export function stepBody(body: Body, grid: TileGrid, deltaMs: number): void {
  const seconds = deltaMs / 1000;
  computeVelocity(body, seconds);
  moveX(body, grid, body.velocityX * seconds);
  moveY(body, grid, body.velocityY * seconds);
  body.blocked = touching(body, grid);
}
