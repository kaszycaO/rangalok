import { FULL_COLOR } from '../core/colorMask.ts';
import { wavesAtHook } from '../core/procession.ts';
import { HEROINE, TILE, VIEW } from '../config/gameplay.ts';
import { CONDITIONAL, isObjectType, OBJECTS } from './objects.ts';
import { MAX_PICTURE_URL, PICTURE_URL } from './picture.ts';
import { signProblem } from './sign.ts';
import { areaSize, EMPTY, holes, overHole, overlapsTerrain, SOLID, standsOnTerrain } from './terrain.ts';
import { TEXTURE_LETTERS } from './textures.ts';
import { blockProblems, textureProblems } from './own.ts';
import { LEVEL_FORMAT_VERSION, MINI_ATTACKS, UNMASKED_ATTACKS, WAVE_ENEMIES, type Area, type Level, type LevelObject, type Point, type WaveObject } from './types.ts';

export interface ValidationResult {
  /** Present only when there are no errors. */
  level: Level | null;
  errors: string[];
  /** Playable, but probably not what the designer meant. */
  warnings: string[];
}

export const LEVEL_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ELEMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const MAX_COLUMNS = 1000;
export const MAX_ROWS = 200;
export const MAX_BUBBLE = 120;
/** Tiles around a Szary blok z Dybukiem where its Dybuk may fly. */
export const MIN_DYBUK_RADIUS = 2;
export const MAX_DYBUK_RADIUS = 12;
const MAX_OBJECTS = 2000;
/** Most columns of the road from the start to the finish without a Checkpoint. */
export const CHECKPOINT_GAP = 150;

export type Json = Record<string, unknown>;
export const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isLines = (value: unknown): boolean =>
  Array.isArray(value) && value.every((line) => typeof line === 'string' && line.length <= MAX_BUBBLE);
export const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Longest flat jump, in whole tiles. */
const jumpTiles = (): number =>
  Math.floor((HEROINE.runSpeed * ((2 * HEROINE.jumpSpeed) / HEROINE.gravity)) / TILE);

/** Checks only the structure of untrusted JSON: such a level can be edited, though perhaps not played yet. */
export function parseLevel(input: unknown): { level: Level | null; errors: string[] } {
  const errors: string[] = [];
  const done = () => ({ level: errors.length === 0 ? (input as Level) : null, errors });
  if (!isRecord(input)) {
    errors.push('Plik musi zawierać obiekt JSON z planszą.');
    return done();
  }
  if (input['formatVersion'] !== LEVEL_FORMAT_VERSION) {
    errors.push(`formatVersion: oczekiwano ${LEVEL_FORMAT_VERSION}.`);
    return done();
  }
  checkKeys(input, ['formatVersion', 'id', 'name', 'tutorials', 'heroineColor', 'theme', 'prologue', 'sari', 'inColor', 'player', 'night', 'cats', 'procession', 'taunts', 'textures', 'own', 'main', 'hiddenRooms'], 'plansza', errors);
  checkOwn(input['own'], errors);
  if (input['player'] !== undefined && !(typeof input['player'] === 'string' && LEVEL_ID.test(input['player']))) errors.push('player: wymagane id postaci.');
  if (input['night'] !== undefined && typeof input['night'] !== 'boolean') errors.push('night: wymagane true albo false.');
  if (input['cats'] !== undefined && typeof input['cats'] !== 'boolean') errors.push('cats: wymagane true albo false.');
  const color = input['heroineColor'];
  if (color !== undefined && !(Number.isInteger(color) && (color as number) >= 0 && (color as number) <= FULL_COLOR)) {
    errors.push(`heroineColor: wymagana liczba całkowita 0–${FULL_COLOR}.`);
  }
  if (input['theme'] !== undefined && !(typeof input['theme'] === 'string' && LEVEL_ID.test(input['theme']))) errors.push('theme: wymagana nazwa motywu.');
  if (input['prologue'] !== undefined && typeof input['prologue'] !== 'boolean') errors.push('prologue: wymagane true albo false.');
  if (input['sari'] !== undefined && typeof input['sari'] !== 'boolean') errors.push('sari: wymagane true albo false.');
  if (input['inColor'] !== undefined && typeof input['inColor'] !== 'boolean') errors.push('inColor: wymagane true albo false.');
  const procession = input['procession'];
  if (procession !== undefined) {
    if (!isRecord(procession)) errors.push('procession: wymagany obiekt.');
    else {
      checkKeys(procession, ['choice', 'ahead', 'scene', 'time', 'wreaths'], 'procession', errors);
      for (const key of ['choice', 'ahead', 'scene']) if (typeof procession[key] !== 'string' || procession[key] === '') errors.push(`procession.${key}: wymagane id.`);
      for (const [key, low, high] of [['time', 0, 300], ['wreaths', 0, 20]] as const) {
        const value = procession[key];
        if (!(isNumber(value) && value >= low && value <= high)) errors.push(`procession.${key}: wymagana liczba ${low}–${high}.`);
      }
    }
  }
  const taunts = input['taunts'];
  if (taunts !== undefined && !isLines(taunts)) errors.push(`taunts: wymagana lista kwestii do ${MAX_BUBBLE} znaków.`);
  if (input['tutorials'] !== undefined && typeof input['tutorials'] !== 'boolean') errors.push('tutorials: wymagane true albo false.');
  if (typeof input['id'] !== 'string' || !LEVEL_ID.test(input['id'])) {
    errors.push('id: tylko małe litery, cyfry i myślniki, np. "galeria-1".');
  }
  checkName(input['name'], 'name', errors);
  const textures = input['textures'] ?? [];
  if (!Array.isArray(textures) || textures.length > TEXTURE_LETTERS.length || textures.some((id) => typeof id !== 'string' || !LEVEL_ID.test(id))) {
    errors.push(`textures: wymagana lista najwyżej ${TEXTURE_LETTERS.length} nazw tekstur.`);
    return done();
  }
  checkArea(input['main'], 'main', errors, textures.length);
  if (Array.isArray(input['hiddenRooms'])) {
    input['hiddenRooms'].forEach((room, index) => checkArea(room, `hiddenRooms[${index}]`, errors, textures.length));
  } else {
    errors.push('hiddenRooms: wymagana lista (może być pusta).');
  }
  if (errors.length === 0) checkIds(input as unknown as Level, errors);
  return done();
}

