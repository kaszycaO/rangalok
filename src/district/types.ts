import type { WaveDefinition } from '../sim/waves.ts';
/** Dzielnica: the closed play area of Fale, see docs/Fale-multiplayer.md §4. */
export const DISTRICT_FORMAT_VERSION = 1;
export const DISTRICT_KIND = 'district';

/** Who sells at a Stanowisko NPC in a Przerwa: Dadi, Hulia, Sovereign (Sprzedawca ulepszeń), Uliczny artysta, Pan Stanisław. */
export const STATION_NPCS = ['dadi', 'hulia', 'sovereign', 'artist', 'stanislaw'] as const;
export type StationNpc = (typeof STATION_NPCS)[number];
/** These must stand in the Strefa startowa: without Sovereign nobody buys Czerwień to open the others. */
export const START_ZONE_NPCS: readonly StationNpc[] = ['dadi', 'hulia', 'sovereign'];

/** Vampire types a Punkt wejścia may be limited to. */
export const ENTRY_ENEMIES = [
  'vampling',
  'batling',
  'vampire',
  'guardVampire',
  'clerkVampire',
  'waterVampire',
  'hedgeVampire',
  'lightVampire',
  'specialVampire',
] as const;
export type EntryEnemy = (typeof ENTRY_ENEMIES)[number];

interface BaseObject {
  /** Unique in the Dzielnica. */
  id: string;
  /** Bottom centre, in px. */
  x: number;
  y: number;
}

export interface SimpleDistrictObject extends BaseObject {
  type: 'start' | 'greyBlock' | 'landing' | 'motherSpot' | 'hook' | 'turpentine';
}

/** Punkt wejścia: vampires of a Fala come out here while its Strefa is open. */
export interface EntryObject extends BaseObject {
  type: 'entry';
  /** Only these come out here, e.g. Nietoperki from a roof; any when missing. */
  types?: EntryEnemy[];
}

export interface StationObject extends BaseObject {
  type: 'station';
  npc: StationNpc;
}

/** Names the Strefa it stands in; its id is the Strefa's id. */
export interface ZoneObject extends BaseObject {
  type: 'zone';
  name: string;
}

/** Arena bossa: the boss walks in here; in tiles, centred on x and standing on y. */
export interface BossArenaObject extends BaseObject {
  type: 'bossArena';
  width: number;
  height: number;
}

export interface DistrictDecorObject extends BaseObject {
  type: 'decor';
  decorId: string;
  image?: string;
}

export type DistrictObject = SimpleDistrictObject | EntryObject | StationObject | ZoneObject | BossArenaObject | DistrictDecorObject;
export type DistrictObjectType = DistrictObject['type'];

export interface District {
  formatVersion: typeof DISTRICT_FORMAT_VERSION;
  kind: typeof DISTRICT_KIND;
  id: string;
  name: string;
  theme?: string;
  textures?: string[];
  /** As in a Poziom: rows from top to bottom, '#' solid and '.' empty. */
  terrain: string[];
  skin?: string[];
  backdrop?: string[];
  objects: DistrictObject[];
  /** Fale of this Dzielnica only, in place of those of waves.json with the same number (§5.5). */
  waves?: WaveDefinition[];
}

export interface DistrictObjectDefinition {
  width: number;
  height: number;
  /** Must stand on the Teren. */
  grounded: boolean;
  /** How many a Dzielnica has, at least and at most. */
  count?: [number, number];
}

/** The single source of object rules for the validator, the editor and the match. Sizes in px. */
export const DISTRICT_OBJECTS: Record<DistrictObjectType, DistrictObjectDefinition> = {
  start: { width: 16, height: 32, grounded: true, count: [6, 6] },
  entry: { width: 16, height: 32, grounded: true, count: [6, 12] },
  /** One tile, on the grid; the Zryw breaks it for the rest of the match. */
  greyBlock: { width: 16, height: 16, grounded: false },
  /** Where a Wampir lands after flying as a bat. */
  landing: { width: 16, height: 30, grounded: true },
  station: { width: 16, height: 30, grounded: true, count: [5, 5] },
  motherSpot: { width: 36, height: 42, grounded: true, count: [2, 4] },
  /** Where a Pomocnik is put. */
  hook: { width: 16, height: 16, grounded: true, count: [4, 8] },
  bossArena: { width: 16, height: 16, grounded: true, count: [0, 1] },
  zone: { width: 16, height: 16, grounded: true },
  turpentine: { width: 16, height: 8, grounded: true },
  decor: { width: 16, height: 16, grounded: false },
};

export const isDistrictObjectType = (value: unknown): value is DistrictObjectType =>
  typeof value === 'string' && Object.hasOwn(DISTRICT_OBJECTS, value);

/** A Punkt wejścia only for Nietoperki may hang in the air. */
export const isFlyingEntry = (object: DistrictObject): boolean =>
  object.type === 'entry' && object.types !== undefined && object.types.length > 0 && object.types.every((type) => type === 'batling');
