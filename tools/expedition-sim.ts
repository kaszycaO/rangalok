/**
 * Bots play whole Wyprawy, for the balance: how far and how fast they get, what they have, what kills them.
 *
 *   node tools/expedition-sim.ts [--players 1] [--runs 4] [--minutes 40] [--verbose]
 */
import { readLands } from '../server/lands.ts';
import { MATCH } from '../src/config/gameplay.ts';
import { createRun, stepRun } from '../src/sim/expedition/run.ts';
import { difficultyOf } from '../src/sim/expedition/state.ts';
import { Bot } from './expedition-bot.ts';
import { PUBLIC_DIR } from './lib.ts';

const args = process.argv.slice(2);
const number = (name: string, fallback: number): number => (args.includes(`--${name}`) ? Number(args[args.indexOf(`--${name}`) + 1]) : fallback);
const [players, runs, minutes, first] = [number('players', 1), number('runs', 4), number('minutes', 40), number('seed', 1)];
const immortal = args.includes('--immortal');
const lands = [...readLands(PUBLIC_DIR).lands.values()];
for (let seed = first; seed < first + runs; seed++) {
  const run = createRun({ lands, seed, nicks: Array.from({ length: players }, (_, at) => `Bot ${at + 1}`) });
  const bots = run.players.map((_, at) => new Bot(at));
  const hits: Record<string, number> = {};
  const started = performance.now();
  let slowest = 0;
  while (run.phase !== 'over' && run.time < minutes * 60_000) {
    const before = performance.now();
    stepRun(run, bots.map((bot) => bot.input(run)));
    slowest = Math.max(slowest, performance.now() - before);
    if (immortal) for (const player of run.players) player.hearts = player.maxHearts;
    for (const event of run.events) {
      if (event.type === 'hurt') hits[event.by] = (hits[event.by] ?? 0) + 1;
      if (event.type === 'land' || event.type === 'woken' || event.type === 'beaten') {
        const detail = event.type === 'land' ? event.id : event.type === 'woken' ? event.wardens.join('+') : event.warden;
        const [one] = run.players;
        if (args.includes('--verbose')) console.log(`  ${(run.time / 60_000).toFixed(1)} min  ${event.type} ${detail}  D ${difficultyOf(run).toFixed(2)}  zabite ${run.beaten}  serca ${one!.hearts}/${one!.maxHearts}  pędzle ${one!.brushes}  ${Object.entries(one!.finds).map(([id, count]) => `${id}${count}`).join(' ')} [${one!.arms.slots.join(', ')}]`);
      }
    }
  }
  console.log(`#${seed}: ${run.phase === 'over' ? 'koniec' : 'czas minął'} po ${(run.time / 60_000).toFixed(1)} min, Krainy ${run.completed}, ${run.land.id}, zabite ${run.beaten}, trafienia ${JSON.stringify(hits)}, krok ${((performance.now() - started) / run.frame).toFixed(3)} ms (najdłuższy ${slowest.toFixed(1)}), ${MATCH.stepMs > 0 ? run.frame : 0} kroków`);
}