/** Checks everything a level needs to be played. Messages are in Polish: the level designer reads them. */
export function validateLevel(input: unknown): ValidationResult {
  const { level, errors } = parseLevel(input);
  const warnings: string[] = [];
  // The rules below rely on the structure being right.
  if (!level) return { level, errors, warnings };
  for (const area of [level.main, ...level.hiddenRooms]) {
    for (const object of area.objects) checkPlacement(area, object, errors);
  }
  checkCounts(level, errors);
  checkPortals(level, errors);
  checkStory(level, errors);
  checkProcession(level, errors, warnings);
  checkHints(level, warnings);
  if (level.cats !== true && [level.main, ...level.hiddenRooms].some(({ objects }) => objects.some(({ type }) => type === 'catnip'))) {
    warnings.push('Kocimiętka działa tylko w Poziomie z kotami (cats).');
  }
  return { level: errors.length === 0 ? level : null, errors, warnings };
}

export function checkKeys(value: Json, allowed: string[], path: string, errors: string[]): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) errors.push(`${path}: nieznane pole "${key}".`);
  }
}

export function checkName(value: unknown, path: string, errors: string[]): void {
  if (typeof value !== 'string' || value.trim() === '' || value.length > 80) {
    errors.push(`${path}: wymagany tekst do 80 znaków.`);
  }
}

function checkArea(value: unknown, path: string, errors: string[], textureCount: number): void {
  if (!isRecord(value)) {
    errors.push(`${path}: wymagany obiekt.`);
    return;
  }
  checkKeys(value, ['id', 'name', 'terrain', 'skin', 'backdrop', 'objects'], path, errors);
  if (typeof value['id'] !== 'string' || !ELEMENT_ID.test(value['id'])) errors.push(`${path}.id: niepoprawny identyfikator.`);
  checkName(value['name'], `${path}.name`, errors);
  checkTerrain(value['terrain'], `${path}.terrain`, errors);

  checkLayers(value, path, errors, textureCount);

  const objects = value['objects'];
  if (!Array.isArray(objects)) {
    errors.push(`${path}.objects: wymagana lista.`);
  } else if (objects.length > MAX_OBJECTS) {
    errors.push(`${path}.objects: najwyżej ${MAX_OBJECTS} obiektów.`);
  } else {
    objects.forEach((object, index) => checkObject(object, `${path}.objects[${index}]`, errors));
  }
}

