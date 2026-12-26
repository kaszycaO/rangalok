import { TILE } from '../config/gameplay';
import { DISTRICT_FORMAT_VERSION, DISTRICT_KIND, STATION_NPCS, type District, type DistrictObject, type StationNpc } from '../district/types';
import { parseDistrict, validateDistrict, type DistrictValidation } from '../district/validate';
import { blockGroups } from '../district/zones';
import type { Segment } from '../district/navigation';
import { EMPTY, SOLID } from '../level/terrain';
import type { Level, LevelObject, Point } from '../level/types';
import { isRecord, parseLevel } from '../level/validate';
import type { EditorDoc } from './kinds';

/**
 * A Dzielnica in the editor: a level with one area whose objects are the Dzielnica's.
 * The objects keep the level's type only to pass through the shared operations; code that reads them uses `districtObjects`.
 */
export function docOfDistrict(district: District): EditorDoc {
  const { id, name, theme, textures, terrain, skin, backdrop, objects, waves } = district;
  return {
    formatVersion: 1,
    id,
    name,
    ...(theme === undefined ? {} : { theme }),
    ...(textures === undefined ? {} : { textures }),
    main: { id: 'main', name, terrain, ...(skin ? { skin } : {}), ...(backdrop ? { backdrop } : {}), objects: objects as unknown as LevelObject[] },
    hiddenRooms: [],
    district: true,
    ...(waves ? { districtWaves: waves } : {}),
  };
}

export const districtObjects = (doc: EditorDoc): DistrictObject[] => doc.main.objects as unknown as DistrictObject[];

export const asDistrictObject = (object: LevelObject): DistrictObject => object as unknown as DistrictObject;

/** The file of a Dzielnica, as the game and the validator read it. */
export function districtOfDoc(doc: EditorDoc): District {
  const { id, name, theme, textures, main } = doc;
  return {
    formatVersion: DISTRICT_FORMAT_VERSION,
    kind: DISTRICT_KIND,
    id,
    name,
    ...(theme === undefined ? {} : { theme }),
    ...(textures === undefined ? {} : { textures }),
    terrain: main.terrain,
    ...(main.skin ? { skin: main.skin } : {}),
    ...(main.backdrop ? { backdrop: main.backdrop } : {}),
    objects: districtObjects(doc),
    ...(doc.districtWaves ? { waves: doc.districtWaves } : {}),
  };
}

/** What is written to a file or to the browser's storage. */
export const fileOf = (doc: EditorDoc): Level | District => {
  if (doc.district) return districtOfDoc(doc);
  const { district: _, ...level } = doc;
  return level;
};

/** A Poziom or a Dzielnica, told apart by `kind`. */
export function parseDocument(input: unknown): { doc: EditorDoc | null; errors: string[] } {
  if (isRecord(input) && input['kind'] === DISTRICT_KIND) {
    const { district, errors } = parseDistrict(input);
    return { doc: district && docOfDistrict(district), errors };
  }
  const { level, errors } = parseLevel(input);
  return { doc: level, errors };
}

/** A closed Dzielnica of one Strefa with everything it needs, so the validator is happy from the start. */
export function createDistrict(): EditorDoc {
  const columns = 60;
  const rows = 16;
  const floor = rows - 2;
  const terrain = Array.from({ length: rows }, (_, row) =>
    row === 0 || row >= floor ? SOLID.repeat(columns) : SOLID + EMPTY.repeat(columns - 2) + SOLID,
  );
  const y = floor * TILE;
  const at = (column: number): Point => ({ x: column * TILE + TILE / 2, y });
  const objects: DistrictObject[] = [
    { id: 'bazar', type: 'zone', name: 'Bazar', ...at(3) },
    ...[5, 6, 7, 8, 9, 10].map((column, index): DistrictObject => ({ id: `start-${index + 1}`, type: 'start', ...at(column) })),
    ...[2, 12, 20, 38, 46, 57].map((column, index): DistrictObject => ({ id: `entry-${index + 1}`, type: 'entry', ...at(column) })),
    ...STATION_NPCS.map((npc, index): DistrictObject => ({ id: `station-${npc}`, type: 'station', npc, ...at(25 + index * 3) })),
    ...[16, 50].map((column, index): DistrictObject => ({ id: `mother-${index + 1}`, type: 'motherSpot', ...at(column) })),
    ...[11, 22, 41, 54].map((column, index): DistrictObject => ({ id: `hook-${index + 1}`, type: 'hook', ...at(column) })),
  ];
  return docOfDistrict({ formatVersion: DISTRICT_FORMAT_VERSION, kind: DISTRICT_KIND, id: 'nowa-dzielnica', name: 'Nowa Dzielnica', terrain, objects });
}

