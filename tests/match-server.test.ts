import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { openDatabase } from '../server/db';
import { createMatchServer, type MatchServer } from '../server/matches';
import { hashToken } from '../server/secrets';
import { CLASS_UNLOCKS, DISCONNECT, MATCH } from '../src/config/gameplay';
import { createBalanceStore } from '../server/balance';
import { createExpeditionStore } from '../server/expedition';
import { createTallyStore } from '../server/tally';
import { DEFAULT_COLORS } from '../src/sim/looks';
import { FaleContest } from '../server/faleContest';
import type { ExpeditionContest } from '../server/expeditionContest';
import { EXPEDITION_PLACE } from '../src/sim/expedition/result';
import { RunReceiver } from '../src/sim/expedition/wire';
import { NO_INPUT } from '../src/sim/player';
import { MATCH_PATH, packInput, PROTOCOL_VERSION, type LobbyView, type ServerMessage } from '../src/sim/protocol';
import { KEPT_EMPTY, QUICK_START } from '../server/lobbies';
import { createLobbyRequests } from '../server/lobbyRequests';
import { drawn } from './drawn';

const BAZAR = [
  '##############################',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#...SS.........G.............#',
  '#...####.......G.............#',
  '#..............G.............#',
  '#ZSSSSEEEDHVKMKGZEEEAKKMO....#',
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
type Message<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

interface Client {
  socket: WebSocket;
  messages: ServerMessage[];
  next: <T extends ServerMessage['type']>(type: T) => Promise<Message<T>>;
  say: (message: object) => void;
}

async function connect(cookie: string): Promise<Client> {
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
  const next = <T extends ServerMessage['type']>(type: T): Promise<Message<T>> =>
    new Promise((resolve) => {
      const look = (): void => {
        const index = messages.findIndex((message, at) => message.type === type && !taken.has(at));
        if (index < 0) return;
        taken.add(index);
        arrived = () => undefined;
        resolve(messages[index] as Message<T>);
      };
      arrived = look;
      look();
    });
  const say = (message: object): void => socket.send(JSON.stringify(message));
  return { socket, messages, next, say };
}

/** Signed in and greeted. */
async function player(nick: string): Promise<Client> {
  const client = await connect(signIn(nick));
  client.say({ type: 'hello', version: PROTOCOL_VERSION });
  await client.next('hi');
  return client;
}

/** The newest Poczekalnia a client has been told about, once it satisfies `check`. */
async function lobbyOf(client: Client, check: (lobby: LobbyView) => boolean = () => true): Promise<LobbyView> {
  for (;;) {
    const { lobby } = await client.next('lobby');
    if (check(lobby)) return lobby;
  }
}

/** Gives the sockets time to deliver. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

/** Waits for the server to see something; compressed snapshots waiting to go out may delay it. */
async function until(check: () => boolean): Promise<void> {
  for (let tries = 0; !check(); tries++) {
    if (tries > 100) throw new Error('never happened');
    await settle();
  }
}

beforeEach(async () => {
  const publicDir = `${mkdtempSync(join(tmpdir(), 'garlic-match-'))}/`;
  mkdirSync(`${publicDir}districts`);
  writeFileSync(`${publicDir}districts/bazar.json`, JSON.stringify({ ...drawn(BAZAR), id: 'bazar' }));
  writeFileSync(`${publicDir}districts/dybuk.json`, JSON.stringify({ ...drawn(BAZAR), id: 'dybuk' }));
  cpSync('public/waves', `${publicDir}waves`, { recursive: true });
  cpSync('public/lands', `${publicDir}lands`, { recursive: true });
  db = openDatabase(':memory:');
  time = 0;
  matches = createMatchServer(db, { publicDir, clock: false, now: () => time });
  await new Promise<void>((resolve) => matches.server.listen(0, '127.0.0.1', resolve));
  url = `ws://127.0.0.1:${(matches.server.address() as AddressInfo).port}${MATCH_PATH}`;
});
afterEach(() => {
  matches.close();
  db.close();
});

let time = 0;

/** The Mecz of Fale of a running game. */
const matchOf = (game: { contest: unknown } | undefined): FaleContest['match'] => (game!.contest as FaleContest).match;

describe('the match server', () => {
  it('lets in only the signed in', async () => {
    await expect(connect('garlic_session=nope')).rejects.toThrow(/401/);
    const { socket } = await connect(signIn('Lomdi'));
    socket.close();
  });

  it('tells an old client to update', async () => {
    const { say, next } = await connect(signIn('Lomdi'));
    say({ type: 'hello', version: PROTOCOL_VERSION - 1 });
    expect(await next('update')).toEqual({ type: 'update' });
  });

  it('opens a Poczekalnia in a valid Dzielnica only, with a code to read aloud', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: '../levels/x', public: false });
    expect(await host.next('error')).toEqual({ type: 'error', code: 'no-district' });
    host.say({ type: 'create', district: 'bazar', public: false });
    const lobby = await lobbyOf(host);
    expect(lobby).toMatchObject({ district: 'bazar', public: false, host: 0, you: 0, members: [{ nick: 'Lomdi', ready: false }], playing: false });
    expect(lobby.code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });

  it('lets friends in by the code and starts when everyone is ready', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: false });
    const { code } = await lobbyOf(host);
    const friend = await player('Dadi');
    friend.say({ type: 'join', code: `${code.slice(0, 3).toLowerCase()}-${code.slice(3)}` });
    expect(await lobbyOf(friend)).toMatchObject({ you: 1, members: [{ nick: 'Lomdi' }, { nick: 'Dadi' }] });
    friend.say({ type: 'start' });
    expect(await friend.next('error')).toEqual({ type: 'error', code: 'not-host' });
    host.say({ type: 'start' });
    expect(await host.next('error')).toEqual({ type: 'error', code: 'not-ready' });
    friend.say({ type: 'lobbyReady', ready: true });
    await lobbyOf(host, ({ members }) => members[1]!.ready);
    host.say({ type: 'start' });
    expect(await host.next('welcome')).toMatchObject({ you: 0, nicks: ['Lomdi', 'Dadi'] });
    expect(await friend.next('welcome')).toMatchObject({ you: 1, district: 'bazar' });
    const snapshot = await friend.next('snapshot');
    expect(Object.keys(snapshot)).toEqual(['type', 'ack', 'view', 'events', 'me', 'shop']);
    expect(snapshot.view.players.map(({ nick }) => nick)).toEqual(['Lomdi', 'Dadi']);
    // Compressed on the way: a phone downloads several times less.
    expect(friend.socket.extensions).toContain('permessage-deflate');
    expect(snapshot.me).toMatchObject({ body: { x: snapshot.view.players[1]!.x } });
    // Nobody gets in while it is on.
    const late = await player('Hulia');
    late.say({ type: 'join', code });
    expect(await late.next('error')).toEqual({ type: 'error', code: 'started' });
  });

  it('lets somebody into a public game that goes on, and pays her only for what she played (§12.3)', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: true });
    const { code } = await lobbyOf(host);
    host.say({ type: 'start' });
    await host.next('welcome');
    for (let step = 0; step < 200; step++) matches.step();
    const game = [...matches.running.values()][0]!;
    const match = matchOf(game);
    Object.assign(match, { wave: 4, phaseLeft: 0 });
    matches.step();
    expect(match.phase).toBe('wave');
    match.spawnLeft = Infinity;

    const late = await player('Hulia');
    late.say({ type: 'games' });
    expect((await late.next('games')).games).toEqual([{ code, district: 'bazar', nicks: ['Lomdi'], playing: true, wave: 5, closesIn: null }]);
    late.say({ type: 'join', code });
    expect(await late.next('welcome')).toMatchObject({ you: 1, nicks: ['Lomdi', 'Hulia'] });
    expect(await host.next('team')).toMatchObject({ nicks: ['Lomdi', 'Hulia'], looks: [{}, {}] });
    expect((await late.next('snapshot')).view.players[1]).toMatchObject({ nick: 'Hulia', arriving: true, state: 'out' });
    Object.assign(match, { queue: [], vampires: [] });
    for (let step = 0; step < 3; step++) matches.step();
    expect(match.players[1]).toMatchObject({ state: 'standing', joined: 5 });

    // One more comes, and it ends before she has come in.
    Object.assign(match, { phaseLeft: 0 });
    matches.step();
    match.spawnLeft = Infinity;
    const last = await player('Safed');
    last.say({ type: 'join', code });
    await last.next('welcome');
    for (const one of match.players) one.state = 'out';
    matches.step();
    const { summary } = await last.next('result');
    expect(summary).toMatchObject({ wave: 5, crew: 2, players: [{ bread: 25 }, { bread: 1 }, { waited: true, bread: 0 }] });
    expect(db.prepare('SELECT players, nicks FROM fale_results').all()).toEqual([{ players: 2, nicks: '["Lomdi","Hulia"]' }]);
    expect(db.prepare('SELECT best FROM fale_stats ORDER BY account_id').all()).toEqual([{ best: '{"2":5}' }, { best: '{"2":0}' }]);
    expect(await lobbyOf(last, ({ playing }) => !playing)).toMatchObject({ members: [{ nick: 'Lomdi' }, { nick: 'Hulia' }, { nick: 'Safed' }] });
  });

  it('takes one who left for good back to her own seat in a Wyprawa (§12.3)', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: EXPEDITION_PLACE, public: true });
    const { code } = await lobbyOf(host);
    host.say({ type: 'start' });
    await host.next('welcome');
    const friend = await player('Dadi');
    friend.say({ type: 'join', code });
    expect(await friend.next('welcome')).toMatchObject({ you: 1, district: EXPEDITION_PLACE });
    for (let step = 0; step < 300; step++) matches.step();
    const { run } = [...matches.running.values()][0]!.contest as ExpeditionContest;
    expect(run.players[1]).toMatchObject({ nick: 'Dadi', state: 'standing' });
    friend.say({ type: 'leave' });
    await friend.next('left');
    matches.step();
    expect(run.players[1]!.left).toBe(0);
    friend.say({ type: 'join', code });
    expect(await friend.next('welcome')).toMatchObject({ you: 1, nicks: ['Lomdi', 'Dadi'] });
    matches.step();
    expect(run.players).toHaveLength(2);
    expect(run.players[1]).toMatchObject({ left: null, state: 'standing' });
  });

  it('opens a Poczekalnia the bot asks for, and the first one in is its host (§12.3)', async () => {
    const requests = createLobbyRequests(db, () => time);
    const [id, wrong] = [requests.ask('bazar'), requests.ask('nowhere')];
    for (let step = 0; step < 60; step++) matches.step();
    const code = requests.answerTo(id)!;
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(requests.answerTo(wrong)).toBeNull();
    expect(matches.status().lobbies).toMatchObject([{ code, public: true, members: [], closesAt: KEPT_EMPTY }]);
    const guest = await player('Lomdi');
    guest.say({ type: 'games' });
    expect((await guest.next('games')).games).toMatchObject([{ code, nicks: [], playing: false, closesIn: KEPT_EMPTY }]);
    guest.say({ type: 'join', code });
    expect(await lobbyOf(guest)).toMatchObject({ host: 0, you: 0, public: true });
    guest.say({ type: 'leave' });
    await guest.next('left');
    time += KEPT_EMPTY;
    for (let step = 0; step < 60; step++) matches.step();
    expect(matches.status().lobbies).toEqual([]);
  });

  it('tells the admin panel its Poczekalnie and Mecze', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: true });
    const { code } = await lobbyOf(host);
    const friend = await player('Dadi');
    friend.say({ type: 'join', code });
    await lobbyOf(friend);
    expect(matches.status()).toMatchObject({
      connections: 2,
      matches: [],
      lobbies: [{ code, public: true, district: 'bazar', members: [{ nick: 'Lomdi', ready: false }, { nick: 'Dadi', ready: false }], startsIn: null }],
    });
    friend.say({ type: 'lobbyReady', ready: true });
    await lobbyOf(host, ({ members }) => members[1]!.ready);
    host.say({ type: 'start' });
    await host.next('welcome');
    for (let step = 0; step < 10; step++) matches.step();
    const { lobbies, matches: running } = matches.status();
    expect(lobbies).toEqual([]);
    expect(running).toMatchObject([{ code, district: 'bazar', startedAt: time, players: [{ nick: 'Lomdi', connected: true, left: null }, { nick: 'Dadi', connected: true }] }]);
    expect(running[0]!.players[0]!.hearts).toBeGreaterThan(0);
  });

  it('keeps six at most, and passes the host on', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: false });
    const { code } = await lobbyOf(host);
    const others = await Promise.all(['Dadi', 'Hulia', 'Safed', 'Rani', 'Tara', 'Mira'].map(player));
    for (const other of others.slice(0, 5)) {
      other.say({ type: 'join', code });
      await lobbyOf(other);
    }
    others[5]!.say({ type: 'join', code });
    expect(await others[5]!.next('error')).toEqual({ type: 'error', code: 'full' });
    others[5]!.say({ type: 'join', code: 'AAAAAA' });
    expect(await others[5]!.next('error')).toEqual({ type: 'error', code: 'no-lobby' });
    host.say({ type: 'kick', player: 2 });
    expect(await others[1]!.next('left')).toEqual({ type: 'left', reason: 'kicked' });
    host.say({ type: 'leave' });
    const lobby = await lobbyOf(others[0]!, ({ members }) => members[0]?.nick === 'Dadi');
    expect(lobby).toMatchObject({ host: 0, you: 0, members: [{ nick: 'Dadi' }, { nick: 'Safed' }, { nick: 'Rani' }, { nick: 'Tara' }] });
  });

  it('moves each player by her own inputs', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: false });
    const { code } = await lobbyOf(host);
    const friend = await player('Dadi');
    friend.say({ type: 'join', code });
    friend.say({ type: 'lobbyReady', ready: true });
    await lobbyOf(host, ({ members }) => members[1]?.ready === true);
    host.say({ type: 'start' });
    const start = await friend.next('snapshot');
    // Past the countdown.
    for (let step = 0; step < 200; step++) matches.step();
    // A few at a time, as they would come.
    for (let frame = 1; frame <= 60; frame += 5) {
      for (let at = frame; at < frame + 5; at++) friend.say({ type: 'input', frame: at, direction: 1, jump: false, dash: false, breath: false, interact: false });
      await settle();
      for (let step = 0; step < 5; step++) matches.step();
    }
    friend.say({ type: 'nonsense' });
    expect(await friend.next('error')).toEqual({ type: 'error', code: 'bad-message' });
    // Snapshots go every third step.
    for (let step = 0; step < 3; step++) matches.step();
    await settle();
    const last = friend.messages.filter((message): message is Message<'snapshot'> => message.type === 'snapshot').at(-1)!;
    expect(last.ack).toBe(60);
    expect(last.view.phase).toBe('break');
    expect(last.view.players[1]!.x).toBeGreaterThan(start.view.players[1]!.x + 50);
    expect(last.view.players[0]!.x).toBe(start.view.players[0]!.x);
  });

  it('measures the ping of every player', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(host);
    host.say({ type: 'start' });
    await host.next('welcome');
    for (let step = 0; step < 60; step++) matches.step();
    const ping = await host.next('ping');
    time += 100;
    host.say({ type: 'pong', time: ping.time });
    await settle();
    expect(matchOf([...matches.running.values()][0]).players[0]!.lag).toBe(3);
  });

  it('goes back to the Poczekalnia when the match is over', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(host);
    host.say({ type: 'start' });
    await host.next('welcome');
    const game = [...matches.running.values()][0]!;
    for (let step = 0; step < 200; step++) matches.step();
    matchOf(game).players[0]!.state = 'out';
    matchOf(game).players[0]!.kills = 4;
    matches.step();
    expect(await lobbyOf(host, ({ playing }) => !playing)).toMatchObject({ members: [{ nick: 'Lomdi', ready: false }] });
    expect(matches.running.size).toBe(0);
    // The server alone writes the result to the Ranking, and tells the team where it stands.
    const { summary } = await host.next('result');
    expect(summary).toMatchObject({ wave: 0, standings: { wave: { place: 1 }, points: { place: 1 } }, players: [{ nick: 'Lomdi', kills: 4, best: null, bread: 1 }] });
    expect(db.prepare('SELECT bread FROM skins').all()).toEqual([{ bread: 1 }]);
    expect(db.prepare('SELECT district, players, nicks FROM fale_results').all()).toEqual([{ district: 'bazar', players: 1, nicks: '["Lomdi"]' }]);
    expect(db.prepare('SELECT matches, kills FROM fale_stats').all()).toEqual([{ matches: 1, kills: 4 }]);
  });

  it('tells her of a Klasa the first time a match gives it, and keeps it (§17.4)', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(host);
    const play = async (): Promise<unknown> => {
      host.say({ type: 'lobbyReady', ready: true });
      host.say({ type: 'start' });
      await host.next('welcome');
      const [game] = matches.running.values();
      matchOf(game).players[0]!.earning.hits = CLASS_UNLOCKS.tank;
      for (let step = 0; step < 200; step++) matches.step();
      matchOf(game).players[0]!.state = 'out';
      matches.step();
      return (await host.next('result')).summary.players[0]!.classes;
    };
    expect(await play()).toEqual(['tank']);
    expect(await play()).toEqual([]);
    expect(db.prepare('SELECT classes FROM fale_stats').all()).toEqual([{ classes: '["tank"]' }]);
  });

  it('keeps the numbers of a match for balance, without a word of who played (§18)', async () => {
    const host = await player('Lomdi');
    db.prepare("UPDATE accounts SET admin = 1 WHERE nick = 'Lomdi'").run();
    host.say({ type: 'class', classId: 'tank' });
    host.say({ type: 'create', district: 'bazar', public: false });
    const { code } = await lobbyOf(host);
    const balance = createBalanceStore(db);
    const play = async (wave: number): Promise<void> => {
      host.say({ type: 'start' });
      await host.next('welcome');
      const [game] = matches.running.values();
      for (let step = 0; step < 200; step++) matches.step();
      matchOf(game).wave = wave;
      matchOf(game).players[0]!.kills = 4;
      matchOf(game).players[0]!.state = 'out';
      matches.step();
      await host.next('result');
    };
    // Over before the first Fala: nothing to learn.
    await play(0);
    expect(balance.read().matches).toEqual([]);
    time = Date.UTC(2026, 11, 17, 20, 15);
    await play(3);
    const { versions, matches: saved } = balance.read();
    expect(versions).toHaveLength(1);
    expect(saved).toEqual([expect.objectContaining({ version: versions[0]!.id, week: '2026-12-14', district: 'bazar', reached: 3, players: [expect.objectContaining({ classId: 'tank', kills: 4, left: null, hits: [] })] })]);
    const text = JSON.stringify(db.prepare('SELECT * FROM fale_balance').all());
    for (const trace of ['Lomdi', code, String(time)]) expect(text).not.toContain(trace);
  });

  it('puts Szybka gra players together and starts them without a host', async () => {
    const first = await player('Lomdi');
    first.say({ type: 'quick', district: 'bazar' });
    const { code } = await lobbyOf(first);
    const second = await player('Dadi');
    second.say({ type: 'quick', district: 'bazar' });
    expect(await lobbyOf(second)).toMatchObject({ code, public: true, you: 1 });
    first.say({ type: 'lobbyReady', ready: true });
    second.say({ type: 'lobbyReady', ready: true });
    expect((await lobbyOf(first, ({ members }) => members.every(({ ready }) => ready))).startsIn).toBe(QUICK_START);
    matches.step();
    expect(matches.running.size).toBe(0);
    time += QUICK_START;
    matches.step();
    expect(await second.next('welcome')).toMatchObject({ you: 1 });
  });

  it('finds a public Poczekalnia of Fale in another Dzielnica too, but not one of a Wyprawa', async () => {
    const lost = await player('Lomdi');
    lost.say({ type: 'quick', district: 'wyprawa' });
    const wyprawa = await lobbyOf(lost);
    const first = await player('Dadi');
    first.say({ type: 'quick', district: 'bazar' });
    const fale = await lobbyOf(first);
    expect(fale.code).not.toBe(wyprawa.code);
    const second = await player('Ruti');
    second.say({ type: 'quick', district: 'dybuk' });
    expect(await lobbyOf(second)).toMatchObject({ code: fale.code, district: 'bazar', you: 1 });
  });

  it('waits a minute for a player whose line is gone, and gives her the match back (§11.4)', async () => {
    const cookie = signIn('Lomdi');
    const host = await connect(cookie);
    host.say({ type: 'hello', version: PROTOCOL_VERSION });
    await host.next('hi');
    const friend = await player('Ruti');
    host.say({ type: 'create', district: 'bazar', public: false });
    const { code } = await lobbyOf(host);
    friend.say({ type: 'join', code });
    await lobbyOf(friend);
    friend.say({ type: 'lobbyReady', ready: true });
    await lobbyOf(host, ({ members }) => members[1]?.ready === true);
    host.say({ type: 'start' });
    await host.next('welcome');
    const game = [...matches.running.values()][0]!;
    host.socket.close();
    await until(() => game.seats[0]!.client === null);
    matches.step();
    expect(matchOf(game).players[0]).toMatchObject({ awayLeft: DISCONNECT.back - MATCH.stepMs, left: null });
    for (let step = 0; step < 600; step++) matches.step();

    const again = await connect(cookie);
    again.say({ type: 'hello', version: PROTOCOL_VERSION });
    expect(await again.next('welcome')).toMatchObject({ you: 0, nicks: ['Lomdi', 'Ruti'] });
    expect((await again.next('snapshot')).view.players[0]!.nick).toBe('Lomdi');
    matches.step();
    expect(matchOf(game).players[0]).toMatchObject({ awayLeft: 0, left: null, invulnerableLeft: DISCONNECT.safe - MATCH.stepMs });
    // She leads the Poczekalnia again after the match.
    expect(matches.lobbies.of(game.seats[0]!.account.id)!.members[0]!.connection.socket.readyState).toBe(WebSocket.OPEN);

    // Gone for a minute: out for good, and out of the Poczekalnia.
    matchOf(game).players[0]!.invulnerableLeft = Infinity;
    friend.socket.close();
    await until(() => game.seats[1]!.client === null);
    for (let step = 0; step <= DISCONNECT.back / MATCH.stepMs + 1; step++) matches.step();
    expect(matchOf(game).players[1]).toMatchObject({ state: 'out', left: matchOf(game).wave, brushes: 0, upgrades: {} });
    expect((await lobbyOf(again, ({ members }) => members.length === 1)).members).toMatchObject([{ nick: 'Lomdi', ready: false }]);
  });

  it('keeps the place of a minimised phone longer, with its line open or cut (§11.4)', async () => {
    const cookie = signIn('Lomdi');
    const host = await connect(cookie);
    host.say({ type: 'hello', version: PROTOCOL_VERSION });
    await host.next('hi');
    const friend = await player('Ruti');
    host.say({ type: 'create', district: 'bazar', public: false });
    const { code } = await lobbyOf(host);
    friend.say({ type: 'join', code });
    await lobbyOf(friend);

    // In the Poczekalnia, while she sends the code: the line is cut, she leads it still, and comes back to it by herself.
    host.say({ type: 'minimised', on: true });
    expect((await lobbyOf(friend, ({ members }) => members[0]!.minimised)).members.map(({ nick }) => nick)).toEqual(['Lomdi', 'Ruti']);
    host.socket.close();
    await settle();
    const again = await connect(cookie);
    again.say({ type: 'hello', version: PROTOCOL_VERSION });
    expect(await lobbyOf(again)).toMatchObject({ code, you: 0, host: 0, members: [{ nick: 'Lomdi', minimised: false }, { nick: 'Ruti' }] });

    friend.say({ type: 'lobbyReady', ready: true });
    await lobbyOf(again, ({ members }) => members[1]?.ready === true);
    again.say({ type: 'start' });
    await again.next('welcome');
    const game = [...matches.running.values()][0]!;
    again.say({ type: 'minimised', on: true });
    await until(() => game.seats[0]!.commands.length > 0);
    // Silent far longer than a dead line may be, and her socket is left alone.
    time += DISCONNECT.silent * 3;
    friend.say({ type: 'pong', time });
    await settle();
    for (let step = 0; step < 120; step++) matches.step();
    expect(game.seats[0]!.client).not.toBeNull();
    expect(matchOf(game).players[0]!.awayLeft).toBeCloseTo(DISCONNECT.minimised - 120 * MATCH.stepMs);
    expect(matchOf(game).players[0]!.left).toBeNull();
    again.say({ type: 'minimised', on: false });
    expect(await again.next('welcome')).toMatchObject({ you: 0 });
    matches.step();
    expect(matchOf(game).players[0]).toMatchObject({ awayLeft: 0, left: null });

    // Cut while asleep: the longer time still counts.
    again.say({ type: 'minimised', on: true });
    again.socket.close();
    await until(() => game.seats[0]!.client === null);
    matches.step();
    expect(matchOf(game).players[0]!.awayLeft).toBeGreaterThan(DISCONNECT.back);
  });

  it('pings also those in no Poczekalnia, before nginx cuts their silent line', async () => {
    const waiting = await player('Lomdi');
    for (let step = 0; step < 60 * 20; step++) matches.step();
    expect(await waiting.next('ping')).toMatchObject({ type: 'ping' });
  });

  it('forgets a minimised phone that has not come back to the Poczekalnia', async () => {
    const host = await player('Lomdi');
    const friend = await player('Ruti');
    host.say({ type: 'create', district: 'bazar', public: false });
    const { code } = await lobbyOf(host);
    friend.say({ type: 'join', code });
    await lobbyOf(friend);
    host.say({ type: 'minimised', on: true });
    await lobbyOf(friend, ({ members }) => members[0]!.minimised);
    time += DISCONNECT.minimised;
    for (let step = 0; step < 60; step++) matches.step();
    expect((await lobbyOf(friend, ({ members }) => members.length === 1)).members[0]).toMatchObject({ nick: 'Ruti' });
  });

  it('gives her the seat back from a socket that has not been seen to close, and closes one that went silent (§11.4)', async () => {
    const cookie = signIn('Lomdi');
    const host = await connect(cookie);
    host.say({ type: 'hello', version: PROTOCOL_VERSION });
    await host.next('hi');
    host.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(host);
    host.say({ type: 'start' });
    await host.next('welcome');
    const game = [...matches.running.values()][0]!;

    // A new network: the old socket still looks open to the server.
    const again = await connect(cookie);
    again.say({ type: 'hello', version: PROTOCOL_VERSION });
    expect(await again.next('welcome')).toMatchObject({ you: 0 });
    expect(await host.next('left')).toEqual({ type: 'left', reason: 'elsewhere' });
    await settle();
    expect(game.seats[0]!.client?.socket.readyState).toBe(WebSocket.OPEN);
    matches.step();
    expect(matchOf(game).players[0]).toMatchObject({ awayLeft: 0, left: null });

    // Silent for too long: taken for dead, she is away and has her minute.
    time += DISCONNECT.silent + 1;
    for (let step = 0; step < 60; step++) matches.step();
    await until(() => game.seats[0]!.client === null);
    matches.step();
    expect(game.seats[0]!.client).toBeNull();
    expect(matchOf(game).players[0]!.awayLeft).toBeGreaterThan(0);
  });

  it('shows everyone her Postać, and lets her wear a bought one only (§2)', async () => {
    const host = await player('Lomdi');
    const look = { kind: 'manekin', colors: { ...DEFAULT_COLORS, top: '#4d9a3a' } } as const;
    host.say({ type: 'look', look });
    host.say({ type: 'create', district: 'bazar', public: false });
    expect((await lobbyOf(host)).members[0]!.look).toEqual(look);
    host.say({ type: 'look', look: { kind: 'ready', id: 'hulia' } });
    expect(await host.next('error')).toEqual({ type: 'error', code: 'no-look' });
    db.prepare("UPDATE accounts SET state = ? WHERE nick = 'Lomdi'").run(JSON.stringify({ room: { owned: ['character-hulia'] } }));
    host.say({ type: 'look', look: { kind: 'ready', id: 'hulia' } });
    expect((await lobbyOf(host, ({ members }) => members[0]!.look.kind === 'ready')).members[0]!.look).toEqual({ kind: 'ready', id: 'hulia' });
    // A Skin counts only from the table of the servers, not from the state, which is hers to write (§20).
    db.prepare("UPDATE accounts SET state = ? WHERE nick = 'Lomdi'").run(JSON.stringify({ room: { owned: ['character-wiader'] } }));
    host.say({ type: 'look', look: { kind: 'ready', id: 'wiader' } });
    expect(await host.next('error')).toEqual({ type: 'error', code: 'no-look' });
    db.prepare(`INSERT INTO skins (account_id, owned) SELECT id, '["wiader"]' FROM accounts WHERE nick = 'Lomdi'`).run();
    host.say({ type: 'look', look: { kind: 'ready', id: 'wiader' } });
    expect((await lobbyOf(host, ({ members }) => members[0]!.look.kind === 'ready' && members[0]!.look.id === 'wiader')).members[0]!.nick).toBe('Lomdi');
    host.say({ type: 'start' });
    expect((await host.next('welcome')).looks).toEqual([{ kind: 'ready', id: 'wiader' }]);
  });

  it('shows an Emotka from the draw only when her account has it (§20)', async () => {
    const host = await player('Lomdi');
    db.prepare(`INSERT INTO skins (account_id, emotes) SELECT id, '["fire"]' FROM accounts WHERE nick = 'Lomdi'`).run();
    host.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(host);
    host.say({ type: 'start' });
    await host.next('welcome');
    const seat = [...matches.running.values()][0]!.seats[0]!;
    for (const id of ['love', 'fire', 'wave'] as const) host.say({ type: 'signal', kind: 'emote', id });
    await until(() => seat.commands.length === 2);
    expect(seat.commands).toMatchObject([{ id: 'fire' }, { id: 'wave' }]);
  });

  it('lets her play a Klasa she has earned only, and shows it to everyone (§17.5)', async () => {
    const host = await player('Lomdi');
    const friend = await player('Hulia');
    host.say({ type: 'create', district: 'bazar', public: false });
    const { code, members } = await lobbyOf(host);
    expect(members[0]!.classId).toBe('basic');
    friend.say({ type: 'join', code });
    await lobbyOf(friend);
    host.say({ type: 'class', classId: 'tank' });
    expect(await host.next('error')).toEqual({ type: 'error', code: 'no-class' });
    db.prepare("INSERT INTO fale_stats (account_id, classes) SELECT id, '[\"tank\"]' FROM accounts WHERE nick = 'Lomdi'").run();
    host.say({ type: 'class', classId: 'tank' });
    expect((await lobbyOf(friend, (lobby) => lobby.members[0]!.classId === 'tank')).members.map(({ classId }) => classId)).toEqual(['tank', 'basic']);
    friend.say({ type: 'lobbyReady', ready: true });
    await lobbyOf(host, (lobby) => lobby.members[1]?.ready === true);
    host.say({ type: 'start' });
    await host.next('welcome');
    const game = [...matches.running.values()][0]!;
    expect(matchOf(game).players.map(({ classId, hearts }) => [classId, hearts])).toEqual([['tank', 5], ['basic', 3]]);
    // Not in the middle of a Mecz.
    host.say({ type: 'class', classId: 'basic' });
    await settle();
    expect(matchOf(game).players[0]!.classId).toBe('tank');
  });

  it('gives a Łasuch the Podstawowa in a Wyprawa, and her Klasa back in Fale (§19.3)', async () => {
    const host = await player('Lomdi');
    db.prepare("INSERT INTO fale_stats (account_id, classes) SELECT id, '[\"foodie\"]' FROM accounts WHERE nick = 'Lomdi'").run();
    host.say({ type: 'class', classId: 'foodie' });
    host.say({ type: 'create', district: EXPEDITION_PLACE, public: false });
    expect((await lobbyOf(host)).members[0]!.classId).toBe('basic');
    host.say({ type: 'start' });
    await host.next('welcome');
    const { run } = [...matches.running.values()][0]!.contest as ExpeditionContest;
    expect(run.players[0]!.classId).toBe('basic');
    host.say({ type: 'leave' });
    host.say({ type: 'create', district: 'bazar', public: false });
    expect((await lobbyOf(host, (lobby) => lobby.district === 'bazar')).members[0]!.classId).toBe('foodie');
  });

  it('ends the match a minute after all its players are gone, and saves it', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(host);
    host.say({ type: 'start' });
    await host.next('welcome');
    host.socket.close();
    await settle();
    matches.step();
    expect(matches.running.size).toBe(1);
    for (let step = 0; step <= DISCONNECT.back / MATCH.stepMs + 1; step++) matches.step();
    expect(matches.running.size).toBe(0);
    expect([...matches.lobbies.all]).toEqual([]);
    expect(db.prepare('SELECT COUNT(*) AS count FROM fale_results').get()).toEqual({ count: 1 });
  });

  it('does not keep a disconnected player in the Poczekalnia once the match is over', async () => {
    const host = await player('Lomdi');
    const friend = await player('Ruti');
    host.say({ type: 'create', district: 'bazar', public: false });
    const { code } = await lobbyOf(host);
    friend.say({ type: 'join', code });
    await lobbyOf(friend);
    friend.say({ type: 'lobbyReady', ready: true });
    await lobbyOf(host, ({ members }) => members[1]?.ready === true);
    host.say({ type: 'start' });
    await host.next('welcome');
    const game = [...matches.running.values()][0]!;
    friend.socket.close();
    await settle();
    for (let step = 0; step < 200; step++) matches.step();
    matchOf(game).players[0]!.state = 'out';
    matches.step();
    expect(await lobbyOf(host, ({ playing }) => !playing)).toMatchObject({ members: [{ nick: 'Lomdi', ready: false }] });
  });

  it('lets a player out of the match for good when she leaves it', async () => {
    const host = await player('Lomdi');
    const friend = await player('Ruti');
    host.say({ type: 'create', district: 'bazar', public: false });
    const { code } = await lobbyOf(host);
    friend.say({ type: 'join', code });
    await lobbyOf(friend);
    friend.say({ type: 'lobbyReady', ready: true });
    await lobbyOf(host, ({ members }) => members[1]?.ready === true);
    host.say({ type: 'start' });
    await host.next('welcome');
    const game = [...matches.running.values()][0]!;
    friend.say({ type: 'leave' });
    await friend.next('left');
    matches.step();
    expect(matchOf(game).players[1]).toMatchObject({ state: 'out', left: 0 });
    expect(matches.running.size).toBe(1);
  });

  it('stays up when a socket sends a frame it refuses, and the others play on', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(host);
    host.say({ type: 'start' });
    await host.next('welcome');
    const rude = await player('Ruti');
    const closed = new Promise<void>((resolve) => rude.socket.once('close', () => resolve()));
    rude.socket.on('error', () => undefined);
    rude.socket.send('x'.repeat(5000));
    await closed;
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/Max payload size exceeded/));
    for (let step = 0; step < 3; step++) matches.step();
    expect(matches.running.size).toBe(1);
    expect(await host.next('snapshot')).toMatchObject({ type: 'snapshot' });
    warn.mockRestore();
  });

  it('stops only the Mecz that fails, and sends its team back to the Poczekalnia without a result', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(host);
    host.say({ type: 'start' });
    await host.next('welcome');
    const other = await player('Dadi');
    other.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(other);
    other.say({ type: 'start' });
    await other.next('welcome');
    const [broken, healthy] = [...matches.running.values()];
    // Any fault of the simulation.
    matchOf(broken).wave = 1;
    matchOf(broken).players[0]!.mover = undefined as never;
    matches.step();
    expect(await host.next('aborted')).toEqual({ type: 'aborted' });
    expect(await lobbyOf(host, ({ playing }) => !playing)).toMatchObject({ members: [{ nick: 'Lomdi', ready: false }] });
    expect([...matches.running.values()]).toEqual([healthy]);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('stopped by an error'), expect.objectContaining({ seed: broken!.seed }), expect.any(Error));
    expect(db.prepare('SELECT COUNT(*) AS count FROM fale_results').get()).toEqual({ count: 0 });
    // Only the numbers for the balance, marked.
    expect(createBalanceStore(db).read().matches).toMatchObject([{ stopped: 'error', reached: 1, players: [{}] }]);
    for (let step = 0; step < 3; step++) matches.step();
    expect(await other.next('snapshot')).toMatchObject({ type: 'snapshot' });
    error.mockRestore();
  });

  it('keeps the numbers of what was going on when the server goes down, once', async () => {
    const host = await player('Lomdi');
    host.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(host);
    host.say({ type: 'start' });
    await host.next('welcome');
    const other = await player('Dadi');
    other.say({ type: 'create', district: EXPEDITION_PLACE, public: false });
    await lobbyOf(other);
    other.say({ type: 'start' });
    await other.next('welcome');
    const [fale, expedition] = [...matches.running.values()];
    Object.assign(matchOf(fale), { wave: 3, phase: 'wave' });
    (expedition!.contest as ExpeditionContest).run.time = 60_000;
    matches.close();
    matches.close();
    expect(createBalanceStore(db).read().matches).toMatchObject([{ stopped: 'restart', wave: 2, reached: 3 }]);
    expect(createTallyStore(db).read().runs).toMatchObject([{ stopped: 'restart', won: false }]);
    expect(db.prepare('SELECT (SELECT COUNT(*) FROM fale_results) + (SELECT COUNT(*) FROM run_results) AS count').get()).toEqual({ count: 0 });
  });

  it('answers a message it failed to handle with an error, and goes on', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const host = await player('Lomdi');
    const prepare = db.prepare.bind(db);
    const once = vi.spyOn(db, 'prepare').mockImplementationOnce(() => {
      throw new Error('database is locked');
    });
    host.say({ type: 'create', district: 'bazar', public: false });
    expect(await host.next('error')).toEqual({ type: 'error', code: 'server-error' });
    once.mockImplementation(prepare);
    host.say({ type: 'create', district: 'bazar', public: false });
    expect(await lobbyOf(host)).toMatchObject({ district: 'bazar' });
    error.mockRestore();
    once.mockRestore();
  });

  it('closes the socket of an account blocked meanwhile, within a minute', async () => {
    const host = await player('Lomdi');
    const friend = await player('Ruti');
    host.say({ type: 'create', district: 'bazar', public: false });
    await lobbyOf(host);
    const closed = new Promise<void>((resolve) => host.socket.once('close', () => resolve()));
    db.prepare("UPDATE accounts SET blocked = 1 WHERE nick = 'Lomdi'").run();
    for (let step = 0; step < 60 * 60; step++) matches.step();
    await closed;
    expect(friend.socket.readyState).toBe(WebSocket.OPEN);
    await until(() => [...matches.lobbies.all].length === 0);
  });

  it('plays a Wyprawa: moves her, tells only what changed, and gives the whole back to one who returns', async () => {
    const cookie = signIn('Lomdi');
    const host = await connect(cookie);
    host.say({ type: 'hello', version: PROTOCOL_VERSION });
    await host.next('hi');
    const friend = await player('Dadi');
    host.say({ type: 'create', district: EXPEDITION_PLACE, public: false });
    const { code } = await lobbyOf(host);
    friend.say({ type: 'join', code });
    friend.say({ type: 'lobbyReady', ready: true });
    await lobbyOf(host, ({ members }) => members[1]?.ready === true);
    host.say({ type: 'start' });
    const { land, nicks } = await host.next('welcome');
    expect(nicks).toEqual(['Lomdi', 'Dadi']);
    const game = [...matches.running.values()][0]!;
    const { run } = game.contest as ExpeditionContest;
    expect(land).toBe(run.land.id);

    const page = new RunReceiver(0, nicks);
    const read = () => host.messages.splice(0).flatMap((message) => (message.type === 'run' ? [page.read(message)] : [])).at(-1)!;
    const before = run.players[0]!.mover.body.x;
    for (let step = 0; step < 200; step++) matches.step();
    for (let frame = 1; frame <= 30; frame += 5) {
      for (let at = frame; at < frame + 5; at++) host.socket.send(JSON.stringify(packInput(at, { ...NO_INPUT, direction: 1 })));
      await settle();
      for (let step = 0; step < 5; step++) matches.step();
    }
    while (run.frame % 3 !== 0) matches.step();
    // Compressed snapshots may take longer than one wait on a busy machine.
    let told = read();
    await until(() => {
      if (host.messages.some(({ type }) => type === 'run')) told = read();
      return Math.abs(told.me!.body.x - run.players[0]!.mover.body.x) < 0.005;
    });
    const { view, me } = told;
    expect(run.players[0]!.mover.body.x).toBeGreaterThan(before + 10);
    expect(me!.body.x).toBeCloseTo(run.players[0]!.mover.body.x, 2);
    expect(view).toMatchObject({ phase: 'play', land: run.land.id });

    host.socket.close();
    await until(() => game.seats[0]!.client === null);
    matches.step();
    expect(run.players[0]!.awayLeft).toBeGreaterThan(0);
    const again = await connect(cookie);
    again.say({ type: 'hello', version: PROTOCOL_VERSION });
    expect(await again.next('welcome')).toMatchObject({ you: 0, land: run.land.id });
    const whole = new RunReceiver(0, nicks).read(await again.next('run'));
    expect(whole.view.chests).toHaveLength(run.chests.length);

    expect(matches.status().matches).toMatchObject([{ district: EXPEDITION_PLACE, land: run.land.name, wave: 1 }]);
    Object.assign(run, { completed: 1, reached: 300_000, time: 360_000 });
    for (const one of run.players) Object.assign(one, { state: 'out', onions: 0 });
    matches.step();
    expect((await friend.next('runResult')).summary).toMatchObject({
      won: false,
      completed: 1,
      standings: { fastest: null, farthest: { place: 1 } },
      players: [{ nick: 'Lomdi', feats: ['firstLand'] }, { nick: 'Dadi' }],
    });
    expect(createExpeditionStore(db).ranking(2, 'farthest', null).top).toMatchObject([{ nicks: ['Lomdi', 'Dadi'], completed: 1, time: 300_000 }]);
    expect(createTallyStore(db).read().runs).toMatchObject([{ completed: 1, players: [{}, {}] }]);
    expect(matches.running.size).toBe(0);
  });
});
