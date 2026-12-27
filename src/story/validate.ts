import { isObjectType } from '../level/objects.ts';
import type { Level, StoryConditions } from '../level/types.ts';
import { visibleAt } from './relations.ts';
import { ACTED, bossOf, choiceCharacters, COLORS, HEROINE_ID, isChoice, isStage, LINE_STYLES, MAX_SENTIMENT, RECIPE_ITEMS, STAGE_ACTIONS, STYLE_COLORS, type ChoiceStep, type ColorId, type Line, type Narration, type StageStep, type Step, type Story, type TalkAnswer, type TalkOffer, type TalkSteps } from './types.ts';

/** Tutorials of things done rather than seen. */
export const TUTORIAL_EVENTS = ['stomp', 'pigment', 'dash', 'doubleJump', 'procession'] as const;

/** About two lines in the dialogue box. */
export const MAX_LINE = 100;
export const MAX_ANSWER = 65;
/** What fits on a page on a small phone. */
export const MAX_PAGE = 260;
/** A subject of Safed's commission, shown above the easel. */
export const MAX_SUBJECT = 60;

/** Checks references and lengths. Messages are in Polish: the writer reads them. */
export function validateStory(story: Story): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const choiceIds = new Set<string>();
  const checkFacing = (label: string, { facing }: Line | Narration | ChoiceStep): void => {
    if (facing !== undefined && !story.characters[facing]) errors.push(`${label}: nieznana postać "${facing}" (facing).`);
  };
  const checkLine = (label: string, line: Line | Narration): void => {
    checkFacing(label, line);
    const text = 'narration' in line ? line.narration : line.text;
    if (typeof text !== 'string' || text.trim() === '') errors.push(`${label}: pusta kwestia.`);
    else if (text.length > MAX_LINE) warnings.push(`${label}: kwestia ma ${text.length} znaków (zalecane do ${MAX_LINE}).`);
    if ('speaker' in line && !story.characters[line.speaker]) errors.push(`${label}: nieznana postać "${line.speaker}".`);
    if ('style' in line && !LINE_STYLES.includes(line.style!)) errors.push(`${label}: nieznany styl "${line.style}" (${LINE_STYLES.join(', ')}).`);
  };
  const checkStage = (id: string, { stage, actor, portal, color, subject, left, look }: StageStep): void => {
    if (!STAGE_ACTIONS.includes(stage)) errors.push(`${id}: nieznana akcja "${stage}".`);
    if (ACTED.includes(stage) && !story.characters[actor ?? '']) errors.push(`${id}/${stage}: wskaż postać.`);
    if (stage === 'enter' && !portal) errors.push(`${id}/enter: wskaż Portal.`);
    if (color !== undefined && !COLORS.includes(color)) errors.push(`${id}/${stage}: nieznana barwa "${color}" (${COLORS.join(', ')}).`);
    if (stage === 'crumble' && color === undefined) errors.push(`${id}/crumble: wskaż barwę smugi (color).`);
    if (stage === 'paint' && !subject) errors.push(`${id}/paint: wpisz temat obrazu (subject).`);
    if (look !== undefined && !story.characters[actor ?? '']?.looks?.some((one) => one.look === look)) errors.push(`${id}/${stage}: postać nie ma wyglądu "${look}" w looks.`);
    if (left !== undefined) {
      if (stage !== 'paint') errors.push(`${id}/${stage}: kwestie po odejściu (left) ma tylko sztaluga (paint).`);
      // Only lines: walking away from the easel opens nothing more on the stage.
      for (const line of left) {
        if (isStage(line) || isChoice(line)) errors.push(`${id}/paint/left: po odejściu od sztalugi tylko kwestie.`);
        else checkLine(`${id}/paint/left`, line);
      }
    }
  };
  for (const [id, { regains, relation, lasting, alias, sameAs, looks }] of Object.entries(story.characters)) {
    if (relation !== undefined && !Number.isInteger(relation)) errors.push(`characters.${id}: Relacja początkowa to liczba całkowita.`);
    if (lasting && relation === undefined) errors.push(`characters.${id}: trwała Relacja (lasting) wymaga Relacji początkowej.`);
    if (regains !== undefined && !story.scenes[regains]) errors.push(`characters.${id}: nie ma scenki "${regains}".`);
    if (alias !== undefined) {
      if (!alias.name) errors.push(`characters.${id}: alias wymaga nazwy (name).`);
      if (!story.scenes[alias.until]) errors.push(`characters.${id}: alias.until wskazuje brakującą scenkę "${alias.until}".`);
      if (alias.after !== undefined && !story.scenes[alias.after]) errors.push(`characters.${id}: alias.after wskazuje brakującą scenkę "${alias.after}".`);
    }
    if (sameAs !== undefined) {
      const other = story.characters[sameAs];
      if (!other) errors.push(`characters.${id}: sameAs wskazuje nieznaną postać "${sameAs}".`);
      else if (other.sameAs !== undefined) errors.push(`characters.${id}: sameAs nie może wskazywać postaci, która sama ma sameAs.`);
      if (relation !== undefined) errors.push(`characters.${id}: postać z sameAs nie ma własnej Relacji.`);
    }
    for (const { look, after } of looks ?? []) {
      if (!look) errors.push(`characters.${id}: looks wymaga nazwy wyglądu (look).`);
      if (after !== undefined && !story.scenes[after]) errors.push(`characters.${id}: looks wskazuje brakującą scenkę "${after}".`);
    }
  }
  for (const [id, { title, steps, requirement, ends, over, hero }] of Object.entries(story.scenes)) {
    if (!title || steps.length === 0) errors.push(`${id}: scenka wymaga tytułu i kwestii.`);
    if (hero !== undefined && !story.characters[hero]) errors.push(`${id}: nieznana postać "${hero}" (hero).`);
    if (requirement !== undefined) {
      if (story.characters[requirement.character]?.relation === undefined) errors.push(`${id}: "${requirement.character}" nie ma Relacji (requirement).`);
      if (!Number.isInteger(requirement.relation)) errors.push(`${id}: wymaganie (requirement.relation) to liczba całkowita.`);
      if (requirement.refusal !== undefined) checkLine(`${id}/refusal`, { speaker: requirement.character, text: requirement.refusal });
      if (ends || over) errors.push(`${id}: scenka, która kończy poziom albo grę, nie może mieć wymagania.`);
    }
    for (const step of steps) {
      if (isStage(step)) {
        checkStage(id, step);
        continue;
      }
      if (!isChoice(step)) {
        checkLine(id, step);
        continue;
      }
      const label = `${id}/${step.choice}`;
      if (choiceIds.has(step.choice)) errors.push(`${label}: id wyboru się powtarza.`);
      choiceIds.add(step.choice);
      checkFacing(label, step);
      const characters = choiceCharacters(step);
      if (characters.length === 0) errors.push(`${label}: wskaż postać.`);
      for (const character of characters) if (!story.characters[character]) errors.push(`${label}: nieznana postać "${character}".`);
      const open = step.options.filter(({ requirement, requirementMax }) => requirement === undefined && requirementMax === undefined).length;
      if (open < 2 || open > 3) errors.push(`${label}: potrzebne 2 lub 3 Odpowiedzi bez wymagania.`);
      // Hidden answers that never show together (one for a friend, one for a foe) share a place.
      const bounds = step.options.flatMap(({ requirement, requirementMax }) => [requirement, requirementMax]).filter((bound) => bound !== undefined);
      const most = Math.max(open, ...bounds.map((value) => step.options.filter((option) => visibleAt(option, value)).length));
      if (most > 4) errors.push(`${label}: najwyżej 4 Odpowiedzi naraz, razem z ukrytymi.`);
      if (new Set(step.options.map((option) => option.id)).size !== step.options.length) errors.push(`${label}: id Odpowiedzi się powtarzają.`);
      for (const { text, sentiment, requirement, requirementMax, reply } of step.options) {
        if (!Number.isInteger(sentiment) || Math.abs(sentiment) > MAX_SENTIMENT) errors.push(`${label}: Sentyment to liczba całkowita od -${MAX_SENTIMENT} do ${MAX_SENTIMENT}.`);
        if (requirement !== undefined && !Number.isInteger(requirement)) errors.push(`${label}: wymaganie (requirement) to liczba całkowita.`);
        if (requirementMax !== undefined && !Number.isInteger(requirementMax)) errors.push(`${label}: wymaganie (requirementMax) to liczba całkowita.`);
        if (requirement !== undefined && requirementMax !== undefined && requirement > requirementMax) errors.push(`${label}: Odpowiedź z requirement większym niż requirementMax nigdy się nie pokaże.`);
        if (!text) errors.push(`${label}: pusta Odpowiedź.`);
        else if (text.length > MAX_ANSWER) warnings.push(`${label}: Odpowiedź ma ${text.length} znaków (zalecane do ${MAX_ANSWER}).`);
        for (const line of reply) {
          if (isStage(line)) checkStage(label, line);
          else checkLine(label, line);
        }
      }
    }
  }
  for (const [id, { title, pages }] of Object.entries(story.books ?? {})) {
    if (story.scenes[id]) errors.push(`books.${id}: tak samo nazywa się scenka.`);
    if (!title || pages.length === 0 || pages.some((page) => page.trim() === '')) errors.push(`books.${id}: Książka wymaga tytułu i stron.`);
    pages.forEach((page, index) => {
      if (page.length > MAX_PAGE) warnings.push(`books.${id}: strona ${index + 1} ma ${page.length} znaków (zalecane do ${MAX_PAGE}).`);
    });
  }
  for (const [id, { title, item, dadi, ingredients, steps }] of Object.entries(story.recipes ?? {})) {
    if (!title || !dadi || ingredients.length === 0 || steps.length === 0) errors.push(`recipes.${id}: Przepis wymaga nazwy, zdania Dadi, składników i kroków.`);
    if (!RECIPE_ITEMS.includes(item)) errors.push(`recipes.${id}: item to "garlic" albo "onion".`);
    const lengths = { składniki: ingredients.join('\n').length + dadi.length, kroki: steps.join('\n').length };
    for (const [part, length] of Object.entries(lengths)) {
      if (length > MAX_PAGE) warnings.push(`recipes.${id}: ${part} mają ${length} znaków (zalecane do ${MAX_PAGE}).`);
    }
  }
  for (const { phases, finale } of story.bosses ?? (story.boss ? [story.boss] : [])) {
    for (const { character, lines, breath, scenes, hits, interruptAt } of phases) {
      if (!story.characters[character]) errors.push(`boss: nieznana postać "${character}".`);
      if (lines.length === 0 || [...lines, breath].some((text) => !text)) errors.push(`boss/${character}: brak okrzyków.`);
      for (const id of scenes) if (!story.scenes[id]) errors.push(`boss/${character}: nie ma scenki "${id}".`);
      if (hits !== undefined && !(Number.isInteger(hits) && hits > 0)) errors.push(`boss/${character}: hits to dodatnia liczba całkowita.`);
      if (interruptAt !== undefined && !(Number.isInteger(interruptAt) && interruptAt > 0 && interruptAt < (hits ?? Infinity))) errors.push(`boss/${character}: interruptAt to liczba kresek mniejsza od hits.`);
    }
    for (const id of [finale.grand, finale.modest]) if (!story.scenes[id]) errors.push(`boss/finale: nie ma scenki "${id}".`);
    for (const id of finale.absent ?? []) if (!story.characters[id]) errors.push(`boss/finale: nieznana postać "${id}" w absent.`);
  }
  checkStyleLocks(story, errors);
  const placed = (story.chapters ?? []).flatMap(({ sections }) => sections.flatMap(({ scenes }) => scenes));
  for (const id of placed) if (!story.scenes[id]) errors.push(`chapters: nie ma scenki "${id}".`);
  for (const id of new Set(placed)) if (placed.filter((other) => other === id).length > 1) errors.push(`chapters: scenka "${id}" się powtarza.`);
  if (story.chapters) {
    for (const id of Object.keys(story.scenes)) if (!placed.includes(id)) warnings.push(`chapters: scenka "${id}" nie należy do żadnego rozdziału.`);
  }
  if (story.talk) checkTalk(story, checkLine, errors, warnings);
  for (const [key, id] of Object.entries(story.tutorials)) {
    if (!isObjectType(key) && !(TUTORIAL_EVENTS as readonly string[]).includes(key)) errors.push(`tutorials: nieznany element "${key}".`);
    if (!story.scenes[id]) errors.push(`tutorials.${key}: nie ma scenki "${id}".`);
  }
  return { errors, warnings };
}

