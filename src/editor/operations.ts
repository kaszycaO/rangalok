import { DYBUK, TILE, VIEW } from '../config/gameplay';
import { makeDistrictObject, onGrid } from './district';
import { kindOf, rulesFor, rulesOf, type Rules } from './kinds';
import { TEXTURE_LETTERS } from '../level/textures';
import { EMPTY, SOLID } from '../level/terrain';
import type { Area, Level, LevelObject, ObjectType, Point, PortalObject, Topic } from '../level/types';
import { HEROINE_ID } from '../story/types';
import { MAX_COLUMNS, MAX_ROWS } from '../level/validate';

/** Every operation returns a new level, or the same one when nothing changes. */

export interface Cell {
  column: number;
  row: number;
}

export interface Selected {
  objectId: string;
  /** Index of a vampire's landing point, or null for the object itself. */
  landing: number | null;
}

const ITEM_STEP = 8;

export const allAreas = (level: Level): Area[] => [level.main, ...level.hiddenRooms];

export const findArea = (level: Level, areaId: string): Area =>
  allAreas(level).find(({ id }) => id === areaId) ?? level.main;

/** Random rather than numbered: the id of a deleted item must never return, because saves remember it. */
export const newId = (prefix: string): string => `${prefix}-${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)}`;

export function updateArea(level: Level, areaId: string, change: (area: Area) => Area): Level {
  if (level.main.id === areaId) {
    const main = change(level.main);
    return main === level.main ? level : { ...level, main };
  }
  const hiddenRooms = level.hiddenRooms.map((room) => (room.id === areaId ? change(room) : room));
  return hiddenRooms.every((room, index) => room === level.hiddenRooms[index]) ? level : { ...level, hiddenRooms };
}

const updateObjects = (level: Level, areaId: string, change: (objects: LevelObject[]) => LevelObject[]): Level =>
  updateArea(level, areaId, (area) => ({ ...area, objects: change(area.objects) }));

function makeArea(id: string, name: string, columns: number, rows: number, floor: number): Area {
  const terrain = Array.from({ length: rows }, (_, row) => (row >= rows - floor ? SOLID : EMPTY).repeat(columns));
  return { id, name, terrain, objects: [] };
}

/** A small level that can be played at once. */
export function createLevel(): Level {
  const columns = 100;
  const rows = 20;
  const floor = 5;
  const y = (rows - floor) * TILE;
  const main = makeArea('main', 'Mapa główna', columns, rows, floor);
  const at = (share: number): number => Math.round((columns * share) / 100) * TILE + TILE / 2;
  main.objects = [
    { id: newId('start'), type: 'start', x: 3 * TILE + TILE / 2, y },
    ...[30, 60, 90].map((share): LevelObject => ({ id: newId('checkpoint'), type: 'checkpoint', x: at(share), y })),
    { id: newId('finish'), type: 'finish', x: (columns - 4) * TILE, y },
  ];
  return { formatVersion: 1, id: 'nowy-poziom', name: 'Nowy poziom', main, hiddenRooms: [] };
}

export function paint(level: Level, areaId: string, cells: readonly Cell[], solid: boolean): Level {
  return updateArea(level, areaId, (area) => {
    const character = solid ? SOLID : EMPTY;
    const rows = new Map<number, string[]>();
    for (const { column, row } of cells) {
      const text = area.terrain[row];
      if (text === undefined || column < 0 || column >= text.length) continue;
      if ((rows.get(row)?.[column] ?? text[column]) === character) continue;
      if (!rows.has(row)) rows.set(row, [...text]);
      rows.get(row)![column] = character;
    }
    if (rows.size === 0) return area;
    return { ...area, terrain: area.terrain.map((text, row) => rows.get(row)?.join('') ?? text) };
  });
}

/** Cells on a straight line, so a fast stroke leaves no gaps. */
export function lineCells(from: Cell, to: Cell): Cell[] {
  const steps = Math.max(Math.abs(to.column - from.column), Math.abs(to.row - from.row));
  return Array.from({ length: steps + 1 }, (_, step) => {
    const t = steps === 0 ? 0 : step / steps;
    return {
      column: Math.round(from.column + (to.column - from.column) * t),
      row: Math.round(from.row + (to.row - from.row) * t),
    };
  });
}

