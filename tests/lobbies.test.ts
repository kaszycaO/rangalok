import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { KEPT_EMPTY, Lobbies } from '../server/lobbies';
import { createLobbyRequests, REQUEST_LASTS } from '../server/lobbyRequests';
import { DEFAULT_LOOK } from '../src/sim/looks';

const member = (id: number) => ({ id, nick: `P${id}`, tag: null, look: DEFAULT_LOOK, classId: 'basic' as const, connection: null });
function make() {
  const clock = { time: 0 };
  let at = 0;
  return { clock, lobbies: new Lobbies<null>({ random: (below) => (at = (at * 7 + 5) % 9973) % below, now: () => clock.time }) };
}
const codes = (lobbies: Lobbies<null>): string[] => [...lobbies.all].map(({ code }) => code);

describe('a Poczekalnia opened for a call (§12.3)', () => {
  it('closes after five minutes with nobody, counted anew each time the last one leaves', () => {
    const { clock, lobbies } = make();
    const lobby = lobbies.openFor('bazar');
    expect(lobby).toMatchObject({ public: true, members: [] });
    clock.time = 3 * 60_000;
    lobbies.join(member(1), lobby.code);
    clock.time = 20 * 60_000;
    lobbies.closeEmpty();
    expect(codes(lobbies)).toEqual([lobby.code]);
    lobbies.leave(1);
    clock.time += KEPT_EMPTY - 1;
    lobbies.closeEmpty();
    expect(codes(lobbies)).toEqual([lobby.code]);
    clock.time += 1;
    lobbies.closeEmpty();
    expect(codes(lobbies)).toEqual([]);
    expect(lobbies.join(member(2), lobby.code)).toEqual({ error: 'no-lobby' });
  });

  it('makes the first one in the host, and starts the time when a game ends with nobody left', () => {
    const { clock, lobbies } = make();
    const lobby = lobbies.openFor('bazar');
    lobbies.join(member(1), lobby.code);
    expect(lobbies.settings(1, { district: 'dybuk' })).toEqual({ lobby });
    lobbies.start(1);
    lobbies.leave(1);
    clock.time += KEPT_EMPTY * 2;
    lobbies.closeEmpty();
    expect(codes(lobbies)).toHaveLength(1);
    lobbies.finish(lobby);
    expect(lobby.closesAt).toBe(clock.time + KEPT_EMPTY);
  });

  it('is gone at once when its host made it private, as is one that a player opened', () => {
    const { lobbies } = make();
    const kept = lobbies.openFor('bazar');
    lobbies.join(member(1), kept.code);
    lobbies.settings(1, { public: false });
    lobbies.leave(1);
    lobbies.create(member(2), 'bazar', true);
    lobbies.leave(2);
    expect(codes(lobbies)).toEqual([]);
  });

  it('gives an open one of the same mode instead of a second, one with people first', () => {
    const { lobbies } = make();
    const empty = lobbies.openFor('bazar');
    expect(lobbies.openFor('bazar')).toBe(empty);
    const people = lobbies.create(member(1), 'dybuk', true);
    expect(lobbies.openFor('bazar')).toBe(people);
    expect(lobbies.quick(member(2), 'bazar')).toBe(people);
    expect(lobbies.openFor('wyprawa')).not.toBe(people);
  });

  it('lets into a game that goes on only when it is public', () => {
    const { lobbies } = make();
    const open = lobbies.create(member(1), 'bazar', true);
    lobbies.start(1);
    expect(lobbies.join(member(2), open.code)).toEqual({ lobby: open, entered: true });
    const closed = lobbies.create(member(3), 'bazar', false);
    lobbies.start(3);
    expect(lobbies.join(member(4), closed.code)).toEqual({ error: 'started' });
  });
});

it('the bot finds the code in the database, and an old request is let go', () => {
  const clock = { time: 1_000_000 };
  const requests = createLobbyRequests(new DatabaseSync(':memory:'), () => clock.time);
  const id = requests.ask('bazar');
  expect(requests.answerTo(id)).toBeNull();
  const asked: string[] = [];
  const open = (district: string): string => (asked.push(district), 'ABCDEF');
  requests.serve(open);
  requests.serve(open);
  expect(asked).toEqual(['bazar']);
  expect(requests.answerTo(id)).toBe('ABCDEF');
  requests.ask('wyprawa');
  clock.time += REQUEST_LASTS;
  requests.serve(open);
  expect(asked).toHaveLength(1);
});
