import { describe, expect, it } from 'vitest';
import { opensRealMode } from '../src/core/achievements';
import { BreathController } from '../src/core/breath';
import { INVULNERABLE_TIME } from '../src/config/gameplay';
import { levelOf, NO_PERKS, perksOf, type Perks } from '../src/core/perks';
import { newGame, parseSave } from '../src/core/save';
import { applyGameOver, Session } from '../src/core/session';
import { EQUIPMENT, levelId } from '../src/room/catalog';
import { moodOf, trade, undoTrade } from '../src/story/cook';
import { bossScenes } from '../src/story/replay';
import type { Level } from '../src/level/types';

const real = (perks: Partial<Perks> = {}, random = () => 0.99) =>
  new Session(newGame('real', 'bazar'), () => false, { ...NO_PERKS, ...perks }, random);

describe('Real mode', () => {
  it('has one life and onions give none, but are counted', () => {
    const session = real();
    session.collect('o', 'onion');
    expect([session.lives, session.onions]).toEqual([1, 1]);
  });

  it('a hit without garlic ends the game; garlic still takes one', () => {
    const session = real();
    session.collect('g', 'garlic');
    expect(session.hit()).toBe('garlicLost');
    session.update(INVULNERABLE_TIME);
    expect(session.hit()).toBe('gameOver');
  });

  it('a game over begins the whole game anew and keeps the brushes and the story, but not the boss scenes', () => {
    const data = newGame('real', 'ghaty');
    const session = new Session(data);
    session.collect('b', 'brush');
    session.collect('o', 'onion');
    data.completed = ['bazar'];
    data.scenes = ['1-01', 'B-01'];
    data.choices = { c: 'kind' };
    data.traded = ['bazar/o'];
    data.commissions = ['bazar'];
    data.checkpointId = 'c1';
    data.spareLost = true;
    session.die();
    applyGameOver(data, ['bazar', 'ghaty'], 'bazar', new Set(['B-01']));
    expect(data).toEqual({ ...newGame('real', 'bazar'), brushes: 1, scenes: ['1-01'], choices: { c: 'kind' } });
  });

  it('with every scene to replay only the choices stay', () => {
    const data = { ...newGame('real', 'ghaty'), scenes: ['1-01'], choices: { c: 'kind' } };
    applyGameOver(data, ['bazar', 'ghaty'], 'bazar', 'all');
    expect([data.scenes, data.choices]).toEqual([[], { c: 'kind' }]);
  });

  it('boss scenes come from the story and from boss levels', () => {
    const area = (objects: unknown[]) => ({ objects }) as unknown as Level['main'];
    const level = (objects: unknown[]) => ({ main: area(objects), hiddenRooms: [area([{ type: 'trigger', sceneId: 'B-09' }])] }) as unknown as Level;
    const boss = { phases: [{ character: 'x', lines: [], breath: '', scenes: ['B-03'] }], finale: { grand: 'B-07', modest: 'B-08', friends: 1 } };
    const ids = bossScenes({ boss }, [
      level([{ type: 'boss' }, { type: 'trigger', sceneId: 'B-01' }, { type: 'npc', sceneId: '' }]),
      level([{ type: 'trigger', sceneId: '1-01' }]),
    ]);
    expect([...ids].sort()).toEqual(['B-01', 'B-03', 'B-07', 'B-08', 'B-09']);
  });

  it('a mini-boss fights at every meeting: her entrance and flight play again, not the talk after', () => {
    const area = (objects: unknown[]) => ({ objects }) as unknown as Level['main'];
    const level = { main: area([{ type: 'arena', introScene: '2-06', fleeScene: '2-07', afterScene: '2-08' }, { type: 'npc', sceneId: '2-08' }]), hiddenRooms: [] } as unknown as Level;
    expect([...bossScenes({}, [level])].sort()).toEqual(['2-06', '2-07']);
  });

  it('Hulia takes only the onion', () => {
    const save = newGame('real', 'bazar');
    new Session(save).collect('o', 'onion');
    const recipes = { r1: { item: 'garlic' as const, title: 'R', dadi: 'D.', ingredients: ['a'], steps: ['x'] } };
    expect(moodOf(save, { recipes }, () => false)).toBe('ready');
    trade(save, { recipes }, () => false, () => 0);
    expect([save.lives, save.traded]).toEqual([1, ['bazar/o']]);
    undoTrade(save);
    expect(save.lives).toBe(1);
  });

  it('perks work only in Real mode', () => {
    const session = new Session(newGame('easy', 'bazar'), () => false, { ...NO_PERKS, startGarlic: true, spareLife: true });
    expect([session.hasGarlic, session.lives, session.perks]).toEqual([false, 3, NO_PERKS]);
  });

  it('garlic waits at the start of a level, not at a checkpoint', () => {
    expect(real({ startGarlic: true }).hasGarlic).toBe(true);
    const data = { ...newGame('real', 'bazar'), checkpointId: 'c1' };
    expect(new Session(data, () => false, { ...NO_PERKS, startGarlic: true }).hasGarlic).toBe(false);
  });

  it('lost garlic grows back', () => {
    const session = real({ garlicRegrow: 1000 });
    expect(session.update(999)).toBe(false);
    expect(session.update(1)).toBe(true);
    expect(session.hasGarlic).toBe(true);
  });

  it('a brush may count twice, and four times with the poster', () => {
    expect(real({ extraBrush: 0.2 }, () => 0.1).collect('b', 'brush')).toBe(2);
    expect(real({ extraBrush: 0.2 }, () => 0.5).collect('b', 'brush')).toBe(1);
    expect(real({ extraBrush: 0.2, brushValue: 2 }, () => 0.1).collect('b', 'brush')).toBe(4);
  });

  it('a hit may miss her, and then she is protected for a while', () => {
    const session = real({ dodge: 0.1 }, () => 0.05);
    expect(session.hit()).toBe('dodged');
    expect(session.hit()).toBe('ignored');
  });

  it('the urn gives one spare life for a whole run', () => {
    const session = real({ spareLife: true });
    expect(session.lives).toBe(2);
    expect(session.die()).toBe('died');
    expect([session.lives, session.data.spareLost]).toEqual([1, true]);
    expect(session.die()).toBe('gameOver');
    // Put away and back again: it does not come back.
    expect(new Session(session.data, () => false, { ...NO_PERKS, spareLife: true }).lives).toBe(0);
  });

  it('the breath can last longer', () => {
    const breath = new BreathController(1500);
    breath.start(true);
    breath.update(1400, true);
    expect(breath.active).toBe(true);
  });

  it('opens after the first chapter, also for earlier games', () => {
    expect(opensRealMode(() => false)).toBe(false);
    expect(opensRealMode((id) => id === 'reality')).toBe(true);
    expect(opensRealMode((id) => id === 'modestHoli')).toBe(true);
  });

  it('older saves are read without the spare life', () => {
    const { spareLost: _, ...old } = newGame('classic', 'bazar');
    expect(parseSave(JSON.stringify(old))?.spareLost).toBe(false);
    expect(parseSave(JSON.stringify(newGame('real', 'bazar')))?.mode).toBe('real');
  });
});

