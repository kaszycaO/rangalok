import { describe, expect, it } from 'vitest';
import { HEROINE, DOUBLE_JUMP } from '../src/config/gameplay';
import { JumpController } from '../src/core/jump';
import { heroineColorOf } from '../src/core/powers';
import { FULL_COLOR, MASK_STEPS, RED_STEP, YELLOW_PIECES, YELLOW_STEP } from '../src/core/colorMask';
import { readFileSync } from 'node:fs';
import { readPng } from './helpers/png';
import { mergeStories } from '../src/story/merge';
import { allAnswered, castOf, chapterScenes, greyCharacters, lookOf, nameOf, relationValue, rememberNote, seenBefore, unmaskedLook } from '../src/story/relations';
import { bossOf, type StageStep, type Step, type Story } from '../src/story/types';
import { StoryRunner } from '../src/story/runner';
import { validateStory } from '../src/story/validate';
import { newGame } from '../src/core/save';
import { Session } from '../src/core/session';
import { heldBack } from '../src/core/achievements';
import { PUBLIC_DIR, readJson, readStory } from '../tools/lib';
import { chapterLevelIds, prologuesOf, type ChapterList, type Level } from '../src/level/types';
import { validateLevel } from '../src/level/validate';
import { MEMORY_HOLE } from '../src/level/objects';

const frame = { onGround: false, pressed: false, held: true, velocityY: 0, deltaMs: 16 };
const empty: Story = { characters: {}, tutorials: {}, scenes: {} };

describe('Podskok radości', () => {
  it('gives one more jump in the air, lower, and back on landing', () => {
    const jump = new JumpController();
    jump.airJumps = 1;
    expect(jump.update({ ...frame, onGround: true, pressed: true })).toBe(-HEROINE.jumpSpeed);
    expect(jump.update({ ...frame, velocityY: -100, pressed: true })).toBe(-HEROINE.jumpSpeed * DOUBLE_JUMP.speedFactor);
    expect(jump.began).toBe('air');
    expect(jump.update({ ...frame, velocityY: -100, pressed: true })).toBeNull();
    jump.update({ ...frame, onGround: true });
    expect(jump.update({ ...frame, velocityY: 50, pressed: true })).not.toBeNull();
  });

  it('is not there without the yellow', () => {
    const jump = new JumpController();
    jump.update({ ...frame, onGround: true });
    for (let i = 0; i < 10; i++) jump.update({ ...frame, velocityY: 50 });
    expect(jump.update({ ...frame, velocityY: 50, pressed: true })).toBeNull();
  });

  it('a finished chapter keeps its colour', () => {
    expect(heroineColorOf(0, true, true)).toBe(YELLOW_STEP);
    expect(heroineColorOf(0, true)).toBe(RED_STEP);
    expect(heroineColorOf(FULL_COLOR, true, true)).toBe(FULL_COLOR);
  });
});

describe('story files', () => {
  it('are merged; a repeated id or two bosses of one level are errors', () => {
    const one: Story = { ...empty, characters: { a: { name: 'A' } }, boss: { phases: [], finale: { grand: 'g', modest: 'm', friends: 1 } } };
    const two: Story = { ...empty, characters: { a: { name: 'B' }, b: { name: 'C' } }, boss: { level: 'x', phases: [], finale: { grand: 'g2', modest: 'm2', friends: 1 } } };
    const { story, errors } = mergeStories([one, two]);
    expect(Object.keys(story.characters)).toEqual(['a', 'b']);
    expect(errors).toHaveLength(1);
    expect(story.bosses).toHaveLength(2);
    expect(bossOf(story, 'x')?.finale.grand).toBe('g2');
    expect(bossOf(story, 'other')?.finale.grand).toBe('g');
    const three: Story = { ...empty, boss: { level: 'x', phases: [], finale: { grand: 'a', modest: 'b', friends: 1 } } };
    expect(mergeStories([two, three]).errors.some((error) => error.includes('x'))).toBe(true);
  });

  it('the real story has a boss for each chapter', () => {
    const story = readStory();
    expect(bossOf(story, 'sala-tronowa')?.phases.map(({ character }) => character)).toEqual(['izabela', 'vladimir']);
    expect(bossOf(story, 'restauracja')?.phases.map(({ character }) => character)).toEqual(['trytytka', 'ruti']);
  });
});

