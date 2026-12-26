import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Chronicle } from '../src/core/chronicle';
import { Achievements, ACHIEVEMENT_IDS, achievement, provenBy } from '../src/core/achievements';
import { newGame, parseSave } from '../src/core/save';
import { createLevel } from '../src/editor/operations';
import { validateLevel } from '../src/level/validate';
import { applyGameOver, Session } from '../src/core/session';
import { STARTING_LIVES, TILE } from '../src/config/gameplay';
import { isSolid } from '../src/level/terrain';
import type { Level, LevelObject } from '../src/level/types';
import { coloredCharacters, hasOffended, likesHer, refusal, relationLabel, REFUSAL, relations, relationValue, shownOptions, unmaskedLook } from '../src/story/relations';
import { PAGE_SIZE, scenePages } from '../src/story/pages';
import { recipesOf } from '../src/story/recipes';
import { moodOf, onionsToGive, pickRecipes, trade, undoTrade } from '../src/story/cook';
import { StoryRunner } from '../src/story/runner';
import type { ChoiceOption, ChoiceStep, Line, Step, Story } from '../src/story/types';
import { fill, pickFrom, SILENT } from '../src/story/talk';
import { askSteps, handOverSteps, PAINT_NOW } from '../src/paint/gallerist';
import { validateLevelStory, validateStory } from '../src/story/validate';
import { readStory } from '../tools/lib';

const line = (text: string, speaker = 'dadi') => ({ speaker, text });
const steps: Step[] = [
  line('one'),
  {
    choice: 'c1',
    character: 'dadi',
    options: [
      { id: 'kind', text: 'kind!', sentiment: 1, reply: [line('thanks')] },
      { id: 'rude', text: 'rude!', sentiment: -1, reply: [line('hmph')] },
    ],
  },
  line('end'),
];
const story: Story = {
  characters: { lomdi: { name: 'Lomdi' }, dadi: { name: 'Dadi', relation: 2 }, chotu: { name: 'Chotu', relation: 2 } },
  tutorials: {},
  scenes: { s1: { title: 'S1', steps } },
};

/** Reads everything spoken until the end or an open choice. */
function read(runner: StoryRunner): string[] {
  const texts: string[] = [];
  for (let step = runner.current; step && 'text' in step; step = runner.current) {
    texts.push(step.text);
    runner.advance();
  }
  return texts;
}

describe('StoryRunner', () => {
  it('speaks the chosen answer and its reply', () => {
    const runner = new StoryRunner(steps, {});
    expect(read(runner)).toEqual(['one']);
    expect(runner.choose('nothing')).toBeNull();
    runner.choose('rude');
    expect(read(runner)).toEqual(['rude!', 'hmph', 'end']);
    expect(runner.current).toBeNull();
  });

  it('never skips an open choice', () => {
    const runner = new StoryRunner(steps, {});
    runner.skip();
    runner.skip();
    runner.advance();
    expect(runner.current).toMatchObject({ choice: 'c1' });
  });

  it('does not offer an answered choice again', () => {
    expect(read(new StoryRunner(steps, { c1: 'kind' }))).toEqual(['one', 'kind!', 'thanks', 'end']);
  });

  it('leaves out open choices when only reading', () => {
    expect(read(new StoryRunner(steps, {}, true))).toEqual(['one', 'end']);
  });
});

it('relations come from the answers', () => {
  expect(relationValue(story, { c1: 'rude' }, 'dadi')).toBe(1);
  expect(relationValue(story, { c1: 'gone' }, 'dadi')).toBe(2);
  expect(relations(story, { c1: 'kind' }, ['s1'])).toEqual([
    { characterId: 'dadi', name: 'Dadi', label: 'Życzliwa' },
    { characterId: 'chotu', name: 'Chotu', label: null },
  ]);
});

it('a hidden answer shows once the relation reaches its requirement', () => {
  const choice: ChoiceStep = { choice: 'c2', character: 'dadi', options: [
    { id: 'a', text: 'a', sentiment: 0, reply: [] },
    { id: 'b', text: 'b', sentiment: 0, reply: [] },
    { id: 'secret', text: 'secret', sentiment: 1, requirement: 3, reply: [] },
  ] };
  const ids = (choices: Record<string, string>) => shownOptions(story, choices, choice).map(({ id }) => id);
  expect(ids({})).toEqual(['a', 'b']);
  expect(ids({ c1: 'kind' })).toEqual(['a', 'b', 'secret']);
  const withScene = (options: ChoiceOption[]): Story => ({ ...story, scenes: { s2: { title: 'S2', steps: [{ ...choice, options }] } } });
  expect(validateStory(withScene(choice.options)).errors).toEqual([]);
  expect(validateStory(withScene(choice.options.slice(1))).errors).toHaveLength(1);
  expect(validateStory(withScene([...choice.options.slice(0, 2), { ...choice.options[2]!, requirement: 1.5 }])).errors).toHaveLength(1);
});

