import { finish, furnishing, surfacesOf, type Furnishing, type Surface } from './catalog.ts';
import type { Spot } from './projection.ts';

export interface Placed extends Spot {
  id: string;
}

export interface RoomData {
  /** Also things this version of the game does not know. */
  owned: string[];
  /** The last one is on top. */
  placed: Placed[];
  wallpaper: string | null;
  flooring: string | null;
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isShare = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1;

/** Takes what is usable: storage may be damaged or edited. */
export function parseRoom(text: string | null): RoomData {
  const room: RoomData = { owned: [], placed: [], wallpaper: null, flooring: null };
  let value: unknown;
  try {
    value = JSON.parse(text ?? 'null');
  } catch {
    return room;
  }
  if (!isRecord(value)) return room;
  if (Array.isArray(value['owned'])) room.owned = [...new Set(value['owned'].filter((id) => typeof id === 'string'))];
  if (Array.isArray(value['placed'])) {
    for (const entry of value['placed'] as unknown[]) {
      if (!isRecord(entry)) continue;
      const { id, surface, u, v } = entry;
      const item = typeof id === 'string' && room.owned.includes(id) ? furnishing(id) : null;
      if (!item || !isShare(u) || !isShare(v) || !surfacesOf(item.placement).includes(surface as Surface)) continue;
      if (room.placed.every((other) => other.id !== id)) room.placed.push({ id: item.id, surface: surface as Surface, u, v });
    }
  }
  for (const kind of ['wallpaper', 'flooring'] as const) {
    const id = value[kind];
    if (typeof id === 'string' && room.owned.includes(id) && finish(id)?.kind === kind) room[kind] = id;
  }
  return room;
}

/** A new thing goes where it can be seen. */
function firstSpot({ placement }: Furnishing, count: number): Spot {
  const shift = ((count * 5) % 12) / 12;
  if (placement === 'wall') return { surface: 'back', u: 0.36 + shift * 0.34, v: 0.35 };
  if (placement === 'hang') return { surface: 'ceiling', u: 0.3 + shift * 0.4, v: 0.5 };
  if (placement === 'rug') return { surface: 'floor', u: 0.45, v: 0.45 };
  return { surface: 'floor', u: 0.2 + shift * 0.6, v: 0.7 };
}

/** The room as it would look with a thing not bought yet, for a look before buying. */
export function previewWith(room: Readonly<RoomData>, id: string): RoomData {
  const copy: RoomData = { ...room, owned: [...room.owned], placed: [...room.placed] };
  const item = furnishing(id);
  if (item) {
    if (copy.placed.every((placed) => placed.id !== id)) copy.placed.push({ id, ...firstSpot(item, copy.placed.length) });
    return copy;
  }
  const chosen = finish(id);
  if (chosen) copy[chosen.kind] = id;
  return copy;
}

/** The room and everything bought for it. Like the chronicle it outlives every game. */
export class RoomStore {
  private readonly storage: KeyValueStorage | null;
  private readonly key = 'garlic-girl:room';
  private data: RoomData;

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
    let text: string | null = null;
    try {
      text = storage?.getItem(this.key) ?? null;
    } catch {
      // The room starts empty.
    }
    this.data = parseRoom(text);
  }

  get room(): Readonly<RoomData> {
    return this.data;
  }

  owns(id: string): boolean {
    return this.data.owned.includes(id);
  }

  /** Furnishings out of sight. */
  get stored(): Furnishing[] {
    const placed = new Set(this.data.placed.map(({ id }) => id));
    return this.data.owned.filter((id) => !placed.has(id)).map(furnishing).filter((item) => item !== null);
  }

  /** Puts it in the room at once. False when it could not be saved: then nothing has changed. */
  add(id: string): boolean {
    const before = this.data;
    this.data = { ...before, owned: [...before.owned, id], placed: [...before.placed] };
    this.show(id);
    if (this.write()) return true;
    this.data = before;
    return false;
  }

  /** Takes back what `add` did. */
  remove(id: string, before: Readonly<RoomData>): void {
    if (!this.owns(id)) return;
    this.data = { ...before };
    this.write();
  }

  /** Takes a thing out of the box, or uses a finish. */
  put(id: string): void {
    this.show(id);
    this.write();
  }

  move(id: string, spot: Spot): void {
    this.data.placed = this.data.placed.map((placed) => (placed.id === id ? { id, ...spot } : placed));
  }

  raise(id: string): void {
    const found = this.data.placed.find((placed) => placed.id === id);
    if (found) this.data.placed = [...this.data.placed.filter((placed) => placed !== found), found];
  }

  hide(id: string): void {
    this.data.placed = this.data.placed.filter((placed) => placed.id !== id);
    this.write();
  }

  /** Back to the bare walls or floor. */
  clear(kind: 'wallpaper' | 'flooring'): void {
    this.data[kind] = null;
    this.write();
  }

  write(): boolean {
    try {
      if (!this.storage) return false;
      this.storage.setItem(this.key, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  private show(id: string): void {
    const item = furnishing(id);
    if (item) {
      if (this.data.placed.every((placed) => placed.id !== id)) this.data.placed.push({ id, ...firstSpot(item, this.data.placed.length) });
      return;
    }
    const chosen = finish(id);
    if (chosen) this.data[chosen.kind] = id;
  }
}