describe('characters of the second chapter', () => {
  const story = readStory();
  const seen = (...ids: string[]) => (id: string) => ids.includes(id);

  it('Trytytka is the masked vampire from the bite in Kraków until her mask breaks in Lipnica', () => {
    expect(nameOf(story, 'trytytka', seen())).toBe('Trytytka');
    expect(nameOf(story, 'trytytka', seen('R2-P-05'))).toBe('Zamaskowana Wampirzyca');
    expect(nameOf(story, 'trytytka', seen('R2-P-05', 'R2-2-03', 'R2-3-05', 'R2-4-04'))).toBe('Zamaskowana Wampirzyca');
    expect(nameOf(story, 'trytytka', seen('R2-P-05', 'R2-4-05'))).toBe('Trytytka');
  });

  it('looks change with what has been seen', () => {
    expect(lookOf(story, 'trytytka', seen())).toBeUndefined();
    expect(lookOf(story, 'trytytka', seen('R2-P-05'))).toBe('mask');
    expect(lookOf(story, 'trytytka', seen('R2-P-05', 'R2-4-05'))).toBe('vampire');
  });

  it('Trytytka has her mask in every scene up to Lipnica, also played again after the whole chapter', () => {
    const order = (story.chapters ?? []).flatMap(({ sections }) => sections);
    const masked = order.filter(({ title }) => ['Wystawa „Dybuk”', 'Przenosiny', 'Wspólnota', 'Opieka nad kotami', 'Plener w Lipnicy'].includes(title)).flatMap(({ scenes }) => scenes);
    const hers = masked.filter((id) => JSON.stringify(story.scenes[id]?.steps ?? []).includes('"trytytka"'));
    expect(hers.length).toBeGreaterThan(6);
    const everything = () => true;
    for (const id of hers) expect([id, lookOf(story, 'trytytka', seenBefore(story, id, everything))]).toEqual([id, 'mask']);
    // In Lipnica her mask falls: the rest of that scene and everything after show her face.
    const unmasking = hers.filter((id) => story.scenes[id]!.steps.some((step) => 'stage' in step && step.stage === 'unmask'));
    expect(unmasking).toHaveLength(1);
    expect(unmaskedLook(story, 'trytytka', 'mask')).toBe('vampire');
    expect(lookOf(story, 'trytytka', seenBefore(story, 'R2-B-01', everything))).toBe('vampire');
  });

  it('after the bite her eyes burn red and her portrait is the vampire to the end of the scene', () => {
    const red = story.scenes['R2-P-05']!.steps.find((step): step is StageStep => 'stage' in step && step.stage === 'redEyes');
    expect(red).toMatchObject({ actor: 'trytytka', look: 'vampire' });
    const scene = (look: string): Story => ({ ...story, scenes: { ...story.scenes, 'R2-P-05': { ...story.scenes['R2-P-05']!, steps: [{ stage: 'redEyes', actor: 'trytytka', look }] } } });
    expect(validateStory(scene('vampire')).errors).toEqual([]);
    expect(validateStory(scene('zombie')).errors.join()).toContain('zombie');
  });

  it('a scene replayed later still shows names and looks of its time', () => {
    const tale = {
      chapters: [{ title: 'II', sections: [{ title: 'Wystawa', scenes: ['meet'] }, { title: 'Lipnica', scenes: ['unmask', 'after'] }] }],
      characters: { trytytka: { name: 'Trytytka', alias: { name: 'Zamaskowana', until: 'unmask' }, looks: [{ look: 'vampire', after: 'unmask' }, { look: 'mask', after: 'start' }] } },
    } as unknown as Story;
    const all = seen('start', 'meet', 'unmask', 'after', 'topic');
    const atGallery = seenBefore(tale, 'meet', all);
    expect(lookOf(tale, 'trytytka', atGallery)).toBe('mask');
    expect(nameOf(tale, 'trytytka', atGallery)).toBe('Zamaskowana');
    // Her own scene: the mask falls in it.
    expect(lookOf(tale, 'trytytka', seenBefore(tale, 'unmask', all))).toBe('mask');
    expect(lookOf(tale, 'trytytka', seenBefore(tale, 'after', all))).toBe('vampire');
    // Outside the chronicle's order: what has been seen.
    expect(seenBefore(tale, 'topic', all)('unmask')).toBe(true);
    expect(seenBefore(tale, 'meet', all)('topic')).toBe(true);
  });

  it('Trytytka keeps her name in Kraków, before the mask', () => {
    const all = seen('R2-P-01a', 'R2-P-02', 'R2-P-05', 'R2-1-06', 'R2-4-05');
    expect(nameOf(story, 'trytytka', seenBefore(story, 'R2-P-02', all))).toBe('Trytytka');
    expect(nameOf(story, 'trytytka', seenBefore(story, 'R2-P-05', all))).toBe('Trytytka');
    expect(nameOf(story, 'trytytka', seenBefore(story, 'R2-1-06', all))).toBe('Zamaskowana Wampirzyca');
    expect(nameOf(story, 'trytytka', seenBefore(story, 'R2-4-05', all))).toBe('Zamaskowana Wampirzyca');
    expect(nameOf(story, 'trytytka', all)).toBe('Trytytka');
  });

  it('Sovereign shares the Relation of Bechehra', () => {
    const answered = Object.values(story.scenes)
      .flatMap(({ steps }) => steps)
      .find((step) => 'choice' in step && step.character === 'sovereign');
    const start = relationValue(story, {}, 'bechehra');
    if (answered && 'choice' in answered) {
      const best = answered.options.reduce((a, b) => (a.sentiment > b.sentiment ? a : b));
      expect(relationValue(story, { [answered.choice]: best.id }, 'bechehra')).toBe(start + best.sentiment);
    }
    expect(story.characters['sovereign']?.sameAs).toBe('bechehra');
  });

  it('a choice can be remembered by several, and strongly', () => {
    expect(rememberNote(['Pianisty', 'Piedmont'], 1)).toBe('Pianisty i Piedmont to zapamiętają');
    expect(rememberNote(['Izabela'], -3)).toBe('Izabela długo to zapamięta');
    expect(rememberNote(['Izabela'], 3)).toBe('Izabela dobrze to zapamięta');
  });

  it('all the coldest answers to someone can be asked for', () => {
    const coldest = Object.fromEntries(
      Object.values(story.scenes)
        .flatMap(({ steps }) => steps)
        .flatMap((step) => ('choice' in step && [step.character].flat().includes('bechehra') ? [[step.choice, step.options.reduce((a, b) => (a.sentiment < b.sentiment ? a : b)).id]] : [])),
    );
    expect(allAnswered(story, coldest, 'bechehra', -1)).toBe(true);
    expect(allAnswered(story, {}, 'bechehra', -1)).toBe(false);
  });

  it('each chapter counts its own friends', () => {
    expect(castOf(story, chapterScenes(story, 0)).has('trytytka')).toBe(false);
    expect(castOf(story, chapterScenes(story, 1)).has('trytytka')).toBe(true);
  });
});

