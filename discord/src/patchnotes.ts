import { EmbedBuilder } from 'discord.js';

export interface PatchNote {
  /** Never changes: by it the bot knows what it has published. */
  id: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  notes: string[];
  /** Not ready yet: the bot passes over it. */
  draft?: boolean;
}

const DESCRIPTION = 4096;

export function parsePatchNotes(body: unknown): PatchNote[] {
  if (!Array.isArray(body)) throw new Error('patchnotes.json: ma być lista');
  return body.map((entry: Partial<PatchNote>, index) => {
    const { id, date, title, notes, draft } = entry ?? {};
    const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
    if (!isText(id) || !isText(title) || !isText(date) || Number.isNaN(Date.parse(date)) || !Array.isArray(notes) || notes.length === 0 || !notes.every(isText)) {
      throw new Error(`patchnotes.json: wpis ${isText(id) ? id : index + 1} musi mieć id, date (RRRR-MM-DD), title i notes`);
    }
    return { id, date, title, notes, draft: draft === true };
  });
}

/** Not published yet, the oldest first. */
export const unpublished = (all: PatchNote[], published: string[]): PatchNote[] =>
  all.filter(({ id, draft }) => !draft && !published.includes(id)).toSorted((a, b) => a.date.localeCompare(b.date));

export function patchNoteEmbed({ title, date, notes }: PatchNote, url: string): EmbedBuilder {
  let text = '';
  for (const note of notes) {
    const next = `${text}${text === '' ? '' : '\n'}- ${note}`;
    if (next.length > DESCRIPTION - 2) {
      text += '\n…';
      break;
    }
    text = next;
  }
  const [year, month, day] = date.split('-');
  return new EmbedBuilder().setTitle(`🧄 ${title}`.slice(0, 256)).setURL(`${url}/`).setColor(0x3a0f35).setDescription(text).setFooter({ text: `${day}.${month}.${year}` });
}

/** Null when there is nothing published at that address yet. */
export async function fetchPatchNotes(url: string, get: typeof fetch = fetch): Promise<PatchNote[] | null> {
  const response = await get(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return parsePatchNotes(await response.json());
}
