import { startingLives } from '../config/gameplay';
import type { Choices } from '../story/types';
import { LEVEL_ID } from '../level/validate';

export const SAVE_VERSION = 1;
export type Mode = 'easy' | 'classic' | 'real';
export const MODES: readonly Mode[] = ['easy', 'classic', 'real'];
export type ItemType = 'brush' | 'garlic' | 'onion';

/** The whole state of a game in progress. See docs/adr/0001. */
export interface SaveData {
  version: typeof SAVE_VERSION;
  mode: Mode;
  levelId: string;
  /** null is the start of the level. */
  checkpointId: string | null;
  lives: number;
  brushes: number;
  hasGarlic: boolean;
  /** Collected items by level id and item id. */
  collected: Record<string, Record<string, ItemType>>;
  completed: string[];
  /** Scenes already seen and books read in this game. */
  scenes: string[];
  /** Onions given to Hulia, as `level/item`: they do not come back until the game ends, not even after a game over. */
  traded: string[];
  /** Every answer by itself: the ending may depend on any of them. */
  choices: Choices;
  /** No life has been lost since the beginning of the level. */
  flawless: boolean;
  /** Paintings the street artist shows, by level id; they change only after a purchase. */
  offers: Record<string, string[]>;
  /** Levels where Safed has got her painting; she does not come back to them in this game. */
  commissions: string[];
  /** The artist and Hulia who have sold or given something, as `level/artist` or `level/cook`: once a level in a game. */
  served: string[];
  /** Vampires placed in a level and defeated at least once in this game, by level id: for the colours of a chapter. */
  defeated: Record<string, string[]>;
  /** Real mode: the spare life of the haunted urn is gone for this run. */
  spareLost: boolean;
}

export const newGame = (mode: Mode, levelId: string, brushes = 0): SaveData => ({
  version: SAVE_VERSION,
  mode,
  levelId,
  checkpointId: null,
  lives: startingLives(mode),
  brushes,
  hasGarlic: false,
  collected: {},
  completed: [],
  scenes: [],
  traded: [],
  choices: {},
  flawless: true,
  offers: {},
  commissions: [],
  served: [],
  defeated: {},
  spareLost: false,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown, min: number): value is number => Number.isSafeInteger(value) && (value as number) >= min;
const isItemType = (value: unknown): value is ItemType => value === 'brush' || value === 'garlic' || value === 'onion';
const isText = (value: unknown): value is string => typeof value === 'string';
const isLevelId = (value: unknown): value is string => typeof value === 'string' && LEVEL_ID.test(value);

/** Accepts only a complete, correct save: storage may be damaged or edited. */
export function parseSave(text: string | null): SaveData | null {
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value) || value['version'] !== SAVE_VERSION) return null;
  // Older saves do not have them.
  value['scenes'] ??= [];
  value['traded'] ??= [];
  // Recipes are no longer found in items.
  delete value['searched'];
  value['choices'] ??= {};
  value['flawless'] ??= false;
  value['offers'] ??= {};
  value['commissions'] ??= [];
  value['spareLost'] ??= false;
  value['served'] ??= [];
  value['defeated'] ??= {};
  const { scenes, traded, choices, flawless, offers, commissions, spareLost, served, defeated } = value;
  const { mode, levelId, checkpointId, lives, brushes, hasGarlic, collected, completed } = value;
  const valid =
    MODES.includes(mode as Mode) &&
    isLevelId(levelId) &&
    (checkpointId === null || typeof checkpointId === 'string') &&
    isCount(lives, 1) &&
    isCount(brushes, 0) &&
    typeof hasGarlic === 'boolean' &&
    typeof flawless === 'boolean' &&
    typeof spareLost === 'boolean' &&
    Array.isArray(completed) &&
    completed.every(isLevelId) &&
    Array.isArray(scenes) &&
    scenes.every(isText) &&
    Array.isArray(traded) &&
    traded.every(isText) &&
    Array.isArray(commissions) &&
    commissions.every(isLevelId) &&
    Array.isArray(served) &&
    served.every(isText) &&
    isRecord(defeated) &&
    Object.entries(defeated).every(([id, list]) => isLevelId(id) && Array.isArray(list) && list.every(isText)) &&
    isRecord(offers) &&
    Object.entries(offers).every(([id, list]) => isLevelId(id) && Array.isArray(list) && list.every(isText)) &&
    isRecord(choices) &&
    Object.values(choices).every(isText) &&
    isRecord(collected) &&
    Object.entries(collected).every(
      ([id, items]) => isLevelId(id) && isRecord(items) && Object.values(items).every(isItemType),
    );
  return valid ? (value as unknown as SaveData) : null;
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Keeps the single save slot. Storage may be missing or refuse to work, e.g. in private mode. */
export class SaveStore {
  private readonly storage: KeyValueStorage | null;
  private readonly key = 'garlic-girl:save';
  private lastWritten: string | null = null;

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
  }

  load(): SaveData | null {
    try {
      const text = this.storage?.getItem(this.key) ?? null;
      const data = parseSave(text);
      if (data) this.lastWritten = JSON.stringify(data);
      return data;
    } catch {
      return null;
    }
  }

  write(data: SaveData): boolean {
    const text = JSON.stringify(data);
    try {
      if (!this.storage) return false;
      this.storage.setItem(this.key, text);
      this.lastWritten = text;
      return true;
    } catch {
      return false;
    }
  }

  isSaved(data: SaveData): boolean {
    return JSON.stringify(data) === this.lastWritten;
  }
}
