/** What the bot remembers between starts. */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Seen } from './game.ts';
import type { Call } from './team.ts';

/** `role`: the player has got the role of players. */
export type Request = { state: 'waiting' } | { state: 'approved'; code: string; role?: true } | { state: 'rejected' };

interface Data {
  /** Ids of the messages the bot keeps up to date. */
  messages: Record<string, string>;
  /** Ids of patch notes already on the channel. */
  published: string[];
  /** By the id of the Discord user. */
  requests: Record<string, Request>;
  /** Parts of the game that are down, and since when: the admin knows of them. */
  down: Record<string, number>;
  /** Calls for a team whose messages are still kept up to date. */
  calls: Call[];
  /** The last results looked at; missing before the first start with records. */
  seen?: Seen;
}

export class State {
  readonly data: Data;
  private readonly path: string;

  constructor(path: string) {
    this.path = path;
    this.data = { messages: {}, published: [], requests: {}, down: {}, calls: [] };
    try {
      Object.assign(this.data, JSON.parse(readFileSync(path, 'utf8')) as Data);
    } catch (error) {
      // A damaged file must stop the bot: starting from nothing would publish everything again.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  save(): void {
    writeFileSync(`${this.path}.new`, JSON.stringify(this.data, null, 2));
    renameSync(`${this.path}.new`, this.path);
  }
}
