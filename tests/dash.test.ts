import { describe, expect, it } from 'vitest';
import { HEROINE } from '../src/config/gameplay';
import { DashController, type DashInput } from '../src/core/dash';

const { time, cooldown } = HEROINE.dash;
const input = (changes: Partial<DashInput> = {}): DashInput => ({ enabled: true, pressed: false, onGround: true, facing: 1, deltaMs: 16, ...changes });

describe('the dash', () => {
  it('needs the red', () => {
    const dash = new DashController();
    expect(dash.update(input({ enabled: false, pressed: true }))).toBe(false);
    expect(dash.active).toBe(false);
  });

  it('lasts a moment, in the direction she faces, then rests', () => {
    const dash = new DashController();
    expect(dash.update(input({ pressed: true, facing: -1 }))).toBe(true);
    expect(dash.direction).toBe(-1);
    expect(dash.active).toBe(true);
    dash.update(input({ deltaMs: time }));
    expect(dash.active).toBe(false);
    expect(dash.update(input({ pressed: true, deltaMs: cooldown / 2 }))).toBe(false);
    expect(dash.update(input({ pressed: true, deltaMs: cooldown }))).toBe(true);
  });

  it('works once in the air, again after landing or a stomp', () => {
    const dash = new DashController();
    const air = (changes: Partial<DashInput>) => input({ onGround: false, ...changes });
    expect(dash.update(air({ pressed: true }))).toBe(true);
    dash.update(air({ deltaMs: time + cooldown }));
    expect(dash.update(air({ pressed: true }))).toBe(false);
    dash.refill();
    expect(dash.update(air({ pressed: true }))).toBe(true);
    dash.update(air({ deltaMs: time + cooldown }));
    dash.update(input());
    expect(dash.update(air({ pressed: true }))).toBe(true);
  });

  it('stops at a wall or a jump', () => {
    const dash = new DashController();
    dash.update(input({ pressed: true }));
    dash.stop();
    expect(dash.active).toBe(false);
  });
});
