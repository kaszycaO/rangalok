/** Znaleziska, every Broń as a find, and Klątwy of a Wyprawa: what they are called and how each is drawn. */
import { BLEED, BURN, CAPS, CHESTS, CLOUD, CURSE_EFFECTS, EXPEDITION, FIND_EFFECTS, RUN_BREATH, STARTING_WEAPON, WEAPONS } from '../../config/expedition.ts';
import { BREATH, PLAYER_LIMITS, TILE, WAVES } from '../../config/gameplay.ts';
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

/** Numbers as the texts say them: from the config, so a text is never behind the balance. */
const number = (value: number): string => String(Math.round(value * 100) / 100).replace('.', ',');
const percent = (part: number): string => `${Math.round(part * 100)}%`;
const time = (ms: number): string => `${number(ms / 1000)} s`;
/** "w promieniu 3 pól", "2,8 pola". */
const radius = (px: number): string => {
  const count = Math.round((px / TILE) * 10) / 10;
  return `${number(count)} ${Number.isInteger(count) && count !== 1 ? 'pól' : 'pola'}`;
};
/** "1 pole", "3 pola", "0,6 pola", "5 pól". */
const tiles = (px: number): string => {
  const count = Math.round((px / TILE) * 10) / 10;
  return `${number(count)} ${count === 1 ? 'pole' : Number.isInteger(count) && count >= 5 ? 'pól' : 'pola'}`;
};

/** Grows with every copy, ever slower: half of `most` at `half` copies. */
export const fading = (count: number, { most, half }: { most: number; half: number }): number => (most * count) / (count + half);

const E = FIND_EFFECTS;
const W = WEAPONS;

export const FINDS = {
  sharp: { name: 'Ostry czosnek', quality: 'common', text: `Twoja Broń zadaje +${percent(E.sharp)} obrażeń.` },
  far: { name: 'Dalej', quality: 'common', text: `Twoja Broń sięga o ${percent(fading(1, E.far))} dalej. Kolejne dają coraz mniej, razem do +${percent(E.far.most)}.` },
  lungs: { name: 'Szybkie płuca', quality: 'common', text: `Twoja Broń odnawia się o ${percent(E.lungs)} szybciej.` },
  feet: { name: 'Lekkie stopy', quality: 'common', text: `Biegniesz o ${percent(E.feet)} szybciej, razem do +${percent(PLAYER_LIMITS.runFactor - 1)}.` },
  soles: { name: 'Grube podeszwy', quality: 'common', text: `Kołki zadają +${percent(E.soles)} obrażeń.` },
  socks: { name: 'Ciepłe skarpety', quality: 'common', text: `Serca wracają o ${percent(E.socks)} szybciej (bez skarpet: 1 na ${time(EXPEDITION.regen)} bez trafienia).` },
  huntress: { name: 'Łowczyni', quality: 'common', text: `+${percent(E.huntress)} Pędzli za wampiry.` },
  chili: { name: 'Szczypta chili', quality: 'common', text: `${percent(fading(1, E.chili))} szans na podwójne obrażenia. Kolejne dają coraz mniej.` },
  oil: { name: 'Rozgrzany olej', quality: 'common', text: `Pokonany przez ciebie wampir wybucha i podpala inne w promieniu ${radius(E.oil.reach)}: +1 Podpalenie, ${BURN.perStack} obrażenia na sekundę przez ${time(BURN.time)}. Kolejne: promień +${tiles(E.oil.more)}.` },
  plate: { name: 'Czosnkowy pancerz', quality: 'common', text: `Przyjmuje za ciebie ${E.plate} trafienie na Krainę. Odnawia się po przejściu przez Bramę.` },
  reek: { name: 'Zaczadzenie', quality: 'rare', text: `Czosnkowa Broń zostawia Zaczadzenie: ${E.reek.perSecond} obrażenia na sekundę przez ${time(E.reek.time)}.` },
  spring: { name: 'Sprężyna', quality: 'rare', text: `Skaczesz o ${tiles(TILE)} wyżej.`, most: 1 },
  heart: { name: 'Mocne serce', quality: 'rare', text: '+1 serce na stałe.' },
  thermos: { name: 'Termofor', quality: 'rare', text: `1 serce co ${E.thermos.kills} pokonanych wampirów. Z drugim co ${Math.ceil(E.thermos.kills / (1 + E.thermos.less))}.` },
  push: { name: 'Odrzut', quality: 'rare', text: `Twoja Broń odpycha wampiry o ${tiles(fading(1, E.push))}. Kolejne dają coraz mniej, razem do ${tiles(E.push.most)}.` },
  hands: { name: 'Szybkie ręce', quality: 'rare', text: `Wskrzeszasz o ${percent(E.hands)} szybciej.` },
  slayer: { name: 'Pogromca', quality: 'rare', text: `+${percent(E.slayer)} obrażeń Elitarnym i Strażnikom Krain.` },
  onion: { name: 'Cebula', quality: 'rare', text: `Po Powaleniu wstajesz bez pomocy po ${time(WAVES.onionDown)}. Najwyżej 1 naraz.` },
  leap: { name: 'Podskok radości', quality: 'epic', text: `+1 skok w powietrzu, razem do ${CAPS.airJumps}.`, most: CAPS.airJumps },
  bigfeet: { name: 'Duże stopy', quality: 'epic', text: `Stopy rosną: Kołki trafiają na ${percent(E.bigfeet)} szerszym polu.`, most: 3 },
  vanish: { name: 'Zniknięcie', quality: 'epic', text: `Na przycisk: ${time(E.vanish.time)} niewidzialności, odnowienie ${time(E.vanish.cooldown)}. Kolejne odnawiają ją o ${percent(E.vanish.less)} szybciej.` },
  shield: { name: 'Osłona z wianka', quality: 'epic', text: `Zatrzymuje 1 trafienie i wraca po ${time(E.shield.cooldown)}. Kolejne: o ${percent(E.shield.less)} szybciej.` },
  series: { name: 'Seria', quality: 'epic', text: `+1 pocisk za ${percent(E.series.extra)} obrażeń, a oddech, ogień, dym i pasta trwają o ${percent(E.series.longer)} dłużej.` },
  garland: { name: 'Łańcuszek lampek', quality: 'epic', text: `${percent(fading(1, E.garland))} szans, że cios przeskoczy na 2 kolejne wampiry za ${percent(E.garland.damage)} obrażeń. Kolejne: większa szansa i więcej wampirów.` },
  mask: { name: 'Przez maskę', quality: 'legendary', text: 'Czosnkowa Broń działa też na Służby specjalne.', most: 1 },
  tooth: { name: 'Złoty ząbek', quality: 'legendary', text: `Co ${E.tooth.every}. atak zadaje ${percent(E.tooth.times)} obrażeń. Kolejne: o 1 atak częściej, aż do co ${E.tooth.fewest}.`, most: E.tooth.every - E.tooth.fewest + 1 },
  ghost: { name: 'Duch Dadi', quality: 'legendary', text: `Towarzyszy ci i co ${time(E.ghost.every)} rzuca czosnkiem za ${E.ghost.damage} obrażeń. Z drugim co ${time(E.ghost.every / 2)}.` },
  crasher: {
    name: 'HeadCrasher™',
    quality: 'legendary',
    text: `Twoja Broń nie działa. Spadając, nie dostajesz obrażeń. Kołki ranią każdego wampira: +${percent(E.crasher.perTile)} obrażeń za każde pole spadania. Pokonany wampir odpycha inne o ${tiles(E.crasher.push)}. Kolejne: +${percent(E.crasher.perTile)} i +${tiles(E.crasher.morePush)}.`,
  },
} as const satisfies Record<string, FindDefinition>;
export type FindId = keyof typeof FINDS;
export const FIND_IDS = Object.keys(FINDS) as FindId[];

