import { expect, it } from 'vitest';
import { DOUBLE_JUMP, HEROINE, TILE } from '../src/config/gameplay';
import { isSolid } from '../src/level/terrain';
import type { Area, ChapterList, Level } from '../src/level/types';
import { readJson, PUBLIC_DIR } from '../tools/lib';

const { jumpSpeed, gravity, runSpeed } = HEROINE;
const HIGHEST = Math.floor(jumpSpeed ** 2 / (2 * gravity) / TILE);

/** How many columns away she can land on a surface the given number of rows higher. */
const reachOf = (rise: number): number =>
  Math.floor((runSpeed * (jumpSpeed + Math.sqrt(jumpSpeed ** 2 - 2 * gravity * Math.max(rise, 0) * TILE))) / gravity / TILE);
/** Zryw in the air: a stretch at its speed without falling, so at least this many columns further. */
const DASH = Math.floor((HEROINE.dash.speed * HEROINE.dash.time) / 1000 / TILE);

/** With Podskok radości: a second jump at the top of the first. */
const HIGHEST_TWICE = Math.floor((jumpSpeed ** 2 * (1 + DOUBLE_JUMP.speedFactor ** 2)) / (2 * gravity) / TILE);
const reachTwice = (rise: number): number => Math.floor((runSpeed * jumpSpeed) / gravity / TILE) + reachOf(Math.max(rise - HIGHEST, 0));

/** Surfaces she can stand on but never gets to; `column:row` of their left ends. Obstacles in the way are not considered.
 * `twice`: she has Podskok radości; without it, those only it reaches are left out when something waits on them.
 * `dash`: she has Zryw, as in every chapter after the first. */
function unreachable(area: Area, twice: boolean, dash: boolean): string[] {
  const further = dash ? DASH : 0;
  const free = (c: number, r: number): boolean => !isSolid(area, c, r);
  const columns = area.terrain[0]!.length;
  const spots: [number, number][] = [];
  area.terrain.forEach((row, r) => {
    for (let c = 0; c < columns; c++) if (row[c] === '#' && r > 1 && free(c, r - 1) && free(c, r - 2)) spots.push([c, r]);
  });
  const entries = area.objects.filter(({ type }) => type === 'start' || type === 'portal');
  const reached = new Set(entries.map(({ x, y }) => `${Math.floor(x / TILE)}:${y / TILE}`));
  const walk = (reached: Set<string>, highest: number, reach: (rise: number) => number): Set<string> => {
    const queue = spots.filter(([c, r]) => reached.has(`${c}:${r}`));
    while (queue.length > 0) {
      const [c, r] = queue.pop()!;
      for (const [c2, r2] of spots) {
        if (reached.has(`${c2}:${r2}`) || r - r2 > highest || Math.abs(c2 - c) - 1 > reach(r - r2)) continue;
        reached.add(`${c2}:${r2}`);
        queue.push([c2, r2]);
      }
    }
    return reached;
  };
  const once = walk(new Set(reached), HIGHEST, (rise) => reachOf(rise) + further);
  if (twice) walk(reached, HIGHEST_TWICE, (rise) => reachTwice(rise) + further);
  else for (const spot of once) reached.add(spot);
  /** A lone tile with nothing on it, such as a hook for a lantern, is not a platform. */
  const lone = (c: number, r: number): boolean =>
    !isSolid(area, c - 1, r) && !isSolid(area, c + 1, r) && !area.objects.some(({ x, y }) => Math.floor(x / TILE) === c && y === r * TILE);
  /** The whole platform this spot begins. */
  const span = (c: number, r: number): number[] => {
    const columns: number[] = [];
    for (let at = c; spots.some(([c2, r2]) => c2 === at && r2 === r); at++) columns.push(at);
    return columns;
  };
  /** Something on it or above it: a reward for the climb. */
  const holds = (c: number, r: number): boolean => {
    const columns = span(c, r);
    return area.objects.some(({ x, y }) => columns.includes(Math.floor(x / TILE)) && y <= r * TILE && y > (r - 3) * TILE);
  };
  return spots
    .filter(([c, r]) => !reached.has(`${c}:${r}`) && !lone(c, r) && !spots.some(([c2, r2]) => c2 === c - 1 && r2 === r))
    .filter(([c, r]) => twice || !holds(c, r))
    .map(([c, r]) => `${area.id} ${c}:${r}`);
}

const lostIn = (twice: boolean): string[] => {
  const chapters = (readJson(`${PUBLIC_DIR}levels/chapters.json`) as ChapterList).chapters;
  // From the second chapter on she always has Zryw.
  const ids = chapters.flatMap(({ levels, epilogue }, index) => [...levels, ...(epilogue === undefined ? [] : [epilogue])].map((id) => ({ id, dash: index >= 1 })));
  return ids.flatMap(({ id, dash }) => {
    const level = readJson(`${PUBLIC_DIR}levels/${id}.json`) as Level;
    return [level.main, ...level.hiddenRooms].flatMap((area) => unreachable(area, twice, dash).map((where) => `${id} ${where}`));
  });
};

it('every platform of the game can be reached, with Podskok radości at most', () => {
  expect(lostIn(true)).toEqual([]);
});

it('a platform only Podskok radości reaches holds a reward', () => {
  expect(lostIn(false)).toEqual([]);
});
