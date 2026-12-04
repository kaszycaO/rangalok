import { describe, expect, it, vi } from 'vitest';
import { describeBuild, UpdateWatch } from '../src/core/updates';

describe('UpdateWatch', () => {
  it('stays quiet while the published build is the running one or unknown', async () => {
    const onReady = vi.fn();
    const published: (string | null)[] = ['a', null];
    const watch = new UpdateWatch('a', async () => published.shift() ?? null, onReady);
    expect(await watch.check()).toBe(false);
    expect(await watch.check()).toBe(false);
    expect(watch.ready).toBe(false);
    expect(onReady).not.toHaveBeenCalled();
  });

  it('tells once that a newer build is out and stops asking', async () => {
    const onReady = vi.fn();
    const fetchBuild = vi.fn(async () => 'b');
    const watch = new UpdateWatch('a', fetchBuild, onReady);
    expect(await watch.check()).toBe(true);
    expect(await watch.check()).toBe(true);
    expect(watch.ready).toBe(true);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(fetchBuild).toHaveBeenCalledTimes(1);
  });
});

describe('describeBuild', () => {
  it('shows the commit and the local time of the build', () => {
    const time = new Date(2026, 11, 4, 9, 5).getTime();
    expect(describeBuild(`596c467-${time.toString(36)}`)).toBe('596c467 · 04.12 09:05');
  });

  it('keeps the mark of changes not committed', () => {
    expect(describeBuild(`596c467+-${(0).toString(36)}`)).toMatch(/^596c467\+ · /);
  });

  it('shows an id it cannot read as it is', () => {
    expect(describeBuild('local')).toBe('local');
  });
});
