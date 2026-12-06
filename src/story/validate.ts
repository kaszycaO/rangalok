import { isObjectType } from '../level/objects.ts';
import type { Level, StoryConditions } from '../level/types.ts';
import { isChoice, isStage, LINE_STYLES, RECIPE_ITEMS, STAGE_ACTIONS, type Line, type Narration, type StageStep, type Story, type TalkAnswer, type TalkOffer, type TalkSteps } from './types.ts';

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
  const checkLine = (label: string, line: Line | Narration): void => {
    const text = 'narration' in line ? line.narration : line.text;
    if (typeof text !== 'string' || text.trim() === '') errors.push(`${label}: pusta kwestia.`);
    else if (text.length > MAX_LINE) warnings.push(`${label}: kwestia ma ${text.length} znaków (zalecane do ${MAX_LINE}).`);
    if ('speaker' in line && !story.characters[line.speaker]) errors.push(`${label}: nieznana postać "${line.speaker}".`);
    if ('style' in line && !LINE_STYLES.includes(line.style!)) errors.push(`${label}: nieznany styl "${line.style}" (${LINE_STYLES.join(', ')}).`);
  };
  const checkStage = (id: string, { stage, actor, portal }: StageStep): void => {
    if (!STAGE_ACTIONS.includes(stage)) errors.push(`${id}: nieznana akcja "${stage}".`);
    if (['vanish', 'approach', 'leave', 'eat', 'draw', 'bloom', 'retreat', 'appear', 'flee', 'burst', 'glimpse', 'come', 'laugh'].includes(stage) && !story.characters[actor ?? '']) errors.push(`${id}/${stage}: wskaż postać.`);
    if (stage === 'enter' && !portal) errors.push(`${id}/enter: wskaż Portal.`);
  };
  for (const [id, { regains, relation, lasting }] of Object.entries(story.characters)) {
    if (relation !== undefined && !Number.isInteger(relation)) errors.push(`characters.${id}: Relacja początkowa to liczba całkowita.`);
    if (lasting && relation === undefined) errors.push(`characters.${id}: trwała Relacja (lasting) wymaga Relacji początkowej.`);
    if (regains !== undefined && !story.scenes[regains]) errors.push(`characters.${id}: nie ma scenki "${regains}".`);
  }
  for (const [id, { title, steps, requirement, ends, over }] of Object.entries(story.scenes)) {
    if (!title || steps.length === 0) errors.push(`${id}: scenka wymaga tytułu i kwestii.`);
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
      if (!story.characters[step.character]) errors.push(`${label}: nieznana postać "${step.character}".`);
      const open = step.options.filter(({ requirement }) => requirement === undefined).length;
      if (open < 2 || open > 3) errors.push(`${label}: potrzebne 2 lub 3 Odpowiedzi bez wymagania.`);
      if (step.options.length > 4) errors.push(`${label}: najwyżej 4 Odpowiedzi razem z ukrytymi.`);
      if (new Set(step.options.map((option) => option.id)).size !== step.options.length) errors.push(`${label}: id Odpowiedzi się powtarzają.`);
      for (const { text, sentiment, requirement, reply } of step.options) {
        if (![-1, 0, 1].includes(sentiment)) errors.push(`${label}: Sentyment to -1, 0 albo 1.`);
        if (requirement !== undefined && !Number.isInteger(requirement)) errors.push(`${label}: wymaganie (requirement) to liczba całkowita.`);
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
  if (story.boss) {
    const { phases, finale } = story.boss;
    for (const { character, lines, breath, scenes } of phases) {
      if (!story.characters[character]) errors.push(`boss: nieznana postać "${character}".`);
      if (lines.length === 0 || [...lines, breath].some((text) => !text)) errors.push(`boss/${character}: brak okrzyków.`);
      for (const id of scenes) if (!story.scenes[id]) errors.push(`boss/${character}: nie ma scenki "${id}".`);
    }
    for (const id of [finale.grand, finale.modest]) if (!story.scenes[id]) errors.push(`boss/finale: nie ma scenki "${id}".`);
  }
  const placed = (story.chapters ?? []).flatMap(({ sections }) => sections.flatMap(({ scenes }) => scenes));
  for (const id of placed) if (!story.scenes[id]) errors.push(`chapters: nie ma scenki "${id}".`);
  for (const id of new Set(placed)) if (placed.filter((other) => other === id).length > 1) errors.push(`chapters: scenka "${id}" się powtarza.`);
  if (story.chapters) {
    for (const id of Object.keys(story.scenes)) if (!placed.includes(id)) warnings.push(`chapters: scenka "${id}" nie należy do żadnego rozdziału.`);
  }
  if (story.talk) checkTalk(story, checkLine, errors, warnings);
  for (const [key, id] of Object.entries(story.tutorials)) {
    if (!isObjectType(key) && key !== 'stomp' && key !== 'pigment' && key !== 'dash') errors.push(`tutorials: nieznany element "${key}".`);
    if (!story.scenes[id]) errors.push(`tutorials.${key}: nie ma scenki "${id}".`);
  }
  return { errors, warnings };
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

/** Checks that a level refers only to what the story has. */
export function validateLevelStory(level: Level, story: Story): string[] {
  const errors: string[] = [];
  for (const { objects } of [level.main, ...level.hiddenRooms]) {
    for (const object of objects) {
      if ((object.type === 'npc' || object.type === 'trigger') && object.sceneId !== '' && !story.scenes[object.sceneId]) {
        errors.push(`${object.id}: nie ma scenki "${object.sceneId}".`);
      }
      const { after, until, liked, answered } = object as StoryConditions;
      for (const id of [after, until]) {
        if (id !== undefined && !story.scenes[id] && !story.books?.[id]) errors.push(`${object.id}: nie ma scenki ani Książki "${id}".`);
      }
      if (object.type === 'boss' && story.boss?.phases.length !== 2) errors.push(`${object.id}: fabuła musi mieć dwie fazy Bossa (boss.phases).`);
      if (object.type === 'book' && !story.books?.[object.bookId]) errors.push(`${object.id}: nie ma Książki "${object.bookId}".`);
      if (liked !== undefined && story.characters[liked]?.relation === undefined) errors.push(`${object.id}: "${liked}" nie ma Relacji.`);
      if (answered !== undefined && !answerKeys(story).some(([key]) => key === answered)) errors.push(`${object.id}: nie ma Odpowiedzi "${answered}".`);
      if ((object.type === 'npc' || object.type === 'bubble') && !story.characters[object.characterId]) {
        errors.push(`${object.id}: nie ma postaci "${object.characterId}".`);
      }
    }
  }
  return errors;
}
