import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MATCH, TILE } from '../src/config/gameplay';
import type { District } from '../src/district/types';
import { blockGroups, blockTile, greyBlocks } from '../src/district/zones';
import { createMatch, stepMatch, type Match } from '../src/sim/match';
import { NO_INPUT } from '../src/sim/player';
import { createVampire } from '../src/sim/vampire';
import type { WaveFile } from '../src/sim/waves';

const read = (path: string): unknown => JSON.parse(readFileSync(`public/${path}.json`, 'utf8'));
const HAWELI = read('districts/haweli') as District;
const WAVES = (read('waves/waves') as WaveFile).waves;

/** Haweli with every door broken through. */
const OPEN: District = { ...HAWELI, objects: HAWELI.objects.filter(({ type }) => type !== 'greyBlock') };

function quiet(district = HAWELI): Match {
  const match = createMatch({ district, waves: WAVES, seed: 5, nicks: ['Lomdi'] });
  match.phase = 'break';
  match.phaseLeft = Infinity;
  match.players[0]!.mover.canDash = true;
  return match;
}

function put(match: Match, x: number, y: number): void {
  Object.assign(match.players[0]!.mover.body, { x, y, velocityX: 0, velocityY: 0 });
}

const blocks = new Map(greyBlocks(HAWELI).map((block) => [block.id, block]));

describe('Haweli', () => {
  it.each([1, -1] as const)('opens every door with one Zryw, going %i', (direction) => {
    for (const door of blockGroups(HAWELI)) {
      const tiles = door.map((id) => blockTile(blocks.get(id)!));
      const columns = tiles.map(([column]) => column);
      const floor = Math.max(...tiles.map(([, row]) => row)) + 1;
      const match = quiet();
      put(match, (direction > 0 ? Math.min(...columns) - 1 : Math.max(...columns) + 2) * TILE + (direction > 0 ? 4 : -4), floor * TILE);
      for (let step = 0; step < 10; step++) stepMatch(match, [NO_INPUT]);
      for (let step = 0; step < 40; step++) stepMatch(match, [{ ...NO_INPUT, direction, dash: step === 0 }]);
      expect([...match.broken].sort(), `drzwi ${door[0]}`).toEqual(door);
    }
  });

  it('lets a vampire on foot from the Sień follow her into every Strefa', () => {
    for (const zone of HAWELI.objects.filter(({ type }) => type === 'zone')) {
      const match = quiet(OPEN);
      put(match, zone.x, zone.y);
      const start = HAWELI.objects.find(({ id }) => id === 'entry-1')!;
      const vampire = createVampire(match.nextId++, 'guardVampire', start.x, start.y, 1, 0);
      vampire.emergeLeft = 0;
      match.vampires.push(vampire);
      const player = match.players[0]!;
      let time = 0;
      let near = Infinity;
      while (near > 2 * TILE && time++ < 90_000 / MATCH.stepMs) {
        stepMatch(match, [NO_INPUT]);
        player.hearts = 3;
        near = Math.hypot(vampire.body.x - player.mover.body.x, vampire.body.y - player.mover.body.y);
      }
      expect(near, zone.id).toBeLessThanOrEqual(2 * TILE);
    }
  });
});
