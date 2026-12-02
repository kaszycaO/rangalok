/** Returns a number from 0 (inclusive) to 1 (exclusive), like Math.random. */
export type Random = () => number;

export const between = (random: Random, [min, max]: readonly [number, number]): number =>
  min + random() * (max - min);
