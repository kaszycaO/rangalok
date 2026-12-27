import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';
import { PermissionFlagsBits, PermissionsBitField, type ButtonInteraction, type MessageCreateOptions, type ModalSubmitInteraction } from 'discord.js';
import { openDatabase } from '../../server/db.ts';
import { openInvitations, type Invitations } from '../src/invitations.ts';
import { parsePatchNotes, patchNoteEmbed, unpublished } from '../src/patchnotes.ts';
import { ASK, Requests } from '../src/requests.ts';
import { State } from '../src/state.ts';
import { buildTime, Monitor } from '../src/status.ts';

let folder: string;
let state: State;
let invitations: Invitations;
let posted: MessageCreateOptions[];
let requests: Requests;
let fail = false;
let given: string[];
let noRole = false;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'garlic-'));
  state = new State(join(folder, 'state.json'));
  invitations = openInvitations(join(folder, 'garlic.db'));
  posted = [];
  fail = false;
  given = [];
  noRole = false;
  requests = new Requests({ state, invitations, gameUrl: 'https://game', notify: '1', giveRole: async (id) => { if (noRole) throw new Error('no role'); given.push(id); }, post: async (message) => { if (fail) throw new Error('no'); posted.push(message); } });
});

const player = { id: '7', username: 'gracz', displayAvatarURL: () => 'https://cdn/a.png' };
const codes = (): { code: string; note: string; admin: number; story_locked: number }[] => openDatabase(join(folder, 'garlic.db')).prepare('SELECT code, note, admin, story_locked FROM invites').all() as never;

async function submit(): Promise<string> {
  let answer = '';
  await requests.submit({ customId: 'form', user: player, fields: { getTextInputValue: (id: string) => (id === 'who' ? 'Znajomy' : '') }, deferReply: async () => {}, editReply: async (text: string) => void (answer = text) } as unknown as ModalSubmitInteraction);
  return answer;
}

async function press(customId: string, { admin = true, dms = true } = {}): Promise<{ said: string[]; dm: string[]; form: boolean; edited: { components: unknown[] } | null }> {
  const seen = { said: [] as string[], dm: [] as string[], form: false, edited: null as { components: unknown[] } | null };
  const say = async ({ content }: { content: string }): Promise<void> => void seen.said.push(content);
  const embed = posted[0]?.embeds?.[0];
  await requests.button({
    customId,
    user: customId === ASK ? player : { id: '1' },
    memberPermissions: new PermissionsBitField(admin ? PermissionFlagsBits.ManageGuild : 0n),
    message: { embeds: embed ? [(embed as { toJSON: () => { fields: unknown[] } }).toJSON()] : [] },
    client: { users: { fetch: async () => ({ send: async (text: string) => { if (!dms) throw new Error('closed'); seen.dm.push(text); } }) } },
    showModal: async () => void (seen.form = true),
    deferUpdate: async () => {},
    reply: say,
    followUp: say,
    editReply: async (message: { components: unknown[] }) => void (seen.edited = message),
  } as unknown as ButtonInteraction);
  return seen;
}

test('from the button to the code', async () => {
  assert.equal((await press(ASK)).form, true);
  await submit();
  assert.equal(posted.length, 1);
  assert.match((await press(ASK)).said[0]!, /już czeka/);

  const { dm, edited } = await press('approve:7');
  const [invite] = codes();
  assert.equal(invite!.note, 'Discord: gracz');
  assert.equal(invite!.admin, 0);
  assert.equal(invite!.story_locked, 1);
  assert.deepEqual(given, ['7']);
  assert.ok(dm[0]!.includes(invite!.code));
  assert.deepEqual(edited!.components, []);
  assert.ok((await press(ASK)).said[0]!.includes(invite!.code));

  openDatabase(join(folder, 'garlic.db')).exec('UPDATE invites SET used_at = 1');
  const later = (await press(ASK)).said[0]!;
  assert.ok(!later.includes(invite!.code) && later.includes('użyty'));
});

test('two admins at once make one code', async () => {
  await submit();
  await Promise.all([press('approve:7'), press('approve:7')]);
  assert.equal(codes().length, 1);
});

test('closed private messages: the code waits under the button', async () => {
  await submit();
  await press('approve:7', { dms: false });
  assert.ok((await press(ASK)).said[0]!.includes(codes()[0]!.code));
});

test('only an admin decides, and a rejected player gets no code', async () => {
  await submit();
  await press('approve:7', { admin: false });
  assert.equal(codes().length, 0);
  await press('reject:7');
  await press('approve:7');
  assert.equal(codes().length, 0);
  assert.match((await press(ASK)).said[0]!, /nie przyjął/);
});

test('a code deleted in the admin panel lets the player ask again', async () => {
  await submit();
  await press('approve:7');
  openDatabase(join(folder, 'garlic.db')).exec('DELETE FROM invites');
  assert.equal((await press(ASK)).form, true);
});

test('a request that did not reach the admins may be sent again', async () => {
  fail = true;
  await assert.rejects(submit());
  assert.equal((await press(ASK)).form, true);
});

test('what was asked survives a restart', async () => {
  await submit();
  assert.deepEqual(new State(join(folder, 'state.json')).data.requests, { 7: { state: 'waiting' } });
});

test('status: one failure is a deploy, two are a fault', async () => {
  let up = true;
  const monitor = new Monitor('https://game', (async (url: string) => {
    if (!up && url.endsWith('api/health')) throw new Error('down');
    return Response.json(url.endsWith('version.json') ? { build: 'a9f8e38-my64tfta' } : { ok: true });
  }) as typeof fetch);
  assert.deepEqual(await monitor.check(), { site: true, accounts: true, multiplayer: true, builtAt: buildTime('a9f8e38-my64tfta') });
  up = false;
  assert.equal((await monitor.check()).accounts, true);
  assert.equal((await monitor.check()).accounts, false);
  up = true;
  assert.equal((await monitor.check()).accounts, true);
  assert.equal(new Date(buildTime('a9f8e38-my64tfta')!).getUTCFullYear(), 2026);
});

test('patch notes: the oldest first, no drafts, nothing twice', () => {
  const note = (id: string, date: string, draft?: boolean): object => ({ id, date, title: id, notes: ['x'], ...(draft ? { draft } : {}) });
  const all = parsePatchNotes([note('c', '2026-12-27', true), note('b', '2026-12-26'), note('a', '2026-12-20'), note('old', '2026-12-01')]);
  assert.deepEqual(unpublished(all, ['old']).map(({ id }) => id), ['a', 'b']);
  assert.throws(() => parsePatchNotes([{ id: 'x' }]), /wpis x/);
  const long = patchNoteEmbed({ id: 'l', date: '2026-12-27', title: 'l', notes: Array(100).fill('a'.repeat(100)) }, 'https://game').toJSON();
  assert.ok(long.description!.length <= 4096);
  assert.equal(long.footer!.text, '27.12.2026');
});

test('without the role the code still goes out, and the role is given at the next start, once', async () => {
  noRole = true;
  await submit();
  const { dm, edited } = await press('approve:7');
  assert.ok(dm[0]!.includes(codes()[0]!.code));
  assert.match(JSON.stringify(edited), /Nie udało się nadać roli/);
  noRole = false;
  await requests.giveMissingRoles();
  await requests.giveMissingRoles();
  assert.deepEqual(given, ['7']);
});
