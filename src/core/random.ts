/** Returns a number from 0 (inclusive) to 1 (exclusive), like Math.random. */
export type Random = () => number;

/** In a random order; the original stays as it was. */
export function shuffled<T>(random: Random, list: readonly T[]): T[] {
  const result = [...list];
  for (let last = result.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1));
    [result[last], result[other]] = [result[other]!, result[last]!];
  }
  return result;
}

export const between = (random: Random, [min, max]: readonly [number, number]): number =>
  min + random() * (max - min);