describe('Equipment', () => {
  const owned = (...ids: string[]) => (id: string) => ids.includes(id);

  it('levels count only in order', () => {
    expect(levelOf('gear-statue', owned())).toBe(0);
    expect(levelOf('gear-statue', owned('gear-statue', levelId('gear-statue', 2)))).toBe(2);
    expect(levelOf('gear-statue', owned('gear-statue', levelId('gear-statue', 3)))).toBe(1);
  });

  it('works only while it stands in the room', () => {
    const all = EQUIPMENT.flatMap(({ id, levels }) => levels.map((_, index) => levelId(id, index + 1)));
    expect(perksOf([], owned(...all))).toEqual(NO_PERKS);
    const perks = perksOf(EQUIPMENT.map(({ id }) => id), owned(...all));
    expect(perks).toEqual({
      startGarlic: true,
      garlicRegrow: 15_000,
      extraBrush: expect.closeTo(0.3) as number,
      dodge: expect.closeTo(0.15) as number,
      breathBonus: 750,
      reachFactor: expect.closeTo(1.15) as number,
      spareLife: true,
      enemyPace: 1.5,
      brushValue: 2,
      runFactor: 1 / 1.5,
    });
  });

  it('has the second level of the user values: 20% brush, 10% dodge, +0.5 s and +10% breath', () => {
    const two = (id: string) => owned(id, levelId(id, 2));
    expect(perksOf(['gear-canvas'], two('gear-canvas')).extraBrush).toBeCloseTo(0.2);
    expect(perksOf(['gear-statue'], two('gear-statue')).dodge).toBeCloseTo(0.1);
    expect(perksOf(['gear-spices'], two('gear-spices')).breathBonus).toBe(500);
    expect(perksOf(['gear-marigolds'], two('gear-marigolds')).reachFactor).toBeCloseTo(1.1);
  });
});