it('a cold answer shows only while the relation stays at or below its requirementMax', () => {
  const choice: ChoiceStep = { choice: 'c2', character: 'dadi', options: [
    { id: 'a', text: 'a', sentiment: 0, reply: [] },
    { id: 'b', text: 'b', sentiment: 0, reply: [] },
    { id: 'c', text: 'c', sentiment: 0, reply: [] },
    { id: 'secret', text: 'secret', sentiment: 1, requirement: 3, reply: [] },
    { id: 'cold', text: 'cold', sentiment: -1, requirementMax: 1, reply: [] },
  ] };
  const ids = (choices: Record<string, string>) => shownOptions(story, choices, choice).map(({ id }) => id);
  expect(ids({})).toEqual(['a', 'b', 'c']);
  expect(ids({ c1: 'kind' })).toEqual(['a', 'b', 'c', 'secret']);
  expect(ids({ c1: 'rude' })).toEqual(['a', 'b', 'c', 'cold']);
  const withScene = (options: ChoiceOption[]): Story => ({ ...story, scenes: { s2: { title: 'S2', steps: [{ ...choice, options }] } } });
  // Five answers, but never more than four at once.
  expect(validateStory(withScene(choice.options)).errors).toEqual([]);
  const both = { ...choice.options[4]!, id: 'both', requirementMax: 3 };
  expect(validateStory(withScene([...choice.options.slice(0, 4), both])).errors).toHaveLength(1);
  expect(validateStory(withScene([...choice.options.slice(0, 3), { ...choice.options[4]!, requirementMax: 0.5 }])).errors).toHaveLength(1);
  expect(validateStory(withScene([...choice.options.slice(0, 3), { ...choice.options[4]!, requirement: 2 }])).errors).toHaveLength(1);
});

it('a scene with a requirement is refused while the relation is too low', () => {
  const guarded: Story = { ...story, scenes: { ...story.scenes, s2: { title: 'S2', requirement: { character: 'dadi', relation: 3 }, steps: [line('secret')] } } };
  expect(refusal(guarded, {}, guarded.scenes['s2']!)).toEqual({ narration: REFUSAL });
  expect(refusal(guarded, { c1: 'kind' }, guarded.scenes['s2']!)).toBeNull();
  const spoken = { title: 'S2', requirement: { character: 'dadi', relation: 3, refusal: 'Nie teraz.' }, steps: [line('secret')] };
  expect(refusal(guarded, {}, spoken)).toEqual({ speaker: 'dadi', text: 'Nie teraz.' });
  expect(validateStory({ ...guarded, scenes: { ...guarded.scenes, s2: { ...spoken, requirement: { ...spoken.requirement, refusal: '' } } } }).errors).toHaveLength(1);
  expect(validateStory(guarded).errors).toEqual([]);
  const broken = (requirement: { character: string; relation: number }, ends?: boolean): Story => ({ ...story, scenes: { ...story.scenes, s2: { title: 'S2', requirement, ...(ends ? { ends } : {}), steps: [line('x')] } } });
  expect(validateStory(broken({ character: 'nobody', relation: 1 })).errors).toHaveLength(1);
  expect(validateStory(broken({ character: 'dadi', relation: 1.5 })).errors).toHaveLength(1);
  expect(validateStory(broken({ character: 'dadi', relation: 1 }, true)).errors).toHaveLength(1);
});

it('lines have known styles only', () => {
  const styled = (style: string) => ({ ...story, scenes: { s2: { title: 'S2', steps: [{ speaker: 'dadi', text: 'arre', style }] } } }) as Story;
  expect(validateStory(styled('anger')).errors).toEqual([]);
  expect(validateStory(styled('whisper')).errors).toHaveLength(1);
});

