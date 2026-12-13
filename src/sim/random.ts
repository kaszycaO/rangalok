/** Randomness of a Mecz: all of it comes from the seed, so a match plays the same again from its inputs. */
export interface Dice {
  /** Plain number, so a copy of the match copies it too. */
  state: number;
}

export const createDice = (seed: number): Dice => ({ state: seed >>> 0 });

/** From 0 (inclusive) to 1 (exclusive): mulberry32. */
export function roll(dice: Dice): number {
  dice.state = (dice.state + 0x6d2b79f5) >>> 0;
  let value = dice.state;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

export const rollBetween = (dice: Dice, [min, max]: readonly [number, number]): number => min + roll(dice) * (max - min);

export function rollItem<T>(dice: Dice, list: readonly T[]): T | undefined {
  return list[Math.floor(roll(dice) * list.length)];
}

/** One key, as likely as its weight. */
export function rollWeighted<K extends string>(dice: Dice, weights: Partial<Record<K, number>>): K | undefined {
  const entries = Object.entries(weights) as [K, number][];
  const total = entries.reduce((sum, [, weight]) => sum + Math.max(0, weight), 0);
  let left = roll(dice) * total;
  for (const [key, weight] of entries) {
    left -= Math.max(0, weight);
    if (left < 0) return key;
  }
  return undefined;
}

export function shuffle<T>(dice: Dice, list: T[]): T[] {
  for (let last = list.length - 1; last > 0; last--) {
    const other = Math.floor(roll(dice) * (last + 1));
    [list[last], list[other]] = [list[other]!, list[last]!];
  }
  return list;
}