describe('style locks', () => {
  it('Lomdi cannot laugh before the yellow is back', () => {
    const story: Story = {
      ...empty,
      characters: { lomdi: { name: 'Lomdi' } },
      chapters: [{ title: 'I', sections: [{ title: 's', scenes: ['a', 'b'] }] }],
      scenes: {
        a: { title: 'a', steps: [{ stage: 'bite' }, { speaker: 'lomdi', text: 'Ha!', style: 'laugh' }] },
        b: { title: 'b', steps: [{ stage: 'regain', color: 'yellow' }, { speaker: 'lomdi', text: 'Ha!', style: 'laugh' }] },
      },
    };
    const errors = validateStory(story).errors.filter((error) => error.includes('laugh') || error.includes('styl'));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('a');
  });
});

describe('decisions of chapter II', () => {
  it('achievements counting every chapter wait for the whole game', () => {
    expect(heldBack('books', false)).toBe(true);
    expect(heldBack('paths', false)).toBe(true);
    expect(heldBack('books', true)).toBe(false);
    expect(heldBack('flawless', false)).toBe(false);
  });

  it('those absent from the feast must be characters', () => {
    const story: Story = { ...empty, characters: { a: { name: 'A' } }, scenes: { g: { title: 'g', steps: [] }, m: { title: 'm', steps: [] } } };
    const absent = (ids: string[]): string[] => validateStory({ ...story, boss: { phases: [], finale: { grand: 'g', modest: 'm', friends: 1, absent: ids } } }).errors.filter((error) => error.includes('absent'));
    expect(absent(['a'])).toEqual([]);
    expect(absent(['nobody'])).toHaveLength(1);
  });

  it('Trytytka, Ruti, Izabela and Pan Stanisław are not at Diwali', () => {
    const story = readStory();
    expect(story.bosses?.find(({ finale }) => finale.grand === 'R2-B-07')?.finale.absent).toEqual(['trytytka', 'ruti', 'izabela', 'stanislaw']);
  });
});

