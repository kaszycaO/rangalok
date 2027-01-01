import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, test } from 'node:test';
import type { ButtonInteraction, MessageCreateOptions, ModalSubmitInteraction } from 'discord.js';
import { openDatabase } from '../../server/db.ts';
import { createLobbyRequests } from '../../server/lobbyRequests.ts';
import { writeMatchStatus } from '../../server/status.ts';
import type { MatchProcessStatus } from '../../src/sim/serverStatus.ts';
import { Alarm } from '../src/alarm.ts';
import { BUG, Bugs } from '../src/bugs.ts';
import { openGame, type Game } from '../src/game.ts';
import { announce } from '../src/records.ts';
import { State } from '../src/state.ts';
import { statusEmbed, type ServerStatus } from '../src/status.ts';
import { CALL_EVERY, CALL_LASTS, Team } from '../src/team.ts';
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
    lobbies: [{ code: 'ABCDEF', mode: 'fale', place: 'Fale · Haweli', members: 2 }],
    matches: [{ code: null, mode: 'wyprawa', place: 'Wyprawa', players: 2, at: 'Kraina 3 (Ghaty)' }],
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
  const lobbies = Array.from({ length: 60 }, () => ({ code: 'ABCDEF', mode: 'fale' as const, place: 'Fale · Studnia schodkowa', members: 5 }));
  assert.ok(statusEmbed(UP, { online: 300, lobbies, matches: [] }, 'https://game').toJSON().fields!.every(({ value }) => value.length <= 1024));
});

const fale = (wave: number, time: number, nicks = ['Ola', 'E*la'], players = 2): unknown =>
  db.prepare("INSERT INTO fale_results (district, players, wave, time, points, nicks, team_key, balance, created_at) VALUES ('haweli', ?, ?, ?, 0, ?, ',1,', 1, 1)").run(players, wave, time, JSON.stringify(nicks));
const run = (won: number, time: number): unknown =>
  db.prepare("INSERT INTO run_results (players, completed, reached, won, time, beaten, nicks, team_key, season, created_at) VALUES (1, ?, 1, ?, ?, 0, '[\"Ola\"]', ',1,', 1, 1)").run(won * 9, won, time);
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
  // Beaten again before the bot looked: only the last one is told.
  fale(5, 50_000);
  fale(7, 90_000);
  // The first result of a team this big, far enough.
  fale(6, 70_000, ['Ola', 'E*la', 'Iza'], 3);
  fail = true;
  await assert.rejects(announce(game, state, post));
  fail = false;
  await announce(game, new State(statePath), post);
  await announce(game, new State(statePath), post);
  assert.equal(posted.length, 2);
  assert.match(texts()[1]!, /Haweli, 3 osoby.*Fala 6 w 1:10\. To pierwszy rekord/);
  assert.match(texts()[0]!, /Haweli, 2 osoby.*Fala 7 w 1:30\. Poprzedni rekord: Fala 5 w 0:50/);
  // A nick is never formatting.
  assert.ok(texts()[0]!.includes('E\\\\*la'));
});