export type Layer = 'terrain' | 'backdrop';

/** The letter of a texture, added to the level's list when new; null when the list is full. */
function letterOf(level: Level, texture: string): { level: Level; letter: string | null } {
  const textures = level.textures ?? [];
  const index = textures.indexOf(texture);
  if (index >= 0) return { level, letter: TEXTURE_LETTERS[index]! };
  const letter = TEXTURE_LETTERS[textures.length] ?? null;
  return { level: letter === null ? level : { ...level, textures: [...textures, texture] }, letter };
}

function setLetters(rows: readonly string[], cells: readonly Cell[], letterFor: (cell: Cell) => string): string[] | null {
  const changed = new Map<number, string[]>();
  for (const cell of cells) {
    const { column, row } = cell;
    const text = rows[row];
    if (text === undefined || column < 0 || column >= text.length) continue;
    const letter = letterFor(cell);
    if ((changed.get(row)?.[column] ?? text[column]) === letter) continue;
    if (!changed.has(row)) changed.set(row, [...text]);
    changed.get(row)![column] = letter;
  }
  return changed.size === 0 ? null : rows.map((text, row) => changed.get(row)?.join('') ?? text);
}

const blank = ({ terrain }: Area): string[] => terrain.map((row) => EMPTY.repeat(row.length));

/** Paints a layer with a texture; null is the look of the theme on terrain, and nothing on a backdrop. */
export function paintTexture(level: Level, areaId: string, layer: Layer, cells: readonly Cell[], texture: string | null): Level {
  const { level: listed, letter } = texture === null ? { level, letter: EMPTY } : letterOf(level, texture);
  if (letter === null) return level;
  const key = layer === 'terrain' ? 'skin' : 'backdrop';
  const solid = layer === 'terrain' ? paint(listed, areaId, cells, true) : listed;
  const painted = updateArea(solid, areaId, (area) => {
    const rows = setLetters(area[key] ?? blank(area), cells, () => letter);
    return rows ? { ...area, [key]: rows } : area;
  });
  return painted === listed ? level : painted;
}

/** Removes terrain together with its texture, or a piece of backdrop. */
export function erase(level: Level, areaId: string, layer: Layer, cells: readonly Cell[]): Level {
  if (layer === 'backdrop') return findArea(level, areaId).backdrop ? paintTexture(level, areaId, layer, cells, null) : level;
  return updateArea(paint(level, areaId, cells, false), areaId, (area) => {
    const rows = area.skin && setLetters(area.skin, cells, () => EMPTY);
    return rows ? { ...area, skin: rows } : area;
  });
}

export function rectangleCells(a: Cell, b: Cell): Cell[] {
  const cells: Cell[] = [];
  for (let row = Math.min(a.row, b.row); row <= Math.max(a.row, b.row); row++) {
    for (let column = Math.min(a.column, b.column); column <= Math.max(a.column, b.column); column++) {
      cells.push({ column, row });
    }
  }
  return cells;
}

/**
 * Grounded objects always sit on the grid vertically: otherwise they could not stand on terrain. Some sit in a tile,
 * and a Klocek fills whole ones: `tiles` is its width, so that its edges fall on the grid.
 */
export function snap(type: string, point: Point, enabled: boolean, rules: Rules = rulesFor('level'), tiles = 1): Point {
  const { grounded, onGrid: inTile } = rules(type);
  if (inTile) return onGrid(point);
  const { x, y } = point;
  const to = (value: number, step: number): number => Math.round(value / step) * step;
  if (type === 'block') {
    const half = (tiles * TILE) / 2;
    return { x: to(x - half, TILE) + half, y: to(y, TILE) };
  }
  return {
    x: enabled ? to(x, ITEM_STEP) : Math.round(x),
    y: grounded ? to(y, TILE) : enabled ? to(y, ITEM_STEP) : Math.round(y),
  };
}

/** What the catalog chooses beside the type: who a character is, what a decor shows. */
export interface Preset {
  characterId?: string;
  decorId?: string;
  blockId?: string;
}

