import type { DatabaseSync } from 'node:sqlite';
import { hashToken } from './secrets.ts';

export const COOKIE = 'garlic_session';

/** The session token in a Cookie header. */
export const cookieOf = (header: string | undefined): string | null =>
  (header ?? '').split(/;\s*/).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? null;

/** The account signed in with this Cookie header, if its session is still good and the account not blocked. */
export function signedIn(db: DatabaseSync, header: string | undefined): { id: number; nick: string } | null {
  const token = cookieOf(header);
  if (token === null) return null;
  const account = db
    .prepare('SELECT accounts.id, accounts.nick FROM sessions JOIN accounts ON accounts.id = account_id WHERE token = ? AND expires_at > ? AND blocked = 0')
    .get(hashToken(token), Date.now()) as { id: number; nick: string } | undefined;
  return account ?? null;
}
