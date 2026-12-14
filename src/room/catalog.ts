import { PAINTINGS, SIEGE_PAINTINGS } from './paintings.ts';

export type Surface ='back' | 'left' | 'right' | 'floor' | 'ceiling';
/** How a thing lies: flat on a wall, standing, flat on the floor or hanging. */
export type Placement = 'wall' | 'stand' | 'rug' | 'hang';

interface Base {
  id: string;
  title: string;
  /** In brushes. */
  price: number;
}

/** A thing put anywhere in the room. */
export interface Furnishing extends Base {
  kind: 'furnishing';
  placement: Placement;
  /** File in `assets/`. */
  image: string;
  /** Only the first columns of a sheet. */
  width: number;
  height: number;
  /** Pixels of the room for one of the image, at the back wall. */
  scale: number;
}

/** Colours of all the walls or of the floor; one of each at a time. */
export interface Finish extends Base {
  kind: 'wallpaper' | 'flooring';
  base: string;
  accent: string;
  pattern: 'plain' | 'stripes' | 'mandala' | 'planks' | 'checks';
}

/** What a piece of Equipment does in Real mode. */
export type Effect = 'garlic' | 'brush' | 'dodge' | 'breathTime' | 'breathReach' | 'urn' | 'poster';

/** A furnishing that helps in Real mode while it stands in the room. */
export interface Equipment extends Furnishing {
  effect: Effect;
  /** A strong gift that takes something away; it has one level only. */
  haunted: boolean;
  /** What each level gives; the first one comes with the thing itself, at its price. */
  levels: readonly { price: number; text: string }[];
}

export type RoomItem = Furnishing | Finish;

const thing = (id: string, title: string, price: number, placement: Placement, image: string, width: number, height: number, scale = 2): Furnishing =>
  ({ kind: 'furnishing', id, title, price, placement, image, width, height, scale });

/** Ids are stored: do not change them. */
export const DECOR: readonly RoomItem[] = [
  { kind: 'wallpaper', id: 'wall-turquoise', title: 'Turkusowe ściany', price: 30, base: '#4fb3a5', accent: '#3d9a8e', pattern: 'stripes' },
  { kind: 'wallpaper', id: 'wall-mandala', title: 'Tapeta w mandale', price: 45, base: '#d95f7f', accent: '#ffc676', pattern: 'mandala' },
  { kind: 'flooring', id: 'floor-parquet', title: 'Parkiet', price: 30, base: '#b9773f', accent: '#9a5d2e', pattern: 'planks' },
  { kind: 'flooring', id: 'floor-marble', title: 'Marmurowa szachownica', price: 40, base: '#f0e2d2', accent: '#a8547a', pattern: 'checks' },
  thing('bed', 'Łóżko z baldachimem', 80, 'stand', 'room/bed.png', 64, 48),
  thing('desk', 'Biurko', 60, 'stand', 'room/desk.png', 48, 32),
  thing('director-chair', 'Fotel reżysera', 50, 'stand', 'sprites/decor-director-chair.png', 32, 32),
  thing('rug', 'Dywan', 45, 'rug', 'room/rug.png', 64, 32),
  thing('easel', 'Sztaluga', 40, 'stand', 'sprites/easel.png', 16, 32),
  thing('floor-lamp', 'Lampa z frędzlami', 40, 'stand', 'room/floor-lamp.png', 16, 48),
  thing('lantern', 'Lampion', 35, 'hang', 'room/lantern.png', 16, 24),
  thing('plant', 'Monstera', 25, 'stand', 'room/plant.png', 32, 32),
  thing('garland', 'Girlanda z nagietków', 25, 'wall', 'room/garland.png', 48, 16),
  thing('garlic-braid', 'Warkocz czosnku', 20, 'wall', 'room/garlic-braid.png', 16, 32),
  thing('diya', 'Diya', 15, 'stand', 'room/diya.png', 16, 16),
  // In the shop once the first chapter is finished; see core/powers.
  thing('grey-mirror', 'Szare lustro', 40, 'stand', 'room/grey-mirror.png', 16, 48),
];

const gear = (
  id: string,
  title: string,
  effect: Effect,
  placement: Placement,
  image: string,
  [width, height, scale]: [number, number, number],
  levels: Equipment['levels'],
): Equipment => ({ ...thing(id, title, levels[0]!.price, placement, image, width, height, scale), effect, haunted: effect === 'urn' || effect === 'poster', levels });