describe('prologue in parts', () => {
  it('is in colour whatever the answers, but for the one painting of Lomdi', () => {
    const { chapters } = readJson(`${PUBLIC_DIR}levels/chapters.json`) as ChapterList;
    const levels = prologuesOf(chapters[1]!).map((id) => readJson(`${PUBLIC_DIR}levels/${id}.json`) as Level);
    expect(levels.map(({ inColor }) => inColor)).toEqual([true, true, true]);
    const decor = levels.flatMap(({ main, hiddenRooms }) => [main, ...hiddenRooms]).flatMap(({ objects }) => objects.flatMap((object) => (object.type === 'decor' ? [object.decorId] : [])));
    expect(decor.filter((id) => id === 'frame-grey')).toHaveLength(1);
    expect(validateLevel({ ...levels[0]!, inColor: 'yes' }).errors).toHaveLength(1);
  });

  it('Holi, Kraków, Holi again, then the first level', () => {
    expect(prologuesOf({ prologue: 'pilot' })).toEqual(['pilot']);
    expect(prologuesOf({})).toEqual([]);
    const chapters = (readJson(`${PUBLIC_DIR}levels/chapters.json`) as ChapterList).chapters;
    expect(chapterLevelIds(chapters[1]!).slice(0, 4)).toEqual(['sala-holi', 'plac-nowy', 'sala-holi-powrot', 'galeria']);
  });
});

describe('the easel in a scene', () => {
  const steps: Step[] = [
    { speaker: 'pianisty', text: 'Namaluje pani?' },
    { stage: 'paint', subject: 'pałac', left: [{ speaker: 'pianisty', text: 'Nic nie pamiętam.' }] },
    { stage: 'bloom', actor: 'pianisty' },
    { speaker: 'pianisty', text: 'Pamiętam!' },
  ];

  it('is never skipped: skipping stops before it', () => {
    const runner = new StoryRunner(steps, {});
    expect(runner.skip()).toEqual([]);
    expect(runner.current).toMatchObject({ stage: 'paint' });
  });

  it('walking away says the left lines instead of the rest, without the bloom', () => {
    const runner = new StoryRunner(steps, {});
    runner.advance();
    runner.divert((runner.current as StageStep).left ?? []);
    expect(runner.current).toEqual({ speaker: 'pianisty', text: 'Nic nie pamiętam.' });
    runner.advance();
    expect(runner.current).toBeNull();
  });

  it('has only lines after walking away, and only on the easel', () => {
    const story: Story = { ...empty, characters: { pianisty: { name: 'Pianisty' } }, scenes: { s: { title: 's', steps } } };
    expect(validateStory(story).errors).toEqual([]);
    const wrong: Story = {
      ...story,
      scenes: { s: { title: 's', steps: [{ stage: 'paint', subject: 'p', left: [{ stage: 'bloom', actor: 'pianisty' }] }, { stage: 'wait', left: [] }] } },
    };
    expect(validateStory(wrong).errors).toHaveLength(2);
  });

  it('Pianisty stays grey until he gets his palace, and says why when she walks away', () => {
    const story = readStory();
    expect(greyCharacters(story, () => false).has('pianisty')).toBe(true);
    expect(greyCharacters(story, (id) => id === 'R2-1-05').has('pianisty')).toBe(false);
    const paint = story.scenes['R2-1-05']!.steps.find((step) => 'stage' in step && step.stage === 'paint') as StageStep;
    expect(paint.left?.length).toBeGreaterThan(0);
  });
});

