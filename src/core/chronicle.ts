import type { Choices, Lasting } from '../story/types';

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Scenes ever seen, with the latest answers, every answer ever given, books read, recipes found and chapters finished. Outlives every game, so it is kept apart from the save. */
export class Chronicle {
  private readonly storage: KeyValueStorage | null;
  private readonly key = 'garlic-girl:chronicle';
  private readonly scenes: Record<string, Choices> = {};
  private readonly books = new Set<string>();
  private readonly recipes = new Set<string>();
  /** Chapters finished in any game: each gives its colour for good. */
  private readonly chapters = new Set<string>();
  /** Option ids by choice id, from every game. */
  private readonly answers = new Map<string, Set<string>>();
  /** Relations of lasting characters as the latest game left them. */
  private relations: Record<string, number> = {};

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
    try {
      const value: unknown = JSON.parse(storage?.getItem(this.key) ?? 'null');
      if (!isRecord(value) || !isRecord(value['scenes'])) return;
      for (const [set, ids] of [[this.books, value['books']], [this.recipes, value['recipes']], [this.chapters, value['chapters']]] as const) {
        if (Array.isArray(ids)) for (const id of ids) if (typeof id === 'string') set.add(id);
      }
      for (const [id, choices] of Object.entries(value['scenes'])) {
        if (isRecord(choices) && Object.values(choices).every((choice) => typeof choice === 'string')) {
          this.scenes[id] = choices as Choices;
        }
      }
      if (isRecord(value['relations'])) {
        for (const [id, relation] of Object.entries(value['relations'])) if (Number.isSafeInteger(relation)) this.relations[id] = relation as number;
      }
      if (isRecord(value['answers'])) {
        for (const [choice, options] of Object.entries(value['answers'])) {
          if (Array.isArray(options)) for (const option of options) if (typeof option === 'string') this.remember(choice, option);
        }
      }
      // Chronicles from before every answer was kept know at least the latest ones.
      for (const choices of Object.values(this.scenes)) for (const [choice, option] of Object.entries(choices)) this.remember(choice, option);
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
    for (const [choice, option] of Object.entries(choices)) this.remember(choice, option);
    this.write();
  }

  /** Every answer ever given to this choice. */
  answersOf(choice: string): ReadonlySet<string> {
    return this.answers.get(choice) ?? new Set();
  }

  addAnswer(choice: string, option: string): void {
    this.remember(choice, option);
    this.write();
  }

  private remember(choice: string, option: string): void {
    const options = this.answers.get(choice) ?? new Set<string>();
    options.add(option);
    this.answers.set(choice, options);
  }

  /** What a new game begins with for the lasting characters. */
  get lasting(): Lasting {
    return { ...this.relations };
  }

  setLasting(relations: Lasting): void {
    if (Object.entries(relations).every(([id, value]) => this.relations[id] === value)) return;
    Object.assign(this.relations, relations);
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

  hasChapter(id: string): boolean {
    return this.chapters.has(id);
  }

  addChapter(id: string): void {
    if (this.chapters.has(id)) return;
    this.chapters.add(id);
    this.write();
  }

  private write(): void {
    try {
      this.storage?.setItem(this.key, JSON.stringify({
          scenes: this.scenes,
          books: [...this.books],
          recipes: [...this.recipes],
          chapters: [...this.chapters],
          answers: Object.fromEntries([...this.answers].map(([choice, options]) => [choice, [...options]])),
          relations: this.relations,
        }));
    } catch {
      // It still works until the page closes.
    }
  }
}