/** The skin and the backdrop: rows as large as the terrain, of the level's texture letters. */
export function checkLayers(value: Json, path: string, errors: string[], textureCount: number): void {
  for (const key of ['skin', 'backdrop']) {
    const rows = value[key];
    const terrain = value['terrain'];
    if (rows === undefined || !Array.isArray(terrain)) continue;
    const letters = EMPTY + TEXTURE_LETTERS.slice(0, textureCount);
    const fits =
      Array.isArray(rows) &&
      rows.length === terrain.length &&
      rows.every((row) => typeof row === 'string' && row.length === terrain[0]?.length && [...row].every((letter) => letters.includes(letter)));
    if (!fits) errors.push(`${path}${path === '' ? '' : '.'}${key}: wymagane wiersze wielkości Terenu, złożone z "${EMPTY}" i liter tekstur.`);
  }
}

export function checkTerrain(value: unknown, path: string, errors: string[]): void {
  const minColumns = VIEW.minWidth / TILE;
  const minRows = VIEW.minHeight / TILE;
  if (!Array.isArray(value) || value.length < minRows || value.length > MAX_ROWS) {
    errors.push(`${path}: wymagane od ${minRows} do ${MAX_ROWS} wierszy.`);
    return;
  }
  const columns = typeof value[0] === 'string' ? value[0].length : 0;
  if (columns < minColumns || columns > MAX_COLUMNS) {
    errors.push(`${path}: wymagane od ${minColumns} do ${MAX_COLUMNS} kolumn.`);
    return;
  }
  value.forEach((row, index) => {
    if (typeof row !== 'string' || row.length !== columns) {
      errors.push(`${path}[${index}]: każdy wiersz musi mieć ${columns} znaków.`);
    } else if ([...row].some((character) => character !== SOLID && character !== EMPTY)) {
      errors.push(`${path}[${index}]: dozwolone są tylko znaki "${SOLID}" i "${EMPTY}".`);
    }
  });
}

/** Own Tekstury and Klocki carried by a level from the editor, see own.ts. */
function checkOwn(own: unknown, errors: string[]): void {
  if (own === undefined) return;
  if (!isRecord(own)) {
    errors.push('own: wymagany obiekt.');
    return;
  }
  checkKeys(own, ['textures', 'blocks'], 'own', errors);
  for (const [key, check] of [['textures', textureProblems], ['blocks', blockProblems]] as const) {
    const group = own[key];
    if (group === undefined) continue;
    if (!isRecord(group)) {
      errors.push(`own.${key}: wymagany obiekt.`);
      continue;
    }
    for (const [id, value] of Object.entries(group)) {
      const path = `own.${key}.${id}`;
      if (!LEVEL_ID.test(id)) errors.push(`${path}: niepoprawne id.`);
      if (!isRecord(value)) errors.push(`${path}: wymagany obiekt.`);
      else {
        checkKeys(value, key === 'textures' ? ['label', 'group', 'inset', 'image'] : ['label', 'width', 'height', 'image'], path, errors);
        errors.push(...check(value as never, path));
      }
    }
  }
}

