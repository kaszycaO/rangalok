import { describe, expect, it } from 'vitest';
import { MATCH, TILE } from '../src/config/gameplay';
import { InputQueue } from '../src/sim/inputs';
import { SnapshotBuffer } from '../src/sim/interpolation';
import { applyUpgrade, createMatch, stepMatch, type Match } from '../src/sim/match';
import type { UpgradeId } from '../src/sim/upgrades';
import { characterData, NO_INPUT, type CharacterData, type PlayerInput } from '../src/sim/player';
import { Predictor } from '../src/sim/prediction';
import { createDice, roll } from '../src/sim/random';
import { parseWaves } from '../src/sim/waves';
import { readFileSync } from 'node:fs';
import { drawn } from './drawn';

const DEFINITIONS = parseWaves(JSON.parse(readFileSync('public/waves/waves.json', 'utf8')));

const STREET = drawn(
  [
    '##################################################',
    '#................................................#',
    '#................................................#',
    '#........####..........####..........####........#',
    '#................................................#',
    '#................................................#',
    '#ZSSSSEEEDHVAKMKKKM..............................#',
    '##################################################',
  ],
  ['Bazar'],
);

/**
 * A TCP-like line: everything arrives, in order, after the latency; a lost packet is sent again later and holds up
 * the ones behind it.
 */
class Line<T> {
  private readonly items: { at: number; value: T }[] = [];
  private last = 0;
  private readonly dice = createDice(9);

  private readonly latency: number;
  private readonly loss: number;

  constructor(latency: number, loss: number) {
    this.latency = latency;
    this.loss = loss;
  }

  send(now: number, value: T): void {
    const jitter = roll(this.dice) * 10;
    const resent = roll(this.dice) < this.loss ? 200 : 0;
    this.last = Math.max(this.last, now + this.latency + jitter + resent);
    this.items.push({ at: this.last, value });
  }

  receive(now: number): T[] {
    const arrived: T[] = [];
    while (this.items.length > 0 && this.items[0]!.at <= now) arrived.push(this.items.shift()!.value);
    return arrived;
  }

  get empty(): boolean {
    return this.items.length === 0;
  }
}

interface Snapshot {
  ack: number;
  me: CharacterData;
  garlic: number;
}

/** Her buttons over time: running both ways and jumping. */
function script(frame: number): PlayerInput {
  if (frame > 600) return NO_INPUT;
  const direction = ([1, 1, -1, 0] as const)[Math.floor(frame / 120) % 4]!;
  // The Zryw now and then: only with Czerwień.
  return { direction, jump: frame % 70 < 18 || frame % 70 === 30, dash: frame % 150 < 4, breath: false, interact: false };
}

/** A Przerwa that does not end: nothing but the players. */
function quietMatch(): Match {
  const match = createMatch({ district: STREET, waves: DEFINITIONS, seed: 1, nicks: ['Lomdi', 'Dadi'] });
  match.phase = 'break';
  match.phaseLeft = Infinity;
  return match;
}

