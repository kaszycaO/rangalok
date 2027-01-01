/** Znaleziska, every Broń as a find, and Klątwy of a Wyprawa: what they are called and how each is drawn. */
import { BLEED, BLOCK, BURN, CAPS, CHESTS, CLOUD, CURSE_EFFECTS, EXPEDITION, FIND_EFFECTS, RUN_BREATH, RUN_STOMP, STARTING_WEAPON, WEAPONS } from '../../config/expedition.ts';
import { BREATH, PLAYER_LIMITS, TILE, WAVES } from '../../config/gameplay.ts';
import type { WeaponId } from '../player.ts';
import { roll, rollItem, rollWeighted, type Dice } from '../random.ts';
import { QUALITIES, type Quality } from '../upgrades.ts';

export interface FindDefinition {
  name: string;
  quality: Quality;
  /** What grows and by how much: on the ground, when picked up, at Safed. */
  short: string;
  /** All of it: in the Kolekcja, over the game and on the cards. */
  text: string;
  /** How copies add up; none for a thing one has once. */
  scale?: Scale;
  /** No more than this many copies work; the rest Safed takes. */
  most?: number;
  /** What `most` copies give together. */
  atMost?: string;
  /** Of use only to a team: a player alone never finds it. */
  team?: true;
}

/** Równo: each copy adds the same; Lawinowo: each multiplies what the others give; Coraz słabiej: each adds less. */
export type Scale = 'even' | 'rising' | 'fading';
export const SCALE_NAMES: Record<Scale, string> = { even: 'Równo', rising: 'Lawinowo', fading: 'Coraz słabiej' };
export const SCALE_HINTS: Record<Scale, string> = {
  even: 'każda sztuka dodaje tyle samo',
  rising: 'każda sztuka mnoży to, co dały poprzednie',
  fading: 'każda sztuka daje mniej niż poprzednia',
};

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

/** Together with every copy that works. */
const most = (each: number, copies: number): string => `+${percent(each * copies)}`;
const every = (ms: number, faster: number, copies: number): string => `co ${time(ms / (1 + faster * (copies - 1)))}`;