it('relations have thresholds', () => {
  expect([-1, 0, 2, 3, 7, 8].map(relationLabel)).toEqual(['Negatywna', 'Neutralna', 'Neutralna', 'Życzliwa', 'Życzliwa', 'Bliska']);
  const start = Object.fromEntries(relations(readStory(), {}, Object.keys(readStory().scenes)).map(({ characterId, label }) => [characterId, label]));
  expect(start).toEqual({
    dadi: 'Życzliwa', bechehra: 'Bliska', wolodia: 'Życzliwa', chotu: 'Neutralna', director: 'Neutralna', izabela: 'Negatywna',
    trytytka: 'Neutralna', ruti: 'Życzliwa', pianisty: 'Neutralna', piedmont: 'Życzliwa', priest: 'Neutralna', stanislaw: 'Życzliwa',
  });
  expect(hasOffended(readStory(), {})).toBe(false);
  expect(hasOffended(readStory(), { 'director-films': 'bored', 'director-promise': 'doubt' })).toBe(true);
});

it('an answer opens its way only, and may act', () => {
  const session = new Session({ ...newGame('easy', 'one'), choices: { c1: 'kind' } });
  expect([session.allows({ answered: 'c1/kind' }), session.allows({ answered: 'c1/rude' })]).toEqual([true, false]);
  const acting: Step[] = [{ choice: 'c', character: 'dadi', options: [{ id: 'a', text: 'a', sentiment: 0, reply: [{ stage: 'slam' }, line('end')] }, { id: 'b', text: 'b', sentiment: 0, reply: [] }] }];
  const runner = new StoryRunner(acting, {});
  runner.choose('a');
  expect(runner.skip()).toEqual([{ stage: 'slam' }]);
  expect(read(new StoryRunner(acting, { c: 'a' }, true))).toEqual(['a', 'end']);
  const level = createLevel();
  level.main.objects.push({ id: 't', type: 'trigger', x: 100, y: 100, sceneId: 's1', answered: 'c1/none' });
  expect(validateLevelStory(level, story)).toHaveLength(1);
});

it('achievements last, and the chronicle proves some', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
  expect(new Achievements(storage).earn(['combo', 'combo'])).toEqual(['combo']);
  expect(new Achievements(storage).earn(['combo'])).toEqual([]);
  const real = readStory();
  for (const id of ACHIEVEMENT_IDS) expect(real.scenes).toHaveProperty(achievement(id).scene ?? 'P-01');
  const chronicle = new Chronicle(null);
  expect(provenBy(chronicle, real)).toEqual([]);
  chronicle.addScene('P-08', {});
  for (const id of Object.keys(real.books!)) chronicle.addBook(id);
  expect(provenBy(chronicle, real)).toEqual(['burnout', 'books']);
  data.set([...data.keys()][0]!, '{');
  expect(new Achievements(storage).has('combo')).toBe(false);
});

describe('story file', () => {
  it('is correct and every relation can go both ways', () => {
    const real = readStory();
    expect(validateStory(real)).toEqual({ errors: [], warnings: [] });
    // In the first chapter; in the second some Relations only grow so far (see ignore/TODO).
    const first = JSON.parse(readFileSync('public/story/chapter-1.json', 'utf8')) as Story;
    for (const [id, { relation }] of Object.entries(first.characters)) {
      if (!relation) continue;
      const sentiments = Object.values(real.scenes).flatMap((scene) =>
        scene.steps.flatMap((step) => ('choice' in step && step.character === id ? step.options.map(({ sentiment }) => sentiment) : [])),
      );
      expect(sentiments).toEqual(expect.arrayContaining([1, -1]));
    }
  });

  it('reports broken references', () => {
    const broken = structuredClone(story);
    broken.scenes['s1']!.steps.push(line('x', 'nobody'), structuredClone(steps[1]!));
    broken.tutorials = { garlic: 'none', banana: 's1' };
    expect(validateStory(broken).errors).toHaveLength(4);
    const level = createLevel();
    level.main.objects.push({ id: 't', type: 'trigger', x: 100, y: 100, sceneId: 'none' });
    expect(validateLevelStory(level, story)).toHaveLength(1);
  });
});

it('levels need a scene in a trigger and a line in a bubble', () => {
  const level = createLevel();
  level.main.objects.push(
    { id: 't', type: 'trigger', x: 100, y: 100, sceneId: '' },
    { id: 'b', type: 'bubble', x: 100, y: 100, characterId: 'dadi', lines: [] },
  );
  expect(validateLevel(level).errors).toHaveLength(2);
});