function play(pingMs: number, loss: number, upgrades: UpgradeId[] = []): { corrections: number[]; final: number; predictor: Predictor; match: Match } {
  const match = quietMatch();
  for (const id of upgrades) applyUpgrade(match, match.players[0]!, id);
  const up = new Line<{ frame: number; input: PlayerInput }>(pingMs / 2, loss);
  const down = new Line<Snapshot>(pingMs / 2, loss);
  const queue = new InputQueue();
  const predictor = new Predictor(STREET);
  // As in the game: from the first snapshot, made after a step.
  stepMatch(match, [NO_INPUT, NO_INPUT]);
  predictor.reconcile(0, characterData(match.players[0]!), 1, 'standing', []);
  const corrections: number[] = [];
  let frame = 0;
  for (let step = 0; step < 1200 || !up.empty || !down.empty; step++) {
    const now = step * MATCH.stepMs;
    // The client: its own step at once, the input to the server.
    const input = script(++frame);
    predictor.step(frame, input, false);
    up.send(now, { frame, input });
    // The server, half a step later.
    for (const { frame: sent, input: given } of up.receive(now + MATCH.stepMs / 2)) queue.push(sent, given);
    stepMatch(match, [queue.next(), NO_INPUT]);
    if (step % 3 === 0) down.send(now, { ack: queue.ack, me: characterData(match.players[0]!), garlic: match.players[0]!.garlic });
    for (const snapshot of down.receive(now)) {
      predictor.reconcile(snapshot.ack, snapshot.me, snapshot.garlic, 'standing', []);
      corrections.push(predictor.lastCorrection);
    }
    if (step > 5000) break;
  }
  const { body } = predictor.character!.mover;
  const server = match.players[0]!.mover.body;
  return { corrections, final: Math.hypot(body.x - server.x, body.y - server.y), predictor, match };
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

describe('prediction and reconciliation (§11.1)', () => {
  it('needs no corrections on a good line', () => {
    const { corrections, final } = play(40, 0);
    expect(final).toBeLessThan(1e-6);
    expect(Math.max(...corrections)).toBeLessThan(1e-6);
  });

  it('predicts her Ulepszenia of moving too: Lekkie stopy, Sprężyna, Żółć, Czerwień', () => {
    const { corrections, final } = play(40, 0, ['lightFeet', 'lightFeet', 'spring', 'yellow', 'yellow', 'yellow', 'red', 'red']);
    expect(final).toBeLessThan(1e-6);
    expect(Math.max(...corrections)).toBeLessThan(1e-6);
  });

  it('keeps her where the server has her with a 150 ms ping and 2% lost packets', () => {
    const { corrections, final, match } = play(150, 0.02);
    // She really went somewhere.
    expect(Math.abs(match.players[0]!.mover.body.x - match.players[0]!.startX)).toBeGreaterThan(2 * TILE);
    expect(final).toBeLessThan(1e-6);
    expect(median(corrections)).toBeLessThan(0.5);
    // Corrections are rare and small enough to be smoothed away.
    expect(corrections.filter((size) => size > 1).length / corrections.length).toBeLessThan(0.1);
    expect(Math.max(...corrections)).toBeLessThan(2 * TILE);
  });

  it('draws her between her last two steps, so a screen faster than the steps sees no jumps', () => {
    const predictor = new Predictor(STREET);
    const match = quietMatch();
    stepMatch(match, [NO_INPUT, NO_INPUT]);
    predictor.reconcile(0, characterData(match.players[0]!), 1, 'standing', []);
    for (let frame = 1; frame <= 20; frame++) predictor.step(frame, { ...NO_INPUT, direction: 1 }, false);
    const before = predictor.drawnAt(0)!.x;
    const after = predictor.drawnAt(1)!.x;
    expect(after).toBe(predictor.character!.mover.body.x);
    expect(after).toBeGreaterThan(before);
    expect(predictor.drawnAt(0.5)!.x).toBeCloseTo((before + after) / 2);
    // A correction does not move the drawn place: it fades out instead.
    const drawnBefore = predictor.drawnAt(0.5)!.x;
    predictor.reconcile(0, { ...characterData(match.players[0]!) }, 1, 'standing', []);
    if (predictor.lastCorrection <= 2 * TILE) expect(predictor.drawnAt(0.5)!.x).toBeCloseTo(drawnBefore);
  });

  it('smooths a correction away over a few frames', () => {
    const { predictor } = play(150, 0.02);
    predictor.offsetX = 6;
    for (let frame = 0; frame < 30; frame++) predictor.settle(MATCH.stepMs);
    expect(predictor.offsetX).toBe(0);
  });
});

describe('the input queue on the server', () => {
  it('uses one input a step, in order, and ignores late ones', () => {
    const queue = new InputQueue();
    const right = { ...NO_INPUT, direction: 1 as const };
    expect(queue.push(1, right)).toBe(true);
    expect(queue.push(2, NO_INPUT)).toBe(true);
    expect(queue.push(1, right)).toBe(false);
    // Two gathered first.
    expect(queue.next()).toEqual(right);
    expect(queue.ack).toBe(1);
    expect(queue.next()).toEqual(NO_INPUT);
    expect(queue.ack).toBe(2);
  });

  it('folds a pile-up into fewer steps, keeping the presses', () => {
    const queue = new InputQueue();
    queue.push(1, { ...NO_INPUT, jump: true });
    for (let frame = 2; frame <= 10; frame++) queue.push(frame, NO_INPUT);
    expect(queue.next().jump).toBe(true);
    expect(queue.ack).toBe(5);
  });

  it('lets go of the buttons when the inputs stop coming', () => {
    const queue = new InputQueue();
    queue.push(1, { ...NO_INPUT, direction: -1 });
    queue.push(2, { ...NO_INPUT, direction: -1 });
    for (let step = 0; step < 10; step++) expect(queue.next().direction).toBe(-1);
    for (let step = 0; step < 10; step++) queue.next();
    expect(queue.next()).toEqual(NO_INPUT);
  });
});

describe('interpolation of the others', () => {
  it('draws between the two snapshots around a moment', () => {
    const buffer = new SnapshotBuffer<number>();
    expect(buffer.around(0)).toBeNull();
    buffer.push(100, 10);
    buffer.push(150, 20);
    expect(buffer.around(50)).toEqual({ from: 10, to: 10, part: 0 });
    expect(buffer.around(125)).toEqual({ from: 10, to: 20, part: 0.5 });
    expect(buffer.around(400)).toEqual({ from: 10, to: 20, part: 1 });
  });
});
