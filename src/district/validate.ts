/** Checks a Dzielnica: its file, then the rules of docs/Fale-multiplayer.md §4. Messages are in Polish: the designer reads them. */
import { TILE, UPGRADE_EFFECTS } from '../config/gameplay.ts';
import { MAX_PICTURE_URL, PICTURE_URL } from '../level/picture.ts';
import { areaSize, overlapsTerrain, SOLID, standsOnTerrain } from '../level/terrain.ts';
import { TEXTURE_LETTERS } from '../level/textures.ts';
import { checkKeys, checkLayers, checkName, checkTerrain, isNumber, isRecord, LEVEL_ID, type Json } from '../level/validate.ts';
import { NavGraph, playerReach, type Segment } from './navigation.ts';
import {
  DISTRICT_FORMAT_VERSION,
  DISTRICT_KIND,
  DISTRICT_OBJECTS,
  ENTRY_ENEMIES,
  isDistrictObjectType,
  isFlyingEntry,
  START_ZONE_NPCS,
  STATION_NPCS,
  type District,
  type DistrictObject,
} from './types.ts';
import { blockGroups, blockTile, districtGraph, districtGrid, ZoneLayout } from './zones.ts';
import { validateWaveOverrides } from '../sim/waves.ts';

const ELEMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_OBJECTS = 2000;
const MAX_ARENA = 100;

export interface DistrictValidation {
  district: District | null;
  errors: string[];
  /** Segments the errors are about, for the editor to show. */
  marked: Segment[];
  /** The Strefy, once the file could be read. */
  layout: ZoneLayout | null;
}

/** Checks only the structure of untrusted JSON. */
export function parseDistrict(input: unknown): { district: District | null; errors: string[] } {
  const errors: string[] = [];
  const done = () => ({ district: errors.length === 0 ? (input as District) : null, errors });
  if (!isRecord(input)) {
    errors.push('Plik musi zawierać obiekt JSON z Dzielnicą.');
    return done();
  }
  if (input['formatVersion'] !== DISTRICT_FORMAT_VERSION) errors.push(`formatVersion: oczekiwano ${DISTRICT_FORMAT_VERSION}.`);
  if (input['kind'] !== DISTRICT_KIND) errors.push(`kind: oczekiwano "${DISTRICT_KIND}".`);
  if (errors.length > 0) return done();
  checkKeys(input, ['formatVersion', 'kind', 'id', 'name', 'theme', 'textures', 'terrain', 'skin', 'backdrop', 'objects', 'waves'], 'dzielnica', errors);
  if (input['waves'] !== undefined) errors.push(...validateWaveOverrides(input['waves'], 'waves'));
  if (typeof input['id'] !== 'string' || !LEVEL_ID.test(input['id'])) errors.push('id: tylko małe litery, cyfry i myślniki, np. "bazar".');
  checkName(input['name'], 'name', errors);
  if (input['theme'] !== undefined && !(typeof input['theme'] === 'string' && LEVEL_ID.test(input['theme']))) errors.push('theme: wymagana nazwa motywu.');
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
  objects.forEach((object, index) => checkObject(object, `objects[${index}]`, errors));
  const seen = new Set<string>();
  for (const object of objects) {
    if (!isRecord(object) || typeof object['id'] !== 'string') continue;
    if (seen.has(object['id'])) errors.push(`Id "${object['id']}" powtarza się w Dzielnicy.`);
    seen.add(object['id']);
  }
  return done();
}

function checkObject(value: unknown, path: string, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`${path}: wymagany obiekt.`);
    return;
  }
  const type = value['type'];
  if (!isDistrictObjectType(type)) {
    errors.push(`${path}.type: nieznany typ obiektu w Dzielnicy.`);
    return;
  }
  const own: Record<string, string[]> = { entry: ['types'], station: ['npc'], zone: ['name'], bossArena: ['width', 'height'], decor: ['decorId', 'image'] };
  checkKeys(value, ['id', 'type', 'x', 'y', ...(own[type] ?? [])], `${path} (${type})`, errors);
  if (typeof value['id'] !== 'string' || !ELEMENT_ID.test(value['id'])) errors.push(`${path}.id: niepoprawny identyfikator.`);
  for (const axis of ['x', 'y']) if (!isNumber(value[axis])) errors.push(`${path}.${axis}: wymagana liczba.`);
  checkOwnFields(value, type, path, errors);
}

