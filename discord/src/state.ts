/** What the bot remembers between starts. */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

export type Request = { state: 'waiting' } | { state: 'approved'; code: string } | { state: 'rejected' };

interface Data {
  /** Ids of the messages the bot keeps up to date. */
  messages: Record<string, string>;
  /** Ids of patch notes already on the channel. */
  published: string[];
  /** By the id of the Discord user. */
  requests: Record<string, Request>;
}

export class State {
  readonly data: Data;
  private readonly path: string;

  constructor(path: string) {
    this.path = path;
    this.data = { messages: {}, published: [], requests: {} };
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