test('a Wyprawa: the most Krainy, of as many the sooner', async () => {
  const krainy = (completed: number, reached: number, players = 3): unknown =>
    db.prepare("INSERT INTO run_results (players, completed, reached, won, time, beaten, nicks, team_key, season, created_at) VALUES (?, ?, ?, 0, 999999, 0, '[\"Ola\"]', ',1,', 1, 1)").run(players, completed, reached);
  krainy(1, 200_000);
  await announce(game, state, post);
  krainy(0, 0, 2);
  krainy(1, 210_000);
  await announce(game, state, post);
  assert.equal(posted.length, 0);
  krainy(1, 190_000);
  krainy(2, 360_000);
  krainy(1, 100_000);
  krainy(1, 250_000, 1);
  await announce(game, state, post);
  await announce(game, state, post);
  assert.equal(posted.length, 2);
  assert.match(texts()[0]!, /3 osoby.*2 Krainy w 6:00\. Poprzedni rekord: 1 Kraina w 3:10/);
  assert.match(texts()[1]!, /1 osoba.*1 Kraina w 4:10\. To pierwszy rekord/);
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

const lobby = (code: string, members: number, open = true, district = 'haweli'): object => ({ code, public: open, district, members: Array(members).fill({}), startsIn: null });
const mecz = (code: string, players: number, district = 'haweli'): object => ({ code, public: true, district, phase: 'wave', wave: 1, players: Array(players).fill(seat(null)) });
const live = (lobbies: object[], matches: object[] = []): void => writeMatchStatus(db, { lobbies, matches } as unknown as MatchProcessStatus, NOW);

/** A channel of calls, and the clock. */
function calling() {
  const seen = { time: NOW, opened: null as { code: string; place: string } | null, said: [] as string[], edits: [] as string[], editError: null as unknown };
  const make = (from = state): Team =>
    new Team({
      role: '5', gameUrl: 'https://game', state: from, playing: game.playing, openLobby: async () => seen.opened, now: () => seen.time,
      post: async (message) => { await post(message); return { id: `m${posted.length}` }; },
      edit: async (_, message) => { if (seen.editError) throw seen.editError; assert.deepEqual(message.allowedMentions, { parse: [] }); seen.edits.push(message.content); },
    });
  const press = (team: Team, customId: string): Promise<void> =>
    team.button({ customId, user: { id: '7' }, deferReply: async () => {}, reply: async ({ content }: { content: string }) => void seen.said.push(content), editReply: async (text: string) => void seen.said.push(text) } as unknown as ButtonInteraction);
  return { seen, make, press };
}

test('a call for a team: one in a while, also over a restart, and a failed one does not count', async () => {
  const { seen, make, press } = calling();
  const team = make();
  fail = true;
  await assert.rejects(press(team, 'team:fale'));
  fail = false;
  await Promise.all([press(team, 'team:fale'), press(team, 'team:wyprawa')]);
  assert.equal(posted.length, 1);
  assert.deepEqual(posted[0]!.allowedMentions, { roles: ['5'] });
  assert.match(String(posted[0]!.content), /<@&5> <@7> szuka ekipy do \*\*Fal\*\*/);
  assert.ok(seen.said.some((text) => text.includes('już przed chwilą')));
  await press(make(new State(statePath)), 'team:fale');
  assert.equal(posted.length, 1);
  seen.time += CALL_EVERY;
  await press(team, 'team:wyprawa');
  assert.equal(posted.length, 2);
});

test('a call opens a Poczekalnia, says its code at once and when it closes', async () => {
  const { seen, make, press } = calling();
  const team = make();
  seen.opened = { code: 'NEWONE', place: 'Wyprawa' };
  live([]);
  await press(team, 'team:wyprawa');
  // The match server has not told of it yet.
  assert.match(String(posted[0]!.content), /Wyprawa: pusta, kod \*\*NEWONE\*\*, \[dołącz\]\(https:\/\/game\/\?poczekalnia=NEWONE\)/);
  assert.match(seen.said.at(-1)!, /Poczekalnia już czeka.*NEWONE/);
  live([{ ...lobby('NEWONE', 0, true, 'wyprawa'), closesAt: NOW + 300_000 }]);
  await team.refresh();
  assert.match(seen.edits.at(-1)!, /pusta, zamknie się <t:1800000300:R>, kod \*\*NEWONE/);
  // One who plays alone may be joined.
  live([], [mecz('NEWONE', 1, 'wyprawa')]);
  await team.refresh();
  assert.match(seen.edits.at(-1)!, /Gra już trwa: Wyprawa, 1 osoba, \[dołącz\]/);
  live([]);
  seen.time += 60_000;
  await team.refresh();
  assert.match(seen.edits.at(-1)!, /Nie ma jeszcze otwartej Poczekalni/);
});

test('the game answers the bot through the database, or not at all', async () => {
  const requests = createLobbyRequests(db, () => NOW);
  const asked = game.openLobby('wyprawa');
  requests.serve((district) => (district === 'wyprawa' ? 'ABCDEF' : null));
  assert.deepEqual(await asked, { code: 'ABCDEF', place: 'Wyprawa' });
});

test('a call shows codes: only public ones of its mode, then the team that plays, and none when it is over', async () => {
  const { seen, make, press } = calling();
  let team = make();
  live([lobby('SECRET', 1, false), lobby('TRAVEL', 1, true, 'wyprawa')], [mecz('OTHERS', 3)]);
  await press(team, 'team:fale');
  assert.match(String(posted[0]!.content), /Nie ma jeszcze otwartej Poczekalni/);
  await team.refresh();
  assert.equal(seen.edits.length, 0);

  live([lobby('SECRET', 1, false), lobby('ABCDEF', 1)]);
  await team.refresh();
  await team.refresh();
  assert.equal(seen.edits.length, 1);
  assert.match(seen.edits[0]!, /Haweli: 1 osoba, kod \*\*ABCDEF\*\*/);

  // Alone is no team yet.
  live([], [mecz('ABCDEF', 1)]);
  await team.refresh();
  assert.ok(!seen.edits.at(-1)!.includes('Ekipa już gra'));
  live([], [mecz('ABCDEF', 3), mecz('OTHERS', 2)]);
  team = make(new State(statePath));
  await team.refresh();
  assert.match(seen.edits.at(-1)!, /✅ Ekipa już gra: Fale · Haweli, 3 osoby, \[dołącz\]\(https:\/\/game\/\?poczekalnia=ABCDEF\)$/);

  live([lobby('ABCDEF', 3)]);
  seen.time += CALL_LASTS;
  // Written again after a failure.
  seen.editError = new Error('no');
  await assert.rejects(team.refresh());
  seen.editError = null;
  await team.refresh();
  assert.ok(!seen.edits.at(-1)!.includes('ABCDEF') && seen.edits.at(-1)!.includes('Ekipa już gra'));
  assert.deepEqual(new State(statePath).data.calls, []);
  for (const text of [...seen.edits, String(posted[0]!.content)]) assert.ok(!text.includes('SECRET') && !text.includes('TRAVEL') && !text.includes('OTHERS'));
});

test('a call whose message was deleted is forgotten', async () => {
  const { seen, make, press } = calling();
  const team = make();
  await press(team, 'team:fale');
  live([lobby('ABCDEF', 1)]);
  seen.editError = Object.assign(new Error('Unknown Message'), { code: 10008 });
  await team.refresh();
  assert.deepEqual(new State(statePath).data.calls, []);
});

test('everyone switches the pings for themselves', async () => {
  const team = calling().make();
  const have = new Set<string>();
  const press = (): Promise<void> =>
    team.button({ customId: 'team:pings', inCachedGuild: () => true, member: { roles: { cache: have, add: async (id: string) => have.add(id), remove: async (id: string) => have.delete(id) } }, deferReply: async () => {}, editReply: async () => {} } as unknown as ButtonInteraction);
  await press();
  assert.ok(have.has('5'));
  await press();
  assert.ok(!have.has('5'));
});

test('a bug report: the form, then the answers with the version to the admins, without a mention', async () => {
  const bugs = new Bugs({ build: () => 'abc-123', post });
  let shown: { toJSON: () => { custom_id: string } } | null = null;
  await bugs.button({ showModal: async (modal: typeof shown) => void (shown = modal) } as unknown as ButtonInteraction);
  assert.equal(shown!.toJSON().custom_id, BUG);
  const said: string[] = [];
  const submit = (): Promise<void> =>
    bugs.submit({ user: { id: '7', username: 'gracz' }, fields: { getTextInputValue: (id: string) => (id === 'what' ? 'Lomdi utknęła' : 'telefon') }, deferReply: async () => {}, editReply: async (text: string) => void said.push(text) } as unknown as ModalSubmitInteraction);
  await submit();
  const text = JSON.stringify(posted[0]);
  assert.ok(['Lomdi utknęła', 'telefon', 'abc-123', '<@7>'].every((part) => text.includes(part)));
  assert.deepEqual(posted[0]!.allowedMentions, { parse: [] });
  fail = true;
  await assert.rejects(submit());
  assert.match(said[1]!, /Nie udało się/);
});

test('words', () => {
  assert.deepEqual([1, 2, 5, 12, 22].map(people), ['1 osoba', '2 osoby', '5 osób', '12 osób', '22 osoby']);
});