/** Ids are stored: do not change them. */
export const EQUIPMENT: readonly Equipment[] = [
  gear('gear-pots', 'Garnki Hulii', 'garlic', 'stand', 'sprites/decor-pots.png', [32, 24, 2], [
    { price: 60, text: 'Czosnek na start każdego Poziomu.' },
    { price: 120, text: 'Do tego zgubiony Czosnek odrasta po 30 s.' },
    { price: 200, text: 'Zgubiony Czosnek odrasta już po 15 s.' },
  ]),
  gear('gear-canvas', 'Niedokończone płótno', 'brush', 'wall', 'sprites/decor-painting.png', [32, 32, 2], [
    { price: 50, text: '10% szans na dodatkowy Pędzel.' },
    { price: 100, text: '20% szans na dodatkowy Pędzel.' },
    { price: 180, text: '30% szans na dodatkowy Pędzel.' },
  ]),
  gear('gear-statue', 'Posąg strażnika', 'dodge', 'stand', 'sprites/decor-statue.png', [32, 64, 1.5], [
    { price: 70, text: '5% szans, że trafienie Cię ominie.' },
    { price: 140, text: '10% szans, że trafienie Cię ominie.' },
    { price: 240, text: '15% szans, że trafienie Cię ominie.' },
  ]),
  gear('gear-spices', 'Skrzynka przypraw', 'breathTime', 'stand', 'sprites/decor-spices.png', [48, 24, 2], [
    { price: 50, text: 'Czosnkowy oddech trwa o 0,25 s dłużej.' },
    { price: 100, text: 'Czosnkowy oddech trwa o 0,5 s dłużej.' },
    { price: 180, text: 'Czosnkowy oddech trwa o 0,75 s dłużej.' },
  ]),
  gear('gear-marigolds', 'Nagietki w doniczkach', 'breathReach', 'stand', 'sprites/decor-marigolds.png', [32, 16, 2], [
    { price: 50, text: 'Czosnkowy oddech sięga o 5% dalej.' },
    { price: 100, text: 'Czosnkowy oddech sięga o 10% dalej.' },
    { price: 180, text: 'Czosnkowy oddech sięga o 15% dalej.' },
  ]),
  gear('gear-urn', 'Nawiedzona urna', 'urn', 'stand', 'sprites/decor-urn.png', [16, 32, 2], [
    { price: 150, text: 'Jedno życie więcej, ale wampiry i Bossowie są 1,5× szybsi.' },
  ]),
  gear('gear-poster', 'Przeklęty plakat', 'poster', 'wall', 'sprites/decor-poster.png', [32, 48, 2], [
    { price: 150, text: 'Każdy Pędzel liczy się podwójnie, ale biegasz 1,5× wolniej.' },
  ]),
];

/** A level above the first is owned as an id of its own. */
export const levelId = (id: string, level: number): string => (level <= 1 ? id : `${id}+${level}`);
export const equipment = (id: string): Equipment | null => EQUIPMENT.find((item) => item.id === id) ?? null;

/** Given for Fale, never sold (docs/Fale-multiplayer.md §15.1). Ids are stored. */
export const FALE_REWARDS: readonly Furnishing[] = [thing('garlic-wreath', 'Wieniec czosnku nad drzwiami', 0, 'wall', 'room/garlic-wreath.png', 32, 32)];

/** Everything that may be in the room: the shop's decor and equipment, the artist's paintings and rewards of Fale. */
export const ROOM_ITEMS: ReadonlyMap<string, RoomItem> = new Map([...DECOR, ...EQUIPMENT, ...PAINTINGS, ...SIEGE_PAINTINGS, ...FALE_REWARDS].map((item) => [item.id, item]));
export const furnishing = (id: string): Furnishing | null => {
  const item = ROOM_ITEMS.get(id);
  return item?.kind === 'furnishing' ? item : null;
};
export const finish = (id: string | null): Finish | null => {
  const item = id === null ? undefined : ROOM_ITEMS.get(id);
  return item && item.kind !== 'furnishing' ? item : null;
};

export const surfacesOf = (placement: Placement): readonly Surface[] =>
  placement === 'wall' ? ['back', 'left', 'right'] : placement === 'hang' ? ['ceiling'] : ['floor'];