it('saves from before the story still load', () => {
  const { scenes, choices, traded, ...old } = newGame('easy', 'level-1');
  expect([scenes, choices, traded]).toEqual([[], {}, []]);
  expect(parseSave(JSON.stringify({ ...old, searched: ['level-1/g'] }))).toEqual({ ...old, scenes: [], choices: {}, traded: [] });
  expect(parseSave(JSON.stringify({ ...old, choices: { c: 1 } }))).toBeNull();
});

it('the chronicle outlives a reload and survives damage', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
  new Chronicle(storage).addScene('s1', { c1: 'kind' });
  new Chronicle(storage).addBook('b1');
  new Chronicle(storage).addRecipe('r1');
  const chronicle = new Chronicle(storage);
  expect(chronicle.choicesOf('s1')).toEqual({ c1: 'kind' });
  expect([chronicle.hasBook('b1'), chronicle.hasRecipe('r1'), chronicle.hasBook('r1')]).toEqual([true, true, false]);
  data.set([...data.keys()][0]!, '{');
  expect(new Chronicle(storage).hasScene('s1')).toBe(false);
});

describe('pages of the chronicle', () => {
  const scenes = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`s${i}`, { title: `S${i}`, steps }]));

  it('begin every section anew, split long ones and end with unplaced scenes', () => {
    const ids = Object.keys(scenes);
    const pages = scenePages({ scenes, chapters: [{ title: 'I', sections: [{ title: 'A', scenes: ids.slice(0, PAGE_SIZE + 1) }, { title: 'B', scenes: ['s7'] }] }] });
    expect(pages.map(({ section, part, parts, scenes: { length } }) => [section, part, parts, length])).toEqual([
      ['A', 1, 2, 6],
      ['A', 2, 2, 1],
      ['B', 1, 1, 1],
      ['', 1, 1, 1],
    ]);
  });

  it('show every scene of the game once, in a section', async () => {
    const real = (await readStory())!;
    const pages = scenePages(real);
    expect(pages.flatMap(({ scenes: ids }) => ids).sort()).toEqual(Object.keys(real.scenes).sort());
    expect(pages.every(({ section }) => section !== '')).toBe(true);
  });

  it('are checked with the story', () => {
    const chapters = [{ title: 'I', sections: [{ title: 'A', scenes: ['nope'] }] }];
    expect(validateStory({ ...story, chapters }).errors.join()).toContain('nope');
  });
});

describe('what depends on relations and colours', () => {
  const choices = (answer: string) => ({ c1: answer });

  it('belongs to the level only when the character likes her', () => {
    for (const [answer, expected] of [['kind', true], ['rude', false]] as const) {
      const session = new Session({ ...newGame('easy', 'one'), choices: choices(answer) }, (id) => likesHer(story, choices(answer), id));
      expect(session.allows({ liked: 'dadi' })).toBe(expected);
      expect(session.allows({})).toBe(true);
    }
    expect(new Session(newGame('easy', 'one')).allows({ liked: 'dadi' })).toBe(false);
  });

  it('colours a character after the right scene', () => {
    const regaining = { ...story, characters: { ...story.characters, chotu: { name: 'Chotu', regains: 's1' } } };
    expect([...coloredCharacters(regaining, () => true)]).toEqual(['chotu']);
    expect([...coloredCharacters(regaining, () => false)]).toEqual([]);
  });

  it('is checked', () => {
    const level = createLevel();
    const garlic = (liked: string): LevelObject => ({ id: 'g', type: 'garlic', x: 200, y: 200, liked });
    const withGarlic = (liked: string) => ({ ...level, main: { ...level.main, objects: [...level.main.objects, garlic(liked)] } });
    expect(validateLevel(withGarlic('dadi')).errors).toEqual([]);
    expect(validateLevelStory(withGarlic('dadi'), story)).toEqual([]);
    expect(validateLevelStory(withGarlic('lomdi'), story).join()).toContain('Relacji');
    expect(validateLevel({ ...level, taunts: ['Masz minutkę?'] }).errors).toEqual([]);
    expect(validateLevel({ ...level, taunts: [1] }).errors).not.toEqual([]);
    expect(validateStory({ ...story, characters: { ...story.characters, chotu: { name: 'C', regains: 'nope' } } }).errors.join()).toContain('nope');
  });
});

