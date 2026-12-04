import type { Chapter, ChapterList, Level } from './types.ts';
import { parseLevel, validateLevel } from './validate.ts';

export class LevelError extends Error {
  readonly details: string[];

  constructor(details: string[]) {
    super(details.join('\n'));
    this.details = details;
  }
}

/** Address of the level being tested from the editor. */
export const TEST_LEVEL = '@editor';
export const TEST_LEVEL_KEY = 'garlic-girl:editor-test';

/** The level handed over by the editor in the same browser. */
export function loadTestLevel(): Level {
  let input: unknown;
  try {
    input = JSON.parse(localStorage.getItem(TEST_LEVEL_KEY) ?? 'null');
  } catch {
    input = null;
  }
  if (input === null) throw new LevelError(['Otwórz planszę w edytorze i wybierz „Testuj”.']);
  // Mistakes a designer may want to see in action are allowed here.
  const { level, errors } = parseLevel(input);
  if (!level) throw new LevelError(errors);
  if (!isPlayable(level)) throw new LevelError(['Plansza nie ma Startu.']);
  return level;
}

/** The least a level needs to be started. */
export const isPlayable = (level: Level): boolean => level.main.objects.some(({ type }) => type === 'start');

async function fetchJson(path: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path);
  } catch {
    throw new LevelError(['Brak połączenia z serwerem.']);
  }
  if (!response.ok) throw new LevelError([`Nie znaleziono ${path} (${response.status}).`]);
  try {
    return await response.json();
  } catch {
    throw new LevelError([`${path} nie jest poprawnym plikiem JSON.`]);
  }
}

export async function loadLevel(id: string): Promise<Level> {
  const { level, errors } = validateLevel(await fetchJson(`levels/${encodeURIComponent(id)}.json`));
  if (!level) throw new LevelError(errors);
  return level;
}

/** Every level in the game, for the editor. */
export async function loadLevelIds(base = ''): Promise<string[]> {
  const { chapters, other = [] } = (await fetchJson(`${base}levels/chapters.json`)) as ChapterList;
  return [...chapters.flatMap(({ prologue, levels }) => [...(prologue ? [prologue] : []), ...levels]), ...other];
}

/** Every chapter in play order, also those still to come, for the menu. */
export async function loadAllChapters(base = ''): Promise<Chapter[]> {
  return ((await fetchJson(`${base}levels/chapters.json`)) as ChapterList).chapters;
}

/** Chapters in play order, each with at least one level. */
export async function loadChapters(base = ''): Promise<Chapter[]> {
  const { chapters } = (await fetchJson(`${base}levels/chapters.json`)) as ChapterList;
  const ready = chapters.filter(({ levels }) => levels.length > 0);
  if (ready.length === 0) throw new LevelError(['Rozdział nie ma jeszcze żadnego Poziomu.']);
  return ready;
}