function checkObject(value: unknown, path: string, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`${path}: wymagany obiekt.`);
    return;
  }
  const { type } = value;
  if (!isObjectType(type)) {
    errors.push(`${path}.type: nieznany typ ${JSON.stringify(type)}.`);
    return;
  }
  const keys = ['id', 'type', 'x', 'y'];
  if (typeof value['id'] !== 'string' || !ELEMENT_ID.test(value['id'])) errors.push(`${path}.id: niepoprawny identyfikator.`);
  checkPoint(value, path, errors);
  if (type === 'portal') {
    keys.push('targetPortalId');
    if (typeof value['targetPortalId'] !== 'string') errors.push(`${path}.targetPortalId: wymagane id drugiego Portalu.`);
  }
  if (type === 'npc' || type === 'bubble') {
    keys.push('characterId');
    if (typeof value['characterId'] !== 'string') errors.push(`${path}.characterId: wymagane id postaci.`);
  }
  if (type === 'npc' || type === 'trigger') {
    keys.push('sceneId');
    if (typeof value['sceneId'] !== 'string') errors.push(`${path}.sceneId: wymagane id scenki.`);
  }
  if (type === 'npc') {
    keys.push('topics');
    const topics = value['topics'];
    const topicKeys = ['sceneId', 'after', 'until', 'liked', 'answered'];
    const fine = (topic: unknown): boolean =>
      isRecord(topic) &&
      typeof topic['sceneId'] === 'string' &&
      topic['sceneId'] !== '' &&
      Object.keys(topic).every((key) => topicKeys.includes(key)) &&
      topicKeys.slice(1).every((key) => topic[key] === undefined || (typeof topic[key] === 'string' && topic[key] !== ''));
    if (topics !== undefined && !(Array.isArray(topics) && topics.every(fine))) errors.push(`${path}.topics: wymagana lista { sceneId, after?, until?, liked?, answered? }.`);
  }
  if (CONDITIONAL.includes(type)) {
    keys.push('after', 'until', 'liked', 'answered', 'allAnswers');
    for (const key of ['after', 'until', 'liked', 'answered']) {
      if (value[key] !== undefined && (typeof value[key] !== 'string' || value[key] === '')) errors.push(`${path}.${key}: wymagane id.`);
    }
    const all = value['allAnswers'];
    if (all !== undefined && !(isRecord(all) && typeof all['character'] === 'string' && Number.isInteger(all['sentiment']) && (all['chapter'] === undefined || typeof all['chapter'] === 'string'))) {
      errors.push(`${path}.allAnswers: wymagane { character, sentiment, chapter? }.`);
    }
  }
  if (type === 'arena') {
    keys.push('characterId', 'width', 'hits', 'attacks', 'pace', 'masked', 'introScene', 'fleeScene');
    if (typeof value['characterId'] !== 'string') errors.push(`${path}.characterId: wymagane id postaci.`);
    for (const key of ['introScene', 'fleeScene']) if (typeof value[key] !== 'string') errors.push(`${path}.${key}: wymagane id scenki (może być puste).`);
    const width = value['width'];
    if (!(Number.isInteger(width) && (width as number) >= 8 && (width as number) <= 80)) errors.push(`${path}.width: wymagana szerokość 8–80 kratek.`);
    const hits = value['hits'];
    // With one hit left she runs away, so one is not a fight.
    if (!(Number.isInteger(hits) && (hits as number) >= 2 && (hits as number) <= 20)) errors.push(`${path}.hits: wymagana liczba trafień 2–20 (ucieka, gdy zostaje jedno).`);
    const pace = value['pace'];
    if (pace !== undefined && !(isNumber(pace) && pace >= 0.5 && pace <= 3)) errors.push(`${path}.pace: wymagana liczba 0,5–3.`);
    if (value['masked'] !== undefined && typeof value['masked'] !== 'boolean') errors.push(`${path}.masked: wymagane true albo false.`);
    const attacks = value['attacks'];
    if (!Array.isArray(attacks) || attacks.length === 0 || attacks.some((attack) => !(MINI_ATTACKS as readonly unknown[]).includes(attack))) {
      errors.push(`${path}.attacks: wymagana lista ataków (${MINI_ATTACKS.join(', ')}).`);
    } else if (value['masked'] === true && attacks.some((attack) => UNMASKED_ATTACKS.includes(attack))) {
      errors.push(`${path}.attacks: w maseczce nie ma ataków ${UNMASKED_ATTACKS.join(', ')}.`);
    }
  }
  if (type === 'catnip') {
    keys.push('big');
    if (value['big'] !== undefined && typeof value['big'] !== 'boolean') errors.push(`${path}.big: wymagane true albo false.`);
  }
  if (type === 'dybukBlock') {
    keys.push('radius');
    const radius = value['radius'];
    if (!(Number.isInteger(radius) && (radius as number) >= MIN_DYBUK_RADIUS && (radius as number) <= MAX_DYBUK_RADIUS)) errors.push(`${path}.radius: wymagany promień ${MIN_DYBUK_RADIUS}–${MAX_DYBUK_RADIUS} kratek.`);
  }
  if (type === 'stop') {
    keys.push('time');
    if (value['time'] !== undefined && !(isNumber(value['time']) && value['time'] >= 0 && value['time'] <= 300)) errors.push(`${path}.time: wymagana liczba sekund 0–300.`);
  }
  if (type === 'marcher') {
    keys.push('characterId', 'untargetable', 'colored');
    if (value['characterId'] !== undefined && typeof value['characterId'] !== 'string') errors.push(`${path}.characterId: wymagane id postaci.`);
    if (value['untargetable'] !== undefined && typeof value['untargetable'] !== 'boolean') errors.push(`${path}.untargetable: wymagane true albo false.`);
    if (value['colored'] !== undefined && typeof value['colored'] !== 'boolean') errors.push(`${path}.colored: wymagane true albo false.`);
  }
  if (type === 'wave') {
    keys.push('enemy', 'count', 'delay', 'every', 'stopId');
    if (!(WAVE_ENEMIES as readonly unknown[]).includes(value['enemy'])) errors.push(`${path}.enemy: wymagany typ wampira (${WAVE_ENEMIES.join(', ')}).`);
    if (!(Number.isInteger(value['count']) && (value['count'] as number) >= 1 && (value['count'] as number) <= 20)) errors.push(`${path}.count: wymagana liczba wampirów 1–20.`);
    for (const key of ['delay', 'every']) if (!(isNumber(value[key]) && value[key] >= 0 && value[key] <= 120)) errors.push(`${path}.${key}: wymagana liczba sekund 0–120.`);
    if (value['stopId'] !== undefined && typeof value['stopId'] !== 'string') errors.push(`${path}.stopId: wymagane id Przystanku.`);
  }
  if (type === 'decor') {
    keys.push('decorId', 'image', 'text');
    if (typeof value['decorId'] !== 'string' || !LEVEL_ID.test(value['decorId'])) errors.push(`${path}.decorId: wymagana nazwa ozdoby.`);
    const { image } = value;
    if (image !== undefined && !(typeof image === 'string' && image.length <= MAX_PICTURE_URL && PICTURE_URL.test(image))) {
      errors.push(`${path}.image: wymagana mała grafika PNG (data URL do ${MAX_PICTURE_URL} znaków).`);
    }
    const problem = value['text'] === undefined ? null : signProblem(value['text']);
    if (problem) errors.push(`${path}.text: ${problem}.`);
  }
  if (type === 'block') {
    keys.push('blockId');
    if (typeof value['blockId'] !== 'string' || !LEVEL_ID.test(value['blockId'])) errors.push(`${path}.blockId: wybierz Klocek.`);
  }
  if (type === 'book') {
    keys.push('bookId');
    if (typeof value['bookId'] !== 'string') errors.push(`${path}.bookId: wymagane id Książki.`);
  }
  if (type === 'boss') {
    keys.push('checkpointId');
    if (typeof value['checkpointId'] !== 'string') errors.push(`${path}.checkpointId: wymagane id Checkpointa.`);
  }
  if (type === 'bubble') {
    keys.push('lines');
    const { lines } = value;
    if (!isLines(lines)) {
      errors.push(`${path}.lines: wymagana lista kwestii do ${MAX_BUBBLE} znaków.`);
    }
  }
  if (type === 'vampire') {
    keys.push('landingPoints');
    const points = value['landingPoints'];
    if (!Array.isArray(points) || points.length === 0) {
      errors.push(`${path}.landingPoints: wymagany co najmniej jeden Punkt lądowania.`);
    } else {
      points.forEach((point, index) => {
        const pointPath = `${path}.landingPoints[${index}]`;
        if (!isRecord(point)) {
          errors.push(`${pointPath}: wymagany obiekt.`);
          return;
        }
        checkKeys(point, ['x', 'y'], pointPath, errors);
        checkPoint(point, pointPath, errors);
      });
    }
  }
  checkKeys(value, keys, path, errors);
}

