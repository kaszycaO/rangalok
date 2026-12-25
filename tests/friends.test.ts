import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../server/db';
import { createFriendStore, FriendError, prepareFriends, type FriendStore } from '../server/friends';
import { FRIEND_LIMIT, GAME_INVITE_TIME, ONLINE_TIME, parseTag, tieWith } from '../src/sim/friends';

let db: DatabaseSync;
let friends: FriendStore;
let time = 0;
const ids: Record<string, number> = {};
const tags: Record<string, string> = {};

const account = (nick: string): number => {
  const id = Number(db.prepare("INSERT INTO accounts (nick, nick_key, password, created_at) VALUES (?, ?, 'x', 0)").run(nick, nick.toLowerCase()).lastInsertRowid);
  ids[nick] = id;
  tags[nick] = friends.tag(id);
  return id;
};
const refused = (work: () => unknown): string => {
  try {
    work();
  } catch (error) {
    if (error instanceof FriendError) return error.code;
    throw error;
  }
  return 'none';
};

beforeEach(() => {
  db = openDatabase(':memory:');
  time = 1_000_000;
  friends = createFriendStore(db, () => time);
  for (const nick of ['Lomdi', 'Ruti', 'Chotu']) account(nick);
});

describe('Znajomi (§13)', () => {
  it('gives every account a number of four digits, and reads nick#numer', () => {
    expect(tags['Lomdi']).toMatch(/^Lomdi#\d{4}$/);
    expect(parseTag(' lomdi # 4821 ')).toEqual({ nick: 'lomdi', tag: 4821 });
    expect(parseTag('Lomdi#48')).toBeNull();
    // Twice is the same as once.
    prepareFriends(db);
    expect(friends.tag(ids['Lomdi']!)).toBe(tags['Lomdi']);
  });

  it('adds by nick#numer once the other says yes, or at once when she had asked too', () => {
    expect(refused(() => friends.request(ids['Lomdi']!, 'Ruti#0000'))).toBe('no-player');
    expect(refused(() => friends.request(ids['Lomdi']!, tags['Lomdi']!))).toBe('self');
    expect(friends.request(ids['Lomdi']!, tags['Ruti']!.toLowerCase())).toBe('sent');
    expect(refused(() => friends.request(ids['Lomdi']!, tags['Ruti']!))).toBe('already-sent');
    expect(friends.list(ids['Lomdi']!)).toMatchObject({ outgoing: [{ tag: tags['Ruti'] }], incoming: [], friends: [] });
    expect(friends.list(ids['Ruti']!).incoming).toEqual([{ id: ids['Lomdi'], tag: tags['Lomdi'] }]);
    friends.answer(ids['Ruti']!, ids['Lomdi']!, true);
    expect(friends.list(ids['Lomdi']!).friends.map(({ tag }) => tag)).toEqual([tags['Ruti']]);
    // Friends already: neither may ask again, and nothing waits anywhere.
    expect(refused(() => friends.request(ids['Lomdi']!, tags['Ruti']!))).toBe('already-friends');
    expect(refused(() => friends.request(ids['Ruti']!, tags['Lomdi']!))).toBe('already-friends');
    expect(friends.list(ids['Ruti']!)).toMatchObject({ incoming: [], outgoing: [], friends: [{ tag: tags['Lomdi'] }] });

    friends.request(ids['Chotu']!, tags['Lomdi']!);
    expect(friends.request(ids['Lomdi']!, tags['Chotu']!)).toBe('friends');
    friends.remove(ids['Lomdi']!, ids['Chotu']!);
    expect(friends.list(ids['Chotu']!).friends).toEqual([]);
  });

  it('knows whom she may still ask', () => {
    const tie = (me: string, other: string) => tieWith(friends.list(ids[me]!), tags[other]!);
    expect(tie('Lomdi', 'Ruti')).toBe('none');
    friends.request(ids['Lomdi']!, tags['Ruti']!);
    expect([tie('Lomdi', 'Ruti'), tie('Ruti', 'Lomdi')]).toEqual(['sent', 'asking']);
    friends.answer(ids['Ruti']!, ids['Lomdi']!, true);
    expect([tie('Lomdi', 'Ruti'), tie('Ruti', 'Lomdi')]).toEqual(['friend', 'friend']);
  });

  it('turns down, blocks, and keeps the blocked out', () => {
    friends.request(ids['Lomdi']!, tags['Ruti']!);
    friends.answer(ids['Ruti']!, ids['Lomdi']!, false);
    expect(friends.list(ids['Lomdi']!).outgoing).toEqual([]);
    friends.block(ids['Ruti']!, ids['Lomdi']!);
    expect(refused(() => friends.request(ids['Lomdi']!, tags['Ruti']!))).toBe('friend-blocked');
    expect(refused(() => friends.request(ids['Ruti']!, tags['Lomdi']!))).toBe('friend-blocked');
  });

  it('keeps a hundred friends at most', () => {
    for (let n = 0; n < FRIEND_LIMIT; n++) {
      const other = account(`p${n}xx`);
      friends.request(other, tags['Lomdi']!);
      friends.answer(ids['Lomdi']!, other, true);
    }
    expect(refused(() => friends.request(ids['Ruti']!, tags['Lomdi']!))).toBe('friends-full');
  });

  it('shows friends as offline, in the menu or in a game, unless they hide it', () => {
    friends.request(ids['Lomdi']!, tags['Ruti']!);
    friends.answer(ids['Ruti']!, ids['Lomdi']!, true);
    expect(friends.list(ids['Lomdi']!).friends[0]!.status).toBe('offline');
    friends.presence(ids['Ruti']!, 'game');
    expect(friends.list(ids['Lomdi']!).friends[0]!.status).toBe('game');
    time += ONLINE_TIME + 1;
    expect(friends.list(ids['Lomdi']!).friends[0]!.status).toBe('offline');
    friends.presence(ids['Ruti']!, 'menu');
    friends.setVisible(ids['Ruti']!, false);
    expect(friends.list(ids['Lomdi']!).friends[0]!.status).toBe('offline');
    expect(friends.list(ids['Ruti']!).visible).toBe(false);
  });

  it('invites friends only into a Poczekalnia, for two minutes', () => {
    expect(refused(() => friends.invite(ids['Lomdi']!, ids['Ruti']!, 'ABCDEF'))).toBe('not-friends');
    friends.request(ids['Lomdi']!, tags['Ruti']!);
    expect(friends.presence(ids['Ruti']!, 'menu')).toEqual({ invites: [], requests: 1 });
    friends.answer(ids['Ruti']!, ids['Lomdi']!, true);
    friends.invite(ids['Lomdi']!, ids['Ruti']!, 'ABCDEF');
    friends.invite(ids['Lomdi']!, ids['Ruti']!, 'GHJKMN');
    const { invites } = friends.presence(ids['Ruti']!, 'menu');
    expect(invites).toEqual([{ id: expect.any(Number), from: tags['Lomdi'], code: 'GHJKMN', left: GAME_INVITE_TIME }]);
    friends.dismiss(ids['Ruti']!, invites[0]!.id);
    expect(friends.presence(ids['Ruti']!, 'menu').invites).toEqual([]);
    friends.invite(ids['Lomdi']!, ids['Ruti']!, 'ABCDEF');
    time += GAME_INVITE_TIME + 1;
    expect(friends.presence(ids['Ruti']!, 'menu').invites).toEqual([]);
  });
});
