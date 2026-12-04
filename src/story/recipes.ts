import type { Recipe, RecipeItem, Story } from './types.ts';

export const recipesOf = ({ recipes = {} }: Pick<Story, 'recipes'>, item: RecipeItem): [string, Recipe][] =>
  Object.entries(recipes).filter(([, recipe]) => recipe.item === item);
