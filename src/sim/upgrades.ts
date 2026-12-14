/** Ulepszenia of Fale (docs/Fale-multiplayer.md §7): what Sovereign and the Uliczny artysta give for Pędzle. */

export type Quality = 'common' | 'rare' | 'epic' | 'legendary';
export const QUALITIES: readonly Quality[] = ['common', 'rare', 'epic', 'legendary'];
export const QUALITY_NAMES: Record<Quality, string> = { common: 'Zwykłe', rare: 'Rzadkie', epic: 'Epickie', legendary: 'Legendarne' };

export type UpgradeGroup = 'colour' | 'breath' | 'cloves' | 'support' | 'helper' | 'passive' | 'curse';

export interface UpgradeDefinition {
  name: string;
  quality: Quality;
  group: UpgradeGroup;
  /** One line per level. */
  levels: readonly string[];
  /** Only with this one bought: an UpgradeId. */
  requires?: string;
  /** A Pomocnik: bought again and again, one put up at a time. */
  repeatable?: boolean;
}

export const UPGRADES = {
  // §7.3 Barwy
  red: { name: 'Czerwień', quality: 'rare', group: 'colour', levels: ['Zryw; rozbija Szare bloki.', 'Dłuższy Zryw, krótszy odstęp.', 'Zryw zostawia ślad, który przez 1 s rani wampiry.'] },
  yellow: { name: 'Żółć', quality: 'rare', group: 'colour', levels: ['Podskok radości: skok w powietrzu.', 'Lądowanie po Podskoku odpycha wampiry.', 'Drugi Podskok w powietrzu.'] },
  blue: { name: 'Błękit', quality: 'epic', group: 'colour', levels: ['Zniknięcie: 2 s niewidzialności, odnowienie 8 s.', 'Odnowienie 6 s.', '3 s działania; zgubione wampiry stoją 1 s.'] },
  // §7.4 Zionięcie
  far: { name: 'Dalej', quality: 'common', group: 'breath', levels: ['Zasięg oddechu +25%.', 'Zasięg oddechu +50%.', 'Zasięg oddechu +75%.'] },
  wide: { name: 'Szerzej', quality: 'common', group: 'breath', levels: ['Szerszy oddech.', 'Jeszcze szerszy oddech.', 'Najszerszy oddech.'] },
  long: { name: 'Dłużej', quality: 'common', group: 'breath', levels: ['Oddech trwa +30%.', 'Oddech trwa +60%.', 'Oddech trwa +90%.'] },
  dragon: { name: 'Oddech jak smok', quality: 'rare', group: 'breath', levels: ['Krótszy odstęp między oddechami.', 'Jeszcze krótszy odstęp.', 'Najkrótszy odstęp.'] },
  push: { name: 'Odrzut', quality: 'rare', group: 'breath', levels: ['Oddech odpycha wampiry.', 'Mocniej odpycha.', 'Najmocniej odpycha.'] },
  cloud: { name: 'Chmura', quality: 'epic', group: 'breath', levels: ['Po oddechu zostaje obłok na 2 s.', 'Obłok na 3 s.', 'Większy obłok na 3 s.'] },
  mask: { name: 'Przez maskę', quality: 'legendary', group: 'breath', levels: ['Oddech działa na Służby specjalne.'] },
  cloves: { name: 'Ząbki czosnku', quality: 'epic', group: 'cloves', levels: ['Rzut ząbkiem zamiast oddechu (Zmień).'] },
  series: { name: 'Seria', quality: 'rare', group: 'cloves', requires: 'cloves', levels: ['3 ząbki wachlarzem.'] },
  ricochet: { name: 'Rykoszet', quality: 'rare', group: 'cloves', requires: 'cloves', levels: ['Ząbek odbija się raz od Terenu.'] },
  splash: { name: 'Rozprysk', quality: 'rare', group: 'cloves', requires: 'cloves', levels: ['Ząbek rozpryskuje się przy trafieniu.'] },
  mine: { name: 'Mina', quality: 'rare', group: 'cloves', requires: 'cloves', levels: ['Ząbek leży 5 s i czeka na wampira.'] },
  // §7.5 Wsparcie drużyny
  quickHands: { name: 'Szybkie ręce', quality: 'rare', group: 'support', levels: ['Wskrzeszasz szybciej: +100% tempa.'] },
  garlicGift: { name: 'Czosnek na drogę', quality: 'rare', group: 'support', levels: ['Wskrzeszony przez ciebie wstaje z Czosnkiem.'] },
  warmSoup: { name: 'Ciepła zupa', quality: 'epic', group: 'support', levels: ['Na początku Przerwy +1 serce graczom obok ciebie.'] },
  dadiShout: { name: 'Okrzyk Dadi', quality: 'epic', group: 'support', levels: ['Przy wskrzeszaniu wampiry się odsuwają.'] },
  // §7.6 Pomocnicy
  wreath: { name: 'Wianek czosnku', quality: 'rare', group: 'helper', repeatable: true, levels: ['Postaw na Haczyku: wampiry nie wchodzą w krąg.'] },
  diya: { name: 'Lampka diya', quality: 'rare', group: 'helper', repeatable: true, levels: ['Postaw na Haczyku: +1 serce co 10 s w kręgu.'] },
  // §7.7 Pasywy
  strongHeart: { name: 'Mocne serce', quality: 'rare', group: 'passive', levels: ['+1 serce.', 'Jeszcze +1 serce.'] },
  lightFeet: { name: 'Lekkie stopy', quality: 'common', group: 'passive', levels: ['Bieg +10%.', 'Bieg +20%.', 'Bieg +30%.'] },
  spring: { name: 'Sprężyna', quality: 'rare', group: 'passive', levels: ['Skok wyżej o kafel.'] },
  huntress: { name: 'Łowczyni', quality: 'common', group: 'passive', levels: ['+20% Pędzli za zabójstwa.', '+40% Pędzli za zabójstwa.'] },
  stock: { name: 'Zapas', quality: 'rare', group: 'passive', levels: ['Nosisz o 1 Czosnek więcej.'] },
  // §7.8 Klątwy: free, on her alone
  fragile: { name: 'Krucha', quality: 'common', group: 'curse', levels: ['−1 serce, ale +50% Pędzli za zabójstwa.'] },
  noGarlic: { name: 'Bez czosnku', quality: 'common', group: 'curse', levels: ['Dadi nie sprzeda ci Czosnku przez 2 Fale, ale następna trójka ma Legendarne.'] },
  magnet: { name: 'Wampirzy magnes', quality: 'common', group: 'curse', levels: ['Wampiry wolą ciebie, ale masz ×2 Punktów za zabójstwa.'] },
  hurry: { name: 'Pośpiech', quality: 'common', group: 'curse', levels: ['Twoja Przerwa trwa 15 s, bez „Gotowe”, ale −30% cen u Sprzedawcy.'] },
} satisfies Record<string, UpgradeDefinition>;