function checkOwnFields(value: Json, type: DistrictObject['type'], path: string, errors: string[]): void {
  if (type === 'entry') {
    const types = value['types'];
    const known = (item: unknown): boolean => (ENTRY_ENEMIES as readonly unknown[]).includes(item);
    if (types !== undefined && !(Array.isArray(types) && types.length > 0 && types.every(known))) {
      errors.push(`${path}.types: wymagana niepusta lista spośród: ${ENTRY_ENEMIES.join(', ')}.`);
    }
  } else if (type === 'station') {
    if (!(STATION_NPCS as readonly unknown[]).includes(value['npc'])) errors.push(`${path}.npc: wymagane jedno z: ${STATION_NPCS.join(', ')}.`);
  } else if (type === 'zone') {
    checkName(value['name'], `${path}.name`, errors);
  } else if (type === 'bossArena') {
    for (const key of ['width', 'height']) {
      const size = value[key];
      if (!(Number.isInteger(size) && (size as number) >= 1 && (size as number) <= MAX_ARENA)) errors.push(`${path}.${key}: wymagana liczba kafli 1–${MAX_ARENA}.`);
    }
  } else if (type === 'decor') {
    if (typeof value['decorId'] !== 'string' || !LEVEL_ID.test(value['decorId'])) errors.push(`${path}.decorId: wymagana nazwa Ozdoby.`);
    const image = value['image'];
    if (image !== undefined && !(typeof image === 'string' && image.length <= MAX_PICTURE_URL && PICTURE_URL.test(image))) errors.push(`${path}.image: wymagany mały obrazek PNG.`);
  }
}

/** Checks everything a Dzielnica needs to be played. */
export function validateDistrict(input: unknown): DistrictValidation {
  const { district, errors } = parseDistrict(input);
  const marked: Segment[] = [];
  if (!district) return { district, errors, marked, layout: null };
  for (const object of district.objects) checkPlacement(district, object, errors);
  checkCounts(district, errors);
  if (district.terrain.at(-1)?.split('').some((tile) => tile !== SOLID)) {
    errors.push('Dzielnica nie może mieć Dziur: dolny wiersz Terenu musi być pełny.');
  }
  // Also with objects missing, so the editor shows where vampires do not get from the start.
  const rules = new ZoneRules(district, errors, marked);
  rules.check();
  return { district: errors.length === 0 ? district : null, errors, marked, layout: rules.layout };
}

const label = (object: DistrictObject): string => `${object.id} (${object.type})`;

function checkPlacement(district: District, object: DistrictObject, errors: string[]): void {
  const { x, y } = object;
  if (object.type === 'greyBlock') {
    const [column, row] = blockTile(object);
    if (x % TILE !== TILE / 2 || y % TILE !== 0) errors.push(`${label(object)}: Szary blok musi leżeć na siatce kafli.`);
    else if (district.terrain[row]?.[column] !== '.') errors.push(`${label(object)}: Szary blok musi stać na pustym kaflu w Dzielnicy.`);
    return;
  }
  const { grounded } = DISTRICT_OBJECTS[object.type];
  const [width, height] = object.type === 'bossArena' ? [object.width * TILE, object.height * TILE] : [DISTRICT_OBJECTS[object.type].width, DISTRICT_OBJECTS[object.type].height];
  const size = areaSize(district);
  if (x - width / 2 < 0 || x + width / 2 > size.width || y - height < 0 || y > size.height) {
    errors.push(`${label(object)}: wystaje poza Dzielnicę.`);
  } else if (object.type !== 'bossArena' && overlapsTerrain(district, x, y, width, height)) {
    errors.push(`${label(object)}: nachodzi na Teren.`);
  } else if (grounded && !isFlyingEntry(object) && !standsOnTerrain(district, x, y, object.type === 'bossArena' ? TILE : width)) {
    errors.push(`${label(object)}: musi w całości stać na Terenie.`);
  }
}

function checkCounts(district: District, errors: string[]): void {
  for (const [type, { count }] of Object.entries(DISTRICT_OBJECTS)) {
    if (!count) continue;
    const found = district.objects.filter((object) => object.type === type).length;
    const [low, high] = count;
    if (found < low || found > high) errors.push(`Dzielnica wymaga ${low === high ? low : `${low}–${high}`} obiektów typu ${type}, jest ${found}.`);
  }
  for (const npc of STATION_NPCS) {
    const found = district.objects.filter((object) => object.type === 'station' && object.npc === npc).length;
    if (found !== 1) errors.push(`Dzielnica wymaga jednego Stanowiska NPC ${npc}, jest ${found}.`);
  }
}

