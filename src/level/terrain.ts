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

/** Number of terrain tiles in the sheet, one for every set of exposed sides. */
export const TERRAIN_FRAMES = 16;

/** The tile to draw: 1 for an exposed top, 2 right, 4 bottom, 8 left. Terrain goes on past the sides and the bottom. */
export function terrainFrame(area: Terrain, column: number, row: number): number {
  const { terrain } = area;
  const exposed = (c: number, r: number): boolean =>
    c >= 0 && c < terrain[0]!.length && r < terrain.length && !isSolid(area, c, r);
  return (
    (exposed(column, row - 1) ? 1 : 0) +
    (exposed(column + 1, row) ? 2 : 0) +
    (exposed(column, row + 1) ? 4 : 0) +
    (exposed(column - 1, row) ? 8 : 0)
  );
}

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

/** The x nearest to `x`, between `min` and `max`, where a box standing at y overlaps no terrain; `x` itself when there is none. */
export function clearX(area: Terrain, x: number, y: number, width: number, height: number, min: number, max: number): number {
  const start = Math.round(Math.min(max, Math.max(min, x)));
  for (let distance = 0; distance <= max - min; distance++) {
    for (const candidate of [start - distance, start + distance]) {
      if (candidate >= min && candidate <= max && !overlapsTerrain(area, candidate, y, width, height)) return candidate;
    }
  }
  return x;
}

/** Whether the whole bottom edge of the box rests on solid terrain. */
export function standsOnTerrain(area: Terrain, x: number, y: number, width: number): boolean {
  return y % TILE === 0 && columns(x, width).every((column) => isSolid(area, column, y / TILE));
}

/** Whether there is no terrain under the box down to the bottom of the area: water, for a vampire living in it. */
export function overHole(area: Terrain, x: number, y: number, width: number): boolean {
  const { terrain } = area;
  for (let row = Math.floor(y / TILE); row < terrain.length; row++) {
    if (columns(x, width).some((column) => isSolid(area, column, row))) return false;
  }
  return true;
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
