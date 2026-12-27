import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { PermissionFlagsBits as P } from 'discord.js';
import { BOT_PERMISSIONS, connect, WRITING } from '../src/api.ts';
import type { Layout } from '../src/config.ts';
import { setup } from '../src/setup.ts';

/** A small Discord: one server, its channels, kept in memory. */
interface Channel { id: string; name: string; type: number; position: number; parent_id: string | null; topic?: string | null; permission_overwrites: { id: string; type: number; allow: string; deny: string }[] }
const GUILD = '100';
const BOT = '200';
let channels: Channel[] = [];
let writes: string[] = [];
let madeRoles: { id: string; name: string; permissions: string; mentionable: boolean; position: number }[] = [];
let next = 1000;
let server: Server;
let api = '';

before(async () => {
  server = createServer((request, response) => {
    let text = '';
    request.on('data', (part) => (text += part));
    request.on('end', () => {
      const body = text === '' ? null : JSON.parse(text);
      const path = request.url!.replace('/v10', '');
      const send = (value: unknown): void => void response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
      if (request.method !== 'GET') writes.push(`${request.method} ${path}`);
      const [, , id = '', , overwrite = ''] = path.split('/');
      const channel = channels.find((one) => one.id === id);
      switch (request.method) {
        case 'GET':
          if (path === '/users/@me/guilds') return send([{ id: GUILD, name: 'Test' }]);
          if (path === '/users/@me') return send({ id: BOT });
          if (path === `/guilds/${GUILD}`) return send({ id: GUILD, name: 'Test', roles: [...madeRoles, { id: GUILD, name: '@everyone', permissions: String(P.ViewChannel | P.SendMessages) }, { id: '201', name: 'Bot', permissions: String(BOT_PERMISSIONS), position: 5, tags: { bot_id: BOT } }, { id: '300', name: 'Ekipa', permissions: '0' }] });
          return send(channels);
        case 'POST': {
          if (path.endsWith('/roles')) {
            const role = { id: String(next++), position: 1, ...body };
            madeRoles.push(role);
            return send(role);
          }
          const made = { id: String(next++), position: channels.length, parent_id: null, permission_overwrites: [], ...body };
          channels.push(made);
          return send(made);
        }
        case 'PUT':
          channel!.permission_overwrites = [...channel!.permission_overwrites.filter((one) => one.id !== overwrite), { id: overwrite, ...body }];
          return send({});
        case 'PATCH':
          if (path === `/guilds/${GUILD}/channels`) for (const move of body) Object.assign(channels.find((one) => one.id === move.id)!, move);
          else if (path.includes('/roles/')) Object.assign(madeRoles.find((role) => path.endsWith(role.id))!, body);
          else Object.assign(channel!, body);
          return send({});
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

beforeEach(() => {
  writes = [];
  madeRoles = [];
  channels = [
    { id: '1', name: 'Kanały tekstowe', type: 4, position: 0, parent_id: null, permission_overwrites: [] },
    { id: '2', name: 'ogólny', type: 0, position: 0, parent_id: '1', permission_overwrites: [] },
    { id: '3', name: 'informacje', type: 0, position: 1, parent_id: '1', topic: null, permission_overwrites: [{ id: '300', type: 0, allow: String(P.SendMessages), deny: '0' }, { id: GUILD, type: 0, allow: String(P.SendMessages | P.AddReactions), deny: '0' }] },
    { id: '4', name: 'stare', type: 0, position: 2, parent_id: '1', permission_overwrites: [] },
  ];
});

const LAYOUT: Layout = {
  bot: { welcome: 'powitanie', status: 'informacje', patchnotes: 'patchnotesy', requests: 'prośby', alarms: 'prośby', team: 'powitanie', records: 'informacje', bugs: 'powitanie', reports: 'prośby' },
  roles: { player: 'Gracz', team: 'Chętni' },
  categories: [
    { name: 'Rangalok', channels: [{ name: 'powitanie', access: 'readonly' }, { name: 'informacje', access: 'readonly' }, { name: 'gracze', access: 'players' }] },
    { name: 'Administracja', channels: [{ name: 'prośby', access: 'private' }] },
  ],
  archive: ['4'],
};
const go = async (apply: boolean): Promise<string[]> => {
  const lines: string[] = [];
  await setup(connect('token', api), apply, LAYOUT, (line) => lines.push(line));
  return lines;
};
const named = (name: string): Channel => channels.find((channel) => channel.name === name)!;
const everyone = (name: string): { allow: bigint; deny: bigint } => {
  const { allow, deny } = named(name).permission_overwrites.find(({ id }) => id === GUILD)!;
  return { allow: BigInt(allow), deny: BigInt(deny) };
};

test('the plan changes nothing', async () => {
  const lines = await go(false);
  assert.deepEqual(writes, []);
  assert.ok(lines.some((line) => line.includes('Nowy kanał #powitanie')));
});

test('apply makes the layout, keeps the rest, and a second time has nothing to do', async () => {
  const lines = await go(true);
  assert.equal(named('powitanie').parent_id, named('Rangalok').id);
  assert.equal(named('informacje').id, '3');
  assert.equal(named('informacje').parent_id, named('Rangalok').id);
  assert.equal(everyone('informacje').deny, WRITING);
  // Other permissions of @everyone stay.
  assert.equal(everyone('informacje').allow, P.AddReactions);
  assert.equal(everyone('prośby').deny, P.ViewChannel);
  assert.equal(everyone('stare').deny, P.ViewChannel);
  assert.equal(named('stare').parent_id, named('Archiwum').id);
  assert.deepEqual(named('ogólny').permission_overwrites, []);
  assert.equal(everyone('gracze').deny, P.ViewChannel);
  const [player, team] = ['Gracz', 'Chętni'].map((name) => madeRoles.find((role) => role.name === name)!);
  assert.equal(named('gracze').permission_overwrites.find(({ id }) => id === player!.id)!.allow, String(P.ViewChannel));
  assert.deepEqual([player!.permissions, player!.mentionable, team!.mentionable], ['0', false, true]);
  assert.ok(lines.some((line) => line.startsWith('! #informacje') && line.includes('Ekipa')));
  assert.deepEqual(channels.filter(({ type }) => type === 4).toSorted((a, b) => a.position - b.position).map(({ name }) => name), ['Rangalok', 'Administracja', 'Kanały tekstowe', 'Archiwum']);
  assert.ok(named('powitanie').position < named('informacje').position);
  assert.ok(!writes.some((write) => write.startsWith('DELETE')));

  writes = [];
  assert.ok((await go(true)).includes('Wszystko jest już tak, jak w layout.json.'));
  assert.deepEqual(writes, []);
});

test('the bot gets its own permission before @everyone loses theirs', async () => {
  await go(true);
  const puts = writes.filter((write) => write.startsWith('PUT /channels/4/'));
  assert.deepEqual(puts, [`PUT /channels/4/permissions/${BOT}`, `PUT /channels/4/permissions/${GUILD}`]);
});

test('a channel that keeps the bot out stops apply before the first change', async () => {
  named('informacje').permission_overwrites = [{ id: GUILD, type: 0, allow: '0', deny: String(WRITING | P.ManageRoles | P.ManageChannels) }];
  assert.ok((await go(false)).some((line) => line.startsWith('! Bot nie może zmienić: #informacje')));
  await assert.rejects(go(true), /#informacje/);
  assert.deepEqual(writes, []);
  // Let in by hand, for its role or for itself.
  named('informacje').permission_overwrites.push({ id: '201', type: 0, allow: String(P.ManageRoles | P.ManageChannels), deny: '0' });
  await go(true);
  assert.equal(named('informacje').parent_id, named('Rangalok').id);
});

test('a forum is moved, not made anew', async () => {
  channels.push({ id: '5', name: 'pomysły', type: 15, position: 3, parent_id: '1', permission_overwrites: [] });
  await setup(connect('token', api), true, { ...LAYOUT, categories: [{ name: 'Rangalok', channels: [{ name: 'pomysły', access: 'open' }] }], archive: [] }, () => {});
  assert.equal(channels.filter(({ name }) => name === 'pomysły').length, 1);
  assert.equal(named('pomysły').parent_id, named('Rangalok').id);
});

test('an existing channel becomes one for players, also with a role made only now', async () => {
  channels.push({ id: '6', name: 'gracze', type: 0, position: 4, parent_id: '1', permission_overwrites: [] });
  await go(true);
  assert.ok(named('gracze').permission_overwrites.some(({ id, allow }) => id === madeRoles.find(({ name }) => name === 'Gracz')!.id && allow === String(P.ViewChannel)));
  assert.ok((await go(true)).includes('Wszystko jest już tak, jak w layout.json.'));
});

test('a role above the bot is reported', async () => {
  madeRoles.push({ id: '77', name: 'Gracz', permissions: '0', mentionable: false, position: 9 });
  assert.ok((await go(false)).some((line) => line.startsWith('! Rola „Gracz”')));
  // At the bot's own position: only an older one is above it.
  Object.assign(madeRoles[0]!, { position: 5 });
  assert.ok((await go(false)).some((line) => line.startsWith('! Rola „Gracz”')));
  Object.assign(madeRoles[0]!, { id: '900' });
  assert.ok(!(await go(false)).some((line) => line.startsWith('! Rola „Gracz”')));
});
