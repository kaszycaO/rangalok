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

/** She calls out when Lomdi is near. Up to 100 characters each. */
export const COOK_CALLS: readonly string[] = [
  'Mysza! Ej, Mysza! Chodź no tu do mnie!',
  'Mysza, a co ty taka chuda? Jadłaś coś dzisiaj?',
  'Mysza! Masz Cebulę? Ja mam przepisy! Wymiana!',
  'Hej, Mysza, nie przemykaj mi tu bokiem!',
  'Mysza! Kto nie je czosnku, ten nie zna życia!',
  'Mysza, chodź, opowiem ci, jak gotowała moja babka!',
];

export type CookMood = 'ready' | 'noOnion' | 'weak' | 'learned' | 'served';

/** What she says, by what Lomdi can give; one of them at random, so coming back is not the same. */
export const COOK_LINES: Record<CookMood, readonly string[]> = {
  ready: [
    'Mysza! Dawaj tę Cebulę, a ja ci dam dwa przepisy, palce lizać! Tylko zjeść jej już nie zjesz, hehe!',
    'Czuję Cebulę na kilometr, Mysza! Oddawaj, a dostaniesz przepisy, jakich świat nie widział!',
    'O, Mysza z Cebulą! Siadaj, słuchaj i zapisuj, bo tego w żadnej książce nie ma!',
  ],
  noOnion: [
    'Mysza, bez Cebuli ani rusz! Znajdź jakąś, to pogadamy. Ja tu poczekam, ja zawsze czekam!',
    'Pustymi rękami do kuchmistrzyni? Mysza, Mysza… Przynieś Cebulę, wtedy pogadamy!',
    'Przepis za Cebulę, taka jest umowa! Nie ma Cebuli, nie ma przepisu, nie ma gadania!',
  ],
  weak: [
    'Mysza, ty ledwo na nogach stoisz! Cebulę zatrzymaj sobie, przepisy nie uciekną!',
    'Blada jesteś jak ryż, Mysza! Zjedz tę Cebulę sama, przepisy poczekają!',
  ],
  learned: [
    'Mysza, ja ci już wszystko powiedziałam! No, prawie wszystko. Resztę wymyślisz sama!',
    'Cała moja kuchnia już w twojej Kronice, Mysza! Teraz to ty mnie ucz!',
  ],
  served: [
    'Mysza, raz dziennie przepisy, bo się przegrzeję! Później pogadamy!',
    'Już dostałaś swoje, Mysza! Gotuj, próbuj, a później pogadamy!',
    'Mysza, garnki mi kipią! Później, później pogadamy!',
  ],
};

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
