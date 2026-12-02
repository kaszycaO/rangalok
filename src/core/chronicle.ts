import type { Choices } from '../story/types';

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Scenes ever seen, with the latest answers, books read and recipes found. Outlives every game, so it is kept apart from the save. */
export class Chronicle {
  private readonly storage: KeyValueStorage | null;
  private readonly key = 'garlic-girl:chronicle';
  private readonly scenes: Record<string, Choices> = {};
  private readonly books = new Set<string>();
  private readonly recipes = new Set<string>();

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
    try {
      const value: unknown = JSON.parse(storage?.getItem(this.key) ?? 'null');
      if (!isRecord(value) || !isRecord(value['scenes'])) return;
      for (const [set, ids] of [[this.books, value['books']], [this.recipes, value['recipes']]] as const) {
        if (Array.isArray(ids)) for (const id of ids) if (typeof id === 'string') set.add(id);
      }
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
    this.write();
  }

  hasBook(id: string): boolean {
    return this.books.has(id);
  }

  addBook(id: string): void {
    this.books.add(id);
    this.write();
  }

  hasRecipe(id: string): boolean {
    return this.recipes.has(id);
  }

  addRecipe(id: string): void {
    this.recipes.add(id);
    this.write();
  }

  private write(): void {
    try {
      this.storage?.setItem(this.key, JSON.stringify({ scenes: this.scenes, books: [...this.books], recipes: [...this.recipes] }));
    } catch {
      // It still works until the page closes.
    }
  }
}
