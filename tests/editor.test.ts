import { describe, expect, it } from 'vitest';
import { History } from '../src/editor/history';
import {
  addLandingPoint,
  addObject,
  addRoom,
  createLevel,
  duplicate,
  lineCells,
  linkPortals,
  paint,
  rectangleCells,
  removeRoom,
  removeSelected,
  resizeArea,
  setPoint,
  snap,
} from '../src/editor/operations';
import { isSolid, standsOnTerrain } from '../src/level/terrain';
import type { Level, PortalObject } from '../src/level/types';
import { parseLevel, validateLevel } from '../src/level/validate';

const FLOOR = 15 * 16;
const objects = (level: Level, type: string) => level.main.objects.filter((object) => object.type === type);
const portal = (level: Level, id: string) =>
  [level.main, ...level.hiddenRooms].flatMap((area) => area.objects).find((object) => object.id === id) as PortalObject;

/** Two main portals and two rooms with a portal each. */
function withPortals() {
  let level = createLevel();
  const first = addObject(level, 'main', 'portal', { x: 200, y: FLOOR });
  const second = addObject(first.level, 'main', 'portal', { x: 300, y: FLOOR });
  level = addRoom(addRoom(second.level).level).level;
  const rooms = level.hiddenRooms.map((room) => ({ id: room.id, portal: room.objects[0]!.id }));
  return { level, first: first.id, second: second.id, rooms };
}

describe('editor operations', () => {
  it('start from a level that can be played', () => {
    expect(validateLevel(createLevel())).toMatchObject({ errors: [], warnings: [] });
  });

  it('paint inside the area only and keep the original untouched', () => {
    const level = createLevel();
    const before = JSON.stringify(level);
    const painted = paint(level, 'main', [{ column: 0, row: 0 }, { column: -1, row: 0 }, { column: 5000, row: 9999 }], true);
    expect(isSolid(painted.main, 0, 0)).toBe(true);
    expect(painted.main.terrain.every((row) => row.length === 100)).toBe(true);
    expect(JSON.stringify(level)).toBe(before);
    expect(paint(painted, 'main', [{ column: 0, row: 0 }], true)).toBe(painted);
  });

  it('draw lines without gaps and rectangles in any direction', () => {
    expect(lineCells({ column: 0, row: 0 }, { column: 3, row: 1 })).toHaveLength(4);
    expect(rectangleCells({ column: 2, row: 2 }, { column: 1, row: 0 })).toHaveLength(6);
  });

  it('give new ids every time, even after removal', () => {
    const level = createLevel();
    const ids = new Set(Array.from({ length: 50 }, () => addObject(level, 'main', 'brush', { x: 50, y: 50 }).id));
    expect(ids.size).toBe(50);
  });

  it('move the only start instead of adding a second', () => {
    const { level } = addObject(createLevel(), 'main', 'start', { x: 200, y: FLOOR });
    expect(objects(level, 'start')).toMatchObject([{ x: 200 }]);
  });

  it('snap grounded objects to the grid whatever the setting', () => {
    expect(snap('vampling', { x: 33.3, y: 231 }, false)).toEqual({ x: 33, y: 224 });
    expect(snap('brush', { x: 33.3, y: 231 }, false)).toEqual({ x: 33, y: 231 });
    expect(snap('brush', { x: 33.3, y: 231 }, true)).toEqual({ x: 32, y: 232 });
  });

  it('link portals both ways and free earlier partners', () => {
    const { level, first, second, rooms } = withPortals();
    let linked = linkPortals(level, first, rooms[0]!.portal);
    linked = linkPortals(linked, second, rooms[1]!.portal);
    expect(validateLevel(linked).errors).toEqual([]);
    linked = linkPortals(linked, second, rooms[0]!.portal);
    expect([first, second, rooms[0]!.portal, rooms[1]!.portal].map((id) => portal(linked, id).targetPortalId)).toEqual([
      '',
      rooms[0]!.portal,
      second,
      '',
    ]);
  });

  it('unlink portals when their target or room is removed', () => {
    const { level, first, rooms } = withPortals();
    const linked = linkPortals(level, first, rooms[0]!.portal);
    expect(portal(removeRoom(linked, rooms[0]!.id), first).targetPortalId).toBe('');
    const removed = removeSelected(linked, 'main', [{ objectId: first, landing: null }]);
    expect(portal(removed, rooms[0]!.portal).targetPortalId).toBe('');
  });

  it('keep at least one landing point', () => {
    const added = addObject(createLevel(), 'main', 'vampire', { x: 200, y: FLOOR });
    const two = addLandingPoint(added.level, 'main', added.id);
    const one = removeSelected(two, 'main', [{ objectId: added.id, landing: 0 }]);
    const still = removeSelected(one, 'main', [{ objectId: added.id, landing: 0 }]);
    expect([two, one, still].map((level) => (objects(level, 'vampire')[0] as any).landingPoints.length)).toEqual([2, 1, 1]);
    const moved = setPoint(one, 'main', { objectId: added.id, landing: 0 }, { x: 1, y: 2 });
    expect(objects(moved, 'vampire')[0]).toMatchObject({ x: 200, landingPoints: [{ x: 1, y: 2 }] });
  });

  it('duplicate with new ids and without links, skipping single objects', () => {
    const { level, first, rooms } = withPortals();
    const linked = linkPortals(level, first, rooms[0]!.portal);
    const start = objects(linked, 'start')[0]!.id;
    const copy = duplicate(linked, 'main', [first, start].map((objectId) => ({ objectId, landing: null })));
    expect(copy.ids).toHaveLength(1);
    expect(portal(copy.level, copy.ids[0]!).targetPortalId).toBe('');
    expect(portal(copy.level, first).targetPortalId).toBe(rooms[0]!.portal);
  });

  it('resize from the top and right, keeping objects on the floor', () => {
    const level = createLevel();
    for (const [columns, rows] of [[120, 30], [120, 14]] as const) {
      const resized = resizeArea(level, 'main', columns, rows);
      expect(resized.main.terrain).toHaveLength(rows);
      expect(resized.main.terrain.every((row) => row.length === columns)).toBe(true);
      const start = objects(resized, 'start')[0]!;
      expect(standsOnTerrain(resized.main, start.x, start.y, 16)).toBe(true);
      expect(parseLevel(resized).errors).toEqual([]);
    }
    expect(resizeArea(level, 'main', 1, 1).main.terrain).toHaveLength(12);
    expect(resizeArea(level, 'main', 100, 20)).toBe(level);
  });
});

describe('History', () => {
  it('undoes, redoes and forgets the future after a new change', () => {
    const history = new History(0);
    history.apply(1);
    history.apply(2);
    history.undo();
    expect(history.current).toBe(1);
    history.redo();
    expect(history.current).toBe(2);
    history.undo();
    history.apply(5);
    history.redo();
    expect([history.current, history.canRedo]).toEqual([5, false]);
  });

  it('treats one gesture as one step and ignores no-ops', () => {
    const history = new History(0);
    const gesture = Symbol();
    history.apply(0);
    history.apply(1, gesture);
    history.apply(2, gesture);
    history.apply(3, Symbol());
    history.undo();
    expect(history.current).toBe(2);
    history.undo();
    expect([history.current, history.canUndo]).toEqual([0, false]);
  });

  it('keeps a limited past', () => {
    const history = new History(0, 2);
    for (let value = 1; value <= 5; value++) history.apply(value);
    for (let step = 0; step < 5; step++) history.undo();
    expect(history.current).toBe(3);
  });
});
