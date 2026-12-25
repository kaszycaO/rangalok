/** Znaleziska, Bronie as finds, and Klątwy of a Wyprawa: what they are called and how each is drawn. */
import { CHESTS, FIND_EFFECTS } from '../../config/expedition.ts';
import type { WeaponId } from '../player.ts';
import { roll, rollItem, rollWeighted, type Dice } from '../random.ts';
import { QUALITIES, type Quality } from '../upgrades.ts';

export interface FindDefinition {
  name: string;
  quality: Quality;
  text: string;
  /** No more than this many copies; without it there is no limit. */
  most?: number;
}

export const FINDS = {
  sharp: { name: 'Ostry czosnek', quality: 'common', text: '+12% obrażeń każdej Broni.' },
  far: { name: 'Dalej', quality: 'common', text: 'Bronie sięgają dalej.' },
  lungs: { name: 'Szybkie płuca', quality: 'common', text: 'Bronie szybciej się odnawiają.' },
  feet: { name: 'Lekkie stopy', quality: 'common', text: 'Bieg +8%.' },
  soles: { name: 'Grube podeszwy', quality: 'common', text: 'Kołki +60% obrażeń.' },
  socks: { name: 'Ciepłe skarpety', quality: 'common', text: 'Serca wracają szybciej.' },
  huntress: { name: 'Łowczyni', quality: 'common', text: '+15% Pędzli za wampiry.' },
  chili: { name: 'Szczypta chili', quality: 'common', text: 'Szansa na podwójne obrażenia.' },
  reek: { name: 'Zaczadzenie', quality: 'rare', text: 'Bronie czosnkowe trują wampiry przez 3 s.' },
  leap: { name: 'Podskok radości', quality: 'rare', text: 'Skok w powietrzu.', most: 2 },
  spring: { name: 'Sprężyna', quality: 'rare', text: 'Skok wyżej o kafel.', most: 1 },
  heart: { name: 'Mocne serce', quality: 'rare', text: '+1 serce.' },
  thermos: { name: 'Termofor', quality: 'rare', text: 'Serce co ileś pokonanych wampirów.' },
  push: { name: 'Odrzut', quality: 'rare', text: 'Bronie odpychają wampiry.' },
  hands: { name: 'Szybkie ręce', quality: 'rare', text: 'Szybciej wskrzeszasz.' },
  slayer: { name: 'Pogromca', quality: 'rare', text: '+25% obrażeń Elitarnym i Strażnikom Krain.' },
  onion: { name: 'Cebula', quality: 'rare', text: 'Po Powaleniu wstajesz bez pomocy. Najwyżej jedna naraz.' },
  vanish: { name: 'Zniknięcie', quality: 'epic', text: '2 s niewidzialności. Kolejne: krótsze odnowienie.' },
  shield: { name: 'Osłona z wianka', quality: 'epic', text: 'Zatrzymuje jedno trafienie i się odnawia.' },
  series: { name: 'Seria', quality: 'epic', text: 'Dodatkowy pocisk, a oddech i dym trwają dłużej.' },
  garland: { name: 'Łańcuszek lampek', quality: 'epic', text: 'Trafienie może przeskoczyć na kolejne wampiry.' },
  mask: { name: 'Przez maskę', quality: 'legendary', text: 'Bronie czosnkowe działają na Służby specjalne.', most: 1 },
  tooth: { name: 'Złoty ząbek', quality: 'legendary', text: 'Co piąty atak zadaje potrójne obrażenia.', most: FIND_EFFECTS.tooth.every - FIND_EFFECTS.tooth.fewest + 1 },
  ghost: { name: 'Duch Dadi', quality: 'legendary', text: 'Towarzyszy ci i sama rzuca czosnkiem.' },
} as const satisfies Record<string, FindDefinition>;
export type FindId = keyof typeof FINDS;
export const FIND_IDS = Object.keys(FINDS) as FindId[];

