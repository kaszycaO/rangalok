import type { SaveData } from '../core/save.ts';
import type { Random } from '../core/random.ts';
import { PAINTINGS, QUALITIES, type Painting, type Quality } from './paintings.ts';
import { buy, type Purchase } from './purchase.ts';
import type { RoomStore } from './store.ts';

/** How many paintings the artist shows at once. */
export const OFFER_SIZE = 3;

export const ARTIST_NAME = 'Jaro';
/** His character id in the story, for conversations. */
export const ARTIST_ID = 'artist';

const byId: ReadonlyMap<string, Painting> = new Map(PAINTINGS.map((painting) => [painting.id, painting]));
export const paintingOf = (id: string): Painting | undefined => byId.get(id);

/** First the quality, then a painting of it; a quality with nothing left gives its chance to the others. */
export function drawPainting(available: readonly Painting[], random: Random): Painting | null {
  const qualities = (Object.keys(QUALITIES) as Quality[]).filter((quality) => available.some((painting) => painting.quality === quality));
  const total = qualities.reduce((sum, quality) => sum + QUALITIES[quality].chance, 0);
  let roll = random() * total;
  for (const quality of qualities) {
    roll -= QUALITIES[quality].chance;
    if (roll >= 0 && quality !== qualities.at(-1)) continue;
    const inQuality = available.filter((painting) => painting.quality === quality);
    return inQuality[Math.floor(random() * inQuality.length)] ?? null;
  }
  return null;
}

/** Keeps what is still for sale and fills the empty places; bought paintings never come back. */
export function refillOffer(current: readonly string[] | undefined, owns: (id: string) => boolean, random: Random): string[] {
  const offer = [...new Set(current ?? [])].filter((id) => byId.has(id) && !owns(id)).slice(0, OFFER_SIZE);
  while (offer.length < OFFER_SIZE) {
    const painting = drawPainting(PAINTINGS.filter(({ id }) => !owns(id) && !offer.includes(id)), random);
    if (!painting) break;
    offer.push(painting.id);
  }
  return offer;
}

/** The level's three, kept in the save so that leaving and coming back changes nothing. True when it has changed. */
export function prepareOffer(save: SaveData, levelId: string, room: RoomStore, random: Random): boolean {
  const before = save.offers[levelId];
  const offer = refillOffer(before, (id) => room.owns(id), random);
  if (before && offer.length === before.length && offer.every((id, index) => before[index] === id)) return false;
  save.offers[levelId] = offer;
  return true;
}

/** Buys one painting of the level's offer; only then a new three is drawn. Nothing changes when it fails. */
export function buyPainting(painting: Painting, levelId: string, save: SaveData, room: RoomStore, write: (save: SaveData) => boolean, random: Random): Purchase {
  const before = save.offers[levelId];
  save.offers[levelId] = refillOffer(undefined, (id) => id === painting.id || room.owns(id), random);
  const result = buy(painting, save, room, write);
  if (result !== 'bought') {
    if (before) save.offers[levelId] = before;
    else delete save.offers[levelId];
  }
  return result;
}