function checkPoint(value: Json, path: string, errors: string[]): void {
  for (const axis of ['x', 'y']) {
    if (!isNumber(value[axis])) errors.push(`${path}.${axis}: wymagana liczba.`);
  }
}

function checkIds(level: Level, errors: string[]): void {
  const seen = new Set<string>();
  for (const area of [level.main, ...level.hiddenRooms]) {
    for (const { id } of [area, ...area.objects]) {
      if (seen.has(id)) errors.push(`Id "${id}" powtarza się w planszy.`);
      seen.add(id);
    }
  }
}

function checkPlacement(area: Area, object: LevelObject, errors: string[]): void {
  const { width, height, grounded } = OBJECTS[object.type];
  const spots: [label: string, point: Point][] = [[`${area.id}/${object.id} (${object.type})`, object]];
  if (object.type === 'vampire') {
    object.landingPoints.forEach((point, index) => spots.push([`${area.id}/${object.id} Punkt lądowania ${index + 1}`, point]));
  }
  const size = areaSize(area);
  for (const [label, { x, y }] of spots) {
    if (x - width / 2 < 0 || x + width / 2 > size.width || y - height < 0 || y > size.height) {
      errors.push(`${label}: wystaje poza planszę.`);
    } else if (overlapsTerrain(area, x, y, width, height)) {
      errors.push(`${label}: nachodzi na Teren.`);
    } else if (grounded && !standsOnTerrain(area, x, y, width)) {
      errors.push(`${label}: musi w całości stać na Terenie.`);
    } else if (object.type === 'waterVampire' && !overHole(area, x, y, width)) {
      errors.push(`${label}: musi być nad Dziurą, w wodzie.`);
    }
  }
}

