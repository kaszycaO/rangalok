import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type Profile, type Send, type State } from '../src/account/api';
import { CloudStorage } from '../src/account/cloudStorage';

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
    return { id, nick: 'n', tag: 'n#1000', admin: false, revision: this.revision, lastWrite: this.lastWrite, state: this.state };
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
});
