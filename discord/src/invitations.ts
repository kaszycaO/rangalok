/** Invitation codes in the database of the game, the same as from its admin panel. */
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../server/db.ts';
import { createInvite } from '../../server/invites.ts';

export interface Invitations {
  create: (note: string) => string;
  /** `gone`: deleted in the admin panel. */
  look: (code: string) => 'open' | 'used' | 'gone';
}

export function openInvitations(path: string): Invitations {
  const db: DatabaseSync = openDatabase(path);
  return {
    // Never an admin's, and only Multiplayer: an admin may give the Fabuła later, in the admin panel.
    create: (note) => createInvite(db, note.slice(0, 100), false, true),
    look: (code) => {
      const row = db.prepare('SELECT used_at FROM invites WHERE code = ?').get(code) as { used_at: number | null } | undefined;
      return row === undefined ? 'gone' : row.used_at === null ? 'open' : 'used';
    },
  };
}
