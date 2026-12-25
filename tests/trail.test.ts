import { describe, expect, it } from 'vitest';
import { readLands } from '../server/lands';
import { TILE } from '../src/config/gameplay';
import { waysOf } from '../src/sim/expedition/state';
import { PathField } from '../src/sim/paths';
import { createPlayer } from '../src/sim/player';
import { wayTo } from '../src/wyprawa/trail';

describe('the trail to the Posąg', () => {
  it('leads from every start to every place of the Posąg', () => {
    for (const land of readLands('public/').lands.values()) {
      const ways = waysOf(land);
      for (const statue of land.objects.filter(({ type }) => type === 'statue')) {
        const field = new PathField(ways.graph, ways.graph.segmentBelow(statue.x, statue.y - 1)!, statue.x);
        for (const start of land.objects.filter(({ type }) => type === 'start')) {
          const way = wayTo(ways, field, createPlayer(start.x, start.y).body);
          expect(way.length, `${land.id}: ${start.id} → ${statue.id}`).toBeGreaterThan(1);
          const end = way[way.length - 1]!;
          expect(Math.hypot(end.x - statue.x, end.y - statue.y)).toBeLessThan(2 * TILE);
        }
      }
    }
  });
});
