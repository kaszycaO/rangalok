import type { Profile } from './api';

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const KEY = 'garlic-girl:account';

/** Who is signed in on this device, for a start without a connection. Her game is kept by CloudStorage. */
export type LastAccount = Pick<Profile, 'id' | 'nick' | 'tag' | 'admin' | 'storyLocked'>;

export function rememberAccount(storage: KeyValueStorage | null, { id, nick, tag, admin, storyLocked }: LastAccount): void {
  try {
    storage?.setItem(KEY, JSON.stringify({ id, nick, tag, admin, storyLocked }));
  } catch {
    // Only a start without a connection needs it.
  }
}

export function forgetAccount(storage: KeyValueStorage | null): void {
  try {
    storage?.removeItem(KEY);
  } catch {
    // Storage is refused: nothing was remembered.
  }
}

export function lastAccount(storage: KeyValueStorage | null): LastAccount | null {
  try {
    const value = JSON.parse(storage?.getItem(KEY) ?? 'null') as Partial<LastAccount> | null;
    if (!value || !Number.isSafeInteger(value.id) || typeof value.nick !== 'string') return null;
    return { id: value.id!, nick: value.nick, tag: typeof value.tag === 'string' ? value.tag : value.nick, admin: value.admin === true, storyLocked: value.storyLocked === true };
  } catch {
    return null;
  }
}
