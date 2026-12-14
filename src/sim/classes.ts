/** Klasy of Fale (docs/Fale-multiplayer.md §17): what each changes, against the Podstawowa. Shared by the page and the servers. */
import { CLASS_STATS, HEROINE, UPGRADE_EFFECTS } from '../config/gameplay.ts';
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
}

export type ClassId = keyof typeof CLASS_STATS;
export const DEFAULT_CLASS: ClassId = 'basic';
export const CLASS_IDS = Object.keys(CLASS_STATS) as ClassId[];
export const CLASS_NAMES: Record<ClassId, string> = { basic: 'Podstawowa', medic: 'Medyk', tank: 'Tank', gambler: 'Hazardzista', garlicFan: 'Fanatyk czosnku' };

export const statsOf = (id: ClassId): ClassStats => ({ ...CLASS_STATS.basic, ...CLASS_STATS[id] });

/** How far her breath reaches, as a part of the Podstawowa's. */
export const breathReach = (id: ClassId, owned: Owned): number => 1 + statsOf(id).reach + UPGRADE_EFFECTS.far * levelOf(owned, 'far');

export const runSpeedOf = (id: ClassId, owned: Owned): number => HEROINE.runSpeed * (1 + statsOf(id).run + UPGRADE_EFFECTS.lightFeet * levelOf(owned, 'lightFeet'));

/** Speed of a jump from the ground: her Klasa changes how high it gets, Sprężyna adds a tile to that. */
export function jumpSpeedOf(id: ClassId, owned: Owned): number {
  const { jump } = statsOf(id);
  const spring = levelOf(owned, 'spring') > 0 ? UPGRADE_EFFECTS.spring : 0;
  if (jump === 0 && spring === 0) return HEROINE.jumpSpeed;
  return Math.sqrt(HEROINE.jumpSpeed ** 2 * (1 + jump) + 2 * HEROINE.gravity * spring);
}

/** The Klasa sets the cooldown and Oddech jak smok takes a part of it off; added up, the Fanatyk would breathe without a break. */
export const breathCooldownOf = (id: ClassId, owned: Owned): number => statsOf(id).cooldown * (1 - UPGRADE_EFFECTS.dragon * levelOf(owned, 'dragon'));
