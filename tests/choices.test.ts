import { describe, expect, it } from 'vitest';
import { provenBy } from '../src/core/achievements';
import { Chronicle } from '../src/core/chronicle';
import { answersKnown, storyChoices } from '../src/story/choices';
import { worldInColor } from '../src/story/relations';
import { readStory } from '../tools/lib';

const memory = () => {
  const data = new Map<string, string>();
  return { data, storage: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) } };
};

describe('every answer in the chronicle', () => {
  it('is kept from every game, not only the latest', () => {
    const { storage } = memory();
    const chronicle = new Chronicle(storage);
    chronicle.addAnswer('c1', 'kind');
    chronicle.addScene('s1', { c1: 'rude' });
    const again = new Chronicle(storage);
    expect([...again.answersOf('c1')].sort()).toEqual(['kind', 'rude']);
    expect(again.choicesOf('s1')).toEqual({ c1: 'rude' });
    expect(again.answersOf('none').size).toBe(0);
  });

  it('learns the latest answers of an older chronicle', () => {
    const { data, storage } = memory();
    data.set('garlic-girl:chronicle', JSON.stringify({ scenes: { s1: { c1: 'kind', c2: 'calm' } }, books: [], recipes: [] }));
    const chronicle = new Chronicle(storage);
    expect([...chronicle.answersOf('c1')]).toEqual(['kind']);
    expect([...chronicle.answersOf('c2')]).toEqual(['calm']);
  });
});

describe('choices of the story', () => {
  const story = readStory();

  it('are listed in the order of the chronicle, each once', () => {
    const choices = storyChoices(story);
    const ids = choices.map(({ step }) => step.choice);
    expect(new Set(ids).size).toBe(ids.length);
    expect(choices[0]).toMatchObject({ section: 'Pilot', step: { choice: 'izabela-film' } });
    const all = Object.values(story.scenes).flatMap(({ steps }) => steps.filter((step) => 'choice' in step));
    expect(choices).toHaveLength(all.length);
  });

  it('prove "Wszystkie drogi" once every answer is known', () => {
    const chronicle = new Chronicle(null);
    const need = answersKnown(story, (choice) => chronicle.answersOf(choice)).need;
    expect(need).toBeGreaterThan(0);
    expect(provenBy(chronicle, story)).not.toContain('paths');
    for (const { step } of storyChoices(story)) for (const { id } of step.options) chronicle.addAnswer(step.choice, id);
    expect(answersKnown(story, (choice) => chronicle.answersOf(choice))).toEqual({ have: need, need });
    expect(provenBy(chronicle, story)).toContain('paths');
  });
});

describe('the world in colour', () => {
  const story = readStory();
  const never = (): boolean => false;

  it('comes with an answer whose reply recolors, and stays for the rest of the game', () => {
    expect(worldInColor(story, { 'izabela-film': 'rest' }, never)).toBe(true);
    expect(worldInColor(story, { 'izabela-film': 'yes' }, never)).toBe(false);
    expect(worldInColor(story, {}, never)).toBe(false);
  });

  it('comes with a seen scene that recolors', () => {
    const scenes = { ...story.scenes, S: { title: 'S', steps: [{ stage: 'recolor' as const }] } };
    expect(worldInColor({ ...story, scenes }, {}, (id) => id === 'S')).toBe(true);
    expect(worldInColor({ ...story, scenes }, {}, never)).toBe(false);
  });
});
