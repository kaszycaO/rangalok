import { describe, expect, it } from 'vitest';
import { BOSS_PATTERNS, BossBrain, isWarning, patternOf, type BossMove } from '../src/core/bossBrain';
import { touchesCircle } from '../src/core/box';
import { shuffled } from '../src/core/random';
import { newGame } from '../src/core/save';
import { Session } from '../src/core/session';
import { createLevel } from '../src/editor/operations';
import { validateLevel } from '../src/level/validate';
import { friendsOf } from '../src/story/relations';
import { validateStory } from '../src/story/validate';
import { readStory } from '../tools/lib';

/** Moves in their order until the given number have begun. */
function watch(brain: BossBrain, count: number): BossMove[] {
  const moves = [brain.move];
  while (moves.length < count) if (brain.update(50)) moves.push(brain.move);
  return moves;
}

describe('BossBrain', () => {
  it.each<keyof typeof BOSS_PATTERNS>(['izabela', 'vladimir', 'trytytka', 'ruti'])('%s repeats the same pattern and warns before every attack', (id) => {
    const pattern = BOSS_PATTERNS[id].map(([move]) => move);
    expect(watch(new BossBrain(id), pattern.length * 2)).toEqual([...pattern, ...pattern]);
    pattern.forEach((move, index) => {
      if (['throw', 'summon', 'dash', 'flash', 'fly', 'scream', 'shield', 'bat', 'hair', 'joke', 'burst'].includes(move)) expect(pattern[index - 1]).toBe(`${move}Warning`);
    });
  });

  it('a mini-boss fights with its attacks, a rest before each, shorter at a quicker pace', () => {
    const pattern = patternOf(['scream', 'shield']);
    expect(pattern.map(([move]) => move)).toEqual(['rest', 'screamWarning', 'scream', 'rest', 'shieldWarning', 'shield']);
    expect(patternOf(['scream'], 2)[0]![1]).toBe(pattern[0]![1] / 2);
  });

  it('Izabela stays in the air after calling her helpers, then comes down', () => {
    const moves = BOSS_PATTERNS.izabela.map(([move]) => move);
    const summon = moves.indexOf('summon');
    expect(moves.slice(summon - 1, summon + 3)).toEqual(['summonWarning', 'summon', 'hover', 'land']);
  });

  it('patience makes only the warnings longer', () => {
    const time = (patience: number): number => {
      const brain = new BossBrain('vladimir', patience);
      let total = 0;
      for (let moves = 0; moves < brain.pattern.length; total += 10) if (brain.update(10)) moves++;
      return total;
    };
    const warnings = BOSS_PATTERNS.vladimir.filter(([move]) => isWarning(move)).reduce((sum, [, length]) => sum + length, 0);
    expect(Math.abs(time(1.5) - time(1) - warnings / 2)).toBeLessThan(50);
  });

  it('a hit makes it move away and go on with the next attack', () => {
    const brain = new BossBrain('vladimir');
    watch(brain, 4);
    expect(brain.move).toBe('rest');
    brain.hurt();
    expect(brain.shaken).toBe(true);
    expect(watch(brain, 4)).toEqual(['hurt', 'burstWarning', 'burst', 'escape']);
    expect(brain.shaken).toBe(true);
    expect(watch(brain, 3)).toEqual(['escape', 'flashWarning', 'flash']);
    expect(brain.shaken).toBe(false);
  });

  it('a mini-boss cannot be hit again before its next attack begins', () => {
    const brain = new BossBrain(patternOf(['scream', 'brushes']), 1, [['hurt', 600], ['escape', 1100]], true);
    watch(brain, 1);
    brain.hurt();
    const seen: [BossMove, boolean][] = [];
    for (let time = 0; time < 5000; time += 10) {
      if (seen.at(-1)?.[0] !== brain.move) seen.push([brain.move, brain.shaken]);
      brain.update(10);
    }
    expect(seen.slice(0, 5)).toEqual([['hurt', true], ['escape', true], ['screamWarning', true], ['scream', false], ['rest', false]]);
  });
});

it('a burst reaches only nearby', () => {
  const box = { left: 70, right: 82, top: -26, bottom: 0 };
  expect(touchesCircle(box, 0, -20, 71)).toBe(true);
  expect(touchesCircle(box, 0, -20, 69)).toBe(false);
});

it('shuffling keeps everything and can put any answer first', () => {
  const list = ['kind', 'neutral', 'rude'];
  const first = new Set<string>();
  for (const roll of [0, 0.4, 0.8]) {
    const result = shuffled(() => roll, list);
    expect([...result].sort()).toEqual([...list].sort());
    first.add(result[0]!);
  }
  expect(first.size).toBeGreaterThan(1);
  expect(list).toEqual(['kind', 'neutral', 'rude']);
});

it('an item can come back', () => {
  const session = new Session(newGame('easy', 'one'));
  session.collect('g', 'garlic');
  session.release('g');
  expect(session.isCollected('g')).toBe(false);
});

it('a level with a boss needs a checkpoint between its phases, but no finish', () => {
  const level = createLevel();
  const floor = level.main.objects.find(({ type }) => type === 'start')!.y;
  level.main.objects = level.main.objects.filter(({ type }) => type !== 'finish');
  expect(validateLevel(level).errors.join()).toContain('finish');
  level.main.objects.push({ id: 'b', type: 'boss', x: 200, y: floor, checkpointId: 'c' });
  expect(validateLevel(level).errors).toEqual(['b: wybierz Checkpoint między fazami.']);
  level.main.objects.push({ id: 'c', type: 'checkpoint', x: 150, y: floor });
  expect(validateLevel(level).errors).toEqual([]);
  level.main.objects.push({ id: 'b2', type: 'boss', x: 240, y: floor, checkpointId: 'c' });
  expect(validateLevel(level).errors).toEqual(['Mapa główna może mieć jednego Bossa.']);
});

it('the story of the boss is checked, and friends are counted', () => {
  const story = readStory();
  expect(friendsOf(story, () => true)).toBe(12);
  expect(friendsOf(story, (id) => id === 'dadi' || id === 'lomdi')).toBe(1);
  const broken = structuredClone(story);
  broken.boss!.phases[0]!.scenes = ['none'];
  broken.boss!.finale.grand = 'none';
  expect(validateStory(broken).errors).toHaveLength(2);
});
