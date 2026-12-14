import type { Level, LevelObject } from '../level/types';
import type { SaveData } from './save';

/** Vampires placed by the designer; those born of a mother or a boss are not counted. */
const HUNTED: readonly LevelObject['type'][] = ['vampire', 'vampling', 'vampireMother', 'waterVampire', 'lightVampire', 'hedgeVampire', 'clerkVampire', 'batling', 'guardVampire', 'specialVampire'];

export const vampiresOf = ({ main, hiddenRooms }: Pick<Level, 'main' | 'hiddenRooms'>): string[] =>
  [main, ...hiddenRooms].flatMap(({ objects }) => objects.filter(({ type }) => HUNTED.includes(type)).map(({ id }) => id));

/** Vampires of these levels defeated in this game: the colours they took are back. */
export function colorsRestored({ defeated }: Pick<SaveData, 'defeated'>, levels: readonly Level[]): { have: number; need: number } {
  let have = 0;
  let need = 0;
  for (const level of levels) {
    const ids = vampiresOf(level);
    const done = new Set(defeated[level.id] ?? []);
    need += ids.length;
    have += ids.filter((id) => done.has(id)).length;
  }
  return { have, need };
}
