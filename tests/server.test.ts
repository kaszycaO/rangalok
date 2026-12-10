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
import { createInvite } from '../server/invites';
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

describe('admin', () => {
  it('is only for admins', async () => {
    const client = new Client();
    await client.join('Lomdi');
    expect((await client.send('GET', 'admin/overview')).status).toBe(403);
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
