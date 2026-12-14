import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { HEROINE, MATCH, TILE } from '../src/config/gameplay';
import { TileGrid } from '../src/sim/grid';
import { clonePlayer, createPlayer, NO_INPUT, stepPlayer, type Player, type PlayerInput } from '../src/sim/player';

const STEP = MATCH.stepMs;

/** 20 columns: walls at both ends, a floor at row 10, a ceiling block at columns 14–15 of row 6. */
const terrain = [
  ...Array.from({ length: 6 }, () => '#..................#'),
  '#.............##...#',
  ...Array.from({ length: 3 }, () => '#..................#'),
  '####################',
];
const FLOOR = 10 * TILE;

const run = (player: Player, grid: TileGrid, input: Partial<PlayerInput>, steps: number): void => {
  for (let index = 0; index < steps; index++) stepPlayer(player, { ...NO_INPUT, ...input }, grid, STEP);
};

/** Standing on the floor at the given column. */
function standing(column: number): { player: Player; grid: TileGrid } {
  const grid = new TileGrid(terrain);
  const player = createPlayer((column + 0.5) * TILE, FLOOR - 20);
  run(player, grid, {}, 30);
  return { player, grid };
}

describe('the simulation of Fale', () => {
  it('lets a player fall and stand on the Teren', () => {
    const { player } = standing(4);
    expect(player.body.y).toBe(FLOOR);
    expect(player.body.velocityY).toBe(0);
    expect(player.body.blocked.down).toBe(true);
  });

  it('runs at the heroine’s speed and stops at a wall', () => {
    const { player, grid } = standing(4);
    run(player, grid, { direction: 1 }, 30);
    expect(player.body.velocityX).toBe(HEROINE.runSpeed);
    run(player, grid, { direction: 1 }, 120);
    expect(player.body.x).toBe(19 * TILE - HEROINE.body.width / 2);
    expect(player.body.blocked.right).toBe(true);
    run(player, grid, {}, 30);
    expect(player.body.velocityX).toBe(0);
  });

  it('jumps as high as the story’s numbers allow, higher when held', () => {
    const peak = (holdSteps: number): number => {
      const { player, grid } = standing(4);
      let top = player.body.y;
      for (let index = 0; index < 60; index++) {
        stepPlayer(player, { ...NO_INPUT, jump: index < holdSteps }, grid, STEP);
        top = Math.min(top, player.body.y);
      }
      expect(player.body.y).toBe(FLOOR);
      return FLOOR - top;
    };
    const highest = HEROINE.jumpSpeed ** 2 / (2 * HEROINE.gravity);
    expect(peak(60)).toBeGreaterThan(highest - 6);
    expect(peak(60)).toBeLessThanOrEqual(highest);
    expect(peak(3)).toBeLessThan(highest / 2);
  });

  it('jumps once per press', () => {
    const { player, grid } = standing(4);
    run(player, grid, { jump: true }, 90);
    expect(player.body.y).toBe(FLOOR);
    expect(player.body.velocityY).toBe(0);
  });

  it('stops a jump under a ceiling', () => {
    const { player, grid } = standing(14);
    let top = player.body.y;
    for (let index = 0; index < 30; index++) {
      stepPlayer(player, { ...NO_INPUT, jump: true }, grid, STEP);
      top = Math.min(top, player.body.y);
    }
    expect(top).toBe(7 * TILE + HEROINE.body.height);
    expect(player.body.blocked.up).toBe(false);
    run(player, grid, {}, 60);
    expect(player.body.y).toBe(FLOOR);
  });

  it('dashes straight ahead with the red only', () => {
    const { player, grid } = standing(4);
    run(player, grid, { jump: true }, 10);
    run(player, grid, { jump: true, dash: true }, 1);
    expect(player.dash.active).toBe(false);
    player.canDash = true;
    run(player, grid, { jump: true }, 1);
    const height = player.body.y;
    run(player, grid, { jump: true, dash: true }, 5);
    expect(player.dash.active).toBe(true);
    expect(player.body.velocityX).toBe(HEROINE.dash.speed);
    expect(player.body.y).toBe(height);
  });

  it('gives the same result for the same inputs, also from a copy', () => {
    const inputs: PlayerInput[] = Array.from({ length: 240 }, (_, index) => ({
      direction: ([1, 1, 0, -1] as const)[Math.floor(index / 30) % 4] ?? 0,
      jump: index % 45 < 20,
      dash: index % 70 === 0,
      breath: false,
      interact: false,
    }));
    const { player, grid } = standing(8);
    player.canDash = true;
    const copy = clonePlayer(player);
    for (const input of inputs.slice(0, 100)) stepPlayer(player, input, grid, STEP);
    const halfway = clonePlayer(player);
    for (const input of inputs.slice(100)) stepPlayer(player, input, grid, STEP);
    for (const input of inputs) stepPlayer(copy, input, grid, STEP);
    for (const input of inputs.slice(100)) stepPlayer(halfway, input, grid, STEP);
    expect(copy).toEqual(player);
    expect(halfway).toEqual(player);
  });

  it('runs in Node without the browser, as the match server will', () => {
    const script = [
      "const { createPlayer } = await import('./src/sim/player.ts');",
      "const { validateDistrict } = await import('./src/district/validate.ts');",
      'console.log(createPlayer(0, 0).body.gravity, validateDistrict({}).errors.length);',
    ].join(' ');
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
    expect(output.trim()).toBe(`${HEROINE.gravity} 2`);
  });
});
