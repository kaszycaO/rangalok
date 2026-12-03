import type { DatabaseSync } from 'node:sqlite';
import { randomCode } from './secrets.ts';

const CODE_LENGTH = 10;

/** Works once. */
export function createInvite(db: DatabaseSync, note: string, admin: boolean, code = randomCode(CODE_LENGTH)): string {
  db.prepare('INSERT INTO invites (code, note, admin, created_at) VALUES (?, ?, ?, ?)').run(code, note, admin ? 1 : 0, Date.now());
  return code;
}
