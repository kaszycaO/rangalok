import { describe, expect, it } from 'vitest';
import { backgroundKey, type AssetManifest } from '../src/core/assets';
import { newGame } from '../src/core/save';
import { Session } from '../src/core/session';
import { createLevel, setStory } from '../src/editor/operations';
import type { Level } from '../src/level/types';
import { validateLevel } from '../src/level/validate';
import { StoryRunner } from '../src/story/runner';
import type { Step, Story } from '../src/story/types';
import { validateLevelStory, validateStory } from '../src/story/validate';

const steps: Step[] = [
  { speaker: 'dadi', text: 'a' },
  { stage: 'vanish', actor: 'dadi' },
  { speaker: 'dadi', text: 'b' },
];

describe('stage steps', () => {
  it('are handed over when skipped', () => {
    const runner = new StoryRunner(steps, {});
    expect(runner.skip()).toEqual([steps[1]]);
    expect(runner.current).toBeNull();
  });

  it('are left out in the chronicle', () => {
    const runner = new StoryRunner(steps, {}, true);
    runner.advance();
    expect(runner.current).toBe(steps[2]);
  });

  it('are checked', () => {
    const story: Story = {
      characters: { dadi: { name: 'Dadi' } },
      tutorials: {},
      scenes: { s: { title: 'S', steps: [...steps, { stage: 'leave', actor: 'nobody' }, { stage: 'enter' }, { stage: 'juggle' as 'wait' }] } },
    };
    expect(validateStory(story).errors).toHaveLength(3);
  });
});

describe('story conditions', () => {
  it('say when something is there', () => {
    const session = new Session(newGame('easy', 'one'));
    expect([session.allows({}), session.allows({ after: 's' }), session.allows({ until: 's' })]).toEqual([true, false, true]);
    session.data.scenes.push('s');
    expect([session.allows({ after: 's' }), session.allows({ until: 's' })]).toEqual([true, false]);
  });

  it('are checked against the story and can be cleared in the editor', () => {
    const level = createLevel();
    level.main.objects.push({ id: 'n', type: 'npc', x: 100, y: 240, characterId: 'dadi', sceneId: '', after: 'none' });
    const story: Story = { characters: { dadi: { name: 'Dadi' } }, tutorials: {}, scenes: {} };
    expect(validateLevel(level).errors).toEqual([]);
    expect(validateLevelStory(level, story)).toHaveLength(1);
    expect(setStory(level, 'main', 'n', { after: '' }).main.objects.at(-1)).not.toHaveProperty('after');
  });
});

it('a prologue needs no finish', () => {
  const level: Level = createLevel();
  level.main.objects = level.main.objects.filter(({ type }) => type === 'start');
  expect(validateLevel(level).errors).toHaveLength(1);
  expect(validateLevel({ ...level, prologue: true })).toMatchObject({ errors: [], warnings: [] });
});

it('a theme without its own background uses the common one', () => {
  const manifest = { backgrounds: { main: {}, hiddenRoom: {}, bazar: {} } } as unknown as AssetManifest;
  expect(backgroundKey(manifest, 'bazar', false)).toBe('bazar');
  expect(backgroundKey(manifest, 'bazar', true)).toBe('hiddenRoom');
  expect(backgroundKey(manifest, undefined, false)).toBe('main');
});
