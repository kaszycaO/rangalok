import type { Recipe, RecipeItem, Story } from './types.ts';

/** How often an item hides a recipe. */
export const RECIPE_CHANCE = 0.4;

export const isRecipeItem = (type: string): type is RecipeItem => type === 'garlic' || type === 'onion';

export const recipesOf = ({ recipes = {} }: Pick<Story, 'recipes'>, item: RecipeItem): [string, Recipe][] =>
  Object.entries(recipes).filter(([, recipe]) => recipe.item === item);

/** The id of a recipe found in an item, only among those not found before; usually null. */
export function rollRecipe(story: Pick<Story, 'recipes'>, item: RecipeItem, found: (id: string) => boolean, random: () => number): string | null {
  if (random() >= RECIPE_CHANCE) return null;
  const left = recipesOf(story, item).map(([id]) => id).filter((id) => !found(id));
  return left[Math.floor(random() * left.length)] ?? null;
}
