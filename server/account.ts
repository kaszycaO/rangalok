/** Creates a player without an invitation, for tests: `node server/account.ts NICK`, the password on standard input. */
import { readFileSync } from 'node:fs';
import { openDatabase } from './db.ts';
import { hashPassword } from './secrets.ts';

const nick = process.argv[2];
const password = readFileSync(0, 'utf8').trim();
if (!nick || password === '') throw new Error('A nick and a password are needed.');
const db = openDatabase(process.env['DB_PATH'] ?? 'garlic.db');
db.prepare('INSERT INTO accounts (nick, nick_key, password, created_at) VALUES (?, ?, ?, ?)').run(nick, nick.normalize('NFKC').toLowerCase(), await hashPassword(password), Date.now());
console.log(`Created ${nick}`);
db.close();
