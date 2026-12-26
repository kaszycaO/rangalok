/** Creates an invitation: `node server/invite.ts [--admin] [--multi] [--code CODE] [note]`. The way to the first account; `--multi` for one with only Multiplayer. */
import { parseArgs } from 'node:util';
import { openDatabase } from './db.ts';
import { createInvite } from './invites.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { admin: { type: 'boolean', default: false }, multi: { type: 'boolean', default: false }, code: { type: 'string' } } });
const db = openDatabase(process.env['DB_PATH'] ?? 'garlic.db');
console.log(createInvite(db, positionals.join(' ') || 'konsola', values.admin, values.multi, values.code));
db.close();