export const WEAPON_FINDS = {
  breath: { name: 'Czosnkowy oddech', quality: 'common', garlic: true, text: 'Rani wszystko przed tobą.' },
  cloves: { name: 'Ząbki czosnku', quality: 'rare', garlic: true, text: 'Szybki rzut po łuku.' },
  knife: { name: 'Nóż do czosnku', quality: 'rare', garlic: false, text: 'Szybki rzut na wprost. Nakłada Krwawienie.' },
  paste: { name: 'Pasta czosnkowa', quality: 'rare', garlic: true, text: 'Plama na ziemi, która rani wchodzących.' },
  stake: { name: 'Kołek osikowy', quality: 'epic', garlic: false, text: 'Mocny rzut, przebija do 3 wampirów.' },
  bomb: { name: 'Cebulowa bomba', quality: 'epic', garlic: false, text: 'Wybucha po chwili i zostawia chmurę, która spowalnia.' },
  boomerang: { name: 'Wianek-bumerang', quality: 'epic', garlic: true, text: 'Leci i wraca, trafia w obie strony.' },
  censer: { name: 'Kadzidło', quality: 'epic', garlic: false, text: 'Dym wokół ciebie rani przez 5 s, także gdy zmienisz Broń.' },
} as const satisfies Record<WeaponId, FindDefinition & { garlic: boolean }>;
export const WEAPON_IDS = Object.keys(WEAPON_FINDS) as WeaponId[];

/** What lies on the ground or comes out of a Skrzynka. */
export type LootId = FindId | WeaponId;
export const isWeapon = (id: LootId): id is WeaponId => Object.hasOwn(WEAPON_FINDS, id);
export const lootOf = (id: LootId): FindDefinition => (isWeapon(id) ? WEAPON_FINDS[id] : FINDS[id]);

export const CURSES = {
  fragile: { name: 'Krucha', text: '−1 serce, nigdy poniżej jednego.' },
  magnet: { name: 'Wampirzy magnes', text: 'Wampiry wolą gonić ciebie.' },
  gasp: { name: 'Zadyszka', text: 'Bronie odnawiają się o 25% dłużej.' },
  cold: { name: 'Zimne stopy', text: 'Serca wracają dwa razy wolniej.' },
  dear: { name: 'Drożyzna', text: 'Skrzynki kosztują cię o 40% więcej.' },
  debt: { name: 'Dług u Rani', text: 'Gdy otwierasz Skrzynkę, obok wychodzi wampir.' },
} as const;
export type CurseId = keyof typeof CURSES;
export const CURSE_IDS = Object.keys(CURSES) as CurseId[];

export type Finds = Partial<Record<FindId, number>>;
export type Curses = Partial<Record<CurseId, number>>;

/** Grows with every copy, ever slower: half of `most` at `half` copies. */
export const fading = (count: number, { most, half }: { most: number; half: number }): number => (most * count) / (count + half);

/** What the one who opens a Skrzynka may still use: not at her limit, no Broń she holds. */
export interface Taste {
  finds: Finds;
  weapons: readonly (WeaponId | null)[];
  onions: number;
  /** Her speed is at the limit. */
  fastest: boolean;
}

export function wants(taste: Taste, id: LootId): boolean {
  if (isWeapon(id)) return id !== 'breath' && !taste.weapons.includes(id);
  if (id === 'onion') return taste.onions === 0;
  if (id === 'feet') return !taste.fastest;
  const { most }: FindDefinition = FINDS[id];
  return most === undefined || (taste.finds[id] ?? 0) < most;
}

export function drawLoot(dice: Dice, quality: Quality, taste: Taste): LootId {
  const finds = FIND_IDS.filter((id) => FINDS[id].quality === quality && wants(taste, id));
  const weapons = WEAPON_IDS.filter((id) => WEAPON_FINDS[id].quality === quality && wants(taste, id));
  const total = finds.length + weapons.length * CHESTS.weapons;
  const pool: readonly LootId[] = roll(dice) * total < finds.length ? finds : weapons;
  // Something of every quality has no limit.
  return rollItem(dice, pool) ?? 'sharp';
}

/** Those with a Znalezisko inside. */
export type LootChestKind = keyof typeof CHESTS.odds;
export type ChestKind = LootChestKind | 'deposit';

/** The quality of a Skrzynka; `luck` of the Hazardzista lifts it by one now and then. */
export function drawQuality(dice: Dice, kind: LootChestKind, luck = 0): Quality {
  const quality = rollWeighted<Quality>(dice, CHESTS.odds[kind]) ?? 'rare';
  if (roll(dice) >= luck) return quality;
  return QUALITIES[Math.min(QUALITIES.length - 1, QUALITIES.indexOf(quality) + 1)]!;
}