/** What takes a place for a Broń. Each text: damage of a blow, how often, and what else it does. */
export const WEAPON_FINDS = {
  breath: { name: 'Czosnkowy oddech', quality: 'common', garlic: true, text: `${W.breath.damage} obrażeń co ${time(RUN_BREATH.every)} wszystkim przed tobą, przez ${time(BREATH.duration)}. Odnowienie ${time(W.breath.cooldown)}.` },
  cloves: { name: 'Ząbki czosnku', quality: 'rare', garlic: true, text: `Rzut po łuku co ${time(W.cloves.cooldown)}: ${W.cloves.damage} obrażeń.` },
  knife: { name: 'Nóż do czosnku', quality: 'rare', garlic: false, text: `Rzut na wprost co ${time(W.knife.cooldown)}: ${W.knife.damage} obrażeń i Krwawienie, ${BLEED.perSecond} na sekundę przez ${time(BLEED.time)} (sumuje się do ${BLEED.most}).` },
  paste: { name: 'Pasta czosnkowa', quality: 'rare', garlic: true, text: `Plama na ${time(W.paste.life)}: ${W.paste.damage} obrażeń co ${time(W.paste.every)}. Odnowienie ${time(W.paste.cooldown)}.` },
  torch: { name: 'Dezodorant z zapalniczką', quality: 'rare', garlic: false, text: `Zionie ogniem przez ${time(BREATH.duration)}: ${W.torch.damage} obrażenia co ${time(RUN_BREATH.every)} i za każdym razem +1 Podpalenie (${BURN.perStack} na sekundę przez ${time(BURN.time)}, do ${BURN.most} naraz). Odnowienie ${time(W.torch.cooldown)}.` },
  spikes: { name: 'Ruchome kołki', quality: 'rare', garlic: false, text: `Atak w powietrzu wystrzeliwuje Kołki w dół: ${W.spikes.damage} obrażeń. Wracają po ${time(W.spikes.cooldown)}, do tego czasu skok na wampira nie działa. Na stałe zajmują miejsce na Broń.` },
  stake: { name: 'Kołek osikowy', quality: 'epic', garlic: false, text: `Rzut na wprost co ${time(W.stake.cooldown)}: ${W.stake.damage} obrażenia, przebija do ${W.stake.pierce} wampirów.` },
  bomb: { name: 'Cebulowa bomba', quality: 'epic', garlic: false, text: `Po ${time(W.bomb.life)} wybucha za ${W.bomb.damage} obrażenia i na ${time(W.bomb.cloud)} zostawia chmurę: wampiry w niej są o ${percent(1 - CLOUD.slow)} wolniejsze. Odnowienie ${time(W.bomb.cooldown)}.` },
  boomerang: { name: 'Wianek-bumerang', quality: 'epic', garlic: true, text: `Leci i wraca, ${W.boomerang.damage} obrażeń w każdą stronę. Odnowienie ${time(W.boomerang.cooldown)}.` },
  censer: { name: 'Kadzidło', quality: 'epic', garlic: false, text: `Dym w promieniu ${radius(W.censer.radius)}: ${W.censer.damage} obrażeń co ${time(W.censer.every)} przez ${time(W.censer.life)}, także gdy zmienisz Broń. Odnowienie ${time(W.censer.cooldown)}.` },
} as const satisfies Record<WeaponId, FindDefinition & { garlic: boolean }>;
/** Every Broń; the Ruchome kołki only take its place. */
export type Weapon = Exclude<WeaponId, 'spikes'>;
export const WEAPON_IDS = (Object.keys(WEAPON_FINDS) as WeaponId[]).filter((id): id is Weapon => id !== 'spikes');

