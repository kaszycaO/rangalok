import { describe, expect, it } from 'vitest';
import { readLands } from '../server/lands';
import { createRun, stepRun } from '../src/sim/expedition/run';
import { Bot } from '../tools/expedition-bot';
import { mute, seconds } from './expedition-kit';

/** With the buttons of a player, no Znaleziska and nobody in the way: from every start to a Posąg. */
describe('Krainy are walked through', () => {
  const lands = [...readLands('public/').lands.values()].filter(({ stage }) => typeof stage === 'number');
  it.each(lands.map((land) => [land.id, land] as const))('%s', (_id, land) => {
    const starts = land.objects.filter(({ type }) => type === 'start');
    const statues = land.objects.filter(({ type }) => type === 'statue');
    const pairs = Math.max(starts.length, statues.length);
    for (let at = 0; at < pairs; at++) {
      const start = starts[at % starts.length]!;
      const statue = statues[at % statues.length]!;
      const run = createRun({ lands: [land], seed: at + 1, nicks: ['Bot'] });
      mute(run);
      run.chests = [];
      run.statue = { x: statue.x, y: statue.y, state: 'idle' };
      Object.assign(run.players[0]!.mover.body, { x: start.x, y: start.y });
      const bot = new Bot(0, 0);
      let time = 0;
      while (run.statue.state === 'idle' && time < seconds(120)) {
        stepRun(run, [bot.input(run)]);
        run.players[0]!.hearts = 3;
        time++;
      }
      expect(run.statue.state, `${start.id} → ${statue.id}`).toBe('awake');
    }
  });
});
