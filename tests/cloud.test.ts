import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type Profile, type Send, type State } from '../src/account/api';
import { CloudStorage, localProfile } from '../src/account/cloudStorage';
import { forgetAccount, lastAccount, rememberAccount } from '../src/account/lastAccount';

const SAVE = 'garlic-girl:save';

function memory() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

class FakeServer {
  revision = 0;
  state: State = {};
  offline = false;
  error: string | null = null;
  lastWrite: string | null = null;
  loseAnswers = false;

  readonly send = (async (method: string, _path: string, body: { revision: number; write: string; state: State }) => {
    if (this.offline) throw new ApiError('offline');
    if (this.error) throw new ApiError(this.error);
    if (method === 'GET') return this.profile();
    if (body.revision !== this.revision) throw new ApiError('conflict');
    this.state = body.state;
    this.lastWrite = body.write;
    this.revision++;
    if (this.loseAnswers) throw new ApiError('offline');
    return { revision: this.revision };
  }) as unknown as Send;

  profile(id = 1): Profile {
    return { id, nick: 'n', tag: 'n#1000', admin: false, storyLocked: false, revision: this.revision, lastWrite: this.lastWrite, state: this.state };
  }
}

let local: ReturnType<typeof memory>;
let server: FakeServer;
const open = async (id = 1, from = server) => {
  const cloud = new CloudStorage(local, from.send, from.profile(id));
  return { cloud, result: await cloud.open() };
};

beforeEach(() => {
  vi.useFakeTimers();
  local = memory();
  server = new FakeServer();
});
afterEach(() => void vi.useRealTimers());

describe('cloud storage', () => {
  it('moves a game from before accounts to a new account', async () => {
    local.setItem(SAVE, '{"lives":2}');
    expect((await open()).result).toBe('ready');
    expect(server.state).toEqual({ save: { lives: 2 } });
  });

  it('asks when both an old game and the account have something', async () => {
    local.setItem(SAVE, '{"lives":2}');
    Object.assign(server, { revision: 4, state: { save: { lives: 5 } } });
    const { cloud, result } = await open();
    expect(result).toBe('conflict');
    cloud.useServer();
    expect(local.getItem(SAVE)).toBe('{"lives":5}');
  });

  it('keeps the local game when asked to', async () => {
    local.setItem(SAVE, '{"lives":2}');
    Object.assign(server, { revision: 4, state: { save: { lives: 5 } } });
    await (await open()).cloud.useLocal();
    expect(server).toMatchObject({ revision: 5, state: { save: { lives: 2 } } });
  });

  it('brings the game to another device', async () => {
    Object.assign(server, { revision: 3, state: { save: { lives: 5 } } });
    expect((await open()).result).toBe('ready');
    expect(local.getItem(SAVE)).toBe('{"lives":5}');
  });

  it('sends many changes at once', async () => {
    const { cloud } = await open();
    cloud.setItem(SAVE, '{"lives":1}');
    cloud.setItem(SAVE, '{"lives":2}');
    await vi.advanceTimersByTimeAsync(1000);
    expect(server).toMatchObject({ revision: 1, state: { save: { lives: 2 } } });
  });

  it('plays on without a connection and sends later, also after a reload', async () => {
    const { cloud } = await open();
    server.offline = true;
    cloud.setItem(SAVE, '{"lives":1}');
    await vi.advanceTimersByTimeAsync(1000);
    expect(cloud.outdated).toBe(false);
    expect(await cloud.flush()).toBe(false);
    server.offline = false;
    expect((await open()).result).toBe('ready');
    expect(server.state).toEqual({ save: { lives: 1 } });
  });

  it('never overwrites a state changed elsewhere', async () => {
    const { cloud } = await open();
    Object.assign(server, { revision: 1, state: { save: { lives: 9 } } });
    cloud.setItem(SAVE, '{"lives":1}');
    await vi.advanceTimersByTimeAsync(1000);
    expect(cloud.outdated).toBe(true);
    expect(server.state).toEqual({ save: { lives: 9 } });
    expect((await open()).result).toBe('conflict');
  });

  it('knows its own write when the answer was lost, after a reload and without one', async () => {
    const { cloud } = await open();
    server.loseAnswers = true;
    cloud.setItem(SAVE, '{"lives":1}');
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.revision).toBe(1);
    server.loseAnswers = false;
    cloud.setItem(SAVE, '{"lives":2}');
    await vi.advanceTimersByTimeAsync(2000);
    expect(server.state).toEqual({ save: { lives: 2 } });
    expect(cloud.outdated).toBe(false);

    server.loseAnswers = true;
    cloud.setItem(SAVE, '{"lives":3}');
    await vi.advanceTimersByTimeAsync(1000);
    server.loseAnswers = false;
    expect((await open()).result).toBe('ready');
    expect(server.state).toEqual({ save: { lives: 3 } });
  });

  it('stops when the session ends', async () => {
    const { cloud } = await open();
    server.error = 'signed-out';
    cloud.setItem(SAVE, '{"lives":1}');
    await vi.advanceTimersByTimeAsync(1000);
    expect(cloud.outdated).toBe(true);
  });

  it('keeps accounts of one browser apart, with unsent changes', async () => {
    const other = new FakeServer();
    const { cloud } = await open(1);
    server.offline = true;
    cloud.setItem(SAVE, '{"lives":1}');
    await vi.advanceTimersByTimeAsync(1000);

    await open(2, other);
    expect(local.getItem(SAVE)).toBeNull();
    expect(() => cloud.setItem(SAVE, '{"lives":7}')).toThrow();
    expect(local.getItem(SAVE)).toBeNull();

    server.offline = false;
    await open(1);
    expect(local.getItem(SAVE)).toBe('{"lives":1}');
    expect(server.state).toEqual({ save: { lives: 1 } });
    expect(other.state).toEqual({});
  });

  it('does not send again what the server refused, but tries with the next change', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const send = vi.fn(server.send);
    const cloud = new CloudStorage(local, send as unknown as Send, server.profile());
    await cloud.open();
    server.error = 'too-large';
    cloud.setItem(SAVE, '{"lives":3}');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledOnce();
    expect(cloud).toMatchObject({ refused: true, pending: true, outdated: false });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('too-large'));
    server.error = null;
    cloud.setItem(SAVE, '{"lives":2}');
    await vi.advanceTimersByTimeAsync(1000);
    expect(cloud).toMatchObject({ refused: false, pending: false });
    expect(server.state).toEqual({ save: { lives: 2 } });
    warn.mockRestore();
  });
});

