import type { Chronicle } from './chronicle';
import type { Story } from '../story/types';
// Run by tools/full-progress.ts under Node too: imports of values name their files.
import { answersKnown } from '../story/choices.ts';

export interface Achievement {
  title: string;
  hint: string;
  /** Its hint is hidden until it is earned. */
  secret?: boolean;
  /** Earned by seeing this scene. */
  scene?: string;
  /** Earned by defeating every vampire of this chapter, by id, in one game. */
  chapter?: string;
  /** Earned by lighting every lamp in every level of this chapter, by id. */
  lamps?: string;
}

/** Ids are stored: do not change them. */
export const ACHIEVEMENTS = {
  burnout: { title: 'Co Cię nie zabije…', hint: 'Zgódź się o jeden raz za dużo.', secret: true, scene: 'P-08' },
  refusal: { title: 'Nie znaczy nie', hint: 'Odmów Izabeli.', scene: 'P-07' },
  balance: { title: 'Równowaga', hint: 'Postaw granicę, zanim będzie za późno.', secret: true, scene: 'P-09' },
  flawless: { title: 'Bez poprawek', hint: 'Ukończ Poziom bez straty życia.' },
  brushes: { title: 'Pełny piórnik', hint: 'Zbierz wszystkie Pędzle w Poziomie.' },
  combo: { title: 'Po głowach do celu', hint: 'Pokonaj Kołkami dwa wampiry w jednym skoku.' },
  breath: { title: 'Podwójny sos czosnkowy', hint: 'Pokonaj dwa wampiry jednym Czosnkowym oddechem.' },
  books: { title: 'Mól książkowy', hint: 'Przeczytaj wszystkie Książki.' },
  recipes: { title: 'Książka kucharska Hulii Nowak', hint: 'Zdobądź od Hulii wszystkie Przepisy.' },
  firstTerm: { title: 'Zaliczone w pierwszym terminie', hint: 'Ukończ Poziom z Bossem bez straty życia.' },
  modestHoli: { title: 'Kameralna impreza', hint: 'Zobacz małe Holi.', scene: 'B-08' },
  grandHoli: { title: 'Wielkie Holi', hint: 'Zobacz wielkie Holi.', scene: 'B-07' },
  friends: { title: 'Dusza towarzystwa', hint: 'Ukończ Rozdział, gdy lubią Cię wszyscy poza Izabelą.' },
  critic: { title: 'Ostra recenzja', hint: 'Zrób sobie wroga z kogoś, kto nim nie był.', secret: true },
  classic: { title: 'Stara szkoła', hint: 'Ukończ Rozdział w Trybie Klasycznym.' },
  reality: { title: 'Witaj w rzeczywistości', hint: 'Ukończ Rozdział. Odblokowuje Tryb Rzeczywisty.' },
  colorsI: { title: 'Wszystkie kolory', hint: 'Przywróć wszystkie kolory Rozdziału I: pokonaj w jednej grze każdego jego wampira.', chapter: 'rozdzial-1' },
  realist: { title: 'Bez taryfy ulgowej', hint: 'Ukończ Rozdział w Trybie Rzeczywistym.' },
  lampsI: { title: 'Pełna iluminacja', hint: 'Zapal wszystkie trzy lampki diya w każdym Poziomie Rozdziału I.', lamps: 'rozdzial-1' },
  paths: { title: 'Wszystkie drogi', hint: 'Poznaj każdą Odpowiedź w fabule.', secret: true },
} satisfies Record<string, Achievement>;

export type AchievementId = keyof typeof ACHIEVEMENTS;
export const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS) as AchievementId[];
export const achievement = (id: AchievementId): Achievement => ACHIEVEMENTS[id];

/** Real mode opens after the first chapter; earlier games proved it with these. */
export const opensRealMode = (has: (id: AchievementId) => boolean): boolean =>
  (['reality', 'classic', 'modestHoli', 'grandHoli'] as const).some(has);

const all = (ids: readonly string[], has: (id: string) => boolean): boolean => ids.length > 0 && ids.every(has);

/** Those the chronicle proves, also from before achievements existed. */
export function provenBy(chronicle: Chronicle, story: Pick<Story, 'books' | 'recipes' | 'scenes' | 'chapters'>): AchievementId[] {
  const { books = {}, recipes = {} } = story;
  return ACHIEVEMENT_IDS.filter((id) => {
    if (id === 'paths') {
      const { have, need } = answersKnown(story, (choice) => chronicle.answersOf(choice));
      return need > 0 && have >= need;
    }
    if (id === 'books') return all(Object.keys(books), (book) => chronicle.hasBook(book));
    if (id === 'recipes') return all(Object.keys(recipes), (recipe) => chronicle.hasRecipe(recipe));
    const { scene } = achievement(id);
    return scene !== undefined && chronicle.hasScene(scene);
  });
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Earned achievements. Like the chronicle they outlive every game. */
export class Achievements {
  private readonly storage: KeyValueStorage | null;
  private readonly key = 'garlic-girl:achievements';
  private readonly earned = new Set<AchievementId>();

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
    try {
      const value: unknown = JSON.parse(storage?.getItem(this.key) ?? 'null');
      if (Array.isArray(value)) for (const id of ACHIEVEMENT_IDS) if (value.includes(id)) this.earned.add(id);
    } catch {
      // A damaged list starts over.
    }
  }

  has(id: AchievementId): boolean {
    return this.earned.has(id);
  }

  /** Returns those that are new. */
  earn(ids: readonly AchievementId[]): AchievementId[] {
    const fresh = [...new Set(ids)].filter((id) => !this.earned.has(id));
    if (fresh.length === 0) return [];
    for (const id of fresh) this.earned.add(id);
    try {
      this.storage?.setItem(this.key, JSON.stringify([...this.earned]));
    } catch {
      // It still works until the page closes.
    }
    return fresh;
  }
}
