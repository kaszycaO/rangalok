import type { SaveData } from './save';

/** The street artist and Hulia: in each level they sell or give once a game. */
export type VendorType = 'artist' | 'cook';

const keyOf = (levelId: string, type: VendorType): string => `${levelId}/${type}`;

export const isServed = ({ served, levelId }: Pick<SaveData, 'served' | 'levelId'>, type: VendorType): boolean => served.includes(keyOf(levelId, type));

/** The caller saves at once, or takes it back with `unserve`. */
export function serve(save: Pick<SaveData, 'served' | 'levelId'>, type: VendorType): void {
  if (!isServed(save, type)) save.served.push(keyOf(save.levelId, type));
}

export function unserve(save: Pick<SaveData, 'served' | 'levelId'>, type: VendorType): void {
  save.served = save.served.filter((key) => key !== keyOf(save.levelId, type));
}

export const pickLine = (lines: readonly string[], random: () => number = Math.random): string => lines[Math.floor(random() * lines.length)]!;
