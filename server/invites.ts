import type { DatabaseSync } from 'node:sqlite';
import { randomCode } from './secrets.ts';

const CODE_LENGTH = 10;

/** Works once. `storyLocked`: the account made with it has only Multiplayer. */
export function createInvite(db: DatabaseSync, note: string, admin: boolean, storyLocked = false, code = randomCode(CODE_LENGTH)): string {
  db.prepare('INSERT INTO invites (code, note, admin, created_at, story_locked) VALUES (?, ?, ?, ?, ?)').run(code, note, admin ? 1 : 0, Date.now(), storyLocked ? 1 : 0);
  return code;
}