/** Where a segment is, after "odcinek" or "odcinka". */
const place = ({ first, last, row }: Segment): string => (first === last ? `w kolumnie ${first}, wiersz ${row}` : `w kolumnach ${first}–${last}, wiersz ${row}`);

/** The rules of reachability and of Strefy (§4.2, §4.3). */
class ZoneRules {
  private readonly district: District;
  private readonly errors: string[];
  private readonly marked: Segment[];
  readonly layout: ZoneLayout;
  private readonly reach = playerReach(true);
  /** Segments already reported, so a problem of one Strefa is not repeated for every wall around it. */
  private readonly reported = new Set<string>();

  constructor(district: District, errors: string[], marked: Segment[]) {
    this.district = district;
    this.errors = errors;
    this.marked = marked;
    this.layout = new ZoneLayout(district);
  }

  check(): void {
    this.checkMarkers();
    if (this.layout.zones.length === 0) return;
    this.checkObjectsInZones();
    this.checkStartZone();
    // Every block whole: each Strefa alone.
    const players = new NavGraph(districtGrid(this.district), this.reach);
    for (const zone of this.layout.zones) {
      const inZone = new Set(zone.segments);
      const name = `Strefa „${zone.name}”`;
      this.checkWayBack(this.layout.graph, inZone, name, zone.root);
      this.checkTight(players, inZone, name);
    }
    for (const group of blockGroups(this.district)) this.checkBroken(group);
    this.checkHooks();
  }

  /** A Wianek on a Haczyk must not shut vampires off a part of its Strefa: no Haczyk on its only way (§7.6). */
  private checkHooks(): void {
    const { graph } = this.layout;
    for (const hook of this.district.objects.filter(({ type }) => type === 'hook')) {
      const zone = this.layout.zone(this.layout.zoneOf(hook) ?? '');
      const below = graph.segmentBelow(hook.x, hook.y);
      // A Wianek reaches 3 tiles each way: a longer ledge stays open past it.
      if (!zone || !below || (below.last - below.first + 1) * TILE > 2 * UPGRADE_EFFECTS.helper.reach + TILE) continue;
      const inZone = new Set(zone.segments.filter((index) => index !== below.index));
      const start = zone.root !== below.index ? zone.root : [...inZone][0];
      if (start === undefined) continue;
      const allowed = (index: number): boolean => inZone.has(index);
      const there = graph.reachable([start], allowed);
      const back = graph.reachable([start], allowed, true);
      if ([...inZone].every((index) => there.has(index) && back.has(index))) continue;
      this.errors.push(`${label(hook)}: Haczyk stoi w wąskim gardle Strefy „${zone.name}”: Wianek odciąłby wampirom część Strefy. Przesuń go z jedynej drogi.`);
      this.marked.push(below);
    }
  }

  /** One wall broken alone: the Strefy it joins, together (§4.3 rule 4). Other walls follow from these (rule 5). */
  private checkBroken(group: string[]): void {
    const broken = new Set(group);
    const vampires = districtGraph(this.district, broken);
    const players = new NavGraph(districtGrid(this.district, broken), this.reach);
    const wall = group.length === 1 ? `bloku ${group[0]}` : `${group.length} bloków (${group[0]} i sąsiednie)`;
    const walks = this.layout.zones.map((zone) => ({ zone, ...this.layout.walkFrom(vampires, zone) }));
    const oneWay = new Set<string>();
    for (const there of walks) {
      for (const back of walks) {
        if (there === back || !there.zones.has(back.zone.id) || back.zones.has(there.zone.id)) continue;
        oneWay.add(there.zone.id);
        this.errors.push(`Po rozbiciu ${wall} wampiry przejdą ze Strefy „${there.zone.name}” do „${back.zone.name}”, ale nie z powrotem. Daj im drogę w obie strony.`);
      }
    }
    for (const { zone, segments, zones } of walks) {
      if (zones.size < 2) continue;
      const names = [...zones].map((id) => this.layout.zone(id)?.name ?? id).sort().join(' + ');
      const name = `Strefy „${names}” po rozbiciu ${wall}`;
      // A way only one way round traps them already, said above.
      if (!oneWay.has(zone.id)) this.checkWayBack(vampires, segments, name, this.layout.rootIn(vampires, zone)!);
      this.checkTight(players, segments, name);
    }
  }