function makeObject(type: ObjectType, point: Point, preset: Preset = {}): LevelObject {
  const base = { id: newId(type), ...point };
  if (type === 'portal') return { ...base, type, targetPortalId: '' };
  if (type === 'vampire') return { ...base, type, landingPoints: [{ x: point.x + 4 * TILE, y: point.y }] };
  if (type === 'npc') return { ...base, type, characterId: preset.characterId ?? 'dadi', sceneId: '' };
  if (type === 'trigger') return { ...base, type, sceneId: '' };
  if (type === 'bubble') return { ...base, type, characterId: preset.characterId ?? HEROINE_ID, lines: [] };
  if (type === 'book') return { ...base, type, bookId: '' };
  if (type === 'boss') return { ...base, type, checkpointId: '' };
  if (type === 'arena') return { ...base, type, characterId: 'trytytka', width: 24, hits: 3, attacks: ['scream', 'brushes'], masked: true, introScene: '', fleeScene: '' };
  if (type === 'decor') return { ...base, type, decorId: preset.decorId ?? 'lantern' };
  if (type === 'wave') return { ...base, type, enemy: 'vampling', count: 3, delay: 2, every: 3 };
  if (type === 'stop' || type === 'marcher') return { ...base, type };
  if (type === 'block') return { ...base, type, blockId: preset.blockId ?? '' };
  if (type === 'dybukBlock') return { ...base, type, radius: DYBUK.radius };
  return { ...base, type };
}

/** A start or finish that already exists is moved instead of doubled. A type the document cannot have changes nothing. */
export function addObject(level: Level, areaId: string, type: string, point: Point, preset: Preset = {}): { level: Level; id: string } {
  const kind = kindOf(level);
  const existing = rulesOf(kind, type).single ? level.main.objects.find((object) => object.type === type) : undefined;
  if (existing) return { level: setPoint(level, areaId, { objectId: existing.id, landing: null }, point), id: existing.id };
  const object = kind === 'district' ? (makeDistrictObject(level, type, newId(type), point, preset) as unknown as LevelObject | null) : makeObject(type as ObjectType, point, preset);
  if (!object) return { level, id: '' };
  return { level: updateObjects(level, areaId, (objects) => [...objects, object]), id: object.id };
}

/** Changes the story part of an NPC, a trigger or a bubble, the checkpoint of a boss or the picture of a decor. An empty condition or image is removed. */
export function setStory(level: Level, areaId: string, objectId: string, change: { characterId?: string; sceneId?: string; lines?: string[]; after?: string; until?: string; liked?: string; answered?: string; bookId?: string; checkpointId?: string; decorId?: string; blockId?: string; introScene?: string; fleeScene?: string; width?: number; hits?: number; attacks?: string[]; masked?: boolean; pace?: number; time?: number; untargetable?: boolean; colored?: boolean; enemy?: string; count?: number; delay?: number; every?: number; stopId?: string; topics?: Topic[]; image?: string; text?: string; radius?: number; big?: boolean }): Level {
  return updateObjects(level, areaId, (objects) =>
    objects.map((object) => {
      if (object.id !== objectId) return object;
      // An empty condition, or an empty optional field of the procession, is removed.
      const changed = Object.entries({ ...object, ...change }).filter(
        ([key, value]) =>
          !(['after', 'until', 'liked', 'answered', 'stopId', 'characterId', 'image', 'text'].includes(key) && value === '') &&
          !(key === 'time' && Number.isNaN(value)) &&
          !((key === 'colored' || key === 'big') && value === false) &&
          !(key === 'topics' && Array.isArray(value) && value.length === 0),
      );
      return Object.fromEntries(changed) as unknown as LevelObject;
    }),
  );
}

export function pointOf(area: Area, { objectId, landing }: Selected): Point | null {
  const object = area.objects.find(({ id }) => id === objectId);
  if (!object) return null;
  if (landing === null) return object;
  return object.type === 'vampire' ? (object.landingPoints[landing] ?? null) : null;
}