const hasBoss = ({ main }: Level): boolean => main.objects.some(({ type }) => type === 'boss');

function checkCounts(level: Level, errors: string[]): void {
  for (const [type, { single, mainOnly }] of Object.entries(OBJECTS)) {
    const count = level.main.objects.filter((object) => object.type === type).length;
    // The prologue ends with a scene, a boss level with the boss.
    if (type === 'finish' && (level.prologue || hasBoss(level)) && count === 0) continue;
    if (type === 'boss' && count > 1) errors.push('Mapa główna może mieć jednego Bossa.');
    if (single && count !== 1) errors.push(`Mapa główna musi mieć dokładnie jeden obiekt ${type} (jest ${count}).`);
    if (!mainOnly) continue;
    for (const room of level.hiddenRooms) {
      if (room.objects.some((object) => object.type === type)) {
        errors.push(`${room.id}: obiekt ${type} może być tylko na mapie głównej.`);
      }
    }
  }
}

function checkStory(level: Level, errors: string[]): void {
  for (const { objects } of [level.main, ...level.hiddenRooms]) {
    for (const object of objects) {
      if (object.type === 'book' && object.bookId === '') errors.push(`${object.id}: wybierz Książkę.`);
      if (object.type === 'boss' && !level.main.objects.some(({ type, id }) => type === 'checkpoint' && id === object.checkpointId)) {
        errors.push(`${object.id}: wybierz Checkpoint między fazami.`);
      }
      if (object.type === 'trigger' && object.sceneId === '') errors.push(`${object.id}: wybierz scenkę.`);
      if (object.type === 'arena' && object.fleeScene === '') errors.push(`${object.id}: wybierz Scenkę ucieczki (po niej Arena znika).`);
      if (object.type === 'bubble' && !object.lines.some((line) => line.trim() !== '')) errors.push(`${object.id}: wpisz kwestię.`);
    }
  }
}

function checkPortals(level: Level, errors: string[]): void {
  const portals = new Map<string, { area: Area; target: string }>();
  for (const area of [level.main, ...level.hiddenRooms]) {
    for (const object of area.objects) {
      if (object.type === 'portal') portals.set(object.id, { area, target: object.targetPortalId });
    }
  }
  for (const [id, { area, target }] of portals) {
    const other = portals.get(target);
    if (!other) {
      errors.push(target === '' ? `Portal ${id}: wybierz Portal docelowy.` : `Portal ${id}: nie istnieje Portal "${target}".`);
    } else if (other.target !== id) {
      errors.push(`Portal ${id}: Portal "${target}" musi prowadzić z powrotem do niego.`);
    } else if (level.prologue ? area === other.area : (area === level.main) === (other.area === level.main)) {
      errors.push(`Portal ${id}: musi łączyć ${level.prologue ? 'dwa różne miejsca' : 'mapę główną z Ukrytym pomieszczeniem'}.`);
    }
  }
  for (const room of level.hiddenRooms) {
    if (!room.objects.some((object) => object.type === 'portal')) errors.push(`${room.id}: brak Portalu.`);
  }
}
/** Start, the Checkpoints (a stop of a procession is one) on the way and the finish, in the order she meets them. A detour behind the start does not count. */
/** Start, the Checkpoints on the way and the finish, in the order she meets them. A detour behind the start does not count. */
function roadStops(area: Area): number[] {
  const start = area.objects.find(({ type }) => type === 'start');
  const finish = area.objects.find(({ type }) => type === 'finish');
  if (!start || !finish) return [];
  const [low, high] = [Math.min(start.x, finish.x), Math.max(start.x, finish.x)];
  const checkpoints = area.objects.filter(({ type, x }) => (type === 'checkpoint' || type === 'stop') && x > low && x < high).map(({ x }) => x);
  const direction = finish.x >= start.x ? 1 : -1;
  return [start.x, ...checkpoints.sort((a, b) => (a - b) * direction), finish.x];
}

