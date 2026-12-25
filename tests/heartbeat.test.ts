import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Heartbeat } from '../src/friends/heartbeat';
import { INVITES_EVERY, ONLINE_TIME, PRESENCE_EVERY, type Presence } from '../src/sim/friends';

let status: Presence;
let hidden: boolean;
let reachable: boolean;
/** When the server heard of her. */
let heard: number[];
let told: Presence[];
let heart: Heartbeat;

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  status = 'game';
  hidden = false;
  reachable = true;
  heard = [];
  told = [];
  heart = new Heartbeat({
    status: () => status,
    hidden: () => hidden,
    tell: async (now) => {
      if (!reachable) throw new Error('offline');
      heard.push(Date.now());
      told.push(now);
    },
  });
  heart.start();
});
afterEach(() => vi.useRealTimers());

const longestSilence = (): number => Math.max(...heard.slice(1).map((at, index) => at - heard[index]!));

describe('where she is, told to the server (§13)', () => {
  it('is told every 30 s in a game, every 5 s in the menus, and at once when it changes', async () => {
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(longestSilence()).toBeLessThanOrEqual(PRESENCE_EVERY + 1000);
    status = 'menu';
    await vi.advanceTimersByTimeAsync(1000);
    expect(told.at(-1)).toBe('menu');
    heard = [];
    await vi.advanceTimersByTimeAsync(60_000);
    expect(longestSilence()).toBeLessThanOrEqual(INVITES_EVERY + 1000);
  });

  it('is told again soon after the server did not hear, so one lost message does not make her offline', async () => {
    await vi.advanceTimersByTimeAsync(PRESENCE_EVERY - 500);
    reachable = false;
    // Two in a row lost: 90 s of silence, more than the 75 s after which friends see her offline.
    await vi.advanceTimersByTimeAsync(PRESENCE_EVERY + 1000);
    reachable = true;
    await vi.advanceTimersByTimeAsync(PRESENCE_EVERY);
    expect(longestSilence()).toBeLessThan(ONLINE_TIME);
  });

  it('is told at once when a phone wakes the page up in a game', async () => {
    // Asleep: no timer runs, the clock does.
    vi.setSystemTime(Date.now() + 5 * 60_000);
    heard = [];
    heart.wake();
    expect(heard).toHaveLength(1);
    // The page and the network come back together: once is enough.
    heart.wake();
    expect(heard).toHaveLength(1);
  });

  it('is told every 30 s from a hidden tab too', async () => {
    hidden = true;
    status = 'menu';
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(longestSilence()).toBeLessThanOrEqual(PRESENCE_EVERY + 1000);
  });
});