describe('Pan Stanisław', () => {
  it('waits in Lipnica with his question, then with the easel and the soup', () => {
    const lipnica = readJson(`${PUBLIC_DIR}levels/lipnica.json`) as Level;
    const his = lipnica.main.objects.flatMap((object) => (object.type === 'npc' && object.characterId === 'stanislaw' ? [object] : []));
    expect(his.map(({ sceneId, after, until }) => [sceneId, after, until])).toEqual([['R2-4-06', undefined, 'R2-4-06'], ['R2-4-07', 'R2-4-06', undefined]]);
    const stages = readStory().scenes['R2-4-07']!.steps.flatMap((step) => ('stage' in step ? [step.stage] : []));
    expect(stages).toEqual(['paint', 'soup']);
    expect(relationValue(readStory(), {}, 'stanislaw')).toBe(3);
  });

  it('his soup gives back lives and garlic, and takes nothing', () => {
    const tired = new Session({ ...newGame('classic', 'lipnica'), lives: 1 });
    tired.refresh();
    expect([tired.lives, tired.hasGarlic]).toEqual([3, true]);
    const rich = new Session({ ...newGame('classic', 'lipnica'), lives: 7 });
    rich.refresh();
    expect(rich.lives).toBe(7);
    const real = new Session({ ...newGame('real', 'lipnica') });
    real.refresh();
    expect(real.lives).toBe(1);
  });
});

describe('Dziura we wspomnieniu', () => {
  it('sits on the Lipnica benches, and „To ty” shows her for a moment', () => {
    const lipnica = readJson(`${PUBLIC_DIR}levels/lipnica.json`) as Level;
    const decors = lipnica.main.objects.flatMap((object) => (object.type === 'decor' ? [object] : []));
    const holes = decors.filter(({ decorId }) => decorId === MEMORY_HOLE);
    const benches = decors.filter(({ decorId }) => decorId === 'bench');
    expect(holes.length).toBeGreaterThanOrEqual(2);
    for (const hole of holes) expect(benches.some((bench) => Math.abs(bench.x - hole.x) <= 16 && bench.y === hole.y)).toBe(true);
    const steps = readStory().scenes['R2-4-05']!.steps;
    expect(steps.some((step) => 'stage' in step && step.stage === 'recall')).toBe(true);
  });
});

describe('the yellow piece by piece', () => {
  it('a level of the second chapter begins with one piece more than the one before', () => {
    const { chapters } = readJson(`${PUBLIC_DIR}levels/chapters.json`) as ChapterList;
    const colors = chapters[1]!.levels.map((id) => (readJson(`${PUBLIC_DIR}levels/${id}.json`) as Level).heroineColor);
    expect(colors).toEqual([RED_STEP, YELLOW_PIECES.earrings, YELLOW_PIECES.bracelets, YELLOW_PIECES.marigold, YELLOW_PIECES.embroidery]);
    expect((readJson(`${PUBLIC_DIR}levels/${chapters[1]!.epilogue}.json`) as Level).heroineColor).toBe(YELLOW_STEP);
  });

  it.each([
    ['sprites/heroine-mask.png', 32],
    ['portraits/lomdi-mask.png', 64],
  ])('every frame of %s has every piece', (file, frame) => {
    const mask = readPng(readFileSync(`${PUBLIC_DIR}assets/${file}`));
    for (let left = 0; left < mask.width; left += frame) {
      const steps = new Set<number>();
      for (let y = 0; y < mask.height; y++)
        for (let x = left; x < left + frame; x++) {
          const [r, g, b, a] = mask.pixel(x, y);
          const step = MASK_STEPS.findIndex(([sr, sg, sb]) => a > 0 && r === sr && g === sg && b === sb) + 1;
          if (step > 0) steps.add(step);
        }
      for (const piece of Object.values(YELLOW_PIECES)) expect(steps.has(piece), `${file} frame ${left / frame}: step ${piece}`).toBe(true);
    }
  });
});