/** Steps of a scene with the replies of its choices in place. */
const flatSteps = (steps: readonly Step[]): Step[] => steps.flatMap((step) => (isChoice(step) ? step.options.flatMap(({ reply }) => reply) : [step]));

/**
 * The heroine has no feeling of a colour she has lost: from her bite (a `bite` without an actor) until she regains
 * the colour, she speaks without its style. The order is the one of the chronicle.
 */
function checkStyleLocks(story: Story, errors: string[]): void {
  const order = (story.chapters ?? []).flatMap(({ sections }) => sections.flatMap(({ scenes }) => scenes));
  let bitten = false;
  const regained = new Set<ColorId>();
  for (const id of order) {
    for (const step of flatSteps(story.scenes[id]?.steps ?? [])) {
      if (isStage(step)) {
        if (step.stage === 'bite' && step.actor === undefined) bitten = true;
        if (step.stage === 'regain') regained.add(step.color ?? 'red');
        continue;
      }
      if (!('speaker' in step) || step.speaker !== HEROINE_ID || step.style === undefined) continue;
      const color = STYLE_COLORS[step.style];
      if (color && bitten && !regained.has(color)) errors.push(`${id}: Lomdi nie ma stylu "${step.style}" przed odzyskaniem barwy (${color}).`);
    }
  }
}

