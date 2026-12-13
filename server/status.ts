/** The state of the match process, kept in the shared database so the API can show it to the admin. */
import type { DatabaseSync } from 'node:sqlite';
import type { MatchProcessStatus, ProcessStatus } from '../src/sim/serverStatus.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS server_status (
  name TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  data TEXT NOT NULL
) STRICT;
`;

const STARTED_AT = Date.now();

export function prepareStatus(db: DatabaseSync): void {
  db.exec(SCHEMA);
}

/** This process, as the panel shows it. */
export const processStatus = (): ProcessStatus => ({ startedAt: STARTED_AT, memory: process.memoryUsage.rss(), node: process.version });

export function writeMatchStatus(db: DatabaseSync, status: MatchProcessStatus, at = Date.now()): void {
  db.prepare('INSERT INTO server_status (name, at, data) VALUES (?, ?, ?) ON CONFLICT (name) DO UPDATE SET at = excluded.at, data = excluded.data')
    .run('match', at, JSON.stringify(status));
}

/** Stopped on purpose: the panel says so instead of waiting for it. */
export function clearMatchStatus(db: DatabaseSync): void {
  db.prepare("DELETE FROM server_status WHERE name = 'match'").run();
}

export function readMatchStatus(db: DatabaseSync): { at: number; status: MatchProcessStatus } | null {
  const row = db.prepare("SELECT at, data FROM server_status WHERE name = 'match'").get() as { at: number; data: string } | undefined;
  return row ? { at: row.at, status: JSON.parse(row.data) as MatchProcessStatus } : null;
}