  private checkMarkers(): void {
    for (const marker of this.layout.strayMarkers) this.errors.push(`${label(marker)}: znacznik Strefy musi stać tam, gdzie zmieści się postać.`);
    for (const marker of this.layout.extraMarkers) {
      const zone = this.layout.zone(this.layout.zoneOf(marker) ?? '');
      this.errors.push(`${label(marker)}: tu jest już Strefa „${zone?.name ?? '?'}”; bez Szarych bloków między znacznikami to jedna Strefa.`);
    }
    for (const { from, to, segment } of this.layout.leaks) {
      const [a, b] = [this.layout.zone(from)!.name, this.layout.zone(to)!.name];
      this.errors.push(`Strefy „${a}” i „${b}” nie są oddzielone: wampiry ze Strefy „${a}” dochodzą na odcinek ${place(segment)} bez rozbijania Szarych bloków.`);
      this.marked.push(segment);
    }
    if (this.layout.zones.length === 0) this.errors.push('Dzielnica wymaga znaczników Strefy (zone): po jednym w każdej części oddzielonej Szarymi blokami.');
  }

  private checkObjectsInZones(): void {
    const needsZone = this.district.objects.filter(({ type }) => !['greyBlock', 'zone', 'decor', 'turpentine'].includes(type));
    for (const object of needsZone) {
      if (this.layout.zoneOf(object) !== null) continue;
      const segment = this.layout.graph.segmentBelow(object.x, object.y);
      if (!segment) this.errors.push(`${label(object)}: nie stoi tam, gdzie zmieści się postać (2 wolne kafle nad Terenem).`);
      else {
        this.errors.push(`${label(object)}: stoi poza Strefami: wampiry tu nie dojdą albo tej części brakuje znacznika Strefy.`);
        this.marked.push(segment);
      }
    }
  }

  private checkStartZone(): void {
    const start = this.layout.startZone;
    if (!start) {
      this.errors.push('Punkty startu muszą stać w Strefie.');
      return;
    }
    const inStart = (object: DistrictObject): boolean => this.layout.zoneOf(object) === start.id;
    const { objects } = this.district;
    for (const object of objects.filter(({ type }) => type === 'start')) {
      if (!inStart(object)) this.errors.push(`${label(object)}: wszystkie Punkty startu muszą stać w jednej Strefie (startowej: „${start.name}”).`);
    }
    const entries = objects.filter((object) => object.type === 'entry' && inStart(object)).length;
    if (entries < 3) this.errors.push(`Strefa startowa „${start.name}” wymaga co najmniej 3 Punktów wejścia, ma ${entries}.`);
    for (const npc of START_ZONE_NPCS) {
      const station = objects.find((object) => object.type === 'station' && object.npc === npc);
      if (station && !inStart(station)) this.errors.push(`${label(station)}: Stanowisko ${npc} musi stać w Strefie startowej „${start.name}”.`);
    }
  }

  /** Vampires get back to the marker from everywhere they walk to: no traps (§4.2 rule 2, §4.3 rule 3). */
  private checkWayBack(graph: NavGraph, area: Set<number>, name: string, root: number): void {
    const back = graph.reachable([root], (index) => area.has(index), true);
    for (const index of area) {
      const segment = graph.segments[index]!;
      if (!back.has(index)) this.problem(segment, 'trap', name, `wampir nie wróci z odcinka ${place(segment)}. Daj mu drogę w górę albo spłyć dół.`);
    }
  }

  /** A player with every Ulepszenie gets nowhere vampires cannot follow, nor past a whole block (§4.2 rule 1, §4.3 rule 2). */
  private checkTight(players: NavGraph, area: Set<number>, name: string): void {
    for (const index of area) {
      for (const { to } of players.out[index]!) {
        if (area.has(to)) continue;
        const segment = players.segments[to]!;
        this.problem(
          segment,
          'escape',
          name,
          `gracz z pełnym zasięgiem (Podskok ×3, Sprężyna, Zryw, podbicie) dostaje się na odcinek ${place(segment)}, dokąd wampiry z tej Strefy nie dojdą ` +
            `(np. z odcinka ${place(players.segments[index]!)}). Daj im tam drogę, obniż półkę albo domknij ścianę z Szarych bloków.`,
        );
      }
    }
  }

  /** Each problem of a segment once, though several Strefy or walls around it show it. */
  private problem(segment: Segment, kind: 'trap' | 'escape', where: string, what: string): void {
    const key = `${kind}:${segment.row}:${segment.first}:${segment.last}`;
    if (this.reported.has(key)) return;
    this.reported.add(key);
    this.errors.push(`${where}: ${what}`);
    this.marked.push(segment);
  }
}