export function setPoint(level: Level, areaId: string, { objectId, landing }: Selected, { x, y }: Point): Level {
  return updateObjects(level, areaId, (objects) =>
    objects.map((object) => {
      if (object.id !== objectId) return object;
      if (landing === null) return { ...object, x, y };
      if (object.type !== 'vampire') return object;
      return { ...object, landingPoints: object.landingPoints.map((point, index) => (index === landing ? { x, y } : point)) };
    }),
  );
}

/** Unlinks portals that point at something that is gone. */
function unlinkMissing(level: Level): Level {
  const ids = new Set(allAreas(level).flatMap(({ objects }) => objects.map(({ id }) => id)));
  return allAreas(level).reduce(
    (result, area) =>
      area.objects.some((object) => object.type === 'portal' && object.targetPortalId !== '' && !ids.has(object.targetPortalId))
        ? updateObjects(result, area.id, (objects) =>
            objects.map((object) =>
              object.type === 'portal' && !ids.has(object.targetPortalId) ? { ...object, targetPortalId: '' } : object,
            ),
          )
        : result,
    level,
  );
}

/** Removing a vampire's last landing point is refused: it needs at least one. */
export function removeSelected(level: Level, areaId: string, selection: readonly Selected[]): Level {
  const whole = new Set(selection.filter(({ landing }) => landing === null).map(({ objectId }) => objectId));
  const landings = selection.filter(({ objectId, landing }) => landing !== null && !whole.has(objectId));
  if (whole.size === 0 && landings.length === 0) return level;
  const result = updateObjects(level, areaId, (objects) =>
    objects
      .filter(({ id }) => !whole.has(id))
      .map((object) => {
        if (object.type !== 'vampire') return object;
        const removed = new Set(landings.filter(({ objectId }) => objectId === object.id).map(({ landing }) => landing));
        const landingPoints = object.landingPoints.filter((_, index) => !removed.has(index));
        return removed.size === 0 || landingPoints.length === 0 ? object : { ...object, landingPoints };
      }),
  );
  return unlinkMissing(result);
}

/** Copies whole objects half a tile to the side; single objects and portal links are not copied. */
export function duplicate(level: Level, areaId: string, selection: readonly Selected[]): { level: Level; ids: string[] } {
  const ids = new Set(selection.filter(({ landing }) => landing === null).map(({ objectId }) => objectId));
  const copies = findArea(level, areaId)
    .objects.filter(({ id, type }) => ids.has(id) && !rulesOf(kindOf(level), type).single)
    .map((object): LevelObject => {
      const copy = { ...structuredClone(object), id: newId(object.type), x: object.x + TILE };
      if (copy.type === 'portal') copy.targetPortalId = '';
      return copy;
    });
  if (copies.length === 0) return { level, ids: [] };
  return { level: updateObjects(level, areaId, (objects) => [...objects, ...copies]), ids: copies.map(({ id }) => id) };
}

export function addLandingPoint(level: Level, areaId: string, vampireId: string): Level {
  return updateObjects(level, areaId, (objects) =>
    objects.map((object) => {
      if (object.id !== vampireId || object.type !== 'vampire') return object;
      const last = object.landingPoints.at(-1) ?? object;
      return { ...object, landingPoints: [...object.landingPoints, { x: last.x + 2 * TILE, y: last.y }] };
    }),
  );
}

/** Links two portals both ways and frees whatever they were linked to before. */
export function linkPortals(level: Level, firstId: string, secondId: string): Level {
  const pair = new Set([firstId, secondId]);
  const relink = (portal: PortalObject): PortalObject => {
    let { targetPortalId } = portal;
    if (portal.id === firstId) targetPortalId = secondId;
    else if (portal.id === secondId) targetPortalId = firstId;
    else if (pair.has(targetPortalId)) targetPortalId = '';
    return targetPortalId === portal.targetPortalId ? portal : { ...portal, targetPortalId };
  };
  return allAreas(level).reduce(
    (result, area) =>
      updateObjects(result, area.id, (objects) => objects.map((object) => (object.type === 'portal' ? relink(object) : object))),
    level,
  );
}

/** Tiles added on each side of an area; a negative number cuts them off. */
export interface Growth {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
}

/**
 * Adds or cuts tiles on any side. Terrain and its textures go on from the edge, so floors and walls continue; the backdrop
 * and the sky above do not. Objects keep their place on the terrain. A size outside the limits changes nothing.
 */
