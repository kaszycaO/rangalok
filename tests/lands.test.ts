import { describe, expect, it } from 'vitest';
import { readLands } from '../server/lands';
import { validateLand } from '../src/land/validate';
import { drawnLand, FLAT } from './drawnLand';

describe('Krainy', () => {
  it('in the game are all valid', () => {
    const { lands, errors } = readLands('public/');
    expect(errors).toEqual([]);
    expect(lands.size).toBeGreaterThan(0);
  });

  it('must have enough places to draw from', () => {
    expect(validateLand(drawnLand(FLAT)).errors.join()).toContain('miejsc na Skrzynki');
  });

  it('may not have a pit without a way out', () => {
    const rows = [...Array.from({ length: 10 }, () => '.'.repeat(40)), `S${'.'.repeat(39)}`.padStart(40, '.').slice(0, 40)];
    const pit = [...rows, ...Array.from({ length: 6 }, () => `${'#'.repeat(20)}....${'#'.repeat(16)}`), '#'.repeat(40)];
    pit[10] = `..S..T${'.'.repeat(34)}`;
    const { errors } = validateLand(drawnLand(pit, { stage: 'throne' }));
    expect(errors.join()).toContain('Pułapka bez wyjścia');
  });
});
