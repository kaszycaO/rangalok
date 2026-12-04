import { PAINTINGS } from './paintings.ts';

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
];

/** Everything that may be in the room: the shop's decor and the artist's paintings. */
export const ROOM_ITEMS: ReadonlyMap<string, RoomItem> = new Map([...DECOR, ...PAINTINGS].map((item) => [item.id, item]));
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