/** What the catalog chooses beside the type. */
export interface DistrictPreset {
  characterId?: string;
  decorId?: string;
}

/** A new object of a Dzielnica, with what its type needs. */
export function makeDistrictObject(doc: EditorDoc, type: string, id: string, point: Point, preset: DistrictPreset): DistrictObject | null {
  const base = { id, ...point };
  if (type === 'station') {
    const npc = (STATION_NPCS as readonly string[]).includes(preset.characterId ?? '') ? (preset.characterId as StationNpc) : 'dadi';
    return { ...base, type, npc };
  }
  if (type === 'zone') return { ...base, type, name: `Strefa ${districtObjects(doc).filter((object) => object.type === 'zone').length + 1}` };
  if (type === 'bossArena') return { ...base, type, width: 12, height: 6 };
  if (type === 'decor') return { ...base, type, decorId: preset.decorId ?? 'lantern' };
  if (type === 'entry') return { ...base, type };
  if (['start', 'greyBlock', 'landing', 'motherSpot', 'hook', 'turpentine'].includes(type)) return { ...base, type: type as 'start' };
  return null;
}

/** The centre of the tile under a point, where a Szary blok sits. */
export const onGrid = ({ x, y }: Point): Point => ({ x: Math.floor(x / TILE) * TILE + TILE / 2, y: (Math.floor(y / TILE) + 1) * TILE });

/** Changes fields of an object of a Dzielnica; a field set to undefined is removed. */
export function setDistrictFields(doc: EditorDoc, objectId: string, fields: Record<string, unknown>): EditorDoc {
  const objects = doc.main.objects.map((object) => {
    if (object.id !== objectId) return object;
    const changed = Object.entries({ ...object, ...fields }).filter(([, value]) => value !== undefined);
    return Object.fromEntries(changed) as unknown as LevelObject;
  });
  return { ...doc, main: { ...doc.main, objects } };
}

/** The name of a Dzielnica is the name of its only area too. */
export const renameDistrict = (doc: EditorDoc, name: string): EditorDoc => ({ ...doc, name, main: { ...doc.main, name } });

export interface DistrictCheck extends DistrictValidation {
  /** Ground no Strefa holds: vampires never come there. */
  outside: Segment[];
  zones: { id: string; name: string; start: boolean; segments: Segment[] }[];
  /** Walls of Szare bloki and the Strefy each one stands between; none for a wall inside a Strefa. */
  walls: { blocks: string[]; between: string[] }[];
}

const checks = new WeakMap<EditorDoc, DistrictCheck>();

/** Validation of a Dzielnica with its Strefy, once per version of the document: the panels and the overlay share it. */
export function checkDistrict(doc: EditorDoc): DistrictCheck {
  const known = checks.get(doc);
  if (known) return known;
  const result = validateDistrict(districtOfDoc(doc));
  const { layout } = result;
  const zones = (layout?.zones ?? []).map(({ id, name, start, segments }) => ({ id, name, start, segments: segments.map((index) => layout!.graph.segments[index]!) }));
  const outside = layout ? layout.graph.segments.filter(({ index }) => layout.zoneOfSegment(index) === null) : [];
  const district = districtOfDoc(doc);
  const walls = layout ? blockGroups(district).map((blocks) => ({ blocks, between: layout.between(blocks) })) : [];
  const check = { ...result, zones, outside, walls };
  checks.set(doc, check);
  return check;
}
