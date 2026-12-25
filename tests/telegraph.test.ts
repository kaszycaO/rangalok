/** Fale, Wyprawa: a vampire's jump onto another ledge, and a Strażnik's landing, are shown before they come. */
import { describe, expect, it } from 'vitest';
import { WARDEN_RULES } from '../src/config/expedition';
import { MATCH, TILE, WAVE_VAMPIRES } from '../src/config/gameplay';
import { spawnFoe } from '../src/sim/expedition/director';
import { isActive } from '../src/sim/expedition/foes';
import { stepRun } from '../src/sim/expedition/run';
import { wakeStatue } from '../src/sim/expedition/wardens';
import { foeLanding } from '../src/sim/expedition/wire';
import { NO_INPUT } from '../src/sim/player';
import { landingOf } from '../src/sim/vampire';
import { drawnLand, FLAT } from './drawnLand';
import { seconds, started } from './expedition-kit';

/** Flat ground with a ledge three rows up on the right. */
const LEDGE = drawnLand([
  ...Array.from({ length: 12 }, () => '.'.repeat(80)),
  `${'.'.repeat(44)}${'#'.repeat(12)}${'.'.repeat(24)}`,
  '.'.repeat(80),
  `${'.'.repeat(10)}S${'.'.repeat(9)}P${'.'.repeat(59)}`,
  '#'.repeat(80),
]);

const still = (run: ReturnType<typeof started>): void => stepRun(run, run.players.map(() => NO_INPUT));

describe('a jump onto another ledge', () => {
  it('is gathered for 1.5 s on the spot, and comes down where it was shown', () => {
    const run = started(1, { lands: [LEDGE] });
    const player = run.players[0]!;
    Object.assign(player.mover.body, { x: 50 * TILE, y: 12 * TILE });
    const foe = spawnFoe(run, 'vampling', { x: 30 * TILE, y: 15 * TILE }, [], 0);
    foe.emergeLeft = 0;
    let shownAt: number | null = null;
    let from: number | null = null;
    let shown: { x: number; y: number } | null = null;
    let leftAt: number | null = null;
    for (let step = 0; step < seconds(20) && leftAt === null; step++) {
      player.hearts = player.maxHearts;
      still(run);
      if (shownAt === null && foe.gather) {
        shownAt = step;
        from = foe.body.x;
        shown = landingOf(foe);
      }
      if (shownAt !== null && foe.gather) expect(foe.body.x).toBe(from);
      if (shownAt !== null && !foe.body.blocked.down) leftAt = step;
    }
    expect(shown).not.toBeNull();
    expect((leftAt! - shownAt!) * MATCH.stepMs).toBeGreaterThanOrEqual(WAVE_VAMPIRES.jumpGather - 2 * MATCH.stepMs);
    for (let step = 0; step < seconds(3) && !(foe.body.blocked.down && foe.body.velocityY >= 0 && foe.leap === null); step++) still(run);
    expect(foe.body.y).toBe(12 * TILE);
    expect(Math.abs(foe.body.x - shown!.x)).toBeLessThan(TILE / 2);
    expect(shown!.y).toBe(12 * TILE);
  });

  it('is not gathered for on the same ground', () => {
    const run = started(1, { lands: [LEDGE] });
    const player = run.players[0]!;
    Object.assign(player.mover.body, { x: 30 * TILE, y: 15 * TILE });
    const foe = spawnFoe(run, 'vampling', { x: 20 * TILE, y: 15 * TILE }, [], 0);
    foe.emergeLeft = 0;
    for (let step = 0; step < seconds(3); step++) {
      player.hearts = player.maxHearts;
      still(run);
      expect(foe.gather).toBeNull();
    }
  });
});

describe('Vladimir up as a bat', () => {
  function flying(): ReturnType<typeof started> {
    const run = started(1, { lands: [drawnLand(FLAT)] });
    const statue = run.statue!;
    Object.assign(run.players[0]!.mover.body, { x: statue.x - 60, y: statue.y });
    run.wardensLeft = ['vladimir'];
    wakeStatue(run, 0);
    const boss = run.foes[0]!;
    for (let step = 0; step < seconds(30) && boss.warden!.brain.move !== 'fly'; step++) {
      run.players[0]!.hearts = run.players[0]!.maxHearts;
      still(run);
    }
    expect(boss.warden!.brain.move).toBe('fly');
    return run;
  }

  it('marks the ground he dives on 1.2 s before; who walks off it is not hurt', () => {
    const run = flying();
    const boss = run.foes[0]!;
    const player = run.players[0]!;
    player.hearts = player.maxHearts;
    let marked = 0;
    while (!boss.warden!.mark) {
      still(run);
      expect(isActive(boss) && boss.body.allowGravity).toBe(false);
    }
    const mark = { ...boss.warden!.mark };
    expect(mark.y).toBe(player.mover.body.y);
    expect(foeLanding(boss)).toEqual(mark);
    player.mover.body.x += 3 * WARDEN_RULES.dive;
    player.invulnerableLeft = 0;
    while (boss.warden!.brain.move === 'fly') {
      still(run);
      marked++;
    }
    expect(marked * MATCH.stepMs).toBeGreaterThanOrEqual(1100);
    // Down on the mark, and already a step on.
    expect(Math.abs(boss.body.x - mark.x)).toBeLessThan(2);
    expect(player.hearts).toBe(player.maxHearts);
  });

  it('still hurts who stays on the mark', () => {
    const run = flying();
    const boss = run.foes[0]!;
    const player = run.players[0]!;
    player.hearts = player.maxHearts;
    player.invulnerableLeft = 0;
    while (boss.warden!.brain.move === 'fly') still(run);
    expect(player.hearts).toBe(player.maxHearts - 1);
  });
});

describe('a Strażnik in a Dziura', () => {
  it('flies back as a harmless bat, seen all the way, onto ground nobody stands on, and rests first', () => {
    const run = started(1, { lands: [drawnLand(FLAT)] });
    const statue = run.statue!;
    const player = run.players[0]!;
    Object.assign(player.mover.body, { x: statue.x, y: statue.y });
    run.wardensLeft = ['commander'];
    wakeStatue(run, 0);
    const boss = run.foes[0]!;
    boss.emergeLeft = 0;
    Object.assign(boss.body, { x: 101 * TILE, y: 16 * TILE });
    let steps = 0;
    let landing: { x: number; y: number } | null = null;
    for (; steps < seconds(10) && !boss.flight; steps++) still(run);
    expect(boss.flight).not.toBeNull();
    landing = foeLanding(boss);
    expect(Math.hypot(landing!.x - player.mover.body.x, landing!.y - player.mover.body.y)).toBeGreaterThanOrEqual(WARDEN_RULES.back.clear);
    let flown = 0;
    let highest = 0;
    while (boss.flight) {
      player.hearts = player.maxHearts;
      expect(isActive(boss)).toBe(false);
      highest = Math.max(highest, Math.abs(boss.body.y - boss.flight.fromY));
      still(run);
      flown++;
    }
    expect(flown * MATCH.stepMs).toBeGreaterThanOrEqual(WARDEN_RULES.back.least - MATCH.stepMs);
    expect(Math.abs(boss.body.x - landing!.x)).toBeLessThan(2);
    expect(boss.warden!.brain.move).toBe('rest');
    expect(highest).toBeGreaterThan(0);
  });
});
