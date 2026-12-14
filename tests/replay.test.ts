import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/save';
import { Session } from '../src/core/session';
import type { Level } from '../src/level/types';
import { endingScenes, levelScenes } from '../src/story/replay';
import type { Story } from '../src/story/types';

const area = (objects: unknown[]) => ({ objects }) as unknown as Level['main'];
const level = (objects: unknown[], room: unknown[] = []) => ({ main: area(objects), hiddenRooms: [area(room)] }) as unknown as Level;

describe('scenes of a level', () => {
  const holi = level(
    [
      { type: 'trigger', sceneId: 'P-01' },
      { type: 'npc', sceneId: 'talk', topics: [{ sceneId: 'more' }] },
      { type: 'npc', sceneId: '' },
    ],
    [{ type: 'trigger', sceneId: 'room' }],
  );

  it('are those of its triggers and characters, in every area', () => {
    expect([...levelScenes(holi)].sort()).toEqual(['P-01', 'more', 'room', 'talk']);
  });

  it('that finish the level or the game always play, even without the setting', () => {
    const scenes = { 'P-01': { ends: true }, talk: {}, more: { over: true }, room: {}, elsewhere: { ends: true } } as unknown as Story['scenes'];
    expect([...endingScenes({ scenes }, holi)].sort()).toEqual(['P-01', 'more']);
    const session = new Session({ ...newGame('easy', 'sala-holi'), scenes: ['P-01', 'talk'] });
    session.replay(endingScenes({ scenes }, holi));
    expect([session.awaits('P-01'), session.awaits('talk')]).toEqual([true, false]);
  });
});

describe('what comes after a scene played again', () => {
  const poster = { after: 'P-03' };
  const bubble = { until: 'P-03' };

  it('waits for it again in its level, until it has played in this visit', () => {
    const session = new Session({ ...newGame('easy', 'plac-nowy'), scenes: ['P-03'] });
    session.replay('all', new Set(['P-03']));
    expect([session.allows(poster), session.allows(bubble)]).toEqual([false, true]);
    session.markPlayed('P-03');
    expect([session.allows(poster), session.allows(bubble)]).toEqual([true, false]);
  });

  it('stays as it is for a scene of another level, or one not played again', () => {
    const elsewhere = new Session({ ...newGame('easy', 'plac-nowy'), scenes: ['P-03'] });
    elsewhere.replay('all');
    expect(elsewhere.allows(poster)).toBe(true);
    const once = new Session({ ...newGame('easy', 'plac-nowy'), scenes: ['P-03'] });
    once.replay(new Set(), new Set(['P-03']));
    expect(once.allows(poster)).toBe(true);
  });
});
