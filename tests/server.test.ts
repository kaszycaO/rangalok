import { mkdtempSync, readdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { backUp } from '../server/backup';
import { openDatabase } from '../server/db';
import { createExpeditionStore } from '../server/expedition';
import { createFaleStore } from '../server/fale';
import { createInvite } from '../server/invites';
import { writeMatchStatus } from '../server/status';
import { pngDataUrl } from './helpers/png';

let db: DatabaseSync;
let server: Server;

class Client {
  cookie = '';

  async send(method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: this.cookie },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) this.cookie = cookie.split(';')[0]!;
    return { status: response.status, body: await response.json() };
  }

  async join(nick: string, admin = false): Promise<any> {
    return (await this.send('POST', 'register', { nick, password: 'password1', code: createInvite(db, '', admin) })).body;
  }
}

beforeEach(async () => {
  db = openDatabase(':memory:');
  server = createApp(db, { cookiePath: '/garlic/api/', secure: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
});

describe('accounts', () => {
  it('need an invitation, which works once', async () => {
    const code = createInvite(db, '', false);
    const input = { nick: 'Lomdi', password: 'password1', code };
    expect((await new Client().send('POST', 'register', { ...input, code: 'NOPE' })).body.error).toBe('bad-invite');
    expect((await new Client().send('POST', 'register', input)).status).toBe(200);
    expect((await new Client().send('POST', 'register', { ...input, nick: 'Dadi' })).body.error).toBe('bad-invite');
  });

  it('use one invitation once even at the same moment', async () => {
    const code = createInvite(db, '', false);
    const results = await Promise.all(['one', 'two', 'three'].map((nick) => new Client().send('POST', 'register', { nick, password: 'password1', code })));
    expect(results.filter(({ status }) => status === 200)).toHaveLength(1);
  });

  it('keep the invitation when the nick is taken, whatever the letter case', async () => {
    await new Client().join('Żaba');
    const code = createInvite(db, '', false);
    expect((await new Client().send('POST', 'register', { nick: 'żABA', password: 'password1', code })).body.error).toBe('nick-taken');
    expect((await new Client().send('POST', 'register', { nick: 'inna', password: 'password1', code })).status).toBe(200);
  });

  it('log in and out', async () => {
    await new Client().join('Lomdi');
    const client = new Client();
    expect((await client.send('GET', 'me')).status).toBe(401);
    expect((await client.send('POST', 'login', { nick: 'lomdi', password: 'wrong-one' })).body.error).toBe('bad-login');
    expect((await client.send('POST', 'login', { nick: 'lomdi', password: 'password1' })).body.nick).toBe('Lomdi');
    expect((await client.send('GET', 'me')).body).toMatchObject({ nick: 'Lomdi', admin: false, revision: 0, state: {} });
    const { cookie } = client;
    await client.send('POST', 'logout', {});
    client.cookie = cookie;
    expect((await client.send('GET', 'me')).status).toBe(401);
  });

  it('stop guessing', async () => {
    await new Client().join('Lomdi');
    for (let attempt = 0; attempt < 8; attempt++) await new Client().send('POST', 'login', { nick: 'Lomdi', password: 'wrong-one' });
    expect((await new Client().send('POST', 'login', { nick: 'Lomdi', password: 'password1' })).status).toBe(429);
  });

  it('change the password and close other sessions', async () => {
    const [client, other] = [new Client(), new Client()];
    await client.join('Lomdi');
    await other.send('POST', 'login', { nick: 'Lomdi', password: 'password1' });
    expect((await client.send('POST', 'password', { current: 'wrong-one', next: 'password2' })).status).toBe(403);
    expect((await client.send('POST', 'password', { current: 'password1', next: 'password2' })).status).toBe(200);
    expect((await client.send('GET', 'me')).status).toBe(200);
    expect((await other.send('GET', 'me')).status).toBe(401);
  });
});

describe('state', () => {
  it('is kept by account and never overwrites a newer one', async () => {
    const client = new Client();
    await client.join('Lomdi');
    expect((await client.send('PUT', 'state', { revision: 0, write: 'w', state: { save: { lives: 3 } } })).body).toEqual({ revision: 1 });
    expect((await client.send('PUT', 'state', { revision: 0, write: 'w', state: {} })).status).toBe(409);
    expect((await client.send('GET', 'me')).body).toMatchObject({ revision: 1, lastWrite: 'w', state: { save: { lives: 3 } } });
    const other = new Client();
    expect((await other.join('Dadi')).state).toEqual({});
  });

  it('rejects damaged input', async () => {
    const client = new Client();
    await client.join('Lomdi');
    for (const body of [{ revision: 0 }, { revision: 'x', write: 'w', state: {} }, { revision: 0, write: 'w', state: { 'a b': 1 } }, { revision: 0, write: 'w', state: [] }]) {
      expect((await client.send('PUT', 'state', body)).status).toBe(400);
    }
    expect((await client.send('PUT', 'state', { revision: 0, write: 'w', state: { save: 'x'.repeat(600_000) } })).status).toBe(413);
    expect((await new Client().send('PUT', 'state', { revision: 0, write: 'w', state: {} })).status).toBe(401);
  });
});

describe('Fale', () => {
  it('shows the Ranking and her statistics only to the signed in, and checks the question', async () => {
    const client = new Client();
    expect((await client.send('GET', 'fale/ranking?district=bazar&players=1&table=wave')).status).toBe(401);
    const { id } = await client.join('Lomdi');
    createFaleStore(db).save({ district: 'bazar', players: 1, wave: 7, time: 90_000, points: 500, at: 1, members: [{ id, nick: 'Lomdi', kills: 9, revives: 0, downs: 1, upgrades: { far: 1 }, feats: [], classes: [], bread: 21 }] });
    const { body } = await client.send('GET', 'fale/ranking?district=bazar&players=1&table=wave');
    expect(body).toMatchObject({ top: [{ place: 1, nicks: ['Lomdi'], wave: 7 }], mine: { place: 1 } });
    expect((await client.send('GET', 'fale/ranking?district=bazar&players=6&table=wave')).status).toBe(200);
    expect((await client.send('GET', 'fale/ranking?district=bazar&players=7&table=wave')).status).toBe(400);
    expect((await client.send('GET', 'fale/ranking?district=bazar&players=1&table=kills')).status).toBe(400);
    expect((await client.send('GET', 'fale/stats')).body).toEqual({ matches: 1, kills: 9, revives: 0, downs: 1, best: { 1: 7 }, favourite: 'Dalej', feats: [], classes: [], sieges: 0 });
  });
});

describe('the Sklep Multiplayer', () => {
  it('sells and draws Skiny for the Kromki of the signed in, whatever her state says', async () => {
    const client = new Client();
    expect((await client.send('GET', 'skins')).status).toBe(401);
    expect((await client.send('POST', 'skins/draw', {})).status).toBe(401);
    const { id } = await client.join('Lomdi');
    await client.send('PUT', 'state', { revision: 0, write: 'w', state: { skins: { bread: 9999 }, room: { owned: ['character-wiader'] } } });
    expect((await client.send('GET', 'skins')).body).toEqual({ bread: 0, skins: [], emotes: [] });
    expect(await client.send('POST', 'skins/buy', { id: 'eman' })).toEqual({ status: 400, body: { error: 'no-bread' } });
    db.prepare('INSERT INTO skins (account_id, bread) VALUES (?, 360)').run(id);
    expect((await client.send('POST', 'skins/buy', { id: 'eman' })).body).toEqual({ bread: 60, skins: ['eman'], emotes: [] });
    expect(await client.send('POST', 'skins/buy', { id: 'eman' })).toEqual({ status: 400, body: { error: 'owned' } });
    expect((await client.send('POST', 'skins/buy', { id: 7 })).status).toBe(400);
    const { wallet, drawn } = (await client.send('POST', 'skins/draw', {})).body;
    expect(wallet).toEqual({ bread: 0, skins: ['eman', ...(drawn.skin ? [drawn.skin] : [])], emotes: drawn.emote ? [drawn.emote] : [] });
    expect(drawn.skin ?? drawn.emote).toBeTruthy();
    expect((await client.send('GET', 'skins')).body).toEqual(wallet);
    // Two at the same moment for the Kromki of one.
    db.prepare('UPDATE skins SET bread = 60').run();
    const both = await Promise.all([1, 2].map(() => client.send('POST', 'skins/draw', {})));
    expect(both.map(({ status }) => status).sort()).toEqual([200, 400]);
  });
});

describe('the Wyprawa', () => {
  it('shows its Ranking and her statistics only to the signed in, and checks the question', async () => {
    const client = new Client();
    expect((await client.send('GET', 'wyprawa/ranking?players=1&table=farthest')).status).toBe(401);
    expect((await client.send('GET', 'wyprawa/stats')).status).toBe(401);
    const { id } = await client.join('Lomdi');
    createExpeditionStore(db).save({ completed: 4, reached: 1_400_000, won: true, time: 1_500_000, beaten: 300, at: 1, members: [{ id, nick: 'Lomdi', kills: 300, revives: 0, downs: 1, left: null, feats: ['audience'], classes: [], bread: 140 }] });
    expect((await client.send('GET', 'wyprawa/ranking?players=1&table=fastest')).body).toMatchObject({ top: [{ place: 1, nicks: ['Lomdi'], time: 1_500_000, beaten: 300 }], mine: { place: 1 } });
    expect((await client.send('GET', 'wyprawa/ranking?players=0&table=fastest')).status).toBe(400);
    expect((await client.send('GET', 'wyprawa/ranking?players=1&table=wave')).status).toBe(400);
    expect((await client.send('GET', 'wyprawa/stats')).body).toMatchObject({ runs: 1, wins: 1, farthest: 4, fastest: 1_500_000, feats: ['audience'] });
  });
});

describe('Znajomi', () => {
  it('ask, answer, invite into a Poczekalnia and say where they are', async () => {
    const lomdi = new Client();
    const ruti = new Client();
    const me = await lomdi.join('Lomdi');
    const her = await ruti.join('Ruti');
    expect(me.tag).toMatch(/^Lomdi#\d{4}$/);
    expect((await lomdi.send('POST', 'friends', { tag: 'Ruti#0000' })).body.error).toBe('no-player');
    expect((await lomdi.send('POST', 'friends', { tag: her.tag })).body).toEqual({ result: 'sent' });
    expect((await ruti.send('POST', 'presence', { status: 'menu' })).body).toEqual({ invites: [], requests: 1, storyLocked: false });
    expect((await ruti.send('POST', 'friends/answer', { id: me.id, accept: true })).status).toBe(200);
    expect((await lomdi.send('POST', 'friends/invite', { id: her.id, code: 'abc' })).status).toBe(400);
    expect((await lomdi.send('POST', 'friends/invite', { id: her.id, code: 'ABCDEF' })).status).toBe(200);
    const { invites } = (await ruti.send('POST', 'presence', { status: 'game' })).body;
    expect(invites).toMatchObject([{ from: me.tag, code: 'ABCDEF' }]);
    expect((await lomdi.send('GET', 'friends')).body.friends).toEqual([{ id: her.id, tag: her.tag, status: 'game' }]);
    expect((await ruti.send('POST', 'presence', { status: 'away' })).status).toBe(400);
    expect((await new Client().send('GET', 'friends')).status).toBe(401);
  });
});

describe('admin', () => {
  it('is only for admins', async () => {
    const client = new Client();
    await client.join('Lomdi');
    expect((await client.send('GET', 'admin/overview')).status).toBe(403);
    expect((await client.send('GET', 'admin/balance')).status).toBe(403);
    expect((await client.send('POST', 'admin/invites', { note: '' })).status).toBe(403);
    expect((await new Client().send('GET', 'admin/overview')).status).toBe(401);
  });

  it('invites, blocks and resets passwords', async () => {
    const [admin, player] = [new Client(), new Client()];
    const me = await admin.join('Admin', true);
    const { code } = (await admin.send('POST', 'admin/invites', { note: 'Ola' })).body;
    const { id } = (await player.send('POST', 'register', { nick: 'Ola', password: 'password1', code })).body;
    const overview = (await admin.send('GET', 'admin/overview')).body;
    expect(overview.accounts.map(({ nick }: any) => nick)).toEqual(['Admin', 'Ola']);
    expect(overview.invites.find((invite: any) => invite.code === code)).toMatchObject({ note: 'Ola', nick: 'Ola' });
    expect(overview.logins).toHaveLength(2);
    expect(JSON.stringify(overview)).not.toContain('password');

    expect((await admin.send('POST', `admin/accounts/${me.id}/blocked`, { blocked: true })).status).toBe(400);
    await admin.send('POST', `admin/accounts/${id}/blocked`, { blocked: true });
    expect((await player.send('GET', 'me')).status).toBe(401);
    expect((await player.send('POST', 'login', { nick: 'Ola', password: 'password1' })).body.error).toBe('blocked');
    await admin.send('POST', `admin/accounts/${id}/blocked`, { blocked: false });

    const { password } = (await admin.send('POST', `admin/accounts/${id}/password`, {})).body;
    expect((await player.send('POST', 'login', { nick: 'Ola', password })).status).toBe(200);

    const spare = (await admin.send('POST', 'admin/invites', { note: '' })).body.code;
    expect((await admin.send('DELETE', `admin/invites/${spare}`)).status).toBe(200);
    expect((await admin.send('DELETE', `admin/invites/${code}`)).status).toBe(404);
  });

  it('leaves an account only Multiplayer, and gives the Fabuła back with its game', async () => {
    const [admin, player] = [new Client(), new Client()];
    await admin.join('Admin', true);
    const { id } = await player.join('Ola');
    await player.send('PUT', 'state', { revision: 0, write: 'w', state: { save: { lives: 3 } } });
    expect((await player.send('GET', 'me')).body.storyLocked).toBe(false);
    expect((await player.send('POST', `admin/accounts/${id}/story`, { locked: false })).status).toBe(403);
    expect((await admin.send('POST', `admin/accounts/${id}/story`, {})).status).toBe(400);
    expect((await admin.send('POST', 'admin/accounts/999/story', { locked: true })).status).toBe(404);

    await admin.send('POST', `admin/accounts/${id}/story`, { locked: true });
    // Still signed in, and an open page hears of it.
    expect((await player.send('POST', 'presence', { status: 'menu' })).body.storyLocked).toBe(true);
    expect((await player.send('GET', 'me')).body).toMatchObject({ storyLocked: true, revision: 1, state: { save: { lives: 3 } } });
    expect((await admin.send('GET', 'admin/overview')).body.accounts.map(({ storyLocked }: any) => storyLocked)).toEqual([0, 1]);

    await admin.send('POST', `admin/accounts/${id}/story`, { locked: false });
    expect((await player.send('GET', 'me')).body).toMatchObject({ storyLocked: false, state: { save: { lives: 3 } } });
  });

  it('invites to an account with only Multiplayer', async () => {
    const [admin, player] = [new Client(), new Client()];
    await admin.join('Admin', true);
    const { code } = (await admin.send('POST', 'admin/invites', { note: 'Ola', storyLocked: true })).body;
    expect((await player.send('POST', 'register', { nick: 'Ola', password: 'password1', code })).body.storyLocked).toBe(true);
    expect((await admin.send('GET', 'admin/overview')).body.invites.find((one: any) => one.code === code).storyLocked).toBe(1);
  });

  it('adds the lock to a database from before it', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'garlic-')), 'old.db');
    const old = openDatabase(path);
    old.exec("ALTER TABLE accounts DROP COLUMN story_locked; ALTER TABLE invites DROP COLUMN story_locked; INSERT INTO accounts (nick, nick_key, password, created_at) VALUES ('Ola', 'ola', 'x', 1)");
    old.close();
    const now = openDatabase(path);
    expect(now.prepare('SELECT story_locked FROM accounts').get()).toEqual({ story_locked: 0 });
    now.close();
    openDatabase(path).close();
  });

  it('shows the state of the servers and who is online', async () => {
    const [admin, player, away] = [new Client(), new Client(), new Client()];
    await admin.join('Admin', true);
    await player.join('Ola');
    await away.join('Ruti');
    expect((await player.send('GET', 'admin/server')).status).toBe(403);
    let view = (await admin.send('GET', 'admin/server')).body;
    expect(view).toMatchObject({ match: null, online: [], api: { node: process.version } });

    await player.send('PUT', 'state', { revision: 0, write: 'w', state: { save: { levelId: 'bazar', mode: 'easy' } } });
    await player.send('POST', 'presence', { status: 'game' });
    await admin.send('POST', 'presence', { status: 'menu' });
    const status = { startedAt: 1, memory: 2, node: 'v24', connections: 3, lobbies: [], matches: [] };
    writeMatchStatus(db, status, 1234);
    view = (await admin.send('GET', 'admin/server')).body;
    expect(view.match).toEqual({ at: 1234, status });
    expect(view.online).toMatchObject([
      { nick: 'Ola', presence: 'game', levelId: 'bazar', mode: 'easy' },
      { nick: 'Admin', presence: 'menu', levelId: null },
    ]);
    const { accounts } = (await admin.send('GET', 'admin/overview')).body;
    expect(accounts.map(({ nick, presence }: any) => [nick, presence])).toEqual([['Admin', 'menu'], ['Ola', 'game'], ['Ruti', null]]);
  });

  it('loads scenarios, after which a player cannot overwrite them unawares', async () => {
    const [admin, player] = [new Client(), new Client()];
    await admin.join('Admin', true);
    const { id } = await player.join('Ola');
    await player.send('PUT', 'state', { revision: 0, write: 'w', state: { save: { lives: 1 } } });
    await admin.send('POST', 'admin/scenarios', { name: 'Boss', state: { save: { lives: 9 } } });
    const [scenario] = (await admin.send('GET', 'admin/overview')).body.scenarios;
    const { state } = (await admin.send('GET', `admin/scenarios/${scenario.id}`)).body;
    await admin.send('PUT', `admin/accounts/${id}/state`, { state });
    expect((await player.send('PUT', 'state', { revision: 1, write: 'w', state: {} })).status).toBe(409);
    expect((await player.send('GET', 'me')).body).toMatchObject({ revision: 2, lastWrite: null, state: { save: { lives: 9 } } });
  });
});

