import { TILE } from '../config/gameplay';
import { kindOf, objectTypes, rulesOf } from './kinds';
import { EMPTY, SOLID } from '../level/terrain';
import { TEXTURE_LETTERS, textureAt } from '../level/textures';
import type { Area, Level, LevelObject, Point } from '../level/types';
import { findArea, newId, paintTexture, updateArea, type Cell, type Layer } from './operations';

/**
 * A piece of a level saved under a name, to be placed again like one object: terrain, its textures, the backdrop and
 * the objects on it. Empty cells are see-through.
 */
export interface Stamp {
  id: string;
  name: string;
  /** Rows of '#' and '.', as in an area. */
  terrain: string[];
  /** Texture ids by cell, null for none: the look of the theme on terrain, nothing on the backdrop. */
  skin: (string | null)[][];
  backdrop: (string | null)[][];
  /** Positions relative to the top left corner of the stamp. */
  objects: LevelObject[];
  /** A small picture for the catalog, as a data URL. */
  picture?: string;
}

const STAMPS_KEY = 'garlic-girl:editor-stamps';

export const stampSize = ({ terrain }: Pick<Stamp, 'terrain'>): { columns: number; rows: number } => ({
  columns: terrain[0]?.length ?? 0,
  rows: terrain.length,
});

/** What lies inside the cells from `a` to `b`; null when there is nothing. Starts and finishes are left out. */
export function captureStamp(level: Level, areaId: string, a: Cell, b: Cell, name: string): Stamp | null {
  const area = findArea(level, areaId);
  const textures = level.textures ?? [];
  const left = Math.max(0, Math.min(a.column, b.column));
  const right = Math.min(area.terrain[0]!.length - 1, Math.max(a.column, b.column));
  const top = Math.max(0, Math.min(a.row, b.row));
  const bottom = Math.min(area.terrain.length - 1, Math.max(a.row, b.row));
  if (left > right || top > bottom) return null;
  const terrain: string[] = [];
  const skin: (string | null)[][] = [];
  const backdrop: (string | null)[][] = [];
  for (let row = top; row <= bottom; row++) {
    terrain.push(area.terrain[row]!.slice(left, right + 1));
    const columns = Array.from({ length: right - left + 1 }, (_, index) => left + index);
    skin.push(columns.map((column) => textureAt(area.skin, textures, column, row)));
    backdrop.push(columns.map((column) => textureAt(area.backdrop, textures, column, row)));
  }
  const box = { left: left * TILE, top: top * TILE, right: (right + 1) * TILE, bottom: (bottom + 1) * TILE };
  const inside = ({ x, y }: Point): boolean => x >= box.left && x < box.right && y > box.top && y <= box.bottom;
  const shift = ({ x, y }: Point): Point => ({ x: x - box.left, y: y - box.top });
  const objects = area.objects
    .filter((object) => inside(object) && !rulesOf(kindOf(level), object.type).single)
    .map((object): LevelObject => {
      const copy = { ...structuredClone(object), ...shift(object) };
      if (copy.type === 'portal') copy.targetPortalId = '';
      if (copy.type === 'vampire') copy.landingPoints = copy.landingPoints.map(shift);
      return copy;
    });
  const empty = terrain.every((row) => !row.includes(SOLID)) && backdrop.every((row) => row.every((id) => id === null));
  if (empty && objects.length === 0) return null;
  return { id: newId('stamp'), name, terrain, skin, backdrop, objects };
}

/**
 * Places a stamp with its top left corner at the cell. Its objects get new ids; those the area cannot have, and those
 * falling outside it, are left out.
 */
export function placeStamp(level: Level, areaId: string, stamp: Stamp, at: Cell): { level: Level; ids: string[] } {
  const isMain = level.main.id === areaId;
  const kind = kindOf(level);
  const groups = new Map<string, Cell[]>();
  const add = (layer: Layer, texture: string | null, cell: Cell): void => {
    const key = `${layer}:${texture ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), cell]);
  };
  stamp.terrain.forEach((text, row) => {
    for (let column = 0; column < text.length; column++) {
      const cell = { column: at.column + column, row: at.row + row };
      if (text[column] === SOLID) add('terrain', stamp.skin[row]?.[column] ?? null, cell);
      const behind = stamp.backdrop[row]?.[column] ?? null;
      if (behind !== null) add('backdrop', behind, cell);
    }
  });
  let result = level;
  for (const [key, cells] of groups) {
    const [layer, texture] = key.split(':') as [Layer, string];
    result = paintTexture(result, areaId, layer, cells, texture === '' ? null : texture);
  }
  const area = findArea(result, areaId);
  const width = area.terrain[0]!.length * TILE;
  const height = area.terrain.length * TILE;
  const shift = ({ x, y }: Point): Point => ({ x: x + at.column * TILE, y: y + at.row * TILE });
  const objects = stamp.objects
    // A piece of a Poziom may hold objects a Dzielnica has not, and the other way round.
    .filter(({ type }) => objectTypes(kind).includes(type) && !rulesOf(kind, type).single && (isMain || !rulesOf(kind, type).mainOnly))
    .map((object): LevelObject => {
      const copy = { ...structuredClone(object), id: newId(object.type), ...shift(object) };
      if (copy.type === 'vampire') copy.landingPoints = copy.landingPoints.map(shift);
      return copy;
    })
    .filter(({ x, y }) => x >= 0 && x <= width && y >= 0 && y <= height);
  if (objects.length > 0) result = updateArea(result, areaId, (current) => ({ ...current, objects: [...current.objects, ...objects] }));
  return { level: result, ids: objects.map(({ id }) => id) };
}

/** The stamp drawn as an area of its own, with the level's textures. */
export function stampArea(stamp: Stamp): { area: Area; textures: string[] } {
  const textures = [...new Set([...stamp.skin.flat(), ...stamp.backdrop.flat()].filter((id): id is string => id !== null))];
  const letters = (rows: (string | null)[][]): string[] =>
    rows.map((row) => row.map((id) => (id === null ? EMPTY : TEXTURE_LETTERS[textures.indexOf(id)] ?? EMPTY)).join(''));
  return {
    area: { id: stamp.id, name: stamp.name, terrain: stamp.terrain, skin: letters(stamp.skin), backdrop: letters(stamp.backdrop), objects: stamp.objects },
    textures,
  };
}

const isStamp = (value: unknown): value is Stamp => {
  const stamp = value as Stamp;
  return (
    typeof stamp === 'object' &&
    stamp !== null &&
    typeof stamp.id === 'string' &&
    typeof stamp.name === 'string' &&
    Array.isArray(stamp.terrain) &&
    stamp.terrain.length > 0 &&
    stamp.terrain.every((row) => typeof row === 'string' && row.length === stamp.terrain[0]!.length) &&
    Array.isArray(stamp.skin) &&
    Array.isArray(stamp.backdrop) &&
    Array.isArray(stamp.objects)
  );
};

/** Stamps are kept in this browser, for every level. */
export function loadStamps(): Stamp[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(STAMPS_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(isStamp) : [];
  } catch {
    return [];
  }
}

export function storeStamps(stamps: readonly Stamp[]): boolean {
  try {
    localStorage.setItem(STAMPS_KEY, JSON.stringify(stamps));
    return true;
  } catch {
    return false;
  }
}
