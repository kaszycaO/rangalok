import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY,
  nick TEXT NOT NULL,
  nick_key TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  admin INTEGER NOT NULL DEFAULT 0,
  blocked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  seen_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 0,
  last_write TEXT,
  state TEXT NOT NULL DEFAULT '{}'
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS invites (
  code TEXT PRIMARY KEY,
  note TEXT NOT NULL,
  admin INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  used_by INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  used_at INTEGER
) STRICT;
CREATE TABLE IF NOT EXISTS logins (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  at INTEGER NOT NULL
) STRICT;
-- Tekstury and Klocki drawn in the editor: docs/adr/0005.
CREATE TABLE IF NOT EXISTS own_assets (
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  spec TEXT NOT NULL,
  image TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (kind, id)
) STRICT;
CREATE TABLE IF NOT EXISTS scenarios (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;
`;

export function openDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  addColumns(db);
  return db;
}

/** Columns newer than the tables. The API and the match server may start together: only one of them adds. */
function addColumns(db: DatabaseSync): void {
  transaction(db, () => {
    for (const table of ['accounts', 'invites']) {
      const have = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some(({ name }) => name === 'story_locked');
      if (!have) db.exec(`ALTER TABLE ${table} ADD COLUMN story_locked INTEGER NOT NULL DEFAULT 0`);
    }
  });
}

/** All or nothing. */
export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
