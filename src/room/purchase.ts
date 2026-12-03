import type { SaveData } from '../core/save.ts';
import type { RoomItem } from './catalog.ts';
import type { RoomStore } from './store.ts';

export type Purchase = 'bought' | 'owned' | 'poor' | 'failed';

/** The room and the save change together, at once: leaving without saving gives no brushes back. */
export function buy({ id, price }: Pick<RoomItem, 'id' | 'price'>, save: SaveData, room: RoomStore, write: (save: SaveData) => boolean): Purchase {
  if (room.owns(id)) return 'owned';
  if (save.brushes < price) return 'poor';
  const { room: before } = room;
  if (!room.add(id)) return 'failed';
  save.brushes -= price;
  if (write(save)) return 'bought';
  save.brushes += price;
  room.remove(id, before);
  return 'failed';
}
