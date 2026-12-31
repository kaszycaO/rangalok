import type { EntryEnemy } from '../district/types.ts';

/** Kraina: a play area of a Wyprawa, see docs/Wyprawa-multiplayer.md. */
export const LAND_FORMAT_VERSION = 1;
export const LAND_KIND = 'land';

/** The Etap it is drawn for; `market` is the Nocny targ, `throne` the Sala Tronowa. */
export const LAND_STAGES = [1, 2, 3, 4, 'market', 'throne'] as const;
export type LandStage = (typeof LAND_STAGES)[number];

/** Who stands at the Nocny targ: those of a Dzielnica but Pan Stanisław, and Safed with her Kupony. */
export const MARKET_NPCS = ['dadi', 'hulia', 'sovereign', 'artist', 'safed'] as const;
export type MarketNpc = (typeof MARKET_NPCS)[number];

interface BaseObject {
  /** Unique in the Kraina. */
  id: string;
  /** Bottom centre, in px. */
  x: number;
  y: number;
}

/**
 * `start` and `statue` are places to draw one from; the Bramy open beside the Posąg. In the market and the throne
 * room `gate` is where the Bramy stand, and `throne` where Rani Izabela waits.
 */
export interface SimpleLandObject extends BaseObject {
  type: 'start' | 'statue' | 'gate' | 'throne';
}

/** A place for a Skrzynka. */
export interface ChestSpot extends BaseObject {
  type: 'chest';
  /** Reached only with a Podskok or off a friend's head: a big one, at most two a Kraina. */
  hard?: boolean;
}

export interface StallObject extends BaseObject {
  type: 'stall';
  npc: MarketNpc;
}

export interface LandDecorObject extends BaseObject {
  type: 'decor';
  decorId: string;
}

export type LandObject = SimpleLandObject | ChestSpot | StallObject | LandDecorObject;
export type LandObjectType = LandObject['type'];

export interface Land {
  formatVersion: typeof LAND_FORMAT_VERSION;
  kind: typeof LAND_KIND;
  id: string;
  name: string;
  stage: LandStage;
  theme?: string;
  textures?: string[];
  /** As in a Poziom: rows from top to bottom, '#' solid and '.' empty. The bottom row is solid all along: a Kraina has no Dziury. */
  terrain: string[];
  skin?: string[];
  backdrop?: string[];
  /** Special vampires of this Kraina; the basic ones come everywhere. */
  natives: EntryEnemy[];
  objects: LandObject[];
}

/** Special vampires, which only some Krainy have in the first Pętla. */
export const SPECIAL_ENEMIES = ['waterVampire', 'hedgeVampire', 'lightVampire', 'clerkVampire', 'specialVampire'] as const satisfies readonly EntryEnemy[];

/** Free tiles of ground each needs under it, on both sides of its middle. */
export const LAND_OBJECTS: Record<LandObjectType, { grounded: boolean; room: number }> = {
  start: { grounded: true, room: 2 },
  statue: { grounded: true, room: 5 },
  gate: { grounded: true, room: 1 },
  throne: { grounded: true, room: 2 },
  chest: { grounded: true, room: 1 },
  stall: { grounded: true, room: 1 },
  decor: { grounded: false, room: 0 },
};

/** How many of each a Kraina of an Etap has at least. */
export const LAND_COUNTS = { start: 3, statue: 3, chest: 22 } as const;
/** The flat ground a Posąg stands on is at least this many tiles long: its Strażnik never leaves it. */
export const LEDGE = 30;
export const MOST_HARD = 8;

export const isLandObjectType = (value: unknown): value is LandObjectType => typeof value === 'string' && Object.hasOwn(LAND_OBJECTS, value);
