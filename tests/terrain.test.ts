import { expect, it } from 'vitest';
import { terrainFrame } from '../src/level/terrain';

it('picks the terrain tile by its exposed sides', () => {
  const area = { terrain: ['.....', '.###.', '.....', '#####'] };
  expect(terrainFrame(area, 1, 1)).toBe(1 + 4 + 8);
  expect(terrainFrame(area, 2, 1)).toBe(1 + 4);
  expect(terrainFrame(area, 3, 1)).toBe(1 + 2 + 4);
  // The area edge is not an exposed side.
  expect(terrainFrame(area, 0, 3)).toBe(1);
});
