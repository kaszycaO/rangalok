import type { Choices } from '../story/types';

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Scenes ever seen, with the latest answers. Outlives every game, so it is kept apart from the save. */
export class Chronicle {
  private readonly storage: KeyValueStorage | null;
  private readonly key = 'garlic-girl:chronicle';
  private readonly scenes: Record<string, Choices> = {};

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
    try {
      const value: unknown = JSON.parse(storage?.getItem(this.key) ?? 'null');
      if (!isRecord(value) || !isRecord(value['scenes'])) return;
      for (const [id, choices] of Object.entries(value['scenes'])) {
        if (isRecord(choices) && Object.values(choices).every((choice) => typeof choice === 'string')) {
          this.scenes[id] = choices as Choices;
        }
      }
    } catch {
      // A damaged chronicle starts over.
    }
  }

  hasScene(id: string): boolean {
    return Object.hasOwn(this.scenes, id);
  }

  choicesOf(id: string): Choices {
    return this.scenes[id] ?? {};
  }

  addScene(id: string, choices: Choices): void {
    this.scenes[id] = { ...choices };
    try {
      this.storage?.setItem(this.key, JSON.stringify({ scenes: this.scenes }));
    } catch {
      // It still works until the page closes.
    }
  }
}
