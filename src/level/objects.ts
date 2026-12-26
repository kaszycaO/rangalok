import type { ObjectType } from './types.ts';

export interface ObjectDefinition {
  /** Spritesheet key in the asset manifest; null is invisible in the game. For an NPC see npcSprite, for a decor decorKey. */
  sprite: string | null;
  width: number;
  height: number;
  /** Must stand on terrain. */
  grounded: boolean;
  /** Allowed only in the main map. */
  mainOnly: boolean;
  /** Exactly one per level. */
  single: boolean;
}

const item = { grounded: false, mainOnly: false, single: false, width: 16, height: 16 };
const grounded = { grounded: true, mainOnly: false, single: false };
const marker = { grounded: true, mainOnly: true };

/** The single source of object rules for the game, the validator and the editor. */
export const OBJECTS: Record<ObjectType, ObjectDefinition> = {
  start: { ...marker, single: true, sprite: null, width: 16, height: 32 },
  finish: { ...marker, single: true, sprite: 'finish', width: 32, height: 48 },
  checkpoint: { ...marker, single: false, sprite: 'checkpoint', width: 16, height: 32 },
  brush: { ...item, sprite: 'brush' },
  garlic: { ...item, sprite: 'garlic' },
  onion: { ...item, sprite: 'onion' },
  easel: { ...grounded, sprite: 'easel', width: 16, height: 32 },
  turpentine: { ...grounded, sprite: 'turpentine', width: 16, height: 8 },
  /** Stands like terrain until the dash breaks it. */
  greyBlock: { ...item, sprite: 'grey-block' },
  /** A grey block with a Dybuk inside: eyes blink in it now and then. */
  dybukBlock: { ...item, sprite: 'dybuk-block' },
  portal: { ...grounded, sprite: 'portal', width: 32, height: 48 },
  vampling: { ...grounded, sprite: 'vampling', width: 14, height: 20 },
  vampire: { ...grounded, sprite: 'vampire', width: 16, height: 30 },
  npc: { ...grounded, sprite: 'npc', width: 16, height: 30 },
  trigger: { ...item, sprite: null, width: 8, height: 32 },
  bubble: { ...item, sprite: null },
  decor: { ...item, sprite: 'decor' },
  book: { ...grounded, sprite: 'book', width: 16, height: 12 },
  boss: { ...marker, single: false, sprite: 'boss-izabela', width: 24, height: 40 },
  vampireMother: { ...grounded, sprite: 'vampireMother', width: 36, height: 42 },
  /** Topielec: placed on the water of a hole, see overWater. */
  waterVampire: { ...item, sprite: 'water-vampire', width: 14, height: 26 },
  /** Oświetleniowiec: sweeps the floor with a spotlight. */
  lightVampire: { ...grounded, sprite: 'light-vampire', width: 16, height: 30 },
  /** Niewidek: walks around, seen only by the grey around it. */
  hedgeVampire: { ...grounded, sprite: 'hedge-vampire', width: 16, height: 30 },
  /** Urzędnik: throws folders like Izabela. */
  clerkVampire: { ...grounded, sprite: 'clerk-vampire', width: 16, height: 30 },
  /** Nietoperek: flies and bites; not a vampire's bat. */
  batling: { ...item, sprite: 'batling', width: 12, height: 10 },
  /** Wampirzy strażnik: the first hit takes its armour of folders. */
  guardVampire: { ...grounded, sprite: 'guard-vampire', width: 16, height: 30 },
  /** Wampirze służby specjalne: a mask against garlic; always comes at the heroine. */
  specialVampire: { ...grounded, sprite: 'special-vampire', width: 16, height: 30 },
  /** Łowca: a resident with garlic who throws it at vampires. */
  hunter: { ...grounded, sprite: 'npc-hunter', width: 16, height: 30 },
  /** A candle of the community: lit, it keeps vampires out of its warm light. */
  candle: { ...grounded, sprite: 'candle', width: 16, height: 16 },
  /** Kocimiętka: in half of its places in every visit, only in a level with cats; they run to it and forget the vampires. */
  catnip: { ...grounded, sprite: 'catnip', width: 16, height: 16 },
  /** A mini-boss fight: invisible, see ArenaObject. */
  arena: { ...marker, single: false, sprite: null, width: 24, height: 40 },
  /** The street artist selling paintings for the room. */
  artist: { ...grounded, sprite: 'npc-artist', width: 16, height: 30 },
  /** Hulia, who gives recipes for onions. */
  cook: { ...grounded, sprite: 'npc-hulia', width: 16, height: 30 },
  /** Safed, who walks around and asks for a painting. */
  gallerist: { ...grounded, sprite: 'npc-safed', width: 16, height: 30 },
  /** Przystanek of a procession: a checkpoint the procession reaches. */
  stop: { ...marker, single: false, sprite: 'checkpoint', width: 16, height: 32 },
  /** A member of a procession. */
  marcher: { ...grounded, mainOnly: true, sprite: 'npc-resident-1', width: 16, height: 30 },
  /** Haczyk: a wreath of garlic hangs here. */
  hook: { ...item, mainOnly: true, sprite: 'hook' },
  /** Klocek: its picture and size come from its spec, see BlockSpec; this is one tile of it. */
  block: { ...item, sprite: null },
  /** Fala: invisible, where the vampires of a wave come out. */
  wave: { ...item, mainOnly: true, sprite: null, width: 16, height: 16 },
};

/** Dybuk: comes out of a Szary blok z Dybukiem, never placed by itself. */
export const DYBUK_LOOK = { sprite: 'dybuk', width: 12, height: 22 } as const;

/** Objects that may belong to the story only for a while. */
export const CONDITIONAL: readonly ObjectType[] = ['npc', 'trigger', 'bubble', 'decor', 'brush', 'garlic', 'onion', 'hunter'];

export const npcSprite = (characterId: string): string => `npc-${characterId}`;
export const decorSprite = (decorId: string): string => `decor-${decorId}`;
/** A decor may also show any other picture of the game, named by its sheet: decor-* sheets come first. */
export const decorKey = (decorId: string, exists: (key: string) => boolean): string =>
  exists(decorSprite(decorId)) ? decorSprite(decorId) : decorId;
/** The decor drawn step by step in a scene. */
export const RANGOLI = 'rangoli';
/** A torn mask lying where it fell, shown by the `unmask` stage before its scene ends. */
export const HALF_MASK = 'half-mask';
/** Dziura we wspomnieniu: a grey figure where somebody forgotten sat; `recall` shows her for a moment. */
export const MEMORY_HOLE = 'memory-hole';
export const portraitSprite = (characterId: string): string => `portrait-${characterId}`;
/** A character who has regained the colours. */
export const coloredSprite = (sprite: string): string => `${sprite}-color`;

export const isObjectType = (value: unknown): value is ObjectType =>
  typeof value === 'string' && Object.hasOwn(OBJECTS, value);
