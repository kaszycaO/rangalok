/**
 * Poczekalnie that the Discord bot asks for (docs/Fale-multiplayer.md §12.3). The bot has only the database in common
 * with the match process, where every Poczekalnia lives: it leaves a request there, and finds the code in it.
 */
import type { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS lobby_requests (
  id INTEGER PRIMARY KEY,
  district TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  code TEXT
) STRICT;
`;
/** An older request is not answered: whoever asked has given up. */
export const REQUEST_LASTS = 10_000;
/** Rows are kept a little longer, for the answer to be read. */
const KEPT = 60_000;

export function createLobbyRequests(db: DatabaseSync, now: () => number = Date.now) {
  db.exec(SCHEMA);
  const waiting = db.prepare('SELECT id, district FROM lobby_requests WHERE code IS NULL AND created_at > ? ORDER BY id');
  const answer = db.prepare('UPDATE lobby_requests SET code = ? WHERE id = ?');
  return {
    /** From the bot; the id to look for the answer by. */
    ask(district: string): number {
      db.prepare('DELETE FROM lobby_requests WHERE created_at < ?').run(now() - KEPT);
      return Number(db.prepare('INSERT INTO lobby_requests (district, created_at) VALUES (?, ?)').run(district, now()).lastInsertRowid);
    },
    answerTo: (id: number): string | null => (db.prepare('SELECT code FROM lobby_requests WHERE id = ?').get(id) as { code: string | null } | undefined)?.code ?? null,
    /** From the match process: `open` gives the code of a Poczekalnia for this place, null when there is no such place. */
    serve(open: (district: string) => string | null): void {
      for (const { id, district } of waiting.all(now() - REQUEST_LASTS) as { id: number; district: string }[]) {
        const code = open(district);
        if (code !== null) answer.run(code, id);
      }
    },
  };
}