export const FINDS = {
  sharp: { name: 'Ostry czosnek', quality: 'common', short: `Broń: +${percent(E.sharp)} obrażeń`, text: `Twoja Broń zadaje +${percent(E.sharp)} obrażeń. Wzmacnia też Krwawienie, Podpalenie i Zaczadzenie.`, scale: 'even', most: 10, atMost: most(E.sharp, 10) },
  far: { name: 'Dalej', quality: 'common', short: `Broń: +${percent(fading(1, E.far))} zasięgu`, text: `Twoja Broń sięga o ${percent(fading(1, E.far))} dalej.`, scale: 'fading', most: 10, atMost: `+${percent(fading(10, E.far))}` },
  lungs: { name: 'Szybkie płuca', quality: 'common', short: `Broń: odnowienie o ${percent(E.lungs)} szybsze`, text: `Twoja Broń odnawia się o ${percent(E.lungs)} szybciej.`, scale: 'even', most: 10, atMost: `o ${percent(E.lungs * 10)} szybciej` },
  feet: { name: 'Lekkie stopy', quality: 'common', short: `Bieg: +${percent(E.feet)}`, text: `Biegniesz o ${percent(E.feet)} szybciej, razem do +${percent(PLAYER_LIMITS.runFactor - 1)}. Ile sztuk do tego trzeba, zależy od Klasy.`, scale: 'even' },
  soles: { name: 'Grube podeszwy', quality: 'common', short: `Kołki: +${percent(E.soles)} obrażeń`, text: `Kołki zadają +${percent(E.soles)} obrażeń.`, scale: 'even', most: 10, atMost: most(E.soles, 10) },
  socks: { name: 'Ciepłe skarpety', quality: 'common', short: `Serca wracają o ${percent(E.socks)} szybciej`, text: `Serca wracają o ${percent(E.socks)} szybciej (bez skarpet: 1 na ${time(EXPEDITION.regen)} bez trafienia).`, scale: 'even', most: 5, atMost: `1 serce na ${time(EXPEDITION.regen / (1 + E.socks * 5))}` },
  huntress: { name: 'Łowczyni', quality: 'common', short: `+${percent(E.huntress)} Pędzli za wampiry`, text: `+${percent(E.huntress)} Pędzli za wampiry.`, scale: 'even', most: 5, atMost: most(E.huntress, 5) },
  chili: { name: 'Szczypta chili', quality: 'common', short: `${percent(fading(1, E.chili))} szans na podwójne obrażenia`, text: `${percent(fading(1, E.chili))} szans, że Broń albo Kołki zadadzą podwójne obrażenia.`, scale: 'fading', most: 10, atMost: `${percent(fading(10, E.chili))} szans` },
  oil: { name: 'Rozgrzany olej', quality: 'common', short: `Pokonany wampir podpala inne w promieniu ${radius(E.oil.reach)}`, text: `Pokonany przez ciebie wampir wybucha i podpala inne w promieniu ${radius(E.oil.reach)}: +1 Podpalenie, ${BURN.perStack} obrażenia na sekundę przez ${time(BURN.time)}. Kolejne: promień +${tiles(E.oil.more)}.`, scale: 'even', most: 5, atMost: `promień ${tiles(E.oil.reach + 4 * E.oil.more)}` },
  plate: { name: 'Czosnkowy pancerz', quality: 'common', short: `Przyjmuje ${E.plate} trafienie na Krainę`, text: `Przyjmuje za ciebie ${E.plate} trafienie na Krainę. Odnawia się po przejściu przez Bramę.`, scale: 'even', most: 5, atMost: `${E.plate * 5} trafień na Krainę` },
  courage: { name: 'Odwaga', quality: 'common', short: `+${percent(E.courage.damage)} obrażeń wampirom do ${tiles(E.courage.reach)} od ciebie`, text: `Twoja Broń i Kołki zadają +${percent(E.courage.damage)} obrażeń wampirom w promieniu ${radius(E.courage.reach)}. Co ${E.courage.every}. sztuka: promień +${tiles(E.courage.more)}.`, scale: 'even', most: 10, atMost: `${most(E.courage.damage, 10)} w promieniu ${radius(E.courage.reach + Math.floor(10 / E.courage.every) * E.courage.more)}` },
  haggle: { name: 'Targowanie', quality: 'common', short: `Skrzynki o ${percent(fading(1, E.haggle))} tańsze`, text: `Skrzynki kosztują cię o ${percent(fading(1, E.haggle))} mniej.`, scale: 'fading', most: 5, atMost: `o ${percent(fading(5, E.haggle))} taniej` },
  opener: { name: 'Pierwsze wrażenie', quality: 'common', short: `+${percent(E.opener)} obrażeń wampirom z pełnym życiem`, text: `Twoja Broń i Kołki zadają +${percent(E.opener)} obrażeń wampirom, których nikt jeszcze nie zranił.`, scale: 'even', most: 5, atMost: most(E.opener, 5) },
  reek: { name: 'Zaczadzenie', quality: 'rare', short: `Czosnkowa Broń truje: ${E.reek.perSecond} obrażenia na sekundę`, text: `Czosnkowa Broń zostawia Zaczadzenie: ${E.reek.perSecond} obrażenia na sekundę przez ${time(E.reek.time)}.`, scale: 'even', most: 5, atMost: `${E.reek.perSecond * 5} na sekundę` },
  spring: { name: 'Sprężyna', quality: 'rare', short: `Skok o ${tiles(TILE)} wyżej`, text: `Skaczesz o ${tiles(TILE)} wyżej.`, most: 1 },
  heart: { name: 'Mocne serce', quality: 'rare', short: '+1 serce', text: '+1 serce na stałe.', scale: 'even', most: 5, atMost: '+5 serc' },
  thermos: { name: 'Termofor', quality: 'rare', short: `1 serce co ${E.thermos.kills} pokonanych wampirów`, text: `1 serce co ${E.thermos.kills} pokonanych wampirów. Z drugim co ${Math.ceil(E.thermos.kills / (1 + E.thermos.less))}.`, scale: 'even', most: 5, atMost: `co ${Math.ceil(E.thermos.kills / (1 + E.thermos.less * 4))} wampirów` },
  push: { name: 'Odrzut', quality: 'rare', short: `Broń odpycha o ${tiles(fading(1, E.push))}`, text: `Twoja Broń odpycha wampiry o ${tiles(fading(1, E.push))}. Strażników Krain nie rusza.`, scale: 'fading', most: 5, atMost: tiles(fading(5, E.push)) },
  hands: { name: 'Szybkie ręce', quality: 'rare', short: `Wskrzeszanie o ${percent(E.hands)} szybsze`, text: `Wskrzeszasz o ${percent(E.hands)} szybciej.`, scale: 'even', most: 3, atMost: `o ${percent(E.hands * 3)} szybciej`, team: true },
  slayer: { name: 'Pogromca', quality: 'rare', short: `+${percent(E.slayer)} obrażeń Elitarnym i Strażnikom`, text: `+${percent(E.slayer)} obrażeń Elitarnym i Strażnikom Krain.`, scale: 'even', most: 5, atMost: most(E.slayer, 5) },
  onion: { name: 'Cebula', quality: 'rare', short: `Po Powaleniu wstajesz po ${time(WAVES.onionDown)}`, text: `Po Powaleniu wstajesz bez pomocy po ${time(WAVES.onionDown)}. Najwyżej 1 naraz.`, most: 1 },
  amok: { name: 'Amok', quality: 'rare', short: `+${percent(E.amok)} obrażeń za każde brakujące serce`, text: `Twoja Broń i Kołki zadają +${percent(E.amok)} obrażeń za każde pełne serce, którego ci brakuje. Połówki się nie liczą.`, scale: 'even', most: 5, atMost: `${most(E.amok, 5)} za serce` },
  trail: { name: 'Ognisty ślad', quality: 'rare', short: `Zryw przez wampira: +${E.trail} Podpalenia`, text: `Zryw przez wampira nakłada ${E.trail} Podpalenia (każde ${BURN.perStack} na sekundę przez ${time(BURN.time)}, do ${BURN.most} naraz). W czasie Zrywu wampiry nie ranią cię dotykiem, Strażnicy Krain tak.`, scale: 'even', most: 5, atMost: `${E.trail * 5} Podpaleń` },
  oath: { name: 'Masz mój miecz', quality: 'rare', short: `Sojusznicy blisko ciebie: +${percent(E.oath.damage)} obrażeń`, text: `Broń i Kołki sojuszników w promieniu ${radius(E.oath.reach)} od ciebie zadają +${percent(E.oath.damage)} obrażeń. Od kilku graczy działa tylko najsilniejszy.`, scale: 'rising', most: 5, atMost: `+${percent((1 + E.oath.damage) ** 5 - 1)}`, team: true },
  blanket: { name: 'Wspólny koc', quality: 'rare', short: `Sojusznikom blisko ciebie serca wracają o ${percent(E.blanket.regen)} szybciej`, text: `Sojusznikom w promieniu ${radius(E.blanket.reach)} od ciebie serca wracają o ${percent(E.blanket.regen)} szybciej. Od kilku graczy działa tylko najsilniejszy.`, scale: 'even', most: 4, atMost: `o ${percent(E.blanket.regen * 4)} szybciej`, team: true },
  leap: { name: 'Podskok radości', quality: 'epic', short: '+1 skok w powietrzu', text: '+1 skok w powietrzu.', scale: 'even', most: CAPS.airJumps, atMost: `${CAPS.airJumps} skoki` },
  bigfeet: { name: 'Duże stopy', quality: 'epic', short: `Kołki: pole o ${percent(E.bigfeet)} szersze`, text: `Stopy rosną: Kołki trafiają na ${percent(E.bigfeet)} szerszym polu.`, scale: 'even', most: 3, atMost: most(E.bigfeet, 3) },
  vanish: { name: 'Zniknięcie', quality: 'epic', short: `Na przycisk: ${time(E.vanish.time)} niewidzialności`, text: `Na przycisk: ${time(E.vanish.time)} niewidzialności, odnowienie ${time(E.vanish.cooldown)}. Kolejne odnawiają ją o ${percent(E.vanish.less)} szybciej.`, scale: 'even', most: 3, atMost: every(E.vanish.cooldown, E.vanish.less, 3) },
  shield: { name: 'Osłona z wianka', quality: 'epic', short: `Zatrzymuje 1 trafienie co ${time(E.shield.cooldown)}`, text: `Zatrzymuje 1 trafienie i wraca po ${time(E.shield.cooldown)}. Kolejne: o ${percent(E.shield.less)} szybciej.`, scale: 'even', most: 3, atMost: every(E.shield.cooldown, E.shield.less, 3) },
  series: { name: 'Seria', quality: 'epic', short: '+1 pocisk, dłuższy oddech i dym', text: `+1 pocisk za ${percent(E.series.extra)} obrażeń, a oddech, ogień, dym i pasta trwają o ${percent(E.series.longer)} dłużej. Miecz: +${percent(E.series.extra)} obrażeń.`, scale: 'even', most: 3, atMost: `+3 pociski, o ${percent(E.series.longer * 3)} dłużej` },
  garland: { name: 'Łańcuszek lampek', quality: 'epic', short: `${percent(fading(1, E.garland))} szans, że cios przeskoczy dalej`, text: `${percent(fading(1, E.garland))} szans, że cios przeskoczy na 2 kolejne wampiry za ${percent(E.garland.damage)} obrażeń. Trzecia sztuka: na 3 wampiry.`, scale: 'fading', most: 3, atMost: `${percent(fading(3, E.garland))} szans` },
  inspire: { name: 'Inspiracja', quality: 'epic', short: `+${percent(E.inspire.damage)} obrażeń za sojusznika blisko ciebie`, text: `Twoja Broń i Kołki zadają +${percent(E.inspire.damage)} obrażeń za każdego stojącego sojusznika w promieniu ${radius(E.inspire.reach)}. Liczy się najwyżej ${E.inspire.friends}.`, scale: 'rising', most: 5, atMost: `+${percent((1 + E.inspire.damage) ** 5 - 1)} za sojusznika`, team: true },
  guardian: { name: 'Anioł stróż', quality: 'epic', short: `Po Wskrzeszeniu nic was nie rani przez ${time(E.guardian.time)}`, text: `Gdy kogoś wskrzesisz, przez ${time(E.guardian.time)} nic nie rani ani tej osoby, ani ciebie. Kolejne: +${time(E.guardian.more)}.`, scale: 'even', most: 3, atMost: time(E.guardian.time + 2 * E.guardian.more), team: true },
  mask: { name: 'Przez maskę', quality: 'legendary', short: 'Czosnkowa Broń działa na Służby specjalne', text: 'Czosnkowa Broń działa też na Służby specjalne.', most: 1 },
  tooth: { name: 'Złoty ząbek', quality: 'legendary', short: `Co ${E.tooth.every}. atak: ${percent(E.tooth.times)} obrażeń`, text: `Co ${E.tooth.every}. atak zadaje ${percent(E.tooth.times)} obrażeń. Kolejne: o 1 atak częściej.`, scale: 'even', most: E.tooth.every - E.tooth.fewest + 1, atMost: `co ${E.tooth.fewest}. atak` },
  ghost: { name: 'Duch Dadi', quality: 'legendary', short: `Duch rzuca czosnkiem za ${E.ghost.damage} obrażeń`, text: `Towarzyszy ci i co ${time(E.ghost.every)} rzuca czosnkiem za ${E.ghost.damage} obrażeń. Z drugim co ${time(E.ghost.every / 2)}.`, scale: 'even', most: 2, atMost: `co ${time(E.ghost.every / 2)}` },
  finale: { name: 'Bollywoodzki finał', quality: 'legendary', short: `Co ${E.finale.every[0]}. pokonany wampir ogłusza inne na ${time(E.finale.stun)}`, text: `Co ${E.finale.every[0]}. pokonany przez ciebie wampir ogłusza wszystkie w promieniu ${radius(E.finale.reach)} na ${time(E.finale.stun)}. Z drugim co ${E.finale.every[1]}., z trzecim co ${E.finale.every[2]}. Strażnik Krainy przez ${time(RUN_STOMP.wardenStun)} tylko nie rani dotykiem.`, scale: 'even', most: 3, atMost: `co ${E.finale.every[2]}. wampir` },
  lastScene: { name: 'Ostatnia scena', quality: 'legendary', short: `Gdy tylko ty stoisz: +${percent(E.lastScene.damage)} obrażeń i szybsze Wskrzeszanie`, text: `Gdy z drużyny tylko ty stoisz, twoja Broń i Kołki zadają +${percent(E.lastScene.damage)} obrażeń, a wskrzeszasz o ${percent(E.lastScene.revive)} szybciej.`, scale: 'even', most: 2, atMost: most(E.lastScene.damage, 2), team: true },
  crasher: {
    name: 'HeadCrasher™',
    quality: 'legendary',
    short: `Broń nie działa, Kołki: +${percent(E.crasher.perTile)} obrażeń za pole spadania`,
    text: `Twoja Broń nie działa. Spadając, nie dostajesz obrażeń. Kołki ranią każdego wampira: +${percent(E.crasher.perTile)} obrażeń za każde pole spadania. Pokonany wampir odpycha inne o ${tiles(E.crasher.push)}. Kolejne: +${percent(E.crasher.perTile)} i +${tiles(E.crasher.morePush)}.`,
    scale: 'even',
    most: 3,
    atMost: `${most(E.crasher.perTile, 3)} za pole`,
  },
} as const satisfies Record<string, FindDefinition>;
export type FindId = keyof typeof FINDS;
export const FIND_IDS = Object.keys(FINDS) as FindId[];