describe('books and recipes', () => {
  const recipe = { title: 'R', item: 'garlic' as const, dadi: 'D.', ingredients: ['a'], steps: ['b'] };
  const recipes = { one: recipe, two: recipe, three: { ...recipe, item: 'onion' as const } };
  const withBook: Story = { ...story, books: { b1: { title: 'B', pages: ['Strona.'] } }, recipes };
  const rolls = (...values: number[]) => () => values.shift()!;

  it('every book lies in one place, in a hidden room or behind grey blocks, and there are six recipes of each kind in each chapter', () => {
    const real = readStory();
    expect(recipesOf(real, 'garlic')).toHaveLength(12);
    expect(recipesOf(real, 'onion')).toHaveLength(12);
    const levels: Level[] = ['bazar', 'ghaty', 'rangmahal', 'ogrody'].map((id) => JSON.parse(readFileSync(`public/levels/${id}.json`, 'utf8')));
    const booksOf = (objects: Level['main']['objects']) => objects.flatMap((object) => (object.type === 'book' ? [object] : []));
    const placed = levels.flatMap(({ main, hiddenRooms }) => [main, ...hiddenRooms].flatMap(({ objects }) => booksOf(objects).map(({ bookId }) => bookId)));
    // The first chapter's books; the second's wait for its levels.
    const first = JSON.parse(readFileSync('public/story/chapter-1.json', 'utf8')) as Story;
    expect(placed.sort()).toEqual(Object.keys(first.books!).sort());
    // Each level has its book in a hidden room; those in the main map wait for the dash.
    for (const { hiddenRooms } of levels) expect(hiddenRooms.some(({ objects }) => booksOf(objects).length > 0)).toBe(true);
    // Walled in by terrain and grey blocks: the space around the book is closed, and a grey block is its door.
    for (const { main } of levels) {
      const tile = ({ x, y }: { x: number; y: number }) => `${Math.floor(x / TILE)}:${y / TILE - 1}`;
      const blocks = new Set(main.objects.filter(({ type }) => type === 'greyBlock').map(tile));
      for (const book of booksOf(main.objects)) {
        const [c0, r0] = tile(book).split(':').map(Number) as [number, number];
        const seen = new Set([`${c0}:${r0}`]);
        const queue = [[c0, r0]];
        let door = false;
        while (queue.length > 0 && seen.size <= 100) {
          const [c, r] = queue.pop()!;
          for (const [c2, r2] of [[c! + 1, r!], [c! - 1, r!], [c!, r! + 1], [c!, r! - 1]] as [number, number][]) {
            const key = `${c2}:${r2}`;
            if (blocks.has(key)) door = true;
            if (seen.has(key) || blocks.has(key) || isSolid(main, c2, r2)) continue;
            seen.add(key);
            queue.push([c2, r2]);
          }
        }
        expect(seen.size <= 100 && door, book.id).toBe(true);
      }
    }
  });

  it('one onion gives one recipe of each kind, or two of one when the other is known', () => {
    const save = { ...newGame('easy', 'bazar'), collected: { bazar: { o: 'onion' as const } } };
    const known = (...ids: string[]) => (id: string) => ids.includes(id);
    expect(pickRecipes({ recipes }, known(), rolls(0, 0)).sort()).toEqual(['one', 'three']);
    expect(pickRecipes({ recipes }, known('three'), rolls(0, 0))).toEqual(['one', 'two']);
    expect(pickRecipes({ recipes }, known('one', 'two'), rolls(0))).toEqual(['three']);
    expect(moodOf(save, { recipes }, known('one', 'two', 'three'))).toBe('learned');
    expect(moodOf({ ...save, lives: 1 }, { recipes }, known())).toBe('weak');
    expect(moodOf({ ...save, collected: {} }, { recipes }, known())).toBe('noOnion');
  });

  it('a given onion takes a life and stays gone even after a game over', () => {
    const save = newGame('classic', 'bazar');
    new Session(save).collect('o', 'onion');
    expect(save.lives).toBe(4);
    expect(trade(save, { recipes }, () => false, rolls(0, 0))).toHaveLength(2);
    expect([save.lives, save.traded, onionsToGive(save)]).toEqual([3, ['bazar/o'], []]);
    expect(trade(save, { recipes }, () => false, rolls(0, 0))).toEqual([]);
    applyGameOver(save, ['bazar']);
    expect(save.collected['bazar']).toEqual({ o: 'onion' });
    undoTrade(save);
    expect([save.lives, save.traded]).toEqual([STARTING_LIVES + 1, []]);
  });

  it('are checked', () => {
    expect(validateStory(withBook)).toEqual({ errors: [], warnings: [] });
    const broken = structuredClone(withBook);
    broken.books = { s1: { title: 'B', pages: ['x'] }, b2: { title: '', pages: [] }, b3: { title: 'B', pages: ['x'.repeat(261)] } };
    broken.recipes = { r: { ...recipe, steps: [] } };
    const { errors, warnings } = validateStory(broken);
    expect([errors.length, warnings.length]).toEqual([3, 1]);
    const level = createLevel();
    level.main.objects.push({ id: 'k', type: 'book', x: 100, y: 192, bookId: '' });
    expect(validateLevel(level).errors.join()).toContain('wybierz Książkę');
    level.main.objects.push({ id: 'b', type: 'bubble', x: 100, y: 100, characterId: 'dadi', lines: ['x'], after: 'b1' });
    expect(validateLevelStory(level, withBook)).toHaveLength(1);
    expect(validateLevelStory(level, story)).toHaveLength(2);
  });
});

