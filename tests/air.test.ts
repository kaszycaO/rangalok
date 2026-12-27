import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MATCH, TILE } from '../src/config/gameplay';
import type { District } from '../src/district/types';
import { greyBlocks } from '../src/district/zones';
import { createMatch, lastVampire, stepMatch, type Match } from '../src/sim/match';
import { NO_INPUT } from '../src/sim/player';
import { viewOf } from '../src/sim/protocol';
import { createVampire } from '../src/sim/vampire';
import { parseWaves } from '../src/sim/waves';

const WAVES = parseWaves(JSON.parse(readFileSync('public/waves/waves.json', 'utf8')) as unknown);
const districtOf = (id: string): District => JSON.parse(readFileSync(`public/districts/${id}.json`, 'utf8')) as District;

/** A Fala that brings nobody by itself. */
function quiet(district: District): Match {
  const match = createMatch({ district, waves: WAVES, seed: 3, nicks: ['Lomdi'] });
  match.phase = 'wave';
  match.wave = 3;
  match.size = { count: 0, maxAlive: 0, speed: 1, bossHits: 1 } as Match['size'];
  match.queue = ['vampling'];
  return match;
}

describe('Nietoperki', () => {
  it.each(['bazar', 'dybuk', 'haweli', 'studnia', 'dworzec'])('fly round the walls of %s from every Punkt wejścia to every Punkt startu', (id) => {
    const district = districtOf(id);
    for (const start of district.objects.filter(({ type }) => type === 'start')) {
      const match = quiet(district);
      for (const { object, zone } of match.entries.filter(({ zone }) => zone !== null && match.open.has(zone))) {
        const one = quiet(district);
        const player = one.players[0]!;
        Object.assign(player.mover.body, { x: start.x, y: start.y });
        one.vampires.push(createVampire(99, 'batling', object.x, object.y, 1, 0));
        let steps = 0;
        while (player.garlic > 0 && one.vampires.length > 0 && steps < 60_000 / MATCH.stepMs) {
          stepMatch(one, [NO_INPUT]);
          steps++;
        }
        expect(player.garlic, `${object.id} (${zone}) → ${start.id}`).toBe(0);
      }
    }
  });

  it('do not fly through whole Szare bloki', () => {
    const match = quiet(districtOf('bazar'));
    const blocks = greyBlocks(match.district);
    const wall = Math.max(...blocks.map(({ x }) => x));
    const bat = createVampire(99, 'batling', wall + 6 * TILE, blocks[0]!.y, 1, 0);
    match.vampires.push(bat);
    for (let step = 0; step < 300; step++) stepMatch(match, [NO_INPUT]);
    expect(bat.body.x).toBeGreaterThan(wall);
  });
});

describe('the last vampire of a Fala', () => {
  it('is told to the page only once it is alone and has come out', () => {
    const match = quiet(districtOf('bazar'));
    const mother = createVampire(7, 'mother', 456, 336, 1, 0);
    const child = createVampire(8, 'vampling', 470, 336, 1, 0);
    child.parent = 7;
    match.vampires.push(child, mother);
    // One more waits in the queue.
    expect(viewOf(match).last).toBeNull();
    match.queue = [];
    expect(lastVampire(match)).toBe(mother);
    expect(viewOf(match).last).toBe(7);
    match.phase = 'break';
    expect(viewOf(match).last).toBeNull();
  });
});
