import { describe, expect, it } from 'vitest';
import { provenBy } from '../src/core/achievements';
import { Chronicle } from '../src/core/chronicle';
import { answersKnown, storyChoices } from '../src/story/choices';
import { lastingRelations, relationValue, shownOptions, worldInColor } from '../src/story/relations';
import { newGame, parseSave } from '../src/core/save';
import { applyGameOver } from '../src/core/session';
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

describe('the Relation with Izabela', () => {
  const story = readStory();
  const rest = Object.values(story.scenes).flatMap(({ steps }) => steps).find((step) => 'choice' in step && step.options.some(({ id }) => id === 'rest'));

  it('outlives the game: a new one begins where the last one ended', () => {
    const { storage } = memory();
    const chronicle = new Chronicle(storage);
    expect(relationValue(story, {}, 'izabela', chronicle.lasting)).toBe(-3);
    const first = newGame('easy', 'one', 0, chronicle.lasting);
    first.choices['izabela-throne'] = 'polite';
    chronicle.setLasting(lastingRelations(story, first.choices, first.lasting));
    const second = newGame('easy', 'one', 0, new Chronicle(storage).lasting);
    expect(second.lasting).toEqual({ izabela: -2 });
    expect(relationValue(story, second.choices, 'izabela', second.lasting)).toBe(-2);
    expect(parseSave(JSON.stringify(second))?.lasting).toEqual({ izabela: -2 });
  });

  it('is the only one that does', () => {
    expect(Object.keys(lastingRelations(story, {}))).toEqual(['izabela']);
    expect(relationValue(story, {}, 'dadi', { dadi: -5 })).toBe(relationValue(story, {}, 'dadi'));
  });

  it('once high enough opens the way to the balanced ending', () => {
    expect(rest && 'choice' in rest).toBe(true);
    if (!rest || !('choice' in rest)) return;
    expect(shownOptions(story, {}, rest).map(({ id }) => id)).not.toContain('rest');
    expect(shownOptions(story, {}, rest, { izabela: 3 }).map(({ id }) => id)).toContain('rest');
  });

  it('stays through a game over in real mode', () => {
    const data = { ...newGame('real', 'two', 0, { izabela: 1 }), completed: ['one'] };
    applyGameOver(data, ['one', 'two']);
    expect(data.lasting).toEqual({ izabela: 1 });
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
