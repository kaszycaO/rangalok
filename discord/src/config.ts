import { readFileSync } from 'node:fs';

export type Access = 'open' | 'readonly' | 'private' | 'players';

export interface ChannelPlan {
  name: string;
  /** An existing channel to use, and to rename when its name differs. */
  id?: string;
  /** `open`: permissions stay as they are; `players`: only the role of players sees it. */
  access: Access;
  topic?: string;
}

export interface Layout {
  /** The channels the bot writes to, by name. */
  bot: { welcome: string; status: string; patchnotes: string; requests: string; alarms: string; team: string; records: string; bugs: string; reports: string };
  /** The roles the bot gives, by name: at an accepted request, and to those who want to be called to play. */
  roles: { player: string; team: string };
  categories: { name: string; channels: ChannelPlan[] }[];
  /** Ids of channels to hide in the category Archiwum. Nothing is ever deleted. */
  archive: string[];
}

export const readLayout = (): Layout => JSON.parse(readFileSync(new URL('../layout.json', import.meta.url), 'utf8')) as Layout;
export const readWelcome = (): string => readFileSync(new URL('../content/welcome.md', import.meta.url), 'utf8').trim();

export function readToken(): string {
  const token = process.env['DISCORD_TOKEN']?.trim();
  if (!token) throw new Error('Brak DISCORD_TOKEN. Skopiuj discord/.env.example do discord/.env i wklej token bota.');
  return token;
}

export const GAME_URL = (process.env['GAME_URL'] || 'https://reeja.store/garlic').replace(/\/$/, '');
export const PATCHNOTES_URL = process.env['PATCHNOTES_URL'] || `${GAME_URL}/patchnotes.json`;