/** What lies on the ground or comes out of a Skrzynka. */
export type LootId = FindId | WeaponId;
/** All of it, in an order the page and the server share. */
export const LOOT_IDS: readonly LootId[] = [...FIND_IDS, ...(Object.keys(WEAPON_FINDS) as WeaponId[])];
/** Takes one of the two places for a Broń. */
export const isHeld = (id: LootId): id is WeaponId => Object.hasOwn(WEAPON_FINDS, id);
export const isWeapon = (id: LootId): id is Weapon => isHeld(id) && id !== 'spikes';
export const lootOf = (id: LootId): FindDefinition => (isHeld(id) ? WEAPON_FINDS[id] : FINDS[id]);

export const CURSES = {
  fragile: { name: 'Krucha', text: '−1 serce, nigdy poniżej jednego.' },
  magnet: { name: 'Wampirzy magnes', text: `Wampiry widzą cię o ${percent(1 - 1 / (1 + CURSE_EFFECTS.magnet))} bliżej, więc wolą gonić ciebie.` },
  gasp: { name: 'Zadyszka', text: `Twoja Broń odnawia się o ${percent(CURSE_EFFECTS.gasp)} dłużej.` },
  cold: { name: 'Zimne stopy', text: `Serca wracają o ${percent(1 - CURSE_EFFECTS.cold)} wolniej.` },
  dear: { name: 'Drożyzna', text: `Skrzynki kosztują cię o ${percent(CURSE_EFFECTS.dear)} więcej.` },
  debt: { name: 'Dług u Rani', text: 'Gdy otwierasz Skrzynkę, obok wychodzi 1 wampir.' },
} as const;
export type CurseId = keyof typeof CURSES;
export const CURSE_IDS = Object.keys(CURSES) as CurseId[];

export type Finds = Partial<Record<FindId, number>>;
export type Curses = Partial<Record<CurseId, number>>;

/** What the one who opens a Skrzynka may still use: not at her limit, no Broń she holds, none at all with a HeadCrasher. */
export interface Taste {
  finds: Finds;
  weapons: readonly (WeaponId | null)[];
  onions: number;
  /** Her speed is at the limit. */
  fastest: boolean;
}

export function wants(taste: Taste, id: LootId): boolean {
  if (isHeld(id)) return id !== 'breath' && !taste.weapons.includes(id) && !(isWeapon(id) && taste.finds.crasher);
  if (id === 'onion') return taste.onions === 0;
  if (id === 'feet') return !taste.fastest;
  const { most }: FindDefinition = FINDS[id];
  return most === undefined || (taste.finds[id] ?? 0) < most;
}

export function drawLoot(dice: Dice, quality: Quality, taste: Taste): LootId {
  // The Ruchome kołki come as often as any Znalezisko.
  const finds = LOOT_IDS.filter((id) => !isWeapon(id) && lootOf(id).quality === quality && wants(taste, id));
  const weapons = WEAPON_IDS.filter((id) => WEAPON_FINDS[id].quality === quality && wants(taste, id));
  const total = finds.length + weapons.length * CHESTS.weapons;
  const pool: readonly LootId[] = roll(dice) * total < finds.length ? finds : weapons;
  // Something of every quality has no limit.
  return rollItem(dice, pool) ?? 'sharp';
}

/** The random Broń a Klasa starts with. */
export function drawStartingWeapon(dice: Dice): Weapon {
  const quality = rollWeighted<Quality>(dice, STARTING_WEAPON) ?? 'rare';
  return rollItem(dice, WEAPON_IDS.filter((id) => id !== 'breath' && WEAPON_FINDS[id].quality === quality)) ?? 'cloves';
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
