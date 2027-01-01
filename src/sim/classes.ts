/** Klasy of Fale (docs/Fale-multiplayer.md §17): what each changes, against the Podstawowa. Shared by the page and the servers. */
import { CLASS_STATS, CLASS_UNLOCKS, HEROINE, UPGRADE_EFFECTS } from '../config/gameplay.ts';
import { mealPart, type Meals } from './meals.ts';
import { levelOf, type Owned } from './upgrades.ts';

export interface ClassStats {
  /** Parts added to the Podstawowa's, together with those of the Ulepszenia (§17.2): 0.25 is +25%. */
  run: number;
  /** Of the height of a jump, not of its speed. */
  jump: number;
  reach: number;
  reviveRate: number;
  /** ms between breaths, before Oddech jak smok takes its part off. */
  cooldown: number;
  /** At the start and at most. */
  hearts: number;
  /** The most she carries; everyone starts with WAVES.garlic. */
  garlic: number;
  /** Parts added to the price of a Hazard draw, and of Sovereign's cards. */
  drawPrice: number;
  cardPrice: number;
  /** Posiłki she may draw in one Przerwa (§19). */
  meals: number;
  /** Whether Hulia sells to her at all. */
  hulia: boolean;
}

export type ClassId = keyof typeof CLASS_STATS;
export const DEFAULT_CLASS = 'basic' satisfies ClassId;
export const CLASS_IDS = Object.keys(CLASS_STATS) as ClassId[];
export const CLASS_NAMES: Record<ClassId, string> = { basic: 'Podstawowa', medic: 'Medyk', tank: 'Tank', gambler: 'Hazardzista', garlicFan: 'Fanatyk czosnku', foodie: 'Łasuch', fencer: 'Szermierz' };

/** Klasy that make no sense in a Wyprawa: there she plays the Podstawowa instead (§19.3). */
export const FALE_ONLY: readonly ClassId[] = ['foodie'];
/** And the other way round: its Miecz is a Broń of the Wyprawa. */
export const EXPEDITION_ONLY: readonly ClassId[] = ['fencer'];
export const classIn = (id: ClassId, expedition: boolean): ClassId => ((expedition ? FALE_ONLY : EXPEDITION_ONLY).includes(id) ? DEFAULT_CLASS : id);

/** The sheet of her Akcesorium, on the frames of the Manekin (§17.6); the Podstawowa has none. */
export const accessoryOf = (id: ClassId): string | null => (id === DEFAULT_CLASS ? null : `accessory-${id}`);

export const isClassId = (id: unknown): id is ClassId => typeof id === 'string' && Object.hasOwn(CLASS_STATS, id);

/** Klasy to be earned: everyone has the Podstawowa. */
export type EarnedClass = keyof typeof CLASS_UNLOCKS;
export const EARNED_CLASSES = Object.keys(CLASS_UNLOCKS) as EarnedClass[];
/** What gives each for good, in one Mecz (§17.4) or one Wyprawa. */
export const UNLOCK_HINTS: Record<EarnedClass, string> = {
  medic: `Wskrześ innych graczy ${CLASS_UNLOCKS.medic} razy w jednym Meczu.`,
  tank: `Przyjmij ${CLASS_UNLOCKS.tank} trafień w jednym Meczu. Te w Czosnek też się liczą.`,
  gambler: `Wylosuj ${CLASS_UNLOCKS.gambler} razy w jednym Meczu puste płótno albo coś bezużytecznego.`,
  garlicFan: `Kup u Dadi ${CLASS_UNLOCKS.garlicFan} Czosnków w jednym Meczu.`,
  foodie: `Kup u Pana Stanisława ${CLASS_UNLOCKS.foodie} Posiłki w jednym Meczu.`,
  fencer: `Pokonaj Kołkami ${CLASS_UNLOCKS.fencer} wampirów w jednej Wyprawie.`,
};
const isEarnedClass = (id: unknown): id is EarnedClass => typeof id === 'string' && Object.hasOwn(CLASS_UNLOCKS, id);

/** Klasy an account has earned, as the database keeps them; what is not one is left out. */
export function parseEarned(text: string): EarnedClass[] {
  const value = JSON.parse(text) as unknown;
  return Array.isArray(value) ? value.filter(isEarnedClass) : [];
}

export const statsOf = (id: ClassId): ClassStats => ({ ...CLASS_STATS.basic, ...CLASS_STATS[id] });

/** How far her breath reaches, as a part of the Podstawowa's. */
export const breathReach = (id: ClassId, owned: Owned, meals: Meals = {}): number => 1 + statsOf(id).reach + UPGRADE_EFFECTS.far * levelOf(owned, 'far') + mealPart(meals, 'goulash');

export const runSpeedOf = (id: ClassId, owned: Owned, meals: Meals = {}): number =>
  HEROINE.runSpeed * (1 + statsOf(id).run + UPGRADE_EFFECTS.lightFeet * levelOf(owned, 'lightFeet') + mealPart(meals, 'broth'));

/** Speed of a jump from the ground: her Klasa and Kurczak change how high it gets, Sprężyna adds a tile to that. */
export function jumpSpeedOf(id: ClassId, owned: Owned, meals: Meals = {}): number {
  const jump = statsOf(id).jump + mealPart(meals, 'chicken');
  const spring = levelOf(owned, 'spring') > 0 ? UPGRADE_EFFECTS.spring : 0;
  if (jump === 0 && spring === 0) return HEROINE.jumpSpeed;
  return Math.sqrt(HEROINE.jumpSpeed ** 2 * (1 + jump) + 2 * HEROINE.gravity * spring);
}

/** The Klasa sets the cooldown and Oddech jak smok takes a part of it off; added up, the Fanatyk would breathe without a break. */
export const breathCooldownOf = (id: ClassId, owned: Owned): number => statsOf(id).cooldown * (1 - UPGRADE_EFFECTS.dragon * levelOf(owned, 'dragon'));
