import { afterEach, describe, expect, it, vi } from 'vitest';
import { FaleConnection, OPEN_TIMEOUT } from '../src/fale/connection';
import { InputQueue } from '../src/sim/inputs';
import { NO_INPUT } from '../src/sim/player';

/** A socket that never gets through, as on a poor network, until it is closed. */
class SilentSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static made: SilentSocket[] = [];
  readyState = SilentSocket.CONNECTING;
  constructor() {
    super();
    SilentSocket.made.push(this);
  }
  send(): void {}
  close(): void {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
  /** The server greets it. */
  greet(): void {
    this.readyState = SilentSocket.OPEN;
    this.dispatchEvent(new Event('open'));
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'hi' }) }));
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  SilentSocket.made = [];
});

describe('FaleConnection', () => {
  it('gives up on a server that does not greet in time, as on a lost line', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', SilentSocket);
    vi.stubGlobal('location', new URL('https://reeja.store/garlic/'));
    const connection = new FaleConnection();
    const heard: string[] = [];
    connection.listen((message) => heard.push(message.type));
    const opened = connection.open();
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT - 1);
    expect(heard).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await opened).toBe(false);
    expect(connection.closed).toBe('lost');
    expect(heard).toEqual(['closed']);
  });

  it('numbers the inputs on, never anew: the server takes only newer ones', () => {
    const connection = new FaleConnection();
    // The scene before a lost line sends its last input late, then the scene after it goes on.
    const queue = new InputQueue();
    const late = Array.from({ length: 500 }, () => connection.nextInput()).at(-1)!;
    expect(queue.push(late, NO_INPUT)).toBe(true);
    expect(queue.push(connection.nextInput(), { ...NO_INPUT, direction: 1 })).toBe(true);
    connection.close();
    expect(connection.nextInput()).toBeGreaterThan(late);
  });

  it('keeps a socket the server has greeted', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', SilentSocket);
    vi.stubGlobal('location', new URL('https://reeja.store/garlic/'));
    const connection = new FaleConnection();
    const opened = connection.open();
    SilentSocket.made[0]!.greet();
    expect(await opened).toBe(true);
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT * 2);
    expect(SilentSocket.made[0]!.readyState).toBe(SilentSocket.OPEN);
  });
});