export function growArea(level: Level, areaId: string, { left = 0, right = 0, top = 0, bottom = 0 }: Growth): Level {
  const area = findArea(level, areaId);
  const columns = area.terrain[0]!.length + left + right;
  const rows = area.terrain.length + top + bottom;
  const fits = columns >= VIEW.minWidth / TILE && columns <= MAX_COLUMNS && rows >= VIEW.minHeight / TILE && rows <= MAX_ROWS;
  if (!fits || (left === 0 && right === 0 && top === 0 && bottom === 0)) return level;
  const grow = (layer: readonly string[], continued: boolean): string[] => {
    const sideways = layer.map((row) => {
      const start = left >= 0 ? (continued ? row[0]! : EMPTY).repeat(left) + row : row.slice(-left);
      return right >= 0 ? start + (continued ? row.at(-1)! : EMPTY).repeat(right) : start.slice(0, start.length + right);
    });
    const above = top >= 0 ? [...Array.from({ length: top }, () => EMPTY.repeat(columns)), ...sideways] : sideways.slice(-top);
    const last = above.at(-1)!;
    return bottom >= 0
      ? [...above, ...Array.from({ length: bottom }, () => (continued ? last : EMPTY.repeat(columns)))]
      : above.slice(0, above.length + bottom);
  };
  const move = ({ x, y }: Point): Point => ({ x: x + left * TILE, y: y + top * TILE });
  return updateArea(level, areaId, (current) => ({
    ...current,
    terrain: grow(current.terrain, true),
    ...(current.skin ? { skin: grow(current.skin, true) } : {}),
    ...(current.backdrop ? { backdrop: grow(current.backdrop, false) } : {}),
    objects: current.objects.map((object): LevelObject =>
      object.type === 'vampire'
        ? { ...object, ...move(object), landingPoints: object.landingPoints.map(move) }
        : { ...object, ...move(object) },
    ),
  }));
}

/** Columns change on the right, rows at the top: the floor stays where it was. */
export function resizeArea(level: Level, areaId: string, columns: number, rows: number): Level {
  const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(value)));
  const { terrain } = findArea(level, areaId);
  return growArea(level, areaId, {
    right: clamp(columns, VIEW.minWidth / TILE, MAX_COLUMNS) - terrain[0]!.length,
    top: clamp(rows, VIEW.minHeight / TILE, MAX_ROWS) - terrain.length,
  });
}

/** The room comes with one portal, still to be linked with one in the main map. */
export function addRoom(level: Level): { level: Level; id: string } {
  const room = makeArea(newId('room'), `Pomieszczenie ${level.hiddenRooms.length + 1}`, 32, 14, 3);
  room.objects = [{ id: newId('portal'), type: 'portal', x: 3 * TILE, y: 11 * TILE, targetPortalId: '' }];
  return { level: { ...level, hiddenRooms: [...level.hiddenRooms, room] }, id: room.id };
}

export function removeRoom(level: Level, roomId: string): Level {
  return unlinkMissing({ ...level, hiddenRooms: level.hiddenRooms.filter(({ id }) => id !== roomId) });
}

/** How a topic is written in the editor: its scene, then `po=`, `do=`, `lubi=`, `odp=` conditions. */
const TOPIC_WORDS = { po: 'after', do: 'until', lubi: 'liked', odp: 'answered' } as const;

export function topicLine(topic: Topic): string {
  const words = Object.entries(TOPIC_WORDS).flatMap(([word, key]) => (topic[key] === undefined ? [] : [`${word}=${topic[key]}`]));
  return [topic.sceneId, ...words].join(' ');
}

/** A topic from its line; words that mean nothing are left out. */
export function parseTopic(line: string): Topic | null {
  const [sceneId, ...words] = line.trim().split(/\s+/);
  if (sceneId === undefined || sceneId === '') return null;
  const topic: Topic = { sceneId };
  for (const word of words) {
    const [name, value] = word.split('=');
    const key = TOPIC_WORDS[name as keyof typeof TOPIC_WORDS];
    if (key !== undefined && value) topic[key] = value;
  }
  return topic;
}
