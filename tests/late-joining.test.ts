import { describe, expect, it } from 'vitest';
import { DISCONNECT, LATE, MATCH, WAVES } from '../src/config/gameplay';
import { RunTally } from '../src/sim/expedition/tally';
import { resultOf } from '../src/sim/expedition/result';
import { admit as admitToRun, readmit as readmitToRun, stepRun, travel } from '../src/sim/expedition/run';
import { heldBy } from '../src/sim/expedition/loot';
import { RunReceiver, RunSender, sharedOf } from '../src/sim/expedition/wire';
import { admit, createMatch, featsOf, readmit, stepMatch, type Match, type MatchEvent } from '../src/sim/match';
import { NO_INPUT } from '../src/sim/player';
import { viewOf } from '../src/sim/protocol';
import { breadForWaves } from '../src/sim/skins';
import { fromStart, isWhole, playedOf, settle, waiting, type Stays } from '../src/sim/stays';
import { parseWaves } from '../src/sim/waves';
import waves from '../public/waves/waves.json';
import { drawn } from './drawn';
import { started } from './expedition-kit';

const DISTRICT = drawn([
  '##############################',
  '#............................#',
  '#............................#',
  '#............................#',
  '#ZSSSSEEEDHVKMK.EEEAKKMO.....#',
  '##############################',
], ['Bazar']);

function newMatch(players = 2): Match {
  return createMatch({ district: DISTRICT, waves: parseWaves(waves), seed: 3, nicks: ['A', 'B', 'C', 'D'].slice(0, players) });
}
function step(match: Match, steps = 1): MatchEvent[] {
  const events: MatchEvent[] = [];
  for (let at = 0; at < steps; at++) {
    stepMatch(match, match.players.map(() => NO_INPUT));
    events.push(...match.events);
  }
  return events;
}
/** In a Fala, which goes on until `beat`. */
function inWave(match: Match, wave: number): void {
  while (match.phase === 'countdown') step(match);
  match.wave = wave - 1;
  match.phaseLeft = 0;
  step(match);
  expect(match).toMatchObject({ phase: 'wave', wave });
  match.spawnLeft = Infinity;
}
function beat(match: Match): void {
  match.queue = [];
  match.vampires = [];
  step(match);
  expect(match.phase).toBe('break');
}

describe('the times of a player in a game', () => {
  it('counts only what was beaten with her, also over several times', () => {
    const stays: Stays = waiting(3);
    expect(playedOf(stays, 9)).toEqual([]);
    expect(settle(stays, 4)).toBe(true);
    expect(playedOf(stays, 6)).toEqual([5, 6]);
    stays.left = 6;
    expect(settle(stays, 8)).toBe(true);
    expect(playedOf(stays, 9)).toEqual([5, 6, 9]);
    expect(isWhole(stays)).toBe(false);
  });

  it('takes nothing away for a short absence', () => {
    const stays: Stays = { ...fromStart(), left: 6 };
    expect(settle(stays, 6)).toBe(false);
    expect(isWhole(stays)).toBe(true);
    expect(playedOf(stays, 7)).toHaveLength(7);
  });

  it('pays for a Fala bossa only who was there', () => {
    expect(breadForWaves(20, null, [20])).toBe(breadForWaves(20, null) - breadForWaves(19, null));
  });
});

describe('into Fale that go on (§12.3)', () => {
  it('waits for the Przerwa, then comes in with half of what the others earned', () => {
    const match = newMatch();
    inWave(match, 5);
    match.players[0]!.earned = 300;
    match.players[1]!.earned = 100;
    admit(match, 'Late', 'basic');
    step(match, 30);
    const late = match.players[2]!;
    expect(late).toMatchObject({ state: 'out', left: 5, arriving: true });
    expect(viewOf(match).players[2]).toMatchObject({ nick: 'Late', arriving: true });
    beat(match);
    const earned = match.players[0]!.earned + match.players[1]!.earned;
    match.phaseLeft = 2000;
    const events = step(match);
    expect(events).toContainEqual({ type: 'joined', player: 2, brushes: Math.round((earned / 2) * LATE.share) });
    expect(late).toMatchObject({ state: 'standing', left: null, arriving: false, joined: 5, earned: 0, garlic: WAVES.garlic, hearts: late.maxHearts });
    expect(late.brushes).toBe(late.gift);
    expect(late.shop.cards.length).toBeGreaterThan(0);
    // Time for the shops.
    expect(match.phaseLeft).toBeGreaterThan(LATE.breakLeast - 100);
    expect(match.crew).toBe(3);
  });

  it('comes in at once before the first Fala, as one from the start', () => {
    const match = newMatch(1);
    admit(match, 'Late', 'basic');
    step(match);
    expect(match.players[1]).toMatchObject({ state: 'standing', joined: 0, brushes: 0 });
    expect(isWhole(match.players[1]!)).toBe(true);
  });

  it('does not keep a lost game going, and leaves nothing to one who only waited', () => {
    const match = newMatch(1);
    inWave(match, 4);
    admit(match, 'Late', 'basic');
    match.players[0]!.state = 'out';
    expect(step(match)).toContainEqual(expect.objectContaining({ type: 'over', wave: 3 }));
    expect(match.players[1]!.entered).toBe(false);
    expect(match.crew).toBe(1);
  });

  it('waits for the one player whose line is lost, also with somebody at the door', () => {
    const match = newMatch(1);
    inWave(match, 4);
    admit(match, 'Late', 'basic');
    stepMatch(match, [NO_INPUT, NO_INPUT], [{ player: 0, type: 'away' }]);
    step(match, 60);
    expect(match.phase).toBe('wave');
  });

  it('gives up her place when her line is gone for too long before she came in', () => {
    const match = newMatch(1);
    inWave(match, 4);
    admit(match, 'Late', 'basic');
    stepMatch(match, [NO_INPUT, NO_INPUT], [{ player: 1, type: 'away' }]);
    const events = step(match, Math.ceil(DISCONNECT.back / MATCH.stepMs) + 2);
    expect(events).toContainEqual({ type: 'gone', player: 1 });
    beat(match);
    step(match);
    expect(match.players[1]).toMatchObject({ arriving: false, entered: false, state: 'out' });
  });

  it('brings back one who had left, to her own place and numbers, but without her Pędzle', () => {
    const match = newMatch();
    inWave(match, 5);
    Object.assign(match.players[1]!, { brushes: 900, kills: 7 });
    stepMatch(match, [], [{ player: 1, type: 'quit' }]);
    readmit(match, 1);
    beat(match);
    step(match);
    expect(match.players).toHaveLength(2);
    expect(match.players[1]).toMatchObject({ left: null, kills: 7, state: 'standing' });
    expect(match.players[1]!.brushes).toBeLessThan(900);
    expect(isWhole(match.players[1]!)).toBe(true);
    expect(match.crew).toBe(2);
  });

  it('proves what the whole team did only for those there from the start', () => {
    const match = newMatch(4);
    inWave(match, 9);
    admit(match, 'Late', 'basic');
    beat(match);
    step(match);
    expect(featsOf(match, 0, 10)).toContain('fullTeam');
    expect(featsOf(match, 4, 10)).not.toContain('fullTeam');
  });
});

