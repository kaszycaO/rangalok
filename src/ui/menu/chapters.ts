import { create } from '../dom';
import { formatTime, type LevelGoals } from '../../core/summary';
import { lampRow } from '../summary';
import { carousel } from './carousel';
import { button, icon, topBar } from './kit';

/** A theme's backdrop, as the asset manifest describes it. */
export interface Backdrop {
  color: string;
  layers: { file: string; anchor: 'top' | 'bottom' }[];
}

/** Height of a backdrop in its pixels: the game's view. */
const BACKDROP_HEIGHT = 270;
const LOCKED_GREY = '#6B6470';

export interface Action {
  label: string;
  note?: string;
  onClick: () => void;
}

export interface ChapterCard {
  /** Roman, e.g. I. */
  number: string;
  color: string;
  /** null while it is locked. */
  title: string | null;
  tagline: string;
  description: string;
  state: 'open' | 'locked';
  lockText: string;
  progress: { done: number; all: number };
  books: { found: number; all: number } | null;
  backdrop: Backdrop | null;
  action: Action;
}

export interface LevelCard {
  /** e.g. POZIOM 1 or BOSS. */
  kicker: string;
  title: string;
  /** Under its node on the path. */
  caption: string;
  /** In its node: the number, or B for the boss. */
  mark: string;
  description: string;
  state: 'done' | 'now' | 'open' | 'locked';
  status: string;
  /** undefined: no book in this level; null: not found yet. */
  book?: string | null;
  /** The best of every game; null: never finished. */
  record?: { goals: LevelGoals; time: number } | null;
  action: Action | null;
  lockText: string;
  backdrop: Backdrop | null;
}

/** The backdrop of a theme filling a card, its layers anchored as in the game. */
export function scene(backdrop: Backdrop | null, className = ''): HTMLElement {
  const node = create('div', { className: `scene ${className}` });
  if (!backdrop) return node;
  node.style.backgroundColor = backdrop.color;
  for (const { file, anchor } of backdrop.layers) {
    const layer = create('div', { className: `layer ${anchor}` });
    layer.style.backgroundImage = `url("assets/${file}")`;
    node.append(layer);
  }
  // Sizes are known only once loaded: each layer keeps its height against the game's view.
  backdrop.layers.forEach(({ file }, index) => {
    const image = new Image();
    image.addEventListener('load', () => {
      (node.children[index] as HTMLElement).style.backgroundSize = `auto ${(image.naturalHeight / BACKDROP_HEIGHT) * 100}%`;
    });
    image.src = `assets/${file}`;
  });
  return node;
}

/** Pigment of a colour not regained yet, splashed on a grey picture. */
function blots(color: string, seed: number): HTMLElement {
  const node = create('div', { className: 'blots' });
  let value = seed;
  const next = (): number => (value = (value * 16807) % 2147483647) / 2147483647;
  for (let index = 0; index < 28; index++) {
    const blot = create('i');
    const size = 1 + Math.floor(next() * 3);
    Object.assign(blot.style, { left: `${30 + next() * 42}%`, top: `${28 + next() * 48}%`, width: `${size * 0.8}vmin`, height: `${size * 0.8}vmin`, background: color });
    node.append(blot);
  }
  return node;
}

function lockPlate(text: string): HTMLElement {
  return create('div', { className: 'lock-plate' }, icon('lock', 20), create('span', {}, text));
}

function actionRow(action: Action): HTMLElement {
  const main = button(action.label, { kind: 'main', icon: 'next', iconAfter: true, onClick: action.onClick });
  return create('div', { className: 'card-action' }, main, ...(action.note ? [create('span', {}, action.note)] : []));
}

function chapterSlide(card: ChapterCard, index: number): HTMLElement {
  const locked = card.state === 'locked';
  const picture = scene(card.backdrop, locked ? 'grey' : 'tinted');
  picture.style.setProperty('--tint', card.color);
  if (locked) picture.append(blots(card.color, index * 7919 + 17));
  const panel = create(
    'div',
    { className: 'card-panel' },
    create('p', { className: 'kicker' }, `ROZDZIAŁ ${card.number}`),
    create('h2', { className: 'card-title' }, card.title ?? '???'),
    create('p', { className: 'tagline' }, card.tagline),
    create('p', { className: 'description' }, card.description),
  );
  panel.style.setProperty('--accent', card.color);
  if (locked) panel.append(lockPlate(card.lockText));
  else {
    const segments = Array.from({ length: card.progress.all }, (_, at) => create('i', { className: at < card.progress.done ? 'done' : at === card.progress.done ? 'next' : '' }));
    const progress = create('div', { className: 'progress' }, create('div', { className: 'segments' }, ...segments), create('span', {}, `Ukończone ${card.progress.done} z ${card.progress.all}`));
    progress.firstElementChild!.setAttribute('aria-hidden', 'true');
    panel.append(progress, actionRow({ ...card.action, ...(card.books ? { note: `Książki ${card.books.found}/${card.books.all}` } : {}) }));
  }
  const slide = create('section', { className: 'card' }, picture, panel);
  slide.setAttribute('aria-label', `Rozdział ${card.number}`);
  return slide;
}

