import { SHOP } from '../config/gameplay.ts';
import { DEFAULT_CLASS, statsOf, type ClassId } from './classes.ts';
import { roll, rollWeighted, type Dice } from './random.ts';
import { canGet, isCurse, levelOf, QUALITIES, UPGRADE_IDS, UPGRADES, type Owned, type Quality, type UpgradeId } from './upgrades.ts';

/** A card of Sovereign's three: the level she gets and its price. */
export interface Card {
  id: UpgradeId;
  level: number;
  price: number;
}

/** A player's own shop of a Przerwa (§7.2). */
export interface PlayerShop {
  /** Null where she has bought it. */
  cards: (Card | null)[];
  /** Przelosowania in this Przerwa. */
  rerolls: number;
  /** Bez czosnku: the next three has a Legendary. */
  legendaryNext: boolean;
}

export const emptyShop = (): PlayerShop => ({ cards: [], rerolls: 0, legendaryNext: false });

/** What she pays Sovereign; Pośpiech takes 30% off, the Hazardzista pays 25% more (§17.3), Klątwy are free. */
export function priceOf(owned: Owned, id: UpgradeId, classId: ClassId = DEFAULT_CLASS): number {
  if (isCurse(id)) return 0;
  const part = (levelOf(owned, 'hurry') > 0 ? SHOP.hurryDiscount : 1) + statsOf(classId).cardPrice;
  return Math.round(SHOP.prices[UPGRADES[id].quality] * part);
}

export const redPrice = (owned: Owned): number => (levelOf(owned, 'hurry') > 0 ? Math.round(SHOP.red * SHOP.hurryDiscount) : SHOP.red);
export const rerollPrice = (shop: PlayerShop): number => SHOP.reroll * (shop.rerolls + 1);
export const gamblePrice = (gambles: number, classId: ClassId = DEFAULT_CLASS): number => Math.round((SHOP.gamble + SHOP.gambleStep * gambles) * (1 + statsOf(classId).drawPrice));

/** Czerwień I stays out of the three: it is always offered by itself (§4.3). */
const offerable = (owned: Owned, id: UpgradeId): boolean => canGet(owned, id) && !(id === 'red' && levelOf(owned, 'red') === 0);

/** An Ulepszenie of this quality she may get, not one of `taken`; of another quality when there is none. */
function drawUpgrade(dice: Dice, owned: Owned, quality: Quality, taken: ReadonlySet<UpgradeId>): UpgradeId | null {
  const free = UPGRADE_IDS.filter((id) => !isCurse(id) && !taken.has(id) && offerable(owned, id));
  const fitting = free.filter((id) => UPGRADES[id].quality === quality);
  const from = fitting.length > 0 ? fitting : free;
  return from[Math.floor(roll(dice) * from.length)] ?? null;
}

function rollQuality(dice: Dice, wave: number): Quality {
  return rollWeighted(dice, wave >= SHOP.lateFrom ? SHOP.lateOdds : SHOP.odds) ?? 'common';
}

/** A new three for her: each card a Klątwa now and then, else an Ulepszenie of a quality drawn by the odds. */
export function deal(dice: Dice, owned: Owned, shop: PlayerShop, wave: number, classId: ClassId = DEFAULT_CLASS): void {
  const taken = new Set<UpgradeId>();
  const cards: Card[] = [];
  for (let index = 0; index < 3; index++) {
    let id: UpgradeId | null = null;
    if (index === 0 && shop.legendaryNext) {
      id = drawUpgrade(dice, owned, 'legendary', taken);
    } else if (roll(dice) < SHOP.curseChance) {
      const curses = UPGRADE_IDS.filter((one) => isCurse(one) && !taken.has(one) && canGet(owned, one));
      id = curses[Math.floor(roll(dice) * curses.length)] ?? null;
    }
    id ??= drawUpgrade(dice, owned, rollQuality(dice, wave), taken);
    if (!id) continue;
    taken.add(id);
    cards.push({ id, level: levelOf(owned, id) + 1, price: priceOf(owned, id, classId) });
  }
  shop.cards = cards;
  shop.legendaryNext = false;
}

export type GambleResult = { kind: 'blank' } | { kind: 'junk'; name: string } | { kind: 'upgrade'; id: UpgradeId };

/** Los z płótna (§7.9): nothing, a joke, or an Ulepszenie; never a Klątwa. */
export function gamble(dice: Dice, owned: Owned, junk: readonly string[]): GambleResult {
  const outcome = rollWeighted(dice, SHOP.gambleOdds) ?? 'blank';
  if (outcome === 'blank') return { kind: 'blank' };
  if (outcome === 'junk') return junk.length > 0 ? { kind: 'junk', name: junk[Math.floor(roll(dice) * junk.length)]! } : { kind: 'blank' };
  const quality: Quality = outcome === 'plain' ? (roll(dice) < 0.6 ? 'common' : 'rare') : outcome;
  const id = drawUpgrade(dice, owned, quality, new Set());
  return id ? { kind: 'upgrade', id } : { kind: 'blank' };
}

/** For the tests and the docs: every quality has something to offer. */
export const QUALITIES_OFFERED = QUALITIES.filter((quality) => UPGRADE_IDS.some((id) => !isCurse(id) && UPGRADES[id].quality === quality));