it('plays only music the manifest has, from files that exist', () => {
  const { music } = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')) as { music: Record<string, { file: string }> };
  for (const phase of readStory().boss?.phases ?? []) {
    if (phase.music === undefined) continue;
    expect(music[phase.music], `boss/${phase.character}: utwór "${phase.music}"`).toBeDefined();
  }
  for (const { file } of Object.values(music)) expect(() => readFileSync(`public/assets/${file}`)).not.toThrow();
});

describe('what the artist, Hulia and Safed say', () => {
  it('is in the story, and checked', () => {
    const story = readStory();
    expect(validateStory(story).errors).toEqual([]);
    const broken = structuredClone(story);
    broken.talk!.hulia!.ready = [];
    broken.talk!.safed!.paid[2] = { narration: 'Safed płaci {money} Pędzli.' };
    delete broken.talk!.artist;
    expect(validateStory(broken).errors).toHaveLength(3);
  });

  it('fills in the subject and the reward', () => {
    const talk = readStory().talk!.safed!;
    const [, subject] = askSteps(talk, 'Kraków nocą', false) as Line[];
    expect(subject!.text).toContain('Temat: Kraków nocą.');
    const ask = askSteps(talk, 'Kraków nocą', true).at(-1) as ChoiceStep;
    expect(ask.options.map(({ id }) => id)).toEqual([PAINT_NOW, 'later']);
    expect(handOverSteps(talk, 'paid', 12)).toContainEqual({ narration: 'Safed płaci 12 Pędzli.' });
  });

  it('says something even when the story is missing', () => {
    expect(pickFrom(undefined)).toBe(SILENT);
    expect(fill('{a} i {b}', { a: 1 })).toBe('1 i {b}');
  });
});

describe('scenes played again', () => {
  const seen = (): Session => {
    const data = newGame('classic', 'l1');
    data.scenes.push('boss-1', 'npc');
    return new Session(data);
  };

  it('plays a seen scene again only when it is replayed, once a visit', () => {
    const session = seen();
    session.replay(new Set(['boss-1']));
    expect(session.awaits('new')).toBe(true);
    expect(session.awaits('npc')).toBe(false);
    expect(session.awaits('boss-1')).toBe(true);
    session.markPlayed('boss-1');
    expect(session.awaits('boss-1')).toBe(false);
    expect(session.data.scenes.filter((id) => id === 'boss-1')).toHaveLength(1);
  });

  it('plays every scene again with the setting, and remembers new ones', () => {
    const session = seen();
    session.replay('all');
    expect(session.awaits('npc')).toBe(true);
    session.markPlayed('new');
    expect(session.awaits('new')).toBe(false);
    expect(session.hasSeen('new')).toBe(true);
  });
});

it('a character offers topics: each scene must exist, and conditions are checked like an object\'s', () => {
  const level = createLevel();
  level.main.objects.push({ id: 'dadi', type: 'npc', x: 100, y: 100, characterId: 'dadi', sceneId: '', topics: [{ sceneId: 's1' }, { sceneId: 'none' }, { sceneId: 's1', after: 'nothing' }] });
  expect(validateLevelStory(level, story)).toHaveLength(2);
});

it('a fallen mask shows the next look, which `looks` lists before it', () => {
  const looks = { characters: { t: { name: 'T', looks: [{ look: 'vampire', after: 'b' }, { look: 'mask', after: 'a' }] } } };
  expect(unmaskedLook(looks, 't', 'mask')).toBe('vampire');
  expect(unmaskedLook(looks, 't', 'vampire')).toBe('vampire');
  expect(unmaskedLook(looks, 'nobody', undefined)).toBeUndefined();
});