/** What takes a place for a Broń. Each text: damage of a blow, how often, and what else it does. */
export const WEAPON_FINDS = {
  breath: { name: 'Czosnkowy oddech', quality: 'common', garlic: true, short: `${W.breath.damage} obrażeń co ${time(RUN_BREATH.every)} przed tobą`, text: `${W.breath.damage} obrażeń co ${time(RUN_BREATH.every)} wszystkim przed tobą, przez ${time(BREATH.duration)}. Odnowienie ${time(W.breath.cooldown)}.` },
  cloves: { name: 'Ząbki czosnku', quality: 'rare', garlic: true, short: `Rzut po łuku: ${W.cloves.damage} obrażeń`, text: `Rzut po łuku co ${time(W.cloves.cooldown)}: ${W.cloves.damage} obrażeń.` },
  knife: { name: 'Nóż do czosnku', quality: 'epic', garlic: false, short: `Rzut: ${W.knife.damage} obrażeń i Krwawienie`, text: `Rzut na wprost co ${time(W.knife.cooldown)}: ${W.knife.damage} obrażeń i Krwawienie, ${BLEED.perSecond} na sekundę przez ${time(BLEED.time)} (sumuje się do ${BLEED.most}).` },
  paste: { name: 'Pasta czosnkowa', quality: 'rare', garlic: true, short: `Plama: ${W.paste.damage} obrażeń co ${time(W.paste.every)}`, text: `Plama na ${time(W.paste.life)}: ${W.paste.damage} obrażeń co ${time(W.paste.every)}. Odnowienie ${time(W.paste.cooldown)}.` },
  torch: { name: 'Dezodorant z zapalniczką', quality: 'rare', garlic: false, short: `Ogień: ${W.torch.damage} obrażenia i Podpalenie`, text: `Zionie ogniem przez ${time(BREATH.duration)}: ${W.torch.damage} obrażenia co ${time(RUN_BREATH.every)} i za każdym razem +1 Podpalenie (${BURN.perStack} na sekundę przez ${time(BURN.time)}, do ${BURN.most} naraz). Odnowienie ${time(W.torch.cooldown)}.` },
  spikes: { name: 'Ruchome kołki', quality: 'rare', garlic: false, short: `W powietrzu: Kołki w dół za ${W.spikes.damage} obrażeń`, text: `Atak w powietrzu wystrzeliwuje Kołki w dół: ${W.spikes.damage} obrażeń. Wracają po ${time(W.spikes.cooldown)}, do tego czasu skok na wampira nie działa. Na stałe zajmują miejsce na Broń.` },
  stake: { name: 'Kołek osikowy', quality: 'epic', garlic: false, short: `Rzut: ${W.stake.damage} obrażenia, przebija ${W.stake.pierce} wampiry`, text: `Rzut na wprost co ${time(W.stake.cooldown)}: ${W.stake.damage} obrażenia, przebija do ${W.stake.pierce} wampirów.` },
  bomb: { name: 'Cebulowa bomba', quality: 'epic', garlic: false, short: `Wybuch: ${W.bomb.damage} obrażenia i chmura`, text: `Po ${time(W.bomb.life)} wybucha za ${W.bomb.damage} obrażenia i na ${time(W.bomb.cloud)} zostawia chmurę: wampiry w niej są o ${percent(1 - CLOUD.slow)} wolniejsze. Odnowienie ${time(W.bomb.cooldown)}.` },
  boomerang: { name: 'Wianek-bumerang', quality: 'epic', garlic: true, short: `Leci i wraca: 2 × ${W.boomerang.damage} obrażeń`, text: `Leci i wraca, ${W.boomerang.damage} obrażeń w każdą stronę. Odnowienie ${time(W.boomerang.cooldown)}.` },
  censer: { name: 'Kadzidło', quality: 'epic', garlic: false, short: `Dym wokół ciebie: ${W.censer.damage} obrażeń co ${time(W.censer.every)}`, text: `Dym w promieniu ${radius(W.censer.radius)}: ${W.censer.damage} obrażeń co ${time(W.censer.every)} przez ${time(W.censer.life)}, także gdy zmienisz Broń. Odnowienie ${time(W.censer.cooldown)}.` },
  sword: { name: 'Miecz dwuręczny', quality: 'epic', garlic: false, short: `Cięcie przed tobą: ${W.sword.damage} obrażeń, do tego Blok`, text: `Co ${time(W.sword.cooldown)} tnie wszystkich do ${radius(W.sword.reach)} przed tobą za ${W.sword.damage} obrażeń. Blok na przycisk: przez ${time(BLOCK.time)} zatrzymuje dotyk i pociski, a napastnika ogłusza na ${time(RUN_STOMP.stun)}. Odnowienie Bloku ${time(BLOCK.cooldown)}.` },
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

/** "Równo, max 10: +120%"; empty for a Broń. */
export function scaleText(id: LootId): string {
  if (isHeld(id)) return '';
  const { scale, most: limit, atMost }: FindDefinition = FINDS[id];
  if (!scale) return `Max ${limit ?? 1}.`;
  return `${SCALE_NAMES[scale]}, ${limit === undefined ? 'max zależy od Klasy' : `max ${limit}`}${atMost ? `: ${atMost}` : ''}.`;
}
/** What the word of its scale means; empty without one. */
export function scaleHint(id: LootId): string {
  const { scale }: FindDefinition = lootOf(id);
  return scale ? `${SCALE_NAMES[scale]}: ${SCALE_HINTS[scale]}.` : '';
}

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

/** Copies that work: those over the most are only good for Safed. */
export const copiesOf = (finds: Finds, id: FindId): number => {
  const { most: limit = Infinity }: FindDefinition = FINDS[id];
  return Math.min(finds[id] ?? 0, limit);
};

/** What the one who opens a Skrzynka may still use: not at her limit, no Broń she holds, none at all with a HeadCrasher, nothing for friends when alone. */
export interface Taste {
  /** Nobody to play with. */
  alone?: boolean;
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
  const { most: limit = Infinity, team }: FindDefinition = FINDS[id];
  return !(team && taste.alone) && (taste.finds[id] ?? 0) < limit;
}

export function drawLoot(dice: Dice, quality: Quality, taste: Taste): LootId {
  // The Ruchome kołki come as often as any Znalezisko.
  const finds = LOOT_IDS.filter((id) => !isWeapon(id) && lootOf(id).quality === quality && wants(taste, id));
  const weapons = WEAPON_IDS.filter((id) => WEAPON_FINDS[id].quality === quality && wants(taste, id));
  const total = finds.length + weapons.length * CHESTS.weapons;
  const pool: readonly LootId[] = roll(dice) * total < finds.length ? finds : weapons;
  // All of that quality at its limit: one more for Safed.
  return rollItem(dice, pool) ?? 'sharp';
}

/** A Znalezisko to have at once, neither a Broń nor a Cebula; null when she has all she may. */
export function drawFind(dice: Dice, quality: Quality, taste: Taste): FindId | null {
  const fitting = (one?: Quality): FindId[] => FIND_IDS.filter((id) => id !== 'onion' && (one === undefined || lootOf(id).quality === one) && wants(taste, id));
  const own = fitting(quality);
  return rollItem(dice, own.length > 0 ? own : fitting()) ?? null;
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