/** The last card: a chapter not released yet, chained shut. */
function comingSoon(backdrop: Backdrop | null): HTMLElement {
  const picture = scene(backdrop, 'soon');
  const chain = create('div', { className: 'chain' });
  const lock = create('div', { className: 'padlock' });
  const plate = create('div', { className: 'soon-plate' }, create('h2', {}, 'Już wkrótce?'));
  for (const corner of ['tl', 'tr', 'bl', 'br']) plate.append(create('i', { className: corner }));
  const slide = create('section', { className: 'card coming' }, picture, chain, lock, plate);
  slide.setAttribute('aria-label', 'Nowy Rozdział: już wkrótce');
  return slide;
}

export interface ChaptersSpec {
  cards: ChapterCard[];
  start: number;
  brushes: number | null;
  /** The picture of the chained card. */
  soonBackdrop: Backdrop | null;
  onBack: () => void;
}

export function chaptersView(spec: ChaptersSpec): { element: HTMLElement; onKey: (event: KeyboardEvent) => boolean } {
  const slides = [...spec.cards.map(chapterSlide), comingSoon(spec.soonBackdrop)];
  const pips = create('div', { className: 'pips' });
  pips.setAttribute('role', 'tablist');
  pips.setAttribute('aria-label', 'Wybór rozdziału');
  const colors = [...spec.cards.map(({ color, state }) => (state === 'locked' ? LOCKED_GREY : color)), LOCKED_GREY];
  const labels = [...spec.cards.map(({ number }) => `Rozdział ${number}`), 'Nowy Rozdział'];
  const update = (index: number): void => {
    pips.replaceChildren(
      ...colors.map((color, at) => {
        const pip = create('button', { type: 'button' });
        pip.setAttribute('role', 'tab');
        pip.setAttribute('aria-label', labels[at]!);
        pip.setAttribute('aria-selected', String(at === index));
        pip.style.setProperty('--pip', at < spec.cards.length ? (spec.cards[at]!.color) : LOCKED_GREY);
        pip.style.background = color;
        pip.addEventListener('click', () => turn.go(at));
        return pip;
      }),
    );
  };
  const turn = carousel(slides, spec.start, { previous: 'Poprzedni rozdział', next: 'Następny rozdział' }, update);
  update(spec.start);
  const element = create('div', { className: 'cards-screen' }, turn.element, topBar({ text: 'Menu', onClick: spec.onBack }, 'ROZDZIAŁY', spec.brushes), pips);
  return { element, onKey: turn.onKey };
}

function levelSlide(card: LevelCard, color: string): HTMLElement {
  const locked = card.state === 'locked';
  const picture = scene(card.backdrop, locked ? 'grey dark' : '');
  const head = create('div', { className: 'kicker-row' }, create('p', { className: 'kicker' }, card.kicker), create('span', { className: `badge ${card.state}` }, card.status));
  const panel = create('div', { className: 'card-panel level' }, head, create('h2', { className: 'card-title' }, card.title), create('p', { className: 'description' }, card.description));
  panel.style.setProperty('--accent', color);
  if (card.book !== undefined) {
    const found = card.book !== null;
    panel.append(create('div', { className: `book-row${found ? '' : ' missing'}` }, icon('book', 20), create('span', {}, 'Książka:'), create('b', {}, found ? card.book! : '??? · Ukryte pomieszczenie nieodkryte')));
  }
  if (card.record) {
    panel.append(create('div', { className: 'record-row' }, lampRow(card.record.goals, true), create('span', {}, 'Najlepszy czas:'), create('b', {}, formatTime(card.record.time))));
  }
  if (card.action) panel.append(actionRow(card.action));
  else if (locked) panel.append(lockPlate(card.lockText));
  const slide = create('section', { className: 'card' }, picture, panel);
  slide.setAttribute('aria-label', `${card.kicker}: ${card.title}`);
  return slide;
}

export interface LevelsSpec {
  chapter: { number: string; title: string; color: string };
  cards: LevelCard[];
  start: number;
  brushes: number | null;
  onBack: () => void;
}

export function levelsView(spec: LevelsSpec): { element: HTMLElement; onKey: (event: KeyboardEvent) => boolean } {
  const { color } = spec.chapter;
  const slides = spec.cards.map((card) => levelSlide(card, color));
  const nodes = create('div', { className: 'path-nodes' });
  nodes.setAttribute('role', 'tablist');
  nodes.setAttribute('aria-label', 'Wybór poziomu');
  const path = create('div', { className: 'level-path' }, create('i', { className: 'path-line' }), nodes);
  path.style.setProperty('--accent', color);
  const update = (index: number): void => {
    nodes.replaceChildren(
      ...spec.cards.map((card, at) => {
        const node = create('button', { type: 'button', className: `node ${card.state}` }, card.mark);
        node.setAttribute('role', 'tab');
        node.setAttribute('aria-label', `${card.kicker}: ${card.title}`);
        node.setAttribute('aria-selected', String(at === index));
        node.addEventListener('click', () => turn.go(at));
        return create('div', { className: 'path-stop' }, node, create('span', {}, card.caption));
      }),
    );
  };
  const turn = carousel(slides, spec.start, { previous: 'Poprzedni poziom', next: 'Następny poziom' }, update);
  update(spec.start);
  const title = create('span', {}, `ROZDZIAŁ ${spec.chapter.number} · `);
  const name = create('span', {}, spec.chapter.title.toLocaleUpperCase('pl'));
  name.style.color = color;
  const heading = create('span', {}, title, name);
  const element = create('div', { className: 'cards-screen' }, turn.element, topBar({ text: 'Rozdziały', onClick: spec.onBack }, heading, spec.brushes), path);
  return { element, onKey: turn.onKey };
}
