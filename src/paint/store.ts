import { isDrawing, type Drawing } from './drawing.ts';

/** The newest are kept; a drawing takes about 1 KB of the account. */
export const MAX_DRAWINGS = 24;

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Takes what is usable: storage may be damaged or edited. */
export function parseDrawings(text: string | null): Drawing[] {
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    return Array.isArray(value) ? value.filter(isDrawing).slice(-MAX_DRAWINGS) : [];
  } catch {
    return [];
  }
}

/** Lomdi's paintings, oldest first. Like the room they outlive every game. */
export class DrawingStore {
  private readonly storage: KeyValueStorage | null;
  private readonly key = 'garlic-girl:drawings';
  private data: Drawing[];

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
    let text: string | null = null;
    try {
      text = storage?.getItem(this.key) ?? null;
    } catch {
      // No drawings yet.
    }
    this.data = parseDrawings(text);
  }

  get all(): readonly Drawing[] {
    return this.data;
  }

  /** False when it could not be saved: then nothing has changed. */
  add(drawing: Drawing): boolean {
    const before = this.data;
    this.data = [...before, drawing].slice(-MAX_DRAWINGS);
    try {
      if (!this.storage) throw new Error('no storage');
      this.storage.setItem(this.key, JSON.stringify(this.data));
      return true;
    } catch {
      this.data = before;
      return false;
    }
  }
}
