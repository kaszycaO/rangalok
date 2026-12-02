import { describe, expect, it } from 'vitest';
import { BREATH, INVULNERABLE_TIME, VAMPIRE, VAMPIRE_MOTHER } from '../src/config/gameplay';
import { boxAt, isStomp, overlaps } from '../src/core/box';
import { BreathController } from '../src/core/breath';
import { Session } from '../src/core/session';
import { Spawner } from '../src/core/spawner';
import { VampireBrain } from '../src/core/vampireBrain';

describe('Session', () => {
  it('counts each item once', () => {
    const session = new Session();
    session.collect('b', 'brush');
    session.collect('b', 'brush');
    session.collect('o', 'onion');
    expect([session.brushes, session.lives]).toEqual([1, 4]);
  });

  it('garlic absorbs one hit, then protection expires', () => {
    const session = new Session();
    session.collect('g', 'garlic');
    expect(session.hit()).toBe('garlicLost');
    expect(session.hit()).toBe('ignored');
    expect(session.isCollected('g')).toBe(true);
    session.update(INVULNERABLE_TIME);
    expect(session.hit()).toBe('died');
    expect(session.lives).toBe(2);
  });

  it('a hole kills despite garlic and protection', () => {
    const session = new Session();
    session.collect('g', 'garlic');
    session.hit();
    expect(session.die()).toBe('died');
  });

  it('death returns garlic and monsters but not brushes and onions', () => {
    const session = new Session();
    session.collect('g', 'garlic');
    session.collect('b', 'brush');
    session.collect('o', 'onion');
    session.defeat('v');
    session.die();
    expect(['g', 'b', 'o'].map((id) => session.isCollected(id))).toEqual([false, true, true]);
    expect([session.isDefeated('v'), session.hasGarlic]).toEqual([false, false]);
  });

  it('game over resets lives and returns onions, keeping brushes', () => {
    const session = new Session();
    session.collect('b', 'brush');
    session.collect('o', 'onion');
    expect([session.die(), session.die(), session.die(), session.die()]).toEqual(['died', 'died', 'died', 'gameOver']);
    expect(session.lives).toBe(0);
    session.restart();
    expect([session.lives, session.brushes, session.isCollected('o'), session.isCollected('b')]).toEqual([3, 1, false, true]);
  });
});

describe('BreathController', () => {
  it('needs garlic', () => {
    expect(new BreathController().start(false)).toBe(false);
  });

  it('lasts 2 s and then cools down for 3 s', () => {
    const breath = new BreathController();
    expect(breath.start(true)).toBe(true);
    breath.update(BREATH.duration - 1, true);
    expect(breath.active).toBe(true);
    breath.update(1, true);
    expect([breath.active, breath.cooldownFraction]).toEqual([false, 1]);
    breath.update(BREATH.cooldown - 1, true);
    expect(breath.start(true)).toBe(false);
    breath.update(1, true);
    expect(breath.start(true)).toBe(true);
  });

  it('stops when garlic is lost and still cools down', () => {
    const breath = new BreathController();
    breath.start(true);
    breath.update(16, false);
    expect([breath.active, breath.cooldownFraction]).toEqual([false, 1]);
  });
});

describe('VampireBrain', () => {
  const run = (brain: VampireBrain, ms: number, inView = true) => brain.update(ms, inView);

  it('waits while out of sight', () => {
    const brain = new VampireBrain(2, () => 0);
    run(brain, 60_000, false);
    expect(brain.phase).toBe('standing');
  });

  it('warns, flies to another spot and lands there', () => {
    const brain = new VampireBrain(2, () => 0);
    run(brain, VAMPIRE.standTime[0]);
    expect(brain.phase).toBe('warning');
    run(brain, VAMPIRE.warningTime);
    expect([brain.phase, brain.target]).toEqual(['flying', 1]);
    run(brain, VAMPIRE.flightTime / 2, false);
    expect(brain.flightProgress).toBeCloseTo(0.5);
    run(brain, VAMPIRE.flightTime / 2, false);
    expect([brain.phase, brain.spot]).toEqual(['standing', 1]);
  });

  it('never chooses the spot it stands on', () => {
    for (const value of [0, 0.5, 0.999]) {
      const brain = new VampireBrain(3, () => value);
      run(brain, 10_000);
      run(brain, VAMPIRE.warningTime);
      expect([1, 2]).toContain(brain.target);
    }
  });
});

describe('Spawner', () => {
  it('spawns on time, stops when full or inactive', () => {
    const spawner = new Spawner(() => 0);
    const wait = VAMPIRE_MOTHER.spawnEvery[0];
    expect(spawner.update(wait * 5, false, 0)).toBe(false);
    expect(spawner.update(wait * 5, true, VAMPIRE_MOTHER.maxVamplings)).toBe(false);
    expect(spawner.update(wait - 1, true, 0)).toBe(false);
    expect(spawner.update(1, true, 0)).toBe(true);
    expect(spawner.update(1, true, 1)).toBe(false);
  });
});

describe('contacts', () => {
  const enemy = boxAt(0, 100, 14, 20);
  it('counts falling onto the head as a stomp', () => {
    expect(isStomp(79, boxAt(0, 83, 12, 26), enemy)).toBe(true);
  });
  it('does not count walking into it, rising or missing it', () => {
    expect(isStomp(100, boxAt(8, 100, 12, 26), enemy)).toBe(false);
    expect(isStomp(84, boxAt(0, 82, 12, 26), enemy)).toBe(false);
    expect(isStomp(79, boxAt(30, 83, 12, 26), enemy)).toBe(false);
  });
  it('treats touching edges as apart', () => {
    expect(overlaps(boxAt(0, 10, 10, 10), boxAt(10, 10, 10, 10))).toBe(false);
  });
});