describe('into a Wyprawa that goes on (§12.3)', () => {
  it('stands beside the team at once, with half as many Znaleziska', () => {
    const run = started(2);
    const tally = new RunTally(run);
    run.players[0]!.finds = { sharp: 5, far: 3 };
    run.players[1]!.finds = { sharp: 4 };
    run.beaten = 90;
    run.completed = 2;
    admitToRun(run, 'Late', 'basic');
    stepRun(run, []);
    tally.add(run);
    const late = run.players[2]!;
    expect(run.events).toContainEqual({ type: 'joined', player: 2, finds: 3 });
    // Given, not picked up.
    expect(run.events.some(({ type }) => type === 'taken')).toBe(false);
    expect(late).toMatchObject({ state: 'standing', left: null, joined: 2, beatenBefore: 90 });
    expect(heldBy(late)).toBe(3);
    expect(Math.abs(late.mover.body.x - run.players[0]!.mover.body.x)).toBeLessThan(40);
    expect(late.invulnerableLeft).toBeGreaterThan(0);
    for (let at = 0; at < 60; at++) { stepRun(run, []); tally.add(run); }
    expect(tally.result(run).players).toMatchObject([{}, {}, { joined: 2 }]);
  });

  it('shows her to the pages of the others', () => {
    const run = started(1);
    const sender = new RunSender(0);
    const receiver = new RunReceiver(0, ['A']);
    receiver.read(JSON.parse(JSON.stringify(sender.packet(run, sharedOf(run), 0, []))));
    admitToRun(run, 'Late', 'tank');
    stepRun(run, []);
    receiver.nicks = ['A', 'Late'];
    const { view } = receiver.read(JSON.parse(JSON.stringify(sender.packet(run, sharedOf(run), 0, run.events))));
    expect(view.players[1]).toMatchObject({ nick: 'Late', classId: 'tank', state: 'standing', arriving: false });
  });

  it('gives her only what was done with her', () => {
    const run = started(1);
    Object.assign(run, { completed: 4, beaten: 500, won: true });
    admitToRun(run, 'Late', 'basic');
    stepRun(run, []);
    const [first, late] = resultOf(run).players;
    expect(first!.feats).toContain('audience');
    expect(late).toMatchObject({ feats: [] });
    expect(late!.bread).toBe(1);
    expect(resultOf(run).crew).toBe(2);
  });

  it('does not heal one who leaves fallen and comes back: she waits for the next Kraina', () => {
    const run = started(2);
    run.players[1]!.state = 'downed';
    run.players[1]!.downedLeft = 20_000;
    stepRun(run, [], [{ player: 1, type: 'quit' }]);
    readmitToRun(run, 1);
    for (let at = 0; at < 30; at++) stepRun(run, []);
    expect(run.players[1]).toMatchObject({ state: 'out', arriving: true });
    travel(run);
    stepRun(run, []);
    expect(run.players[1]).toMatchObject({ state: 'standing', arriving: false, left: null });
  });

  it('keeps the finds and the hearts of one who left on her feet', () => {
    const run = started(2);
    Object.assign(run.players[1]!, { finds: { sharp: 6 }, hearts: 1 });
    stepRun(run, [], [{ player: 1, type: 'quit' }]);
    readmitToRun(run, 1);
    stepRun(run, []);
    expect(run.players[1]).toMatchObject({ finds: { sharp: 6 }, hearts: 1, state: 'standing' });
  });
});
