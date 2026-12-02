import type { ChapterList, Level } from './types.ts';
import { validateLevel } from './validate.ts';

export class LevelError extends Error {
  readonly details: string[];

  constructor(details: string[]) {
    super(details.join('\n'));
    this.details = details;
  }
}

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

export async function loadFirstLevelId(): Promise<string> {
  const { chapters } = (await fetchJson('levels/chapters.json')) as ChapterList;
  const id = chapters[0]?.levels[0];
  if (!id) throw new LevelError(['Rozdział nie ma jeszcze żadnego Poziomu.']);
  return id;
}
