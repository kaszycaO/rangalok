/**
 * Gives an account the state read from stdin, and Kromki chleba enough for the Sklep Multiplayer: `node tools/full-progress.ts | node server/tester.ts [nick] [--password]`.
 * Creates the account with a new password when there is none; `--password` sets a new one for an existing account.
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { openDatabase, transaction } from './db.ts';
import { hashPassword, randomCode } from './secrets.ts';
import { createSkinStore } from './skins.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { password: { type: 'boolean', default: false } } });
const nick = positionals[0] ?? 'tester';
const state: unknown = JSON.parse(readFileSync(0, 'utf8'));
if (typeof state !== 'object' || state === null || Array.isArray(state)) throw new Error('The state must be a JSON object');

const db = openDatabase(process.env['DB_PATH'] ?? 'garlic.db');
const skins = createSkinStore(db);
const BREAD = 5000;
const key = nick.normalize('NFKC').toLowerCase();
const found = db.prepare('SELECT id FROM accounts WHERE nick_key = ?').get(key) as { id: number } | undefined;
const password = found === undefined || values.password ? randomCode(12) : null;
const hash = password === null ? null : await hashPassword(password);
transaction(db, () => {
  const text = JSON.stringify(state);
  if (found === undefined) {
    db.prepare('INSERT INTO accounts (nick, nick_key, password, created_at, revision, state) VALUES (?, ?, ?, ?, 1, ?)').run(nick, key, hash!, Date.now(), text);
    return;
  }
  // As the admin panel does: open pages see the new revision and take it.
  db.prepare('UPDATE accounts SET state = ?, revision = revision + 1, last_write = NULL WHERE id = ?').run(text, found.id);
  if (hash !== null) {
    db.prepare('UPDATE accounts SET password = ? WHERE id = ?').run(hash, found.id);
    db.prepare('DELETE FROM sessions WHERE account_id = ?').run(found.id);
  }
});
const { id } = db.prepare('SELECT id FROM accounts WHERE nick_key = ?').get(key) as { id: number };
skins.add(id, Math.max(0, BREAD - skins.wallet(id).bread));
db.close();
console.log(found === undefined ? `Założono konto „${nick}”.` : `Konto „${nick}” ma znowu pełny postęp.`);
if (password !== null) console.log(`Hasło: ${password}`);
