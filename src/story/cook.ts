import type { SaveData } from '../core/save.ts';
import { isServed, serve, unserve } from '../core/vendors.ts';
import type { Random } from '../core/random.ts';
import { recipesOf } from './recipes.ts';
import { RECIPE_ITEMS, type Story } from './types.ts';

export const COOK_NAME = 'Hulia';
/** Her character id in the story, for conversations. */
export const COOK_ID = 'hulia';
/** Recipes for one onion. */
export const RECIPES_PER_ONION = 2;
/** She takes a life with the onion, and leaves at least one. */
export const LIVES_TO_TRADE = 2;

/** What she says depends on it: the lines are `story.talk.hulia[mood]`. */
export type CookMood = 'ready' | 'noOnion' | 'weak' | 'learned' | 'served';

/** Onions collected in this game and not given to her yet, as `level/item`. */
export function onionsToGive({ collected, traded }: Pick<SaveData, 'collected' | 'traded'>): string[] {
  return Object.entries(collected).flatMap(([levelId, items]) =>
    Object.entries(items).flatMap(([id, type]) => (type === 'onion' && !traded.includes(`${levelId}/${id}`) ? [`${levelId}/${id}`] : [])),
  );
}

/** One recipe of each kind; when one kind has nothing left, both of the other. */
export function pickRecipes(story: Pick<Story, 'recipes'>, known: (id: string) => boolean, random: Random): string[] {
  const left = RECIPE_ITEMS.map((item) => recipesOf(story, item).map(([id]) => id).filter((id) => !known(id)));
  const picked: string[] = [];
  for (let turn = 0; picked.length < RECIPES_PER_ONION && left.some((ids) => ids.length > 0); turn++) {
    const ids = left[turn % left.length]!;
    if (ids.length === 0) continue;
    picked.push(ids.splice(Math.floor(random() * ids.length), 1)[0]!);
  }
  return picked;
}

export function moodOf(save: SaveData, story: Pick<Story, 'recipes'>, known: (id: string) => boolean): CookMood {
  if (pickRecipes(story, known, () => 0).length === 0) return 'learned';
  if (isServed(save, 'cook')) return 'served';
  if (onionsToGive(save).length === 0) return 'noOnion';
  // In Real mode onions give no lives, so she takes only the onion.
  if (save.mode !== 'real' && save.lives < LIVES_TO_TRADE) return 'weak';
  return 'ready';
}

/** What one onion costs her: in Real mode the onion alone. */
export const livesPerTrade = (save: Pick<SaveData, 'mode'>): number => (save.mode === 'real' ? 0 : 1);

/** Gives her an onion and a life, once a level; returns the recipes. The caller saves at once. */
export function trade(save: SaveData, story: Pick<Story, 'recipes'>, known: (id: string) => boolean, random: Random): string[] {
  if (moodOf(save, story, known) !== 'ready') return [];
  save.traded.push(onionsToGive(save)[0]!);
  save.lives -= livesPerTrade(save);
  serve(save, 'cook');
  return pickRecipes(story, known, random);
}

/** Takes back what `trade` did, when it could not be saved. */
export function undoTrade(save: SaveData): void {
  save.traded.pop();
  save.lives += livesPerTrade(save);
  unserve(save, 'cook');
}
