/** Znajomi (docs/Fale-multiplayer.md §13): tags, requests, blocks, presence and invitations to a Poczekalnia. */
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { FriendList, Presence, PresenceAnswer } from '../src/sim/friends.ts';
import { FRIEND_LIMIT, GAME_INVITE_TIME, ONLINE_TIME, parseTag } from '../src/sim/friends.ts';
import { transaction } from './db.ts';

/** What a request may be refused for; the page has words for each. */
export type FriendRefusal = 'no-player' | 'self' | 'friend-blocked' | 'already-friends' | 'already-sent' | 'friends-full' | 'not-friends';

export class FriendError extends Error {
  readonly code: FriendRefusal;

  constructor(code: FriendRefusal) {
    super(code);
    this.code = code;
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS friends (
  from_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  accepted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (from_id, to_id)
) STRICT;
CREATE INDEX IF NOT EXISTS friends_to ON friends (to_id);
CREATE TABLE IF NOT EXISTS blocks (
  blocker INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (blocker, blocked)
) STRICT;
CREATE TABLE IF NOT EXISTS game_invites (
  id INTEGER PRIMARY KEY,
  from_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE TRIGGER IF NOT EXISTS accounts_tag AFTER INSERT ON accounts WHEN NEW.tag IS NULL BEGIN
  UPDATE accounts SET tag = abs(random()) % 9000 + 1000 WHERE id = NEW.id;
END;
`;

/** Columns of the accounts added for Znajomi, to databases made before them. */
const COLUMNS: [string, string][] = [
  ['tag', 'INTEGER'],
  ['show_status', 'INTEGER NOT NULL DEFAULT 1'],
  ['presence', "TEXT NOT NULL DEFAULT 'menu'"],
  ['presence_at', 'INTEGER NOT NULL DEFAULT 0'],
];

export function prepareFriends(db: DatabaseSync): void {
  const have = new Set((db.prepare('PRAGMA table_info(accounts)').all() as { name: string }[]).map(({ name }) => name));
  for (const [name, type] of COLUMNS) if (!have.has(name)) db.exec(`ALTER TABLE accounts ADD COLUMN ${name} ${type}`);
  db.exec(SCHEMA);
  // Accounts from before the tags: a number each, 1000–9999; the nick alone is unique already.
  db.exec('UPDATE accounts SET tag = abs(random()) % 9000 + 1000 WHERE tag IS NULL');
}

interface Row {
  id: number;
  nick: string;
  tag: number;
}

export function createFriendStore(db: DatabaseSync, now: () => number = Date.now) {
  prepareFriends(db);
  const one = <T>(sql: string, ...values: SQLInputValue[]): T | undefined => db.prepare(sql).get(...values) as T | undefined;
  const all = <T>(sql: string, ...values: SQLInputValue[]): T[] => db.prepare(sql).all(...values) as T[];
  const run = (sql: string, ...values: SQLInputValue[]): number => Number(db.prepare(sql).run(...values).changes);
  const tagOf = ({ nick, tag }: Pick<Row, 'nick' | 'tag'>): string => `${nick}#${tag}`;

  const pair = (a: number, b: number): { from_id: number; to_id: number; accepted: number } | undefined =>
    one('SELECT from_id, to_id, accepted FROM friends WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', a, b, b, a);
  const blocked = (a: number, b: number): boolean => one('SELECT 1 FROM blocks WHERE (blocker = ? AND blocked = ?) OR (blocker = ? AND blocked = ?)', a, b, b, a) !== undefined;
  const friendCount = (id: number): number => one<{ count: number }>('SELECT COUNT(*) AS count FROM friends WHERE accepted = 1 AND (from_id = ? OR to_id = ?)', id, id)!.count;
  const areFriends = (a: number, b: number): boolean => pair(a, b)?.accepted === 1;

  const request = (me: number, other: number): 'sent' | 'friends' =>
    transaction(db, () => {
      if (other === me) throw new FriendError('self');
      if (blocked(me, other)) throw new FriendError('friend-blocked');
      const existing = pair(me, other);
      if (existing?.accepted === 1) throw new FriendError('already-friends');
      if (existing?.from_id === me) throw new FriendError('already-sent');
      if (friendCount(me) >= FRIEND_LIMIT || friendCount(other) >= FRIEND_LIMIT) throw new FriendError('friends-full');
      // She had asked first: asking back says yes.
      if (existing) {
        run('UPDATE friends SET accepted = 1 WHERE from_id = ? AND to_id = ?', other, me);
        return 'friends';
      }
      run('INSERT INTO friends (from_id, to_id, created_at) VALUES (?, ?, ?)', me, other, now());
      return 'sent';
    });

  return {
    tag(id: number): string {
      return tagOf(one<Row>('SELECT nick, tag FROM accounts WHERE id = ?', id)!);
    },

    /** By `nick#numer`, as she typed it. */
    request(me: number, typed: string): 'sent' | 'friends' {
      const parsed = parseTag(typed);
      const other = parsed && one<Row>('SELECT id FROM accounts WHERE nick_key = ? AND tag = ? AND blocked = 0', parsed.nick.normalize('NFKC').toLowerCase(), parsed.tag);
      if (!other) throw new FriendError('no-player');
      return request(me, other.id);
    },

    answer(me: number, from: number, accept: boolean): void {
      if (accept) {
        if (friendCount(me) >= FRIEND_LIMIT) throw new FriendError('friends-full');
        run('UPDATE friends SET accepted = 1 WHERE from_id = ? AND to_id = ? AND accepted = 0', from, me);
      } else {
        run('DELETE FROM friends WHERE from_id = ? AND to_id = ? AND accepted = 0', from, me);
      }
    },

    /** A friend, or a request either way. */
    remove(me: number, other: number): void {
      run('DELETE FROM friends WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', me, other, other, me);
    },

    block(me: number, other: number): void {
      if (other === me) throw new FriendError('self');
      transaction(db, () => {
        run('INSERT OR IGNORE INTO blocks (blocker, blocked) VALUES (?, ?)', me, other);
        run('DELETE FROM friends WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', me, other, other, me);
        run('DELETE FROM game_invites WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', me, other, other, me);
      });
    },

    list(me: number): FriendList {
      const online = now() - ONLINE_TIME;
      const rows = all<Row & { from_id: number; accepted: number; show_status: number; presence: Presence; presence_at: number }>(
        `SELECT accounts.id, nick, tag, from_id, accepted, show_status, presence, presence_at FROM friends
         JOIN accounts ON accounts.id = CASE WHEN from_id = ? THEN to_id ELSE from_id END
         WHERE from_id = ? OR to_id = ? ORDER BY nick_key`,
        me, me, me,
      );
      const person = (row: Row) => ({ id: row.id, tag: tagOf(row) });
      return {
        me: this.tag(me),
        incoming: rows.filter((row) => !row.accepted && row.from_id !== me).map(person),
        outgoing: rows.filter((row) => !row.accepted && row.from_id === me).map(person),
        friends: rows
          .filter((row) => row.accepted)
          .map((row) => ({ ...person(row), status: row.show_status && row.presence_at >= online ? row.presence : 'offline' })),
        visible: one<{ show_status: number }>('SELECT show_status FROM accounts WHERE id = ?', me)!.show_status === 1,
      };
    },

    /** The page says where she is; it hears of invitations and requests. */
    presence(me: number, status: Presence): Omit<PresenceAnswer, 'storyLocked'> {
      const time = now();
      run('UPDATE accounts SET presence = ?, presence_at = ? WHERE id = ?', status, time, me);
      run('DELETE FROM game_invites WHERE created_at < ?', time - GAME_INVITE_TIME);
      const invites = all<Row & { invite: number; code: string; created_at: number }>(
        'SELECT game_invites.id AS invite, accounts.id, nick, tag, code, game_invites.created_at FROM game_invites JOIN accounts ON accounts.id = from_id WHERE to_id = ? ORDER BY game_invites.created_at',
        me,
      ).map((row) => ({ id: row.invite, from: tagOf(row), code: row.code, left: Math.max(0, row.created_at + GAME_INVITE_TIME - time) }));
      const requests = one<{ count: number }>('SELECT COUNT(*) AS count FROM friends WHERE to_id = ? AND accepted = 0', me)!.count;
      return { invites, requests };
    },

    /** Into her Poczekalnia, by its code: friends only, for 2 min (§13). */
    invite(me: number, to: number, code: string): void {
      if (!areFriends(me, to) || blocked(me, to)) throw new FriendError('not-friends');
      transaction(db, () => {
        run('DELETE FROM game_invites WHERE from_id = ? AND to_id = ?', me, to);
        run('INSERT INTO game_invites (from_id, to_id, code, created_at) VALUES (?, ?, ?, ?)', me, to, code, now());
      });
    },

    /** Joined or turned down: either way it is gone. */
    dismiss(me: number, invite: number): void {
      run('DELETE FROM game_invites WHERE id = ? AND to_id = ?', invite, me);
    },

    setVisible(me: number, visible: boolean): void {
      run('UPDATE accounts SET show_status = ? WHERE id = ?', visible ? 1 : 0, me);
    },
  };
}

export type FriendStore = ReturnType<typeof createFriendStore>;
