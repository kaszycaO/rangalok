/** Checks a Kraina: its file, then the rules of docs/Wyprawa-multiplayer.md. Messages are in Polish: the designer reads them. */
import { TILE } from '../config/gameplay.ts';
import { NavGraph, playerReach, VAMPIRE_REACH } from '../district/navigation.ts';
import { areaSize, isSolid } from '../level/terrain.ts';
import { TEXTURE_LETTERS } from '../level/textures.ts';
import { checkKeys, checkLayers, checkName, checkTerrain, isNumber, isRecord, LEVEL_ID } from '../level/validate.ts';
import { TileGrid } from '../sim/grid.ts';
import { MARKET_NPCS, isLandObjectType, LAND_COUNTS, LEDGE, LAND_FORMAT_VERSION, LAND_KIND, LAND_OBJECTS, LAND_STAGES, MOST_HARD, SPECIAL_ENEMIES, type Land, type LandObject } from './types.ts';

const ELEMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_OBJECTS = 2000;

export const landGrid = (land: Pick<Land, 'terrain'>): TileGrid => new TileGrid(land.terrain, { closedTop: true });

/** Checks only the structure of untrusted JSON. */
export function parseLand(input: unknown): { land: Land | null; errors: string[] } {
  const errors: string[] = [];
  const done = () => ({ land: errors.length === 0 ? (input as Land) : null, errors });
  if (!isRecord(input)) {
    errors.push('Plik musi zawierać obiekt JSON z Krainą.');
    return done();
  }
  if (input['formatVersion'] !== LAND_FORMAT_VERSION) errors.push(`formatVersion: oczekiwano ${LAND_FORMAT_VERSION}.`);
  if (input['kind'] !== LAND_KIND) errors.push(`kind: oczekiwano "${LAND_KIND}".`);
  if (errors.length > 0) return done();
  checkKeys(input, ['formatVersion', 'kind', 'id', 'name', 'stage', 'theme', 'textures', 'terrain', 'skin', 'backdrop', 'natives', 'objects'], 'kraina', errors);
  if (typeof input['id'] !== 'string' || !LEVEL_ID.test(input['id'])) errors.push('id: tylko małe litery, cyfry i myślniki, np. "dachy".');
  checkName(input['name'], 'name', errors);
  if (!(LAND_STAGES as readonly unknown[]).includes(input['stage'])) errors.push(`stage: wymagane jedno z: ${LAND_STAGES.join(', ')}.`);
  if (input['theme'] !== undefined && !(typeof input['theme'] === 'string' && LEVEL_ID.test(input['theme']))) errors.push('theme: wymagana nazwa motywu.');
  const natives = input['natives'];
  if (!Array.isArray(natives) || natives.some((type) => !(SPECIAL_ENEMIES as readonly unknown[]).includes(type))) errors.push(`natives: wymagana lista spośród: ${SPECIAL_ENEMIES.join(', ')}.`);
  const textures = input['textures'] ?? [];
  if (!Array.isArray(textures) || textures.length > TEXTURE_LETTERS.length || textures.some((id) => typeof id !== 'string' || !LEVEL_ID.test(id))) {
    errors.push(`textures: wymagana lista najwyżej ${TEXTURE_LETTERS.length} nazw tekstur.`);
    return done();
  }
  checkTerrain(input['terrain'], 'terrain', errors);
  checkLayers(input, '', errors, textures.length);
  const objects = input['objects'];
  if (!Array.isArray(objects) || objects.length > MAX_OBJECTS) {
    errors.push(`objects: wymagana lista najwyżej ${MAX_OBJECTS} obiektów.`);
    return done();
  }
  const seen = new Set<string>();
  objects.forEach((object: unknown, index) => {
    const path = `objects[${index}]`;
    if (!isRecord(object) || !isLandObjectType(object['type'])) {
      errors.push(`${path}: nieznany typ obiektu w Krainie.`);
      return;
    }
    const own: Partial<Record<LandObject['type'], string[]>> = { chest: ['hard'], stall: ['npc'], decor: ['decorId'] };
    checkKeys(object, ['id', 'type', 'x', 'y', ...(own[object['type']] ?? [])], path, errors);
    const id = object['id'];
    if (typeof id !== 'string' || !ELEMENT_ID.test(id)) errors.push(`${path}.id: niepoprawny identyfikator.`);
    else if (seen.has(id)) errors.push(`Id "${id}" powtarza się w Krainie.`);
    else seen.add(id);
    for (const axis of ['x', 'y']) if (!isNumber(object[axis])) errors.push(`${path}.${axis}: wymagana liczba.`);
    if (object['hard'] !== undefined && typeof object['hard'] !== 'boolean') errors.push(`${path}.hard: wymagane true albo false.`);
    if (object['type'] === 'stall' && !(MARKET_NPCS as readonly unknown[]).includes(object['npc'])) errors.push(`${path}.npc: wymagane jedno z: ${MARKET_NPCS.join(', ')}.`);
    if (object['type'] === 'decor' && (typeof object['decorId'] !== 'string' || !LEVEL_ID.test(object['decorId']))) errors.push(`${path}.decorId: wymagana nazwa Ozdoby.`);
  });
  return done();
}

