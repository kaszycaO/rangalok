import { expect, it } from 'vitest';
import { HEROINE, TILE } from '../src/config/gameplay';
import { isSolid } from '../src/level/terrain';
import type { Area, ChapterList, Level } from '../src/level/types';
import { readJson, PUBLIC_DIR } from '../tools/lib';

const { jumpSpeed, gravity, runSpeed } = HEROINE;
const HIGHEST = Math.floor(jumpSpeed ** 2 / (2 * gravity) / TILE);

/** How many columns away she can land on a surface the given number of rows higher. */
const reachOf = (rise: number): number =>
  Math.floor((runSpeed * (jumpSpeed + Math.sqrt(jumpSpeed ** 2 - 2 * gravity * Math.max(rise, 0) * TILE))) / gravity / TILE);

/** Surfaces she can stand on but never gets to; `column:row` of their left ends. Obstacles in the way are not considered. */
function unreachable(area: Area): string[] {
  const free = (c: number, r: number): boolean => !isSolid(area, c, r);
  const columns = area.terrain[0]!.length;
  const spots: [number, number][] = [];
  area.terrain.forEach((row, r) => {
    for (let c = 0; c < columns; c++) if (row[c] === '#' && r > 1 && free(c, r - 1) && free(c, r - 2)) spots.push([c, r]);
  });
  const entries = area.objects.filter(({ type }) => type === 'start' || type === 'portal');
  const reached = new Set(entries.map(({ x, y }) => `${Math.floor(x / TILE)}:${y / TILE}`));
  const queue = spots.filter(([c, r]) => reached.has(`${c}:${r}`));
  while (queue.length > 0) {
    const [c, r] = queue.pop()!;
    for (const [c2, r2] of spots) {
      if (reached.has(`${c2}:${r2}`) || r - r2 > HIGHEST || Math.abs(c2 - c) - 1 > reachOf(r - r2)) continue;
      reached.add(`${c2}:${r2}`);
      queue.push([c2, r2]);
    }
  }
  /** A lone tile with nothing on it, such as a hook for a lantern, is not a platform. */
  const lone = (c: number, r: number): boolean =>
    !isSolid(area, c - 1, r) && !isSolid(area, c + 1, r) && !area.objects.some(({ x, y }) => Math.floor(x / TILE) === c && y === r * TILE);
  return spots
    .filter(([c, r]) => !reached.has(`${c}:${r}`) && !lone(c, r) && !spots.some(([c2, r2]) => c2 === c - 1 && r2 === r))
    .map(([c, r]) => `${area.id} ${c}:${r}`);
}

it('every platform of the game can be reached', () => {
  const ids = (readJson(`${PUBLIC_DIR}levels/chapters.json`) as ChapterList).chapters.flatMap(({ levels }) => levels);
  const lost = ids.flatMap((id) => {
    const level = readJson(`${PUBLIC_DIR}levels/${id}.json`) as Level;
    return [level.main, ...level.hiddenRooms].flatMap((area) => unreachable(area).map((where) => `${id} ${where}`));
  });
  expect(lost).toEqual([]);
});
