import { TILE } from '../config/gameplay.ts';
import type { Area } from './types.ts';

export const SOLID = '#';
export const EMPTY = '.';

type Terrain = Pick<Area, 'terrain'>;

export const areaSize = ({ terrain }: Terrain): { width: number; height: number } => ({
  width: (terrain[0]?.length ?? 0) * TILE,
  height: terrain.length * TILE,
});

export const isSolid = ({ terrain }: Terrain, column: number, row: number): boolean =>
  terrain[row]?.[column] === SOLID;

/** Columns touched by a box centred on x. */
function columns(x: number, width: number): number[] {
  const first = Math.floor((x - width / 2) / TILE);
  const last = Math.ceil((x + width / 2) / TILE) - 1;
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** Whether a box standing at (x, y) overlaps solid terrain. */
export function overlapsTerrain(area: Terrain, x: number, y: number, width: number, height: number): boolean {
  const firstRow = Math.floor((y - height) / TILE);
  const lastRow = Math.ceil(y / TILE) - 1;
  for (let row = firstRow; row <= lastRow; row++) {
    if (columns(x, width).some((column) => isSolid(area, column, row))) return true;
  }
  return false;
}

/** Whether the whole bottom edge of the box rests on solid terrain. */
export function standsOnTerrain(area: Terrain, x: number, y: number, width: number): boolean {
  return y % TILE === 0 && columns(x, width).every((column) => isSolid(area, column, y / TILE));
}

/** Runs of columns without any terrain, as [first column, width]. */
export function holes({ terrain }: Terrain): [column: number, width: number][] {
  const found: [number, number][] = [];
  const count = terrain[0]?.length ?? 0;
  let start = -1;
  for (let column = 0; column <= count; column++) {
    const empty = column < count && terrain.every((row) => row[column] !== SOLID);
    if (empty && start < 0) start = column;
    if (!empty && start >= 0) {
      found.push([start, column - start]);
      start = -1;
    }
  }
  return found;
}
