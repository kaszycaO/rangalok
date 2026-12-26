import { FOES } from '../src/config/expedition';
import { MATCH } from '../src/config/gameplay';
import { spawnFoe } from '../src/sim/expedition/director';
import type { Foe, FoeType, RunElite } from '../src/sim/expedition/foes';
import { createRun, stepRun, type RunOptions } from '../src/sim/expedition/run';
import type { Run, RunCommand } from '../src/sim/expedition/state';
import { NO_INPUT, type PlayerInput } from '../src/sim/player';
import { drawnLand, FLAT } from './drawnLand';

export const LAND = drawnLand(FLAT);
export const seconds = (count: number): number => Math.round((count * 1000) / MATCH.stepMs);

/** The Zarządca buys nothing any more. */
export const mute = (run: Run): void => void (run.director.thinkLeft = Infinity);

/** A run past its countdown, with a Zarządca who buys nothing unless `director`. */
export function started(players = 1, { director = false, seed = 7, ...options }: Partial<RunOptions> & { director?: boolean } = {}): Run {
  const run = createRun({ lands: [LAND], seed, nicks: ['A', 'B', 'C', 'D'].slice(0, players), ...options });
  if (!director) mute(run);
  while (run.phase === 'countdown') stepRun(run, []);
  for (const player of run.players) player.invulnerableLeft = 0;
  return run;
}

/** Steps with the first player's buttons held; every event of them. */
export function play(run: Run, steps: number, input: Partial<PlayerInput> = {}, commands: RunCommand[] = []): Run['events'] {
  const events: Run['events'] = [];
  for (let at = 0; at < steps; at++) {
    stepRun(run, run.players.map((_, index) => (index === 0 ? { ...NO_INPUT, ...input } : NO_INPUT)), at === 0 ? commands : []);
    events.push(...run.events);
  }
  return events;
}

/** Awake, `dx` from the first player, held still unless told otherwise. */
export function foeAt(run: Run, type: FoeType, dx: number, elites: RunElite[] = [], pace = 0): Foe {
  const { x, y } = run.players[0]!.mover.body;
  const foe = spawnFoe(run, type, { x: x + dx, y }, elites, FOES[type].price);
  foe.emergeLeft = 0;
  foe.pace = pace;
  return foe;
}