describe('own Tekstury and Klocki', () => {
  it('an admin keeps them, everyone signed in reads them, nobody else changes them', async () => {
    const [admin, player, stranger] = [new Client(), new Client(), new Client()];
    await admin.join('Admin', true);
    await player.join('Ola');
    const texture = { label: 'Kafle', group: 'Własne', inset: false, image: pngDataUrl(256, 16) };
    expect((await admin.send('PUT', 'own/texture/kafle', texture)).status).toBe(200);
    expect((await admin.send('PUT', 'own/block/skrzynia', { label: 'Skrzynia', width: 2, height: 1, image: pngDataUrl(32, 16) })).status).toBe(200);
    expect((await player.send('PUT', 'own/texture/kafle', texture)).status).toBe(403);
    expect((await stranger.send('GET', 'own')).status).toBe(401);
    const { body } = await player.send('GET', 'own');
    expect(body.textures).toEqual([expect.objectContaining({ id: 'kafle', label: 'Kafle', group: 'Własne', image: texture.image })]);
    expect(body.textures[0].inset).toBeUndefined();
    expect(body.blocks).toEqual([expect.objectContaining({ id: 'skrzynia', width: 2, height: 1 })]);
    expect((await admin.send('DELETE', 'own/block/skrzynia')).status).toBe(200);
    expect((await player.send('GET', 'own')).body.blocks).toEqual([]);
  });

  it('take only pictures of the right size', async () => {
    const admin = new Client();
    await admin.join('Admin', true);
    const put = async (kind: string, body: object) => (await admin.send('PUT', `own/${kind}/a`, body)).status;
    expect(await put('texture', { label: 'A', image: pngDataUrl(64, 64) })).toBe(400);
    expect(await put('texture', { label: 'A', image: 'data:image/png;base64,AAAA' })).toBe(400);
    expect(await put('block', { label: 'A', width: 2, height: 2, image: pngDataUrl(32, 16) })).toBe(400);
    expect(await put('block', { label: 'A', width: 5, height: 1, image: pngDataUrl(80, 16) })).toBe(400);
    expect(await put('block', { label: '', width: 1, height: 1, image: pngDataUrl(16, 16) })).toBe(400);
    expect(await put('sprite', { label: 'A', image: pngDataUrl(16, 16) })).toBe(404);
  });
});

it('keeps two weeks of backups', () => {
  const directory = mkdtempSync(join(tmpdir(), 'garlic-'));
  for (let day = 1; day <= 20; day++) backUp(db, directory, new Date(Date.UTC(2026, 0, day)));
  const names = readdirSync(directory).sort();
  expect(names).toHaveLength(14);
  expect(names[0]).toBe('garlic-2026-01-07.db');
  expect(openDatabase(join(directory, names[0]!)).prepare('SELECT count(*) AS n FROM accounts').get()).toEqual({ n: 0 });
});
