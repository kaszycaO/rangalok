// Run by tools/full-progress.ts under Node too: imports name their files.
import { vampiresOf } from './colors.ts';
import type { Level, LevelObject } from '../level/types.ts';
import type { SaveData } from './save.ts';

export interface Count {
  have: number;
  need: number;
}

/** The three goals of a level, one lamp each. */
export interface LevelGoals {
  /** Every brush, also in the hidden rooms. */
  brushes: boolean;
  /** Every vampire placed in the level defeated in this game; in a boss level, the bosses. */
  colors: boolean;
  /** No life lost. */
  flawless: boolean;
}

export const LAMPS = 3;

export type FindKind = 'room' | 'book' | 'cook' | 'gallerist' | 'artist';

/** Something to find in a level, shown without telling where it is. */
export interface Find {
  kind: FindKind;
  label: string;
  have: number;
  need: number;
}

export interface LevelSummary {
  brushes: Count;
  vampires: Count;
  /** The level ends with a boss fight. */
  boss: boolean;
  goals: LevelGoals;
  lamps: number;
  /** In ms. */
  time: number;
  deaths: number;
  /** Only what the level has. */
  finds: Find[];
}

export const lampsOf = ({ brushes, colors, flawless }: LevelGoals): number => [brushes, colors, flawless].filter(Boolean).length;

const objectsOf = ({ main, hiddenRooms }: Pick<Level, 'main' | 'hiddenRooms'>): LevelObject[] => [main, ...hiddenRooms].flatMap(({ objects }) => objects);

/** Nothing to count is a goal met. */
const done = ({ have, need }: Count): boolean => have >= need;

/** How the level went in this game, read at its finish before the save moves on. */
export function levelSummary(level: Level, save: SaveData): LevelSummary {
  const objects = objectsOf(level);
  const collected = save.collected[level.id] ?? {};
  const brushIds = objects.filter(({ type }) => type === 'brush').map(({ id }) => id);
  const brushes = { have: brushIds.filter((id) => Object.hasOwn(collected, id)).length, need: brushIds.length };
  const vampireIds = vampiresOf(level);
  const defeated = new Set(save.defeated[level.id] ?? []);
  const vampires = { have: vampireIds.filter((id) => defeated.has(id)).length, need: vampireIds.length };
  const boss = level.main.objects.some(({ type }) => type === 'boss');
  // The boss level is finished only by beating the bosses.
  const goals = { brushes: done(brushes), colors: boss || done(vampires), flawless: save.flawless };
  const has = (type: LevelObject['type']): boolean => objects.some((object) => object.type === type);
  const served = (who: string): number => (save.served.includes(`${level.id}/${who}`) ? 1 : 0);
  const books = objects.flatMap((object) => (object.type === 'book' ? [object.bookId] : []));
  const finds: Find[] = [];
  if (level.hiddenRooms.length > 0) {
    const have = level.hiddenRooms.filter(({ id }) => save.rooms.includes(`${level.id}/${id}`)).length;
    finds.push({ kind: 'room', label: level.hiddenRooms.length > 1 ? 'Ukryte pomieszczenia' : 'Ukryte pomieszczenie', have, need: level.hiddenRooms.length });
  }
  if (books.length > 0) finds.push({ kind: 'book', label: books.length > 1 ? 'Książki' : 'Książka', have: books.filter((id) => save.scenes.includes(id)).length, need: books.length });
  if (has('cook')) finds.push({ kind: 'cook', label: 'Przepisy od Hulii', have: served('cook'), need: 1 });
  if (has('gallerist')) finds.push({ kind: 'gallerist', label: 'Malunek dla Safed', have: save.commissions.includes(level.id) ? 1 : 0, need: 1 });
  if (has('artist')) finds.push({ kind: 'artist', label: 'Obraz od artysty', have: served('artist'), need: 1 });
  return { brushes, vampires, boss, goals, lamps: lampsOf(goals), time: save.levelTime, deaths: save.levelDeaths, finds };
}

/** e.g. 4:07. */
export function formatTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The best of a level over every game. */
export interface LevelRecord {
  /** The most lamps lit in one game, and the goals of that game. */
  lamps: number;
  goals: LevelGoals;
  /** The shortest time, in ms. */
  time: number;
  /** The highest share of its vampires defeated, 0–1; 1 when it has none. */
  color: number;
}

export interface NewRecords {
  lamps: boolean;
  time: boolean;
}

const colorOf = ({ have, need }: Count): number => (need === 0 ? 1 : have / need);

/** The record after this game, and what it has beaten. The first finish beats nothing, it only sets. */
export function mergeRecord(old: LevelRecord | undefined, summary: LevelSummary): { record: LevelRecord; beaten: NewRecords } {
  const color = colorOf(summary.vampires);
  if (!old) return { record: { lamps: summary.lamps, goals: { ...summary.goals }, time: summary.time, color }, beaten: { lamps: false, time: false } };
  const lamps = summary.lamps > old.lamps;
  const time = summary.time < old.time;
  return {
    record: {
      lamps: lamps ? summary.lamps : old.lamps,
      goals: lamps ? { ...summary.goals } : old.goals,
      time: time ? summary.time : old.time,
      color: Math.max(old.color, color),
    },
    beaten: { lamps, time },
  };
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function parseRecord(value: unknown): LevelRecord | null {
  if (!isRecord(value) || !isRecord(value['goals'])) return null;
  const { lamps, time, color } = value;
  const { brushes, colors, flawless } = value['goals'];
  if (![brushes, colors, flawless].every((goal) => typeof goal === 'boolean')) return null;
  if (!Number.isSafeInteger(lamps) || typeof time !== 'number' || !Number.isFinite(time) || typeof color !== 'number') return null;
  return { lamps: lamps as number, goals: { brushes: brushes as boolean, colors: colors as boolean, flawless: flawless as boolean }, time, color };
}

/** Records of every level. Like the achievements they belong to the account and outlive every game. */
export class Records {
  private readonly storage: KeyValueStorage | null;
  private readonly key = 'garlic-girl:records';
  private readonly levels = new Map<string, LevelRecord>();

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
    try {
      const value: unknown = JSON.parse(storage?.getItem(this.key) ?? 'null');
      if (!isRecord(value)) return;
      for (const [id, one] of Object.entries(value)) {
        const record = parseRecord(one);
        if (record) this.levels.set(id, record);
      }
    } catch {
      // Damaged records start over.
    }
  }

  of(levelId: string): LevelRecord | undefined {
    return this.levels.get(levelId);
  }

  /** Keeps what this game has beaten. */
  add(levelId: string, summary: LevelSummary): NewRecords {
    const { record, beaten } = mergeRecord(this.levels.get(levelId), summary);
    this.levels.set(levelId, record);
    try {
      this.storage?.setItem(this.key, JSON.stringify(Object.fromEntries(this.levels)));
    } catch {
      // They still count until the page closes.
    }
    return beaten;
  }
}