/** What the artist, Hulia and Safed say: every part there, and only the placeholders the game fills in. */
function checkTalk(story: Story, checkLine: (label: string, line: Line | Narration) => void, errors: string[], warnings: string[]): void {
  const { hulia, artist, safed } = story.talk!;
  const placeholders = (label: string, text: string, allowed: string[]): void => {
    for (const [, name] of text.matchAll(/\{(\w+)\}/g)) {
      if (!allowed.includes(name!)) errors.push(`${label}: nieznane miejsce "{${name}}"${allowed.length > 0 ? ` (tu tylko ${allowed.map((one) => `{${one}}`).join(', ')})` : ''}.`);
    }
  };
  const pool = (label: string, lines: string[] | undefined, speaker: string, limit = MAX_LINE): void => {
    if (!Array.isArray(lines) || lines.length === 0) {
      errors.push(`${label}: potrzebna co najmniej jedna kwestia.`);
      return;
    }
    lines.forEach((text, index) => {
      if (limit === MAX_LINE) checkLine(`${label}[${index}]`, { speaker, text });
      else if (!text) errors.push(`${label}[${index}]: pusty tekst.`);
      else if (text.length > limit) warnings.push(`${label}[${index}]: ma ${text.length} znaków (zalecane do ${limit}).`);
      placeholders(`${label}[${index}]`, text ?? '', []);
    });
  };
  const answer = (label: string, value: TalkAnswer | undefined, speaker: string): void => {
    if (!value?.text) errors.push(`${label}: pusta Odpowiedź.`);
    else if (value.text.length > MAX_ANSWER) warnings.push(`${label}: Odpowiedź ma ${value.text.length} znaków (zalecane do ${MAX_ANSWER}).`);
    if (value?.reply !== undefined) pool(`${label}.reply`, value.reply, speaker);
  };
  const steps = (label: string, value: TalkSteps | undefined, allowed: string[]): void => {
    if (!Array.isArray(value) || value.length === 0) {
      errors.push(`${label}: potrzebna co najmniej jedna kwestia.`);
      return;
    }
    value.forEach((line, index) => {
      checkLine(`${label}[${index}]`, line);
      placeholders(`${label}[${index}]`, ('narration' in line ? line.narration : line.text) ?? '', allowed);
    });
  };
  const offer = (label: string, value: TalkOffer | undefined, speaker: string): void => {
    steps(`${label}.steps`, value?.steps, ['subject']);
    answer(`${label}.now`, value?.now, speaker);
    answer(`${label}.later`, value?.later, speaker);
  };
  if (hulia) {
    for (const key of ['calls', 'ready', 'noOnion', 'weak', 'learned', 'served', 'recipes', 'failed'] as const) pool(`talk.hulia.${key}`, hulia[key], 'hulia');
    answer('talk.hulia.give', hulia.give, 'hulia');
    answer('talk.hulia.keep', hulia.keep, 'hulia');
  }
  if (artist) {
    for (const key of ['calls', 'greetings', 'later', 'soldOut', 'bought', 'failed'] as const) pool(`talk.artist.${key}`, artist[key], 'artist');
    answer('talk.artist.look', artist.look, 'artist');
    answer('talk.artist.notToday', artist.notToday, 'artist');
  }
  if (safed) {
    pool('talk.safed.calls', safed.calls, 'safed');
    pool('talk.safed.subjects', safed.subjects, 'safed', MAX_SUBJECT);
    offer('talk.safed.offer', safed.offer, 'safed');
    offer('talk.safed.again', safed.again, 'safed');
    steps('talk.safed.empty', safed.empty, []);
    steps('talk.safed.failed', safed.failed, []);
    steps('talk.safed.paid', safed.paid, ['reward']);
  }
  for (const id of ['hulia', 'artist', 'safed'] as const) if (!story.talk![id]) errors.push(`talk: brak kwestii postaci "${id}".`);
}

