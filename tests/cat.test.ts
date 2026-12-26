import { describe, expect, it } from 'vitest';
import { CAT, CATNIP, CATS } from '../src/config/gameplay';
import { CatBrain, Trail, type CatView, type Prey } from '../src/core/cat';
import { lookOf, unmaskedLook } from '../src/story/relations';
import { validateLevel } from '../src/level/validate';
import { readStory } from '../tools/lib';

const STEP = 16;
/** She has walked from 0 to `to` along the floor at 100. */
const walked = (to: number): Trail => {
  const trail = new Trail();
  trail.start({ x: 0, y: 100 });
  for (let x = 2; x <= to; x += 2) trail.add(x, 100, true);
  return trail;
};
const view = (trail: Trail, more: Partial<CatView<Prey>> = {}): CatView<Prey> => ({
  deltaMs: STEP, heroineX: trail.spot(trail.end).x, trail, prey: [], catnip: [], clear: () => true, canStand: (x) => x > -200 && x < 1000, ...more,
});
const cat = (id: keyof typeof CATS, random = () => 0.5): CatBrain<Prey> => {
  const brain = new CatBrain<Prey>(CATS[id], random);
  brain.start({ x: 0, y: 100 });
  return brain;
};
/** Steps for this long and gathers what happened. */
function play(brain: CatBrain<Prey>, one: CatView<Prey>, time: number) {
  const all = { hit: [] as Prey[], furies: 0, sniffed: 0, left: brain.x, right: brain.x };
  for (let passed = 0; passed < time; passed += STEP) {
    const { hit, fury, sniffed } = brain.step(one);
    all.hit.push(...hit);
    all.furies += fury ? 1 : 0;
    all.sniffed += sniffed ? 1 : 0;
    all.left = Math.min(all.left, brain.x);
    all.right = Math.max(all.right, brain.x);
  }
  return all;
}

describe('Kosma and Roma', () => {
  it('walk after her and stop behind her, one after the other', () => {
    const trail = walked(300);
    const [kosma, roma] = [cat('kosma'), cat('roma')];
    play(kosma, view(trail), 4000);
    play(roma, view(trail), 4000);
    expect(kosma.x).toBeCloseTo(300 - CATS.kosma.gap, 0);
    expect(roma.x).toBeCloseTo(300 - CATS.roma.gap, 0);
    expect(kosma.moving).toBe(false);
  });

  it('never stop in the air: they wait before the jump until there is room behind her', () => {
    const trail = walked(100);
    for (let i = 1; i < 20; i++) trail.add(100 + i * 4, 100 - Math.sin((i / 20) * Math.PI) * 40, false);
    trail.add(180, 100, true);
    const kosma = cat('kosma');
    play(kosma, view(trail), 3000);
    expect([kosma.x, kosma.y]).toEqual([100, 100]);
    for (let x = 182; x <= 240; x += 2) trail.add(x, 100, true);
    play(kosma, view(trail), 3000);
    expect(kosma.x).toBeCloseTo(240 - CATS.kosma.gap, 0);
    expect(kosma.y).toBe(100);
  });

  it('jump at a vampire they see and come back; not at a dazed one, nor through a wall', () => {
    const trail = walked(100);
    const prey: Prey = { x: 150, y: 100, small: true, dazed: false };
    const roma = cat('roma');
    play(roma, view(trail), 2000);
    const back = roma.x;
    expect(play(roma, view(trail, { prey: [prey] }), 1000).hit).toEqual([prey]);
    play(roma, view(trail), 1000);
    expect([roma.x, roma.y, roma.mood]).toEqual([back, 100, 'follow']);
    expect(play(roma, view(trail, { prey: [{ ...prey, dazed: true }] }), 6000).hit).toEqual([]);
    expect(play(roma, view(trail, { prey: [prey], clear: () => false }), 6000).hit).toEqual([]);
  });

  it('only Kosma has a fury: five seconds both ways, bowling vampires over', () => {
    const trail = walked(100);
    const guard: Prey = { x: 130, y: 100, small: false, dazed: true };
    const kosma = cat('kosma');
    play(kosma, view(trail), 2000);
    let waited = 0;
    while (!kosma.step(view(trail)).fury && waited < CAT.fury.every[1]) waited += STEP;
    expect(kosma.mood).toBe('fury');
    const rage = play(kosma, view(trail, { prey: [guard] }), CAT.fury.time - STEP * 2);
    expect(kosma.mood).toBe('fury');
    expect(rage.left).toBeLessThan(0);
    expect(rage.right).toBeGreaterThan(200);
    expect(rage.hit.length).toBeGreaterThan(1);
    play(kosma, view(trail), 1500);
    expect([kosma.mood, kosma.x]).toEqual(['follow', 100 - CATS.kosma.gap]);
    expect(play(cat('roma'), view(trail), 60_000).furies).toBe(0);
  });

  it('leave everything for catnip and do not fight for ten seconds', () => {
    const trail = walked(100);
    const roma = cat('roma');
    play(roma, view(trail), 2000);
    const prey: Prey = { x: 90, y: 100, small: true, dazed: false };
    const smelling = view(trail, { catnip: [{ x: 160, y: 100 }], prey: [prey] });
    expect(play(roma, smelling, 900)).toMatchObject({ sniffed: 1, hit: [] });
    expect(roma.mood).toBe('rolling');
    const after = view(trail, { prey: [prey] });
    expect(play(roma, after, CATNIP.dull - 1000).hit).toEqual([]);
    expect(play(roma, after, 2500).hit.length).toBeGreaterThan(0);
  });

  it('are asked for by the level; catnip without them is only a warning', () => {
    const level = (cats?: unknown): unknown => ({
      formatVersion: 1, id: 'koty', name: 'Koty', ...(cats === undefined ? {} : { cats }), hiddenRooms: [],
      main: {
        id: 'main', name: 'Main', terrain: Array.from({ length: 14 }, (_, row) => (row >= 12 ? '#' : '.').repeat(40)),
        objects: [{ id: 's', type: 'start', x: 24, y: 192 }, { id: 'f', type: 'finish', x: 616, y: 192 }, { id: 'c', type: 'catnip', x: 200, y: 192 }],
      },
    });
    expect(validateLevel(level(true)).errors).toEqual([]);
    expect(validateLevel(level(true)).warnings.join()).not.toContain('Kocimiętka');
    expect(validateLevel(level()).warnings.join()).toContain('Kocimiętka');
    expect(validateLevel(level('yes')).errors).toHaveLength(1);
  });

  it('Kosma in her hair is a look of one scene only', () => {
    const story = readStory();
    const everything = () => true;
    expect(lookOf(story, 'trytytka', everything)).toBe('vampire');
    expect(lookOf(story, 'trytytka', (id) => id === 'R2-P-05')).toBe('mask');
    expect(unmaskedLook(story, 'trytytka', 'mask')).toBe('vampire');
  });
});
