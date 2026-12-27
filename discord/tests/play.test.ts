import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, test } from 'node:test';
import type { ButtonInteraction, MessageCreateOptions } from 'discord.js';
import { openDatabase } from '../../server/db.ts';
import { writeMatchStatus } from '../../server/status.ts';
import type { MatchProcessStatus } from '../../src/sim/serverStatus.ts';
import { Alarm } from '../src/alarm.ts';
import { openGame, type Game } from '../src/game.ts';
import { announce } from '../src/records.ts';
import { State } from '../src/state.ts';
import { statusEmbed, type ServerStatus } from '../src/status.ts';
import { CALL_EVERY, Team } from '../src/team.ts';
import { people } from '../src/words.ts';

const NOW = 1_800_000_000_000;
let db: DatabaseSync;
let game: Game;
let state: State;
let statePath: string;
let posted: MessageCreateOptions[];
let fail = false;
const post = async (message: MessageCreateOptions): Promise<void> => {
  if (fail) throw new Error('no');
  posted.push(message);
};

beforeEach(() => {
  const folder = mkdtempSync(join(tmpdir(), 'garlic-'));
  const path = join(folder, 'garlic.db');
  statePath = join(folder, 'state.json');
  game = openGame(path, () => NOW);
  db = openDatabase(path);
  state = new State(statePath);
  posted = [];
  fail = false;
});

const UP: ServerStatus = { site: true, accounts: true, multiplayer: true, builtAt: null };
const seat = (left: number | null): object => ({ nick: 'x', left });
const status = {
  lobbies: [
    { code: 'ABCDEF', public: true, district: 'haweli', members: [{}, {}], startsIn: null },
    { code: 'SECRET', public: false, district: 'bazar', members: [{}], startsIn: null },
    { code: 'FULLLL', public: true, district: 'bazar', members: [{}, {}, {}, {}, {}, {}], startsIn: null },
  ],
  matches: [
    { code: 'HIDDEN', public: false, district: 'wyprawa', phase: 'play', wave: 3, land: 'Ghaty', players: [seat(null), seat(null), seat(1)] },
    { code: 'OVEROV', public: true, district: 'bazar', phase: 'over', wave: 3, players: [seat(null)] },
  ],
} as unknown as MatchProcessStatus;

test('who plays: public Poczekalnie with a place and running Mecze, no private codes', () => {
  writeMatchStatus(db, status, NOW - 1000);
  const add = db.prepare('INSERT INTO accounts (nick, nick_key, password, created_at, blocked, presence_at) VALUES (?, ?, ?, 1, 0, ?)');
  add.run('Ola', 'ola', 'x', NOW - 10_000);
  add.run('Ela', 'ela', 'x', NOW - 600_000);
  const playing = game.playing();
  assert.deepEqual(playing, {
    online: 1,
    lobbies: [{ code: 'ABCDEF', place: 'Fale · Haweli', members: 2 }],
    matches: [{ place: 'Wyprawa', players: 2, at: 'Kraina 3 (Ghaty)' }],
  });
  const text = JSON.stringify(statusEmbed(UP, playing, 'https://game').toJSON());
  assert.ok(text.includes('ABCDEF') && text.includes('1 osoba') && !text.includes('SECRET') && !text.includes('HIDDEN'));
});

test('who plays: a silent match server shows nothing old, and an unread database no field', () => {
  writeMatchStatus(db, status, NOW - 60_000);
  assert.deepEqual(game.playing(), { online: 0, lobbies: [], matches: [] });
  assert.ok(!JSON.stringify(statusEmbed(UP, null, 'https://game').toJSON()).includes('Teraz w grze'));
});

test('a long list still fits in the embed', () => {
  const lobbies = Array.from({ length: 60 }, () => ({ code: 'ABCDEF', place: 'Fale · Studnia schodkowa', members: 5 }));
  assert.ok(statusEmbed(UP, { online: 300, lobbies, matches: [] }, 'https://game').toJSON().fields!.every(({ value }) => value.length <= 1024));
});

const fale = (wave: number, time: number, nicks = ['Ola', 'E*la'], players = 2): unknown =>
  db.prepare("INSERT INTO fale_results (district, players, wave, time, points, nicks, team_key, balance, created_at) VALUES ('haweli', ?, ?, ?, 0, ?, ',1,', 1, 1)").run(players, wave, time, JSON.stringify(nicks));
