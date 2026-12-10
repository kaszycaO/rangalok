import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { openDatabase } from '../server/db';
import { createMatchServer, type MatchServer } from '../server/matches';
import { hashToken } from '../server/secrets';
import { MATCH_PATH, PROTOCOL_VERSION, type ServerMessage } from '../src/sim/protocol';
import { drawn } from './drawn';

const BAZAR = [
  '##############################',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#...####.......G.............#',
  '#..............G.............#',
  '#ZSSSSEEEDHVKMKGZEEEAKKM.....#',
  '##############################',
];

let db: DatabaseSync;
let matches: MatchServer;
let url: string;

function signIn(nick: string): string {
  const { lastInsertRowid } = db
    .prepare("INSERT INTO accounts (nick, nick_key, password, created_at) VALUES (?, ?, 'x', 0)")
    .run(nick, nick.toLowerCase());
  const token = `token-${nick}`;
  db.prepare('INSERT INTO sessions (token, account_id, expires_at) VALUES (?, ?, ?)').run(hashToken(token), lastInsertRowid, Date.now() + 60_000);
  return `garlic_session=${token}`;
}

/** A client that keeps every message it gets. */
async function connect(cookie: string): Promise<{ socket: WebSocket; messages: ServerMessage[]; next: (type: ServerMessage['type']) => Promise<ServerMessage> }> {
  const socket = new WebSocket(url, { headers: { Cookie: cookie } });
  const messages: ServerMessage[] = [];
  /** Messages already given out by `next`. */
  const taken = new Set<number>();
  let arrived = (): void => undefined;
  socket.on('message', (data) => {
    messages.push(JSON.parse(String(data)) as ServerMessage);
    arrived();
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', reject);
  });
  /** The first message of this type not given out yet, now or when it comes. */
  const next = (type: ServerMessage['type']): Promise<ServerMessage> =>
    new Promise((resolve) => {
      const look = (): void => {
        const index = messages.findIndex((message, at) => message.type === type && !taken.has(at));
        if (index < 0) return;
        taken.add(index);
        arrived = () => undefined;
        resolve(messages[index]!);
      };
      arrived = look;
      look();
    });
  return { socket, messages, next };
}

beforeEach(async () => {
  const publicDir = `${mkdtempSync(join(tmpdir(), 'garlic-match-'))}/`;
  mkdirSync(`${publicDir}districts`);
  writeFileSync(`${publicDir}districts/bazar.json`, JSON.stringify({ ...drawn(BAZAR), id: 'bazar' }));
  cpSync('public/waves', `${publicDir}waves`, { recursive: true });
  db = openDatabase(':memory:');
  matches = createMatchServer(db, { publicDir, clock: false });
  await new Promise<void>((resolve) => matches.server.listen(0, '127.0.0.1', resolve));
  url = `ws://127.0.0.1:${(matches.server.address() as AddressInfo).port}${MATCH_PATH}`;
});
afterEach(() => {
  matches.close();
  db.close();
});

describe('the match server', () => {
  it('lets in only the signed in', async () => {
    await expect(connect('garlic_session=nope')).rejects.toThrow(/401/);
    const { socket } = await connect(signIn('Lomdi'));
    socket.close();
  });

  it('tells an old client to update', async () => {
    const { socket, next } = await connect(signIn('Lomdi'));
    socket.send(JSON.stringify({ type: 'hello', version: PROTOCOL_VERSION - 1, district: 'bazar' }));
    expect(await next('update')).toEqual({ type: 'update' });
  });

  it('starts a solo match in a valid Dzielnica only', async () => {
    const { socket, next } = await connect(signIn('Lomdi'));
    socket.send(JSON.stringify({ type: 'hello', version: PROTOCOL_VERSION, district: '../levels/x' }));
    expect(await next('error')).toEqual({ type: 'error', code: 'no-district' });
    socket.send(JSON.stringify({ type: 'hello', version: PROTOCOL_VERSION, district: 'bazar' }));
    expect(await next('welcome')).toMatchObject({ type: 'welcome', you: 0, district: 'bazar' });
    const first = await next('snapshot');
    expect(first).toMatchObject({ view: { phase: 'countdown', players: [{ nick: 'Lomdi', hearts: 3, garlic: 1 }] } });
    expect(matches.running.size).toBe(1);
  });

  it('moves the player by her inputs and sends the state 20 times a second', async () => {
    const { socket, next, messages } = await connect(signIn('Lomdi'));
    socket.send(JSON.stringify({ type: 'hello', version: PROTOCOL_VERSION, district: 'bazar' }));
    const start = (await next('snapshot')) as Extract<ServerMessage, { type: 'snapshot' }>;
    // Past the countdown.
    for (let step = 0; step < 200; step++) matches.step();
    socket.send(JSON.stringify({ type: 'input', frame: 1, direction: 1, jump: false, dash: false, breath: false }));
    socket.send(JSON.stringify({ type: 'nonsense' }));
    expect(await next('error')).toEqual({ type: 'error', code: 'bad-message' });
    const before = messages.filter(({ type }) => type === 'snapshot').length;
    for (let step = 0; step < 60; step++) matches.step();
    const last = await new Promise<Extract<ServerMessage, { type: 'snapshot' }>>((resolve) => {
      const check = (): void => {
        const snapshots = messages.filter((message) => message.type === 'snapshot');
        if (snapshots.length >= before + 20) resolve(snapshots.at(-1) as Extract<ServerMessage, { type: 'snapshot' }>);
        else setTimeout(check, 5);
      };
      check();
    });
    expect(last.ack).toBe(1);
    expect(last.view.phase).toBe('break');
    expect(last.view.players[0]!.x).toBeGreaterThan(start.view.players[0]!.x + 50);
  });

  it('ends the match when its player leaves', async () => {
    const { socket, next } = await connect(signIn('Lomdi'));
    socket.send(JSON.stringify({ type: 'hello', version: PROTOCOL_VERSION, district: 'bazar' }));
    await next('welcome');
    socket.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(matches.running.size).toBe(0);
  });
});
