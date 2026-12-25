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
  /** Earned in Fale or in a Wyprawa, see fale/rewards and wyprawa/rewards. */
  fale?: boolean;
  /** Counts every chapter: held back while the game still lacks some of them (GAME_COMPLETE). */
  wholeGame?: boolean;
}

/** All chapters are in the game. Until then achievements with `wholeGame` cannot be earned. */
export const GAME_COMPLETE = false;

/** Hunters to save for „Ratowniczka”, in all games together. */
export const RESCUES = 10;

/** Ids are stored: do not change them. */
export const ACHIEVEMENTS = {
  burnout: { title: 'Co Cię nie zabije…', hint: 'Zgódź się o jeden raz za dużo.', secret: true, scene: 'P-08' },
  refusal: { title: 'Nie znaczy nie', hint: 'Odmów Izabeli.', scene: 'P-07' },
  balance: { title: 'Równowaga', hint: 'Postaw granicę, zanim będzie za późno.', secret: true, scene: 'P-09' },
  flawless: { title: 'Bez poprawek', hint: 'Ukończ Poziom bez straty życia.' },
  brushes: { title: 'Pełny piórnik', hint: 'Zbierz wszystkie Pędzle w Poziomie.' },
  combo: { title: 'Po głowach do celu', hint: 'Pokonaj Kołkami dwa wampiry w jednym skoku.' },
  breath: { title: 'Podwójny sos czosnkowy', hint: 'Pokonaj dwa wampiry jednym Czosnkowym oddechem.' },
  books: { title: 'Mól książkowy', hint: 'Przeczytaj wszystkie Książki.', wholeGame: true },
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
  paths: { title: 'Wszystkie drogi', hint: 'Poznaj każdą Odpowiedź w fabule.', secret: true, wholeGame: true },
  modestDiwali: { title: 'Rząd lampek', hint: 'Zobacz małe Diwali.', scene: 'R2-B-08' },
  grandDiwali: { title: 'Wielkie Diwali', hint: 'Zobacz wielkie Diwali.', scene: 'R2-B-07' },
  rescuer: { title: 'Ratowniczka', hint: `Uratuj ${RESCUES} Łowców przed wampirami.` },
  colorsII: { title: 'Wszystkie wspomnienia', hint: 'Pokonaj w jednej grze każdego wampira Rozdziału II.', chapter: 'rozdzial-2' },
  lampsII: { title: 'Święto świateł', hint: 'Zapal wszystkie trzy lampki diya w każdym Poziomie Rozdziału II.', lamps: 'rozdzial-2' },
  nobodyLeft: { title: 'Nikt nie został w tyle', hint: 'Doprowadź Pochód od pierwszego Przystanku do celu tak, żeby wampiry nie wyssały nikogo.' },
  /** For the fight with Blue Prince in the blue chapter; listed now so that the list stays stable. */
  brokenHeart: { title: 'Rozdarte serce', hint: 'Odpowiadaj Bechehrze zawsze najchłodniej, w obu Rozdziałach.', secret: true },
  // Fale (docs/Fale-multiplayer.md §15.2).
  faleShift: { title: 'Pierwsza zmiana', hint: 'Przetrwaj Falę 5 w Falach.', fale: true },
  faleGuard: { title: 'Bazarowa straż', hint: 'Przetrwaj Falę 20 w Falach.', fale: true },
  faleAngel: { title: 'Anioł stróż', hint: 'Wskrześ w Falach 50 graczy, łącznie.', fale: true },
  faleWolf: { title: 'Samotna wilczyca', hint: 'Przetrwaj Falę 15 w Falach solo.', fale: true },
  faleGambler: { title: 'Szczęśliwy los', hint: 'Wylosuj Legendarne Ulepszenie u Ulicznego artysty.', fale: true },
  faleHand: { title: 'Niewidzialna ręka', hint: 'Wskrześ gracza pod Zniknięciem, gdy obok są 3 wampiry.', fale: true },
  faleCanvas: { title: 'Puste płótno', hint: 'Wylosuj „nic” 3 razy w jednym meczu Fal.', fale: true },
  faleEdge: { title: 'Na krawędzi', hint: 'Wstań z Cebuli 5 razy w jednym meczu Fal.', fale: true },
  faleCursed: { title: 'Przeklęta', hint: 'Ukończ Falę 15 z 3 Klątwami.', fale: true },
  faleFour: { title: 'Cała czwórka', hint: 'Przetrwaj Falę 10 w co najmniej 4 osoby, zanim ktoś zostanie Wyłączony.', fale: true },
  faleZones: { title: 'Dzielnica bez tajemnic', hint: 'Otwórz wszystkie Strefy przed Falą 10.', fale: true },
  faleClosed: { title: 'Za zamkniętymi drzwiami', hint: 'Przetrwaj Falę 15, nie otwierając żadnej Strefy.', fale: true },
  // The Wyprawa (docs/Wyprawa-multiplayer.md).
  runFirst: { title: 'Pierwsza podróż', hint: 'Ukończ pierwszą Krainę w Wyprawie.', fale: true },
  runAudience: { title: 'Audiencja u Rani', hint: 'Pokonaj Rani Izabelę w Wyprawie.', fale: true },
  runSolo: { title: 'Bez paszportu', hint: 'Pokonaj Rani Izabelę w Wyprawie solo.', fale: true },
  runLap: { title: 'Jeszcze jedna rundka', hint: 'Ukończ drugą Pętlę Wyprawy.', fale: true },
  runTax: { title: 'Zwrot podatku', hint: 'Pokonaj Poborcę Barw, zanim komukolwiek zabierze Pędzle.', fale: true },
  runCursed: { title: 'Z klątwą na ty', hint: 'Pokonaj Rani Izabelę w Wyprawie, mając 3 Klątwy.', fale: true },
  runExpress: { title: 'Ekspresem', hint: 'Pokonaj Rani Izabelę w Wyprawie w mniej niż 25 minut.', fale: true },
  runCollector: { title: 'Kolekcjoner', hint: 'Miej w Wyprawie 20 Znalezisk naraz.', fale: true },
} satisfies Record<string, Achievement>;

export type AchievementId = keyof typeof ACHIEVEMENTS;
export const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS) as AchievementId[];
export const achievement = (id: AchievementId): Achievement => ACHIEVEMENTS[id];

/** Cannot be earned yet: it waits for the last chapter. */
export const heldBack = (id: AchievementId, complete = GAME_COMPLETE): boolean => !complete && (achievement(id).wholeGame ?? false);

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

  /** Adds to a count kept with the achievements, e.g. of hunters saved, and returns it. */
  tally(name: string, by = 1): number {
    const key = `${this.key}:${name}`;
    const now = (Number(this.storage?.getItem(key)) || 0) + by;
    try {
      this.storage?.setItem(key, String(now));
    } catch {
      // It still counts until the page closes.
    }
    return now;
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
