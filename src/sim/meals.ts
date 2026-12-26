/** Posiłki of Pan Stanisław (docs/Fale-multiplayer.md §19): an effect for some Fale, drawn like a Los z płótna but never empty. */
import { MEALS } from '../config/gameplay.ts';
import { roll, rollWeighted, type Dice } from './random.ts';
import type { Quality } from './upgrades.ts';

export type MealId = keyof typeof MEALS.effects;
export const MEAL_IDS = Object.keys(MEALS.effects) as MealId[];

/** The Fale each Posiłek she has eaten still works for. */
export type Meals = Partial<Record<MealId, number>>;

const percent = (part: number): string => `${Math.round(part * 100)}%`;
const { effects } = MEALS;
export const MEAL_TEXTS: Record<MealId, { name: string; text: string }> = {
  broth: { name: 'Rosół', text: `Bieg +${percent(effects.broth)}.` },
  fishBalls: { name: 'Kulki ziemniaczane z rybą', text: `${percent(effects.fishBalls)} szans na uniknięcie trafienia.` },
  cutlet: { name: 'Kotlet schabowy', text: '+1 serce.' },
  dumplings: { name: 'Pierogi ruskie', text: `Wskrzeszasz szybciej: +${percent(effects.dumplings)} tempa.` },
  goulash: { name: 'Gulasz', text: `Zasięg oddechu +${percent(effects.goulash)}.` },
  chicken: { name: 'Kurczak', text: `Skok wyższy o ${percent(effects.chicken)}.` },
};

export const hasMeal = (meals: Meals, id: MealId): boolean => (meals[id] ?? 0) > 0;
/** What it adds now: nothing once it is digested. */
export const mealPart = (meals: Meals, id: MealId): number => (hasMeal(meals, id) ? effects[id] : 0);

/** "1 Falę", "3 Fale", "5 Fal". */
export function falePhrase(count: number): string {
  if (count === 1) return '1 Falę';
  const [ones, tens] = [count % 10, count % 100];
  return `${count} ${ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? 'Fale' : 'Fal'}`;
}

/** The quality by the odds, then any of the six; alone there is nobody to revive, so no Pierogi. */
export function drawMeal(dice: Dice, alone: boolean): { id: MealId; quality: Quality; waves: number } {
  const quality: Quality = rollWeighted(dice, MEALS.odds) ?? 'common';
  const ids = MEAL_IDS.filter((id) => !(alone && id === 'dumplings'));
  return { id: ids[Math.floor(roll(dice) * ids.length)]!, quality, waves: MEALS.waves[quality] };
}

/** A Fala is over: every Posiłek has one less, and those with none left are gone. */
export const digest = (meals: Meals): Meals =>
  Object.fromEntries(Object.entries(meals).flatMap(([id, waves]) => (waves > 1 ? [[id, waves - 1]] : []))) as Meals;
