import type { Level } from '../level/types';
import { parseLevel } from '../level/validate';

/** Levels saved in the editor, in this browser, so that work goes on without exporting a file each time. */
export interface SavedLevel {
  id: string;
  name: string;
  /** Milliseconds since the epoch. */
  savedAt: number;
}

const PREFIX = 'garlic-girl:editor-saved:';

interface Entry {
  savedAt: number;
  level: Level;
}

function read(key: string): Entry | null {
  try {
    const entry = JSON.parse(localStorage.getItem(key) ?? 'null') as Entry | null;
    const { level } = parseLevel(entry?.level);
    return entry && level && typeof entry.savedAt === 'number' ? { savedAt: entry.savedAt, level } : null;
  } catch {
    return null;
  }
}

/** The newest first. */
export function listSaved(): SavedLevel[] {
  const found: SavedLevel[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(PREFIX)) continue;
    const entry = read(key);
    if (entry) found.push({ id: entry.level.id, name: entry.level.name, savedAt: entry.savedAt });
  }
  return found.sort((a, b) => b.savedAt - a.savedAt);
}

export const loadSaved = (id: string): Level | null => read(PREFIX + id)?.level ?? null;

/** Saved under its id: saving a level with the same id replaces it. */
export function saveLevel(level: Level, now = Date.now()): boolean {
  try {
    localStorage.setItem(PREFIX + level.id, JSON.stringify({ savedAt: now, level }));
    return true;
  } catch {
    return false;
  }
}

export function removeSaved(id: string): void {
  localStorage.removeItem(PREFIX + id);
}
