import { EQUIPMENT, levelId, type Effect } from '../room/catalog';

/** What Equipment standing in the room changes in a game of Real mode. */
export interface Perks {
  /** She has garlic at the start of every level. */
  startGarlic: boolean;
  /** Lost garlic comes back after this long; null: it does not. */
  garlicRegrow: number | null;
  /** Chance that a brush counts twice. */
  extraBrush: number;
  /** Chance that a hit misses her. */
  dodge: number;
  /** Added to the breath, in ms. */
  breathBonus: number;
  /** The reach of the breath is multiplied by it. */
  reachFactor: number;
  /** The haunted urn: one more life… */
  spareLife: boolean;
  /** …and vampires and bosses this many times faster. */
  enemyPace: number;
  /** The haunted poster: each brush counts as many… */
  brushValue: number;
  /** …and she runs on the ground this many times as fast. */
  runFactor: number;
}

export const NO_PERKS: Perks = {
  startGarlic: false,
  garlicRegrow: null,
  extraBrush: 0,
  dodge: 0,
  breathBonus: 0,
  reachFactor: 1,
  spareLife: false,
  enemyPace: 1,
  brushValue: 1,
  runFactor: 1,
};

const HAUNTED_FACTOR = 1.5;
const REGROW = [null, null, 30_000, 15_000] as const;

/** Owned levels of a piece of Equipment: 0 when it is not owned. */
export function levelOf(id: string, owns: (id: string) => boolean): number {
  const item = EQUIPMENT.find((one) => one.id === id);
  if (!item || !owns(id)) return 0;
  let level = 1;
  while (level < item.levels.length && owns(levelId(id, level + 1))) level++;
  return level;
}

/** Only Equipment standing in the room works, so a haunted thing is put away to stop it. */
export function perksOf(placed: readonly string[], owns: (id: string) => boolean): Perks {
  const level = (effect: Effect): number => {
    const item = EQUIPMENT.find((one) => one.effect === effect);
    return item && placed.includes(item.id) ? levelOf(item.id, owns) : 0;
  };
  const urn = level('urn') > 0;
  const poster = level('poster') > 0;
  const garlic = level('garlic');
  return {
    startGarlic: garlic > 0,
    garlicRegrow: REGROW[garlic] ?? null,
    extraBrush: level('brush') * 0.1,
    dodge: level('dodge') * 0.05,
    breathBonus: level('breathTime') * 250,
    reachFactor: 1 + level('breathReach') * 0.05,
    spareLife: urn,
    enemyPace: urn ? HAUNTED_FACTOR : 1,
    brushValue: poster ? 2 : 1,
    runFactor: poster ? 1 / HAUNTED_FACTOR : 1,
  };
}
