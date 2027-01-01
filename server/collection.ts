/** Kolekcja: every Znalezisko and Broń an account has ever had in a Wyprawa (docs/Wyprawa-multiplayer.md). Only the match server writes it. */
import type { DatabaseSync } from 'node:sqlite';
import { LOOT_IDS, type LootId } from '../src/sim/expedition/finds.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS collection (
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  loot TEXT NOT NULL,
  PRIMARY KEY (account_id, loot)
) STRICT, WITHOUT ROWID;
`;

export function createCollectionStore(db: DatabaseSync) {
  db.exec(SCHEMA);
  return {
    add(account: number, loot: LootId): void {
      db.prepare('INSERT INTO collection (account_id, loot) VALUES (?, ?) ON CONFLICT DO NOTHING').run(account, loot);
    },

    /** In the order of the game; what it no longer has is left out. */
    of(account: number): LootId[] {
      const found = new Set((db.prepare('SELECT loot FROM collection WHERE account_id = ?').all(account) as { loot: string }[]).map(({ loot }) => loot));
      return LOOT_IDS.filter((id) => found.has(id));
    },
  };
}
