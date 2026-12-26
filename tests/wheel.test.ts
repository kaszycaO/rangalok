import { describe, expect, it } from 'vitest';
import { ARC_ROOM, arcs, CHOSEN, ITEM } from '../src/fale/wheelArcs';

describe('the wheel of Pingi on a phone', () => {
  it('keeps every item apart, also the bigger chosen one, and on the screen', () => {
    for (const height of [280, 320, 360, 390, 412, 430]) {
      const { scale, pings, emotes } = arcs(5, 4, height);
      const items = [...pings, ...emotes];
      const apart = (ITEM * scale * (1 + CHOSEN)) / 2;
      items.forEach((one, index) => {
        for (const other of items.slice(index + 1)) expect(Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y)), `${height} px`).toBeGreaterThan(apart);
        // The thumb is in the middle: nothing under it.
        expect(Math.hypot(one.x, one.y)).toBeGreaterThan(80);
        expect(Math.abs(one.y) + (ITEM * scale * CHOSEN) / 2).toBeLessThanOrEqual(height / 2);
      });
      expect(ARC_ROOM * scale).toBeLessThanOrEqual(height / 2);
    }
  });

  it('is at its full size on every usual phone', () => {
    expect(arcs(5, 4, 320).scale).toBe(1);
  });
});
