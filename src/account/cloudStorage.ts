import { ApiError, type Profile, type Send, type State } from './api';
import type { LastAccount } from './lastAccount';

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Kept with the account; by the name used on the server. Settings stay with the device. */
export const CLOUD_KEYS = {
  save: 'garlic-girl:save',
  chronicle: 'garlic-girl:chronicle',
  achievements: 'garlic-girl:achievements',
  room: 'garlic-girl:room',
  drawings: 'garlic-girl:drawings',
  records: 'garlic-girl:records',
  /** Postacie of Fale: projects and shades (docs/Fale-multiplayer.md §2.1). */
  characters: 'garlic-girl:characters',
} as const;

const META_KEY = 'garlic-girl:cloud';
const STASH_KEY = 'garlic-girl:cloud-stash:';
const PUSH_DELAY = 400;
const RETRY_DELAY = 15_000;
const MAX_WRITES = 20;
/** Answers that sending the same again will not change: it waits for the next change instead of trying every 15 s. */
const REFUSALS = new Set(['bad-request', 'too-large']);

interface Meta {
  account: number;
  /** The server's state the local one began with. */
  revision: number;
  /** Counts changes not sent yet. */
  changes: number;
  /** Sent, but not confirmed: the answer may get lost. */
  writes: string[];
}

const newWriteId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export type SyncResult = 'ready' | 'conflict';

function isMeta(value: unknown): value is Meta {
  if (typeof value !== 'object' || value === null) return false;
  const { account, revision, changes, writes } = value as Record<string, unknown>;
  return [account, revision, changes].every(Number.isSafeInteger) && Array.isArray(writes);
}