const label = ({ id, type }: LandObject): string => `${id} (${type})`;

/** Free ground this many tiles to both sides, with room for a player above it. */
function standsFreely(land: Land, { x, y }: LandObject, room: number): boolean {
  if (y % TILE !== 0) return false;
  const row = y / TILE;
  const middle = Math.floor(x / TILE);
  for (let column = middle - room; column <= middle + room; column++) {
    if (!isSolid(land, column, row) || isSolid(land, column, row - 1) || isSolid(land, column, row - 2)) return false;
  }
  return true;
}

/** Checks everything a Kraina needs to be played. */
export function validateLand(input: unknown): { land: Land | null; errors: string[] } {
  const { land, errors } = parseLand(input);
  if (!land) return { land, errors };
  const { width, height } = areaSize(land);
  for (const object of land.objects) {
    const { grounded, room } = LAND_OBJECTS[object.type];
    if (object.x < 0 || object.x > width || object.y < 0 || object.y > height) errors.push(`${label(object)}: wystaje poza Krainę.`);
    else if (grounded && !standsFreely(land, object, room)) errors.push(`${label(object)}: potrzebuje wolnego gruntu na ${room} kafli w obie strony.`);
  }
  checkCounts(land, errors);
  if (errors.length === 0) checkWays(land, errors);
  return { land: errors.length === 0 ? land : null, errors };
}

function checkCounts(land: Land, errors: string[]): void {
  if (land.terrain.at(-1)?.includes('.')) errors.push('Kraina nie może mieć Dziur: najniższy wiersz musi być cały pełny.');
  const count = (type: LandObject['type']): number => land.objects.filter((object) => object.type === type).length;
  const least = (type: LandObject['type'], low: number): void => {
    if (count(type) < low) errors.push(`Kraina wymaga co najmniej ${low} obiektów typu ${type}, jest ${count(type)}.`);
  };
  if (land.stage === 'market') {
    least('start', 1);
    least('gate', 2);
    for (const npc of MARKET_NPCS) if (land.objects.filter((object) => object.type === 'stall' && object.npc === npc).length !== 1) errors.push(`Nocny targ wymaga jednego stoiska ${npc}.`);
  } else if (land.stage === 'throne') {
    least('start', 1);
    least('throne', 1);
  } else {
    least('start', LAND_COUNTS.start);
    least('statue', LAND_COUNTS.statue);
    const hard = land.objects.filter((object) => object.type === 'chest' && object.hard).length;
    if (count('chest') - hard < LAND_COUNTS.chest) errors.push(`Kraina wymaga co najmniej ${LAND_COUNTS.chest} zwykłych miejsc na Skrzynki, jest ${count('chest') - hard}.`);
    if (hard > MOST_HARD) errors.push(`Kraina może mieć najwyżej ${MOST_HARD} trudnych miejsc na Skrzynki, jest ${hard}.`);
  }
}

/** Everything is reached by a plain jump and back; nobody, whatever she can do, gets where she cannot leave. */
function checkWays(land: Land, errors: string[]): void {
  const grid = landGrid(land);
  const plain = new NavGraph(grid, VAMPIRE_REACH);
  const strong = new NavGraph(grid, playerReach());
  const start = land.objects.find(({ type }) => type === 'start')!;
  const home = plain.segmentBelow(start.x, start.y - 1)?.index;
  if (home === undefined) {
    errors.push(`${label(start)}: nie da się tu stanąć.`);
    return;
  }
  const there = plain.reachable([home]);
  const back = plain.reachable([home], undefined, true);
  const mostly = strong.reachable([home]);
  for (const object of land.objects) {
    if (object.type === 'decor') continue;
    const segment = plain.segmentBelow(object.x, object.y - 1);
    if (!segment) {
      errors.push(`${label(object)}: nie da się tu stanąć.`);
      continue;
    }
    const length = segment.last - segment.first + 1;
    if (object.type === 'statue' && length < LEDGE) errors.push(`${label(object)}: stoi na półce długiej na ${length} kafli, Strażnik potrzebuje co najmniej ${LEDGE} płaskich kafli.`);
    if (object.type === 'chest' && object.hard) {
      if (there.has(segment.index)) errors.push(`${label(object)}: jest osiągalna zwykłym skokiem, więc nie może być trudna.`);
      else if (!mostly.has(segment.index)) errors.push(`${label(object)}: nie da się do niej dojść nawet z Podskokiem.`);
    } else if (!there.has(segment.index) || !back.has(segment.index)) {
      errors.push(`${label(object)}: nie da się dojść tu zwykłym skokiem z ${start.id} i wrócić.`);
    }
  }
  for (const index of mostly) {
    if (back.has(index)) continue;
    const { row, first, last } = plain.segments[index]!;
    errors.push(`Pułapka bez wyjścia: kolumny ${first}–${last}, wiersz ${row}.`);
  }
}
