import { DIRECTOR, FOES, RUN_ELITES } from '../../config/expedition.ts';
import { MATCH, TILE, WAVE_MOTHER } from '../../config/gameplay.ts';
import { SPECIAL_ENEMIES } from '../../land/types.ts';
import { roll, rollBetween, rollItem, shuffle } from '../random.ts';
import { createFoe, FOE_TYPES, RUN_ELITE_IDS, type Foe, type FoeType, type RunElite } from './foes.ts';
import { difficultyOf, isStanding, lapOf, lifeOf, speedFactor, team, type Director, type GroundPoint, type Run } from './state.ts';

export const createDirector = (): Director => ({ points: DIRECTOR.opening, goal: null, patience: 0, thinkLeft: DIRECTOR.quiet, gapLeft: 0 });

/** Points he gets a second. */
export function incomeOf(run: Run): number {
  const { income, perDifficulty, perPlayer, bossIncome } = DIRECTOR;
  const boss = run.foes.some(({ warden }) => warden !== null);
  return income * (1 + perDifficulty * (difficultyOf(run) - 1)) * (1 + perPlayer * (team(run) - 1)) * (boss ? bossIncome : 1);
}

export function mostAlive(run: Run): number {
  const { alive, alivePerPlayer, alivePerDifficulty, mostAlive: most } = DIRECTOR;
  return Math.min(most, Math.floor(alive + alivePerPlayer * (team(run) - 1) + alivePerDifficulty * (difficultyOf(run) - 1)));
}

/** The basic ones everywhere; the special ones in their Krainy, and anywhere from the second Pętla. */
export function typesHere(run: Run): FoeType[] {
  const special = SPECIAL_ENEMIES as readonly string[];
  return FOE_TYPES.filter((type) => !special.includes(type) || lapOf(run) > 0 || (run.land.natives as string[]).includes(type));
}

/** How likely an Elitarny is now. */
export function eliteChance(difficulty: number): number {
  if (difficulty < RUN_ELITES.from) return 0;
  return Math.min(RUN_ELITES.mostChance, RUN_ELITES.chance + RUN_ELITES.perDifficulty * (difficulty - RUN_ELITES.from));
}

export function rollElites(run: Run): RunElite[] {
  const elites = shuffle(run.dice, [...RUN_ELITE_IDS]);
  return elites.slice(0, lapOf(run) > 0 && roll(run.dice) < RUN_ELITES.double ? 2 : 1);
}

/** What he will buy next: now and then a handful of the weakest at once, else he saves for one of the stronger. */
function choose(run: Run): NonNullable<Director['goal']> {
  const { dice, director } = run;
  const types = typesHere(run);
  const weakest = types.filter((type) => FOES[type].price <= 12);
  if (roll(dice) < DIRECTOR.impulse) {
    const type = rollItem(dice, weakest)!;
    const count = Math.floor(rollBetween(dice, [DIRECTOR.group[0], DIRECTOR.group[1] + 1]));
    return { types: Array.from({ length: count }, () => type), elites: [], price: FOES[type].price * count };
  }
  // Nothing he could not pay for within his patience.
  const reach = director.points + (incomeOf(run) * DIRECTOR.patience) / 1000;
  const strong = types.filter((type) => FOES[type].price > 12 && FOES[type].price <= reach && difficultyOf(run) >= (DIRECTOR.from[type] ?? 0));
  const type = rollItem(dice, strong) ?? weakest[0]!;
  const elite = roll(dice) < eliteChance(difficultyOf(run)) && type !== 'mother';
  const price = FOES[type].price * RUN_ELITES.price;
  if (elite && price <= reach) return { types: [type], elites: rollElites(run), price };
  return { types: [type], elites: [], price: FOES[type].price };
}

/** Out of everyone's sight and near this player. */
function choosePlace(run: Run): GroundPoint | null {
  const standing = run.players.filter(isStanding);
  const near = rollItem(run.dice, standing);
  if (!near) return null;
  const { sight, farthest } = DIRECTOR;
  const away = ({ x, y }: GroundPoint): boolean => standing.every(({ mover: { body } }) => Math.abs(body.x - x) > sight.x || Math.abs(body.y - y) > sight.y);
  const { x, y } = near.mover.body;
  const places = run.ways.ground.filter((point) => Math.hypot(point.x - x, point.y - y) <= farthest && away(point));
  return rollItem(run.dice, places) ?? null;
}

export function spawnFoe(run: Run, type: FoeType, { x, y }: GroundPoint, elites: readonly RunElite[], price: number): Foe {
  const difficulty = difficultyOf(run);
  const foe = createFoe(run.dice, {
    id: run.nextId++,
    type,
    x,
    // A Nietoperek comes out of the air.
    y: type === 'batling' ? y - TILE : y,
    life: lifeOf(type, difficulty),
    speed: speedFactor(difficulty),
    price,
    players: run.players.length,
    elites,
  });
  if (type === 'mother') foe.spawnLeft = rollBetween(run.dice, WAVE_MOTHER.spawnEvery);
  run.foes.push(foe);
  run.events.push({ type: 'spawned', id: foe.id, foe: type });
  return foe;
}

/** Those that count for his limit, Wampirki of a Mama too; those a boss called do not. */
const alive = (run: Run): number => run.foes.filter(({ called, warden }) => !called && warden === null).length;
export const isFull = (run: Run): boolean => alive(run) >= mostAlive(run);

export function stepDirector(run: Run): void {
  const { director, dice } = run;
  director.points += (incomeOf(run) * MATCH.stepMs) / 1000;
  director.thinkLeft -= MATCH.stepMs;
  director.gapLeft -= MATCH.stepMs;
  if (director.thinkLeft > 0 || director.gapLeft > 0) return;
  let { goal } = director;
  if (!goal) {
    goal = choose(run);
    director.goal = goal;
    director.patience = DIRECTOR.patience;
  }
  director.patience -= MATCH.stepMs;
  if (director.points < goal.price) {
    // It got dearer than he can wait for, e.g. a boss came: something else then.
    if (director.patience <= 0) director.goal = null;
    return;
  }
  // Full: he saves.
  if (isFull(run)) return;
  director.gapLeft = DIRECTOR.gap;
  const place = choosePlace(run);
  if (!place) return;
  const type = goal.types.shift()!;
  const price = goal.elites.length > 0 ? goal.price : FOES[type].price;
  goal.price -= price;
  director.points -= price;
  spawnFoe(run, type, place, goal.elites, price);
  if (goal.types.length > 0) return;
  director.goal = null;
  director.thinkLeft = rollBetween(dice, DIRECTOR.think);
}