const parse = (text: string | null): unknown => {
  try {
    return JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
};

function memoryStorage(): KeyValueStorage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

/** The account as this browser last knew it, for a start without a connection; null when her game is not here. */
export function localProfile(local: KeyValueStorage | null, account: LastAccount | null): Profile | null {
  const meta = parse(local?.getItem(META_KEY) ?? null);
  if (!account || !isMeta(meta) || meta.account !== account.id) return null;
  return { ...account, revision: meta.revision, lastWrite: null, state: {} };
}

/** Browser storage whose game data follow the account to the server. The local copy keeps the game going without a connection. */
export class CloudStorage {
  private readonly local: KeyValueStorage;
  private readonly send: Send;
  private readonly profile: Profile;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sending = false;
  private stopped = false;
  private offline = false;
  /** Why the server refused the last write, until one goes through. */
  private refusal: string | null = null;
  /** Called when a game started without a connection has reached the server; it may have turned out outdated. */
  onConnected: () => void = () => {};

  constructor(local: KeyValueStorage | null, send: Send, profile: Profile) {
    this.local = local ?? memoryStorage();
    this.send = send;
    this.profile = profile;
  }

  /** Saving is no longer possible until the page signs in again: the state or the session has changed elsewhere. */
  get outdated(): boolean {
    return this.stopped;
  }

  /** The server refused the last write: kept here, it goes again with the next change. */
  get refused(): boolean {
    return this.refusal !== null;
  }

  /** Started without a connection, and the server has not answered yet. */
  get disconnected(): boolean {
    return this.offline;
  }

  /** Plays on with the local copy of a profile from localProfile(); the server is asked again until it answers. */
  openOffline(): void {
    this.offline = true;
    this.schedule(RETRY_DELAY);
  }

  /** Brings the local copy and the server together; a conflict needs the player's decision. */
  async open(): Promise<SyncResult> {
    const meta = this.meta();
    const { id, revision } = this.profile;
    if (meta && meta.account !== id) {
      this.leave(meta);
      return this.open();
    }
    if (!meta) {
      // Played before accounts existed.
      if (Object.keys(this.state()).length === 0) return this.useServer();
      return revision === 0 ? this.useLocal() : 'conflict';
    }
    if (meta.revision === revision) {
      if (meta.changes > 0) await this.push();
      return 'ready';
    }
    if (this.adopt(meta, this.profile)) {
      await this.push();
      return 'ready';
    }
    return meta.changes === 0 ? this.useServer() : 'conflict';
  }

  useServer(): SyncResult {
    this.write(this.profile.state);
    this.setMeta({ account: this.profile.id, revision: this.profile.revision, changes: 0, writes: [] });
    return 'ready';
  }

  async useLocal(): Promise<SyncResult> {
    this.setMeta({ account: this.profile.id, revision: this.profile.revision, changes: 1, writes: [] });
    await this.push();
    return 'ready';
  }

  /** Changes not on the server yet. */
  get pending(): boolean {
    return (this.meta()?.changes ?? 0) > 0;
  }

  getItem(key: string): string | null {
    return this.local.getItem(key);
  }

  setItem(key: string, value: string): void {
    const meta = this.meta();
    // Another tab has signed in to another account: its data must not change.
    if (meta?.account !== this.profile.id) {
      this.stopped = true;
      throw new Error('signed out');
    }
    this.local.setItem(key, value);
    this.setMeta({ ...meta, changes: meta.changes + 1 });
    this.schedule(PUSH_DELAY);
  }

  /** Sends what is waiting. */
  async push(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.offline && !(await this.connect())) return;
    const meta = this.meta();
    if (this.sending || this.stopped || !meta || meta.account !== this.profile.id || meta.changes === 0) return;
    this.sending = true;
    const write = newWriteId();
    this.setMeta({ ...meta, writes: [...meta.writes, write].slice(-MAX_WRITES) });
    try {
      const { revision } = await this.send<{ revision: number }>('PUT', 'state', { revision: meta.revision, write, state: this.state() });
      const now = this.meta();
      if (now?.account === this.profile.id) this.setMeta({ ...now, revision, changes: Math.max(0, now.changes - meta.changes), writes: [] });
      this.refusal = null;
    } catch (error) {
      const code = error instanceof ApiError ? error.code : '';
      if (code === 'conflict') await this.resolveConflict();
      if (code === 'signed-out') this.stopped = true;
      if (REFUSALS.has(code)) {
        this.refusal = code;
        console.warn(`The server refused the save: ${code}`);
        return;
      }
      if (!this.stopped) this.schedule(code === 'conflict' ? PUSH_DELAY : RETRY_DELAY);
      return;
    } finally {
      this.sending = false;
    }
    if ((this.meta()?.changes ?? 0) > 0) this.schedule(0);
  }

  /** The first answer after a start without a connection: was the game played elsewhere meanwhile? */
  private async connect(): Promise<boolean> {
    if (this.sending || this.stopped) return false;
    this.sending = true;
    try {
      await this.resolveConflict(true);
    } finally {
      this.sending = false;
    }
    if (this.offline) this.schedule(RETRY_DELAY);
    else this.onConnected();
    return !this.offline && !this.stopped;
  }

  /** The server may hold an earlier write of this browser, whose answer was lost. */
  private async resolveConflict(starting = false): Promise<void> {
    try {
      const profile = await this.send<Profile>('GET', 'me');
      this.offline = false;
      const meta = this.meta();
      if (meta?.account !== profile.id || (meta.revision !== profile.revision && !this.adopt(meta, profile))) this.stopped = true;
    } catch (error) {
      const code = error instanceof ApiError ? error.code : '';
      // A start without a connection waits also for a server in trouble; only the end of the session stops it.
      if (code === 'offline' || (starting && code !== 'signed-out')) return;
      this.offline = false;
      this.stopped = true;
    }
  }

  /** Continues from this browser's own write; what it has changed since then is still to be sent. */
  private adopt(meta: Meta, { revision, lastWrite }: Profile): boolean {
    if (lastWrite === null || !meta.writes.includes(lastWrite)) return false;
    this.setMeta({ ...meta, revision, changes: Math.max(1, meta.changes), writes: [] });
    return true;
  }

  /** Sends what is waiting; true when nothing is left. */
  async flush(): Promise<boolean> {
    await this.push();
    return (this.meta()?.changes ?? 0) === 0;
  }

  private schedule(delay: number): void {
    // A pending retry must not hold back a new save.
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.push(), delay);
  }

  private state(): State {
    const entries = Object.entries(CLOUD_KEYS).map(([name, key]) => [name, parse(this.local.getItem(key))] as const);
    return Object.fromEntries(entries.filter(([, value]) => value !== null));
  }

  private write(state: State): void {
    for (const [name, key] of Object.entries(CLOUD_KEYS)) {
      const value = state[name];
      if (value === undefined || value === null) this.local.removeItem(key);
      else this.local.setItem(key, JSON.stringify(value));
    }
  }

  /** Puts another account's data away; unsent changes wait for its return. */
  private leave(meta: Meta): void {
    if (meta.changes > 0) this.local.setItem(STASH_KEY + meta.account, JSON.stringify({ meta, state: this.state() }));
    const key = STASH_KEY + this.profile.id;
    const stash = parse(this.local.getItem(key)) as { meta?: unknown; state?: State } | null;
    if (stash && isMeta(stash.meta) && stash.state) {
      this.write(stash.state);
      this.setMeta(stash.meta);
      this.local.removeItem(key);
    } else {
      this.useServer();
    }
  }

  private meta(): Meta | null {
    const value = parse(this.local.getItem(META_KEY));
    return isMeta(value) ? value : null;
  }

  private setMeta(meta: Meta): void {
    this.local.setItem(META_KEY, JSON.stringify(meta));
  }
}