const run = (won: number, time: number): unknown =>
  db.prepare("INSERT INTO run_results (players, completed, reached, won, time, beaten, nicks, team_key, season, created_at) VALUES (1, 9, 1, ?, ?, 0, '[\"Ola\"]', ',1,', 1, 1)").run(won, time);
const texts = (): string[] => posted.map(({ embeds }) => JSON.stringify(embeds));

test('records: old results are not announced, then only better ones, each once', async () => {
  fale(5, 60_000);
  await announce(game, state, post);
  assert.equal(posted.length, 0);
  fale(4, 1000);
  fale(5, 60_000);
  fale(3, 1000, ['Ola'], 1);
  await announce(game, state, post);
  assert.equal(posted.length, 0);
  fale(5, 50_000);
  fale(7, 90_000);
  fail = true;
  await assert.rejects(announce(game, state, post));
  fail = false;
  await announce(game, new State(statePath), post);
  await announce(game, new State(statePath), post);
  assert.equal(posted.length, 2);
  assert.match(texts()[1]!, /Haweli, 2 osoby.*Fala 7 w 1:30\. Poprzedni rekord: Fala 5 w 0:50/);
  // A nick is never formatting.
  assert.ok(texts()[0]!.includes('E\\\\*la'));
});

test('Izabela: every victory, the first one apart', async () => {
  await announce(game, state, post);
  run(0, 1000);
  run(1, 90_000);
  run(1, 80_000);
  await announce(game, state, post);
  assert.equal(posted.length, 2);
  assert.match(texts()[0]!, /po raz pierwszy/);
  assert.ok(!texts()[1]!.includes('po raz pierwszy'));
});

test('the alarm: once when it falls, once when it is back, also over a restart', async () => {
  let time = NOW;
  const make = (): Alarm => new Alarm({ state: new State(statePath), notify: '9', post, now: () => time });
  const down = { ...UP, multiplayer: false };
  let alarm = make();
  // Just started: it may be a deploy.
  await alarm.check(down);
  assert.equal(posted.length, 0);
  fail = true;
  await assert.rejects(alarm.check(down));
  fail = false;
  await alarm.check(down);
  await alarm.check(down);
  assert.equal(posted.length, 1);
  assert.match(String(posted[0]!.content), /<@9>\n🔴 Nie działa: Multiplayer/);
  time += 7 * 60_000;
  alarm = make();
  await alarm.check(UP);
  await alarm.check(UP);
  assert.equal(posted.length, 2);
  assert.match(String(posted[1]!.content), /🟢 Znów działa: Multiplayer \(przerwa ok\. 7 min\)/);
});

test('a call for a team: one in a while, and a failed one does not count', async () => {
  let time = NOW;
  const team = new Team({ role: '5', gameUrl: 'https://game', post, now: () => time });
  const said: string[] = [];
  const press = (customId: string): Promise<void> =>
    team.button({ customId, user: { id: '7' }, deferReply: async () => {}, reply: async ({ content }: { content: string }) => void said.push(content), editReply: async (text: string) => void said.push(text) } as unknown as ButtonInteraction);
  fail = true;
  await assert.rejects(press('team:fale'));
  fail = false;
  await Promise.all([press('team:fale'), press('team:wyprawa')]);
  assert.equal(posted.length, 1);
  assert.deepEqual(posted[0]!.allowedMentions, { roles: ['5'] });
  assert.match(String(posted[0]!.content), /<@&5> <@7> szuka ekipy do \*\*Fal\*\*/);
  assert.ok(said.some((text) => text.includes('już przed chwilą')));
  time += CALL_EVERY;
  await press('team:wyprawa');
  assert.equal(posted.length, 2);
});

test('everyone switches the pings for themselves', async () => {
  const team = new Team({ role: '5', gameUrl: 'https://game', post });
  const have = new Set<string>();
  const press = (): Promise<void> =>
    team.button({ customId: 'team:pings', inCachedGuild: () => true, member: { roles: { cache: have, add: async (id: string) => have.add(id), remove: async (id: string) => have.delete(id) } }, deferReply: async () => {}, editReply: async () => {} } as unknown as ButtonInteraction);
  await press();
  assert.ok(have.has('5'));
  await press();
  assert.ok(!have.has('5'));
});

test('words', () => {
  assert.deepEqual([1, 2, 5, 12, 22].map(people), ['1 osoba', '2 osoby', '5 osób', '12 osób', '22 osoby']);
});
