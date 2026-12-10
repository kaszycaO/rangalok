import { describe, expect, it } from 'vitest';
import { SHOP } from '../src/config/gameplay';
import { createDice } from '../src/sim/random';
import { deal, emptyShop, gamble, QUALITIES_OFFERED } from '../src/sim/shop';
import { canGet, cardName, isCurse, QUALITIES, UPGRADE_IDS, UPGRADES, type Owned } from '../src/sim/upgrades';

describe('Sovereign and the Uliczny artysta (§7.2, §7.9)', () => {
  it('has something of every quality to offer', () => {
    expect(QUALITIES_OFFERED).toEqual([...QUALITIES]);
  });

  it('never offers what she cannot have: a top level, a Ząbek mod without Ząbki, Czerwień I', () => {
    const dice = createDice(3);
    const owned: Owned = { far: 3, wide: 3 };
    for (let deals = 0; deals < 300; deals++) {
      const shop = emptyShop();
      deal(dice, owned, shop, 5);
      for (const card of shop.cards) {
        expect(card).not.toBeNull();
        expect(['far', 'wide', 'series', 'ricochet', 'splash', 'mine', 'red']).not.toContain(card!.id);
        expect(canGet(owned, card!.id)).toBe(true);
      }
    }
  });

  it('draws Klątwy now and then, free, and better qualities later in the match', () => {
    const count = (wave: number): { curses: number; legendary: number } => {
      const dice = createDice(11);
      let curses = 0;
      let legendary = 0;
      for (let deals = 0; deals < 2000; deals++) {
        const shop = emptyShop();
        deal(dice, {}, shop, wave);
        for (const card of shop.cards) {
          if (isCurse(card!.id)) {
            curses++;
            expect(card!.price).toBe(0);
          } else if (UPGRADES[card!.id].quality === 'legendary') legendary++;
        }
      }
      return { curses, legendary };
    };
    const early = count(1);
    const late = count(SHOP.lateFrom);
    expect(early.curses / 6000).toBeCloseTo(SHOP.curseChance, 1);
    expect(late.legendary).toBeGreaterThan(early.legendary);
  });

  it('gives a Legendary first after Bez czosnku', () => {
    const shop = emptyShop();
    shop.legendaryNext = true;
    deal(createDice(1), {}, shop, 1);
    expect(UPGRADES[shop.cards[0]!.id].quality).toBe('legendary');
    expect(shop.legendaryNext).toBe(false);
  });

  it('draws from the canvas nothing, a joke, or an Ulepszenie, never a Klątwa', () => {
    const dice = createDice(5);
    const seen = { blank: 0, junk: 0, upgrade: 0 };
    for (let draws = 0; draws < 2000; draws++) {
      const result = gamble(dice, {}, ['Kapelusz z czosnku']);
      seen[result.kind]++;
      if (result.kind === 'upgrade') expect(isCurse(result.id)).toBe(false);
    }
    expect(seen.blank / 2000).toBeCloseTo(SHOP.gambleOdds.blank / 100, 1);
    expect(seen.junk / 2000).toBeCloseTo(SHOP.gambleOdds.junk / 100, 1);
  });

  it('names cards by their level', () => {
    expect(cardName('red', 2)).toBe('Czerwień II');
    expect(cardName('mask', 1)).toBe('Przez maskę');
    expect(UPGRADE_IDS.every((id) => UPGRADES[id].levels.length > 0)).toBe(true);
  });
});