/** Every answer as `choice/option`, with its text. */
export const answerKeys = (story: Story): [string, string][] =>
  Object.values(story.scenes).flatMap(({ steps }) =>
    steps.flatMap((step) => (isChoice(step) ? step.options.map(({ id, text }): [string, string] => [`${step.choice}/${id}`, text]) : [])),
  );

/** The conditions of an object, or of one of its topics, refer only to what the story has. */
function checkConditions(id: string, { after, until, liked, answered, allAnswers }: StoryConditions, story: Story, errors: string[]): void {
  if (allAnswers !== undefined && !story.characters[allAnswers.character]) errors.push(`${id}: allAnswers wskazuje nieznaną postać "${allAnswers.character}".`);
  for (const other of [after, until]) {
    if (other !== undefined && !story.scenes[other] && !story.books?.[other]) errors.push(`${id}: nie ma scenki ani Książki "${other}".`);
  }
  if (liked !== undefined && story.characters[liked]?.relation === undefined) errors.push(`${id}: "${liked}" nie ma Relacji.`);
  if (answered !== undefined && !answerKeys(story).some(([key]) => key === answered)) errors.push(`${id}: nie ma Odpowiedzi "${answered}".`);
}

/** Checks that a level refers only to what the story has. */
export function validateLevelStory(level: Level, story: Story): string[] {
  const errors: string[] = [];
  for (const { objects } of [level.main, ...level.hiddenRooms]) {
    for (const object of objects) {
      if ((object.type === 'npc' || object.type === 'trigger') && object.sceneId !== '' && !story.scenes[object.sceneId]) {
        errors.push(`${object.id}: nie ma scenki "${object.sceneId}".`);
      }
      if (object.type === 'arena') {
        for (const id of [object.introScene, object.fleeScene]) if (id !== '' && !story.scenes[id]) errors.push(`${object.id}: nie ma scenki "${id}".`);
        if (!story.characters[object.characterId]) errors.push(`${object.id}: nie ma postaci "${object.characterId}".`);
      }
      checkConditions(object.id, object as StoryConditions, story, errors);
      if (object.type === 'npc') {
        for (const topic of object.topics ?? []) {
          if (!story.scenes[topic.sceneId]) errors.push(`${object.id}: nie ma scenki "${topic.sceneId}" wśród tematów.`);
          checkConditions(`${object.id}/${topic.sceneId}`, topic, story, errors);
        }
      }
      if (object.type === 'boss' && bossOf(story, level.id)?.phases.length !== 2) errors.push(`${object.id}: fabuła musi mieć dwie fazy Bossa (boss.phases).`);
      if (object.type === 'book' && !story.books?.[object.bookId]) errors.push(`${object.id}: nie ma Książki "${object.bookId}".`);
      if ((object.type === 'npc' || object.type === 'bubble') && !story.characters[object.characterId]) {
        errors.push(`${object.id}: nie ma postaci "${object.characterId}".`);
      }
    }
  }
  return errors;
}
