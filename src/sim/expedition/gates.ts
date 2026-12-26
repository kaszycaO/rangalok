/** The Posąg and the Bramy: how the team goes on. */
import { EXPEDITION, GATES } from '../../config/expedition.ts';
import { MATCH, TILE } from '../../config/gameplay.ts';
import { roll } from '../random.ts';
import { heal, isStanding, type Gate, type GateKind, type Run } from './state.ts';
import { rewardTeam } from './wardens.ts';

/** Where a thing at this place may lie: beside a Brama, never on it. */
export function besideGates(run: Pick<Run, 'gates'>, x: number, y: number): number {
  const gate = run.gates.find((one) => Math.abs(one.x - x) < GATES.clear && Math.abs(one.y - y) < TILE);
  return gate ? gate.x + (x < gate.x ? -GATES.clear : GATES.clear) : x;
}

export function openGates(run: Run, kinds: readonly GateKind[], place: (kind: GateKind, at: number) => { x: number; y: number }): void {
  run.gates = kinds.map((kind, at) => ({ id: run.nextId++, kind, ...place(kind, at) }));
  run.gateLeft = null;
  for (const drop of run.drops) drop.x = besideGates(run, drop.x, drop.y);
  run.events.push({ type: 'gates', kinds: [...kinds] });
}

/** Every Strażnik of the Posąg is beaten: everybody whole again, a thing each, and the Bramy open. */
export function finishStatue(run: Run): void {
  const { statue } = run;
  if (!statue || statue.state !== 'awake' || run.foes.some(({ warden }) => warden !== null)) return;
  statue.state = 'beaten';
  run.players.forEach((player, index) => {
    if (isStanding(player)) heal(run, index, player.maxHearts);
  });
  rewardTeam(run);
  const kinds: GateKind[] = ['onward'];
  if ((run.completed + 1) % EXPEDITION.stages === 0) kinds.push('throne');
  run.sinceMarket++;
  if (roll(run.dice) < GATES.market || run.sinceMarket >= GATES.marketEvery) {
    kinds.push('market');
    run.sinceMarket = 0;
  }
  openGates(run, kinds, (kind) => ({ x: statue.x + GATES.offsets[kind], y: statue.y }));
}

/** Interakcja at a Brama: ready to go through it, or no longer. */
export function vote(run: Run, index: number, gate: Gate): void {
  const player = run.players[index]!;
  player.vote = player.vote === gate.id ? null : gate.id;
  run.events.push({ type: 'vote', player: index, gate: player.vote === null ? null : gate.kind });
}

/** Votes for each Brama, of those standing. */
export const votesOf = (run: Pick<Run, 'players'>, gate: Pick<Gate, 'id'>): number => run.players.filter((player) => isStanding(player) && player.vote === gate.id).length;

/** The Brama they go through now, or null. All ready: at once; at least half: after the countdown. */
export function stepGates(run: Run): Gate | null {
  if (run.gates.length === 0) return null;
  const voters = run.players.filter(isStanding);
  const ready = voters.filter(({ vote: one }) => one !== null).length;
  if (ready === 0 || ready * 2 < voters.length) {
    run.gateLeft = null;
    return null;
  }
  const counts = run.gates.map((gate) => votesOf(run, gate));
  const most = Math.max(...counts);
  const best = run.gates.filter((_, at) => counts[at] === most);
  if (ready === voters.length && best.length === 1) return best[0]!;
  run.gateLeft ??= GATES.countdown;
  run.gateLeft -= MATCH.stepMs;
  if (run.gateLeft > 0) return null;
  // As many for each: the journey goes on.
  return best.find(({ kind }) => kind === 'onward') ?? best[0]!;
}