describe('a start without a connection', () => {
  const start = () => {
    const profile = localProfile(local, lastAccount(local))!;
    const cloud = new CloudStorage(local, server.send, profile);
    cloud.openOffline();
    return cloud;
  };

  beforeEach(async () => {
    Object.assign(server, { revision: 3, state: { save: { lives: 5 } } });
    await open();
    rememberAccount(local, server.profile());
    server.offline = true;
  });

  it('needs an account that played here and did not sign out', async () => {
    expect(localProfile(local, lastAccount(local))).toMatchObject({ id: 1, nick: 'n', tag: 'n#1000', revision: 3 });
    expect(localProfile(local, { id: 2, nick: 'x', tag: 'x#1', admin: false, storyLocked: false })).toBeNull();
    forgetAccount(local);
    expect(localProfile(local, lastAccount(local))).toBeNull();
    local.setItem('garlic-girl:account', '{broken');
    expect(lastAccount(local)).toBeNull();
  });

  it('keeps the game here and sends it once the server answers', async () => {
    const cloud = start();
    expect(cloud.getItem(SAVE)).toBe('{"lives":5}');
    cloud.setItem(SAVE, '{"lives":4}');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(cloud).toMatchObject({ disconnected: true, pending: true, outdated: false });
    server.offline = false;
    await vi.advanceTimersByTimeAsync(16_000);
    expect(server).toMatchObject({ revision: 4, state: { save: { lives: 4 } } });
    expect(cloud).toMatchObject({ disconnected: false, pending: false });
  });

  it('waits also for a server in trouble', async () => {
    const cloud = start();
    Object.assign(server, { offline: false, error: 'server' });
    await vi.advanceTimersByTimeAsync(16_000);
    expect(cloud).toMatchObject({ disconnected: true, outdated: false });
    server.error = null;
    await vi.advanceTimersByTimeAsync(16_000);
    expect(cloud).toMatchObject({ disconnected: false, outdated: false });
  });

  it('notices a game played elsewhere, even with nothing to send, and overwrites nothing', async () => {
    const cloud = start();
    cloud.onConnected = vi.fn();
    Object.assign(server, { offline: false, revision: 7, lastWrite: 'elsewhere', state: { save: { lives: 9 } } });
    await vi.advanceTimersByTimeAsync(16_000);
    expect(cloud.onConnected).toHaveBeenCalledOnce();
    expect(cloud.outdated).toBe(true);
    expect(server.state).toEqual({ save: { lives: 9 } });
  });

  it('stops when the session has ended, with the changes kept for the next sign-in', async () => {
    const cloud = start();
    cloud.setItem(SAVE, '{"lives":1}');
    Object.assign(server, { offline: false, error: 'signed-out' });
    await vi.advanceTimersByTimeAsync(16_000);
    expect(cloud.outdated).toBe(true);
    server.error = null;
    await open();
    expect(server.state).toEqual({ save: { lives: 1 } });
  });
});