export type UpgradeId = keyof typeof UPGRADES;
export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];
export const isUpgradeId = (value: unknown): value is UpgradeId => typeof value === 'string' && Object.hasOwn(UPGRADES, value);

/** Levels a player has, by Ulepszenie. */
export type Owned = Partial<Record<UpgradeId, number>>;

export const levelOf = (owned: Owned, id: UpgradeId): number => owned[id] ?? 0;
export const isCurse = (id: UpgradeId): boolean => UPGRADES[id].group === 'curse';

/** Whether it may still be offered to her: not at its top level and with what it needs. */
export function canGet(owned: Owned, id: UpgradeId): boolean {
  const definition: UpgradeDefinition = UPGRADES[id];
  if (definition.requires && levelOf(owned, definition.requires as UpgradeId) === 0) return false;
  return definition.repeatable === true || levelOf(owned, id) < definition.levels.length;
}

/** What the next level of it does, for a card. */
export function nextLevelText(owned: Owned, id: UpgradeId): string {
  const { levels }: UpgradeDefinition = UPGRADES[id];
  return levels[Math.min(levels.length - 1, levelOf(owned, id))]!;
}

/** "Czerwień II" for the second level. */
export function cardName(id: UpgradeId, level: number): string {
  const { name, levels }: UpgradeDefinition = UPGRADES[id];
  return levels.length > 1 ? `${name} ${['I', 'II', 'III'][level - 1] ?? level}` : name;
}