/** Where Checkpoints are due: every CHECKPOINT_GAP columns of the road from the start. */
export function checkpointHints(area: Area): number[] {
  const road = roadStops(area);
  if (road.length === 0) return [];
  const start = road[0]!;
  const finish = road[road.length - 1]!;
  const step = CHECKPOINT_GAP * TILE * Math.sign(finish - start);
  const hints: number[] = [];
  for (let x = start + step; step !== 0 && Math.abs(x - start) < Math.abs(finish - start); x += step) hints.push(x);
  return hints;
}

function checkHints(level: Level, warnings: string[]): void {
  const { main } = level;
  if (!level.prologue && !hasBoss(level)) {
    const road = roadStops(main);
    for (let index = 1; index < road.length; index++) {
      const gap = Math.round(Math.abs(road[index]! - road[index - 1]!) / TILE);
      if (gap > CHECKPOINT_GAP) {
        const from = Math.floor(road[index - 1]! / TILE);
        warnings.push(`Od kolumny ${from} przez ${gap} kolumn drogi nie ma Checkpointa (najwyżej ${CHECKPOINT_GAP}).`);
      }
    }
  }
  const reach = jumpTiles();
  for (const area of [main, ...level.hiddenRooms]) {
    for (const [column, size] of holes(area)) {
      if (size > reach) warnings.push(`${area.id}: Dziura od kolumny ${column} ma ${size} kratek, a skok sięga ${reach}.`);
    }
  }
}

const PROCESSION_ONLY = ['stop', 'marcher', 'hook', 'wave'] as const;
/** Members a vampire can bite: the procession needs some, or it cannot be lost. */
export const MIN_MARCHERS = 4;

function checkProcession(level: Level, errors: string[], warnings: string[]): void {
  const objects = level.main.objects;
  if (!level.procession) {
    for (const type of PROCESSION_ONLY) {
      if (objects.some((object) => object.type === type)) errors.push(`Obiekt ${type} działa tylko w Poziomie z Pochodem (pole procession).`);
    }
    return;
  }
  const stops = objects.filter((object) => object.type === 'stop');
  if (stops.length < 2) errors.push('Pochód: postaw co najmniej dwa Przystanki: pierwszy to miejsce wymarszu, ostatni to cel.');
  const asks = [level.main, ...level.hiddenRooms].some(({ objects: all }) => all.some((object) => (object.type === 'trigger' || object.type === 'npc') && object.sceneId === level.procession!.scene));
  if (!asks) errors.push(`Pochód: żadna Scenka ani Postać nie gra „${level.procession.scene}”, więc pochód nie ruszy.`);
  const biteable = objects.filter((object) => object.type === 'marcher' && !object.untargetable).length;
  if (biteable < MIN_MARCHERS) errors.push(`Pochód: potrzeba co najmniej ${MIN_MARCHERS} zwykłych członków (bez „nietykalny”), jest ${biteable}.`);
  const first = Math.min(...stops.map(({ x }) => x));
  for (const marcher of objects.filter((object) => object.type === 'marcher')) {
    if (marcher.x > first + TILE * 4) warnings.push(`${marcher.id}: członek pochodu stoi za pierwszym Przystankiem; ustaw go przy nim albo przed nim.`);
  }
  for (const wave of objects) {
    if (wave.type === 'wave' && wave.stopId !== undefined && !stops.some(({ id }) => id === wave.stopId)) errors.push(`${wave.id}: nie ma Przystanku "${wave.stopId}".`);
  }
  const waves = objects.filter((object): object is WaveObject => object.type === 'wave');
  for (const hook of objects) {
    if (hook.type === 'hook' && wavesAtHook(hook, waves).length === 0) warnings.push(`${hook.id}: przy Haczyku nie ma Fali do zablokowania (do 2 kratek, bez Służb specjalnych); wianek nic tu nie da.`);
  }
  // Before its end the stops are the checkpoints; after it the level goes on as any other.
  const last = Math.max(...stops.map(({ x }) => x));
  for (const checkpoint of objects) {
    if (checkpoint.type === 'checkpoint' && checkpoint.x < last) errors.push(`${checkpoint.id}: Checkpoint przed ostatnim Przystankiem; w trakcie pochodu Checkpointem jest każdy Przystanek.`);
  }
}
