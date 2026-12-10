import { fileOf, parseDocument } from './district';
import type { EditorDoc } from './kinds';

/** Poziomy and Dzielnice saved in the editor, in this browser, so that work goes on without exporting a file each time. */
export interface SavedLevel {
  /** Where it is kept: a Poziom and a Dzielnica may share an id. */
  key: string;
  id: string;
  name: string;
  district: boolean;
  /** Milliseconds since the epoch. */
  savedAt: number;
}

const PREFIX = 'garlic-girl:editor-saved:';
const DISTRICT_PREFIX = `${PREFIX}dzielnica:`;

/** Saving a document with the same kind and id replaces it. */
export const savedKeyOf = (doc: EditorDoc): string => (doc.district ? DISTRICT_PREFIX : PREFIX) + doc.id;

interface Entry {
  savedAt: number;
  doc: EditorDoc;
}

function read(key: string): Entry | null {
  try {
    const entry = JSON.parse(localStorage.getItem(key) ?? 'null') as { savedAt?: unknown; level?: unknown } | null;
    const { doc } = parseDocument(entry?.level);
    return entry && doc && typeof entry.savedAt === 'number' ? { savedAt: entry.savedAt, doc } : null;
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
    if (entry) found.push({ key, id: entry.doc.id, name: entry.doc.name, district: entry.doc.district === true, savedAt: entry.savedAt });
  }
  return found.sort((a, b) => b.savedAt - a.savedAt);
}

export const loadSaved = (key: string): EditorDoc | null => read(key)?.doc ?? null;

export function saveLevel(doc: EditorDoc, now = Date.now()): boolean {
  try {
    localStorage.setItem(savedKeyOf(doc), JSON.stringify({ savedAt: now, level: fileOf(doc) }));
    return true;
  } catch {
    return false;
  }
}

export function removeSaved(key: string): void {
  localStorage.removeItem(key);
}
