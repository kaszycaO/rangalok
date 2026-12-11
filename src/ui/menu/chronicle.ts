import { BLANK, decode, HEIGHT, WIDTH, type Drawing } from '../../paint/drawing';
import type { Recipe } from '../../story/types';
import { create } from '../dom';
import { scene, type Backdrop } from './chapters';
import { button, choice } from './kit';

export const RELATION_LABELS = ['Negatywna', 'Neutralna', 'Życzliwa', 'Bliska'] as const;

export interface RelationEntry {
  name: string;
  /** null before they meet. */
  label: string | null;
  /** What they call Lomdi. */
  calls?: string;
  about?: string;
  /** Where she has met them. */
  where: string;
  portrait: string | null;
  /** Grey until they get their colours back. */
  colored: boolean;
}

export interface BookEntry {
  title: string;
  /** e.g. Poziom 2. */
  where: string;
  /** Behind a Portal, not on the way. */
  hiddenRoom: boolean;
  /** null while not found. */
  pages: string[] | null;
}

export interface RecipeEntry {
  item: 'garlic' | 'onion';
  /** null while not given. */
  recipe: Recipe | null;
}

export interface SceneEntry {
  /** null while not seen. */
  title: string | null;
  where: string;
  backdrop: Backdrop | null;
  watch: () => void;
}

/** A choice of the story with every answer known from any game. */
export interface ChoiceEntry {
  /** The title of its scene; null while the scene has not been seen. */
  title: string | null;
  where: string;
  /** Whose Relation it changes. */
  character: string;
  /** In the order of the story; `text` is null while the answer is unknown. */
  answers: { text: string | null; sentiment: number; now: boolean }[];
}

export type ChronicleTab = 'relations' | 'books' | 'recipes' | 'scenes' | 'choices' | 'drawings';

export interface ChronicleSpec {
  relations: RelationEntry[];
  books: BookEntry[];
  recipes: RecipeEntry[];
  scenes: SceneEntry[];
  choices: ChoiceEntry[];
  /** Lomdi's paintings for Safed, oldest first. */
  drawings: readonly Drawing[];
  /** Where to open: the tab and the entry. */
  at: { tab: ChronicleTab; index: number };
  /** Text on the way back: Menu or Pauza. */
  backText: string;
  onBack: () => void;
  /** Remembers where the chronicle was, to open there again. */
  onMove: (at: { tab: ChronicleTab; index: number }) => void;
}

const ITEM_LABEL = { garlic: 'Czosnek', onion: 'Cebula' } as const;

/** A painting drawn cell by cell; bare cells show the canvas. */
export function drawingCanvas(drawing: Drawing, className = ''): HTMLCanvasElement {
  const canvas = create('canvas', { width: WIDTH, height: HEIGHT, className: `drawing ${className}` });
  const context = canvas.getContext('2d');
  if (context) {
    decode(drawing).forEach((cell, index) => {
      context.fillStyle = cell ?? BLANK;
      context.fillRect(index % WIDTH, Math.floor(index / WIDTH), 1, 1);
    });
  }
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `Malunek: ${drawing.subject}`);
  return canvas;
}

function row(name: string, chip: string, chipClass: string, selected: boolean, found: boolean, onClick: () => void): HTMLButtonElement {
  const node = create('button', { type: 'button', className: `entry${found ? '' : ' missing'}` }, create('i', { className: 'dot' }), create('b', {}, name), create('span', { className: `chip ${chipClass}` }, chip));
  node.setAttribute('aria-pressed', String(selected));
  node.addEventListener('click', onClick);
  return node;
}

const chipOf = (label: string): string => `relation-${RELATION_LABELS.indexOf(label as (typeof RELATION_LABELS)[number])}`;

function relationPage(entry: RelationEntry): Node[] {
  const portrait = create('div', { className: `portrait-box${entry.colored ? '' : ' grey'}${entry.label === null ? ' unknown' : ''}` });
  if (entry.portrait) portrait.append(create('img', { src: entry.portrait, alt: '' }));
  if (entry.label === null) {
    return [create('div', { className: 'person' }, portrait, create('div', {}, create('h2', {}, '???'), create('p', { className: 'faint' }, 'Jeszcze się nie spotkałyście.')))];
  }
  const facts = create('div', {}, create('h2', {}, entry.name), create('p', { className: 'faint' }, entry.where || '—'));
  if (entry.calls) facts.append(create('p', {}, 'Mówi do ciebie: ', create('strong', {}, entry.calls)));
  if (!entry.colored) facts.append(create('p', { className: 'faint small' }, 'Wciąż szary.'));
  const scale = create('div', { className: 'scale' }, ...RELATION_LABELS.map((label) => create('span', { className: label === entry.label ? `on ${chipOf(label)}` : '' }, label)));
  return [create('div', { className: 'person' }, portrait, facts), scale, ...(entry.about ? [create('p', {}, entry.about)] : [])];
}

function bookPage(entry: BookEntry, page: number, turn: (to: number) => void): Node[] {
  if (!entry.pages) {
    const hint = entry.hiddenRoom
      ? `Książka czeka w Ukrytym pomieszczeniu${entry.where ? ` (${entry.where})` : ''}. Szukaj Portalu.`
      : entry.where
        ? 'Książka leży gdzieś w Poziomie, poza Ukrytym pomieszczeniem. Rozglądaj się.'
        : 'Książka nie leży jeszcze w żadnym Poziomie.';
    return [create('p', { className: 'kicker' }, entry.where), create('h2', {}, '???'), create('p', { className: 'paper' }, hint)];
  }
  const count = entry.pages.length;
  const text = create('div', { className: 'paper' }, ...(entry.pages[page] ?? '').split('\n').map((line) => create('p', {}, line)));
  const pager = create(
    'div',
    { className: 'pager' },
    button(null, { icon: 'back', label: 'Poprzednia strona', disabled: page === 0, onClick: () => turn(page - 1) }),
    create('span', {}, `Strona ${page + 1} z ${count}`),
    button(null, { icon: 'next', label: 'Następna strona', disabled: page >= count - 1, onClick: () => turn(page + 1) }),
  );
  return [create('p', { className: 'kicker' }, entry.where), create('h2', {}, entry.title), text, pager];
}

function recipePage({ item, recipe }: RecipeEntry): Node[] {
  if (!recipe) return [create('p', { className: 'kicker' }, `Przepis · ${ITEM_LABEL[item]}`), create('h2', {}, '???'), create('p', { className: 'faint' }, 'Hulia daje Przepisy za Cebule.')];
  return [
    create('span', { className: `chip ${item}` }, `Przepis · ${ITEM_LABEL[item]}`),
    create('h2', {}, recipe.title),
    create('p', {}, create('strong', {}, 'Składniki: '), recipe.ingredients.join(', ')),
    create('ol', {}, ...recipe.steps.map((step) => create('li', {}, step))),
    create('p', { className: 'scribble' }, recipe.dadi),
  ];
}

function scenePage(entry: SceneEntry): Node[] {
  if (entry.title === null) return [create('p', { className: 'kicker' }, entry.where), create('h2', {}, '???'), create('p', { className: 'faint' }, 'Tej Scenki jeszcze nie widziałaś.')];
  return [
    scene(entry.backdrop, 'snapshot'),
    create('p', { className: 'kicker' }, entry.where),
    create('h2', {}, entry.title),
    button('Obejrzyj ponownie', { kind: 'main', icon: 'next', onClick: entry.watch, className: 'push-down' }),
  ];
}

/** −, 0, +; a stronger one repeats its sign, e.g. +++. */
const sentimentSign = (sentiment: number): string => (sentiment === 0 ? '0' : (sentiment > 0 ? '+' : '−').repeat(Math.abs(sentiment)));

function choicePage(entry: ChoiceEntry): Node[] {
  const known = entry.answers.filter(({ text }) => text !== null).length;
  const list = create(
    'ul',
    { className: 'answers' },
    ...entry.answers.map(({ text, sentiment, now }) =>
      text === null
        ? create('li', { className: 'unknown' }, create('span', { className: 'chip' }, '?'), '???')
        : create(
            'li',
            {},
            create('span', { className: `chip sentiment-${Math.sign(sentiment) + 1}`, title: 'Sentyment' }, sentimentSign(sentiment)),
            `„${text}”`,
            ...(now ? [create('em', {}, ' · w tej grze')] : []),
          ),
    ),
  );
  return [
    create('p', { className: 'kicker' }, entry.where),
    create('h2', {}, entry.title ?? '???'),
    create('p', { className: 'faint' }, entry.title === null ? 'Tej Scenki jeszcze nie widziałaś.' : `Relacja: ${entry.character} · Odpowiedzi ${known} z ${entry.answers.length}`),
    list,
    ...(entry.title !== null && known < entry.answers.length ? [create('p', { className: 'faint small' }, 'Inne Odpowiedzi poznasz w kolejnych grach.')] : []),
  ];
}

function drawingPage(drawings: readonly Drawing[], index: number): Node[] {
  const drawing = drawings[index];
  if (!drawing) {
    return [create('h2', {}, 'Pusta sztaluga'), create('p', {}, 'Safed prosi o Malunki w Poziomach. Każdy, który jej oddasz, trafia tutaj i na Sztalugi.')];
  }
  return [
    create('div', { className: 'frame' }, drawingCanvas(drawing, 'large')),
    create('p', { className: 'kicker' }, `MALUNEK ${index + 1} Z ${drawings.length}`),
    create('h2', {}, drawing.subject),
    create('p', { className: 'faint small' }, 'Dla Safed. Wisi też na Sztalugach w Poziomach.'),
  ];
}

/** The chronicle as an open book: tabs on top, a list on the left page, the chosen entry on the right one. */
export function chronicleView(spec: ChronicleSpec): HTMLElement {
  const root = create('div', { className: 'chronicle-screen' });
  let { tab, index } = spec.at;
  let page = 0;
  const known = <T>(list: readonly T[], has: (entry: T) => boolean): number => list.filter(has).length;
  const answers = spec.choices.flatMap((entry) => entry.answers);
  const answersKnown = known(answers, ({ text }) => text !== null);
  const answersAll = answers.length;
  const tabs = [
    { id: 'relations', label: 'Relacje', count: String(known(spec.relations, ({ label }) => label !== null)) },
    { id: 'books', label: 'Książki', count: `${known(spec.books, ({ pages }) => pages !== null)}/${spec.books.length}` },
    { id: 'recipes', label: 'Przepisy', count: `${known(spec.recipes, ({ recipe }) => recipe !== null)}/${spec.recipes.length}` },
    { id: 'scenes', label: 'Scenki', count: String(known(spec.scenes, ({ title }) => title !== null)) },
    { id: 'choices', label: 'Wybory', count: `${answersKnown}/${answersAll}` },
    { id: 'drawings', label: 'Malunki', count: String(spec.drawings.length) },
  ] as const satisfies readonly { id: ChronicleTab; label: string; count: string }[];

  const render = (focus: 'tab' | 'entry' | null): void => {
    spec.onMove({ tab, index });
    const left = create('section', { className: 'leaf list' });
    const right = create('section', { className: 'leaf detail' });
    right.setAttribute('aria-live', 'polite');
    const select = (to: number): void => {
      index = to;
      page = 0;
      render('entry');
    };
    let heading = '';
    let entries: HTMLElement[] = [];
    let detail: Node[] = [];
    if (tab === 'relations') {
      heading = `RELACJE · ${spec.relations.length} POSTACI`;
      entries = spec.relations.map((entry, at) => row(entry.label === null ? '???' : entry.name, entry.label ?? '???', entry.label === null ? '' : chipOf(entry.label), at === index, entry.label !== null, () => select(at)));
      const entry = spec.relations[index];
      detail = entry ? relationPage(entry) : [];
    } else if (tab === 'books') {
      heading = `KSIĄŻKI · ${tabs[1].count.replace('/', ' Z ')}`;
      entries = spec.books.map((entry, at) => row(entry.pages ? entry.title : '???', entry.where || 'Książka', '', at === index, entry.pages !== null, () => select(at)));
      const entry = spec.books[index];
      detail = entry ? bookPage(entry, page, (to) => ((page = to), render(null))) : [];
    } else if (tab === 'recipes') {
      heading = `PRZEPISY · ${tabs[2].count.replace('/', ' Z ')}`;
      entries = spec.recipes.map((entry, at) => row(entry.recipe?.title ?? '???', ITEM_LABEL[entry.item], entry.recipe ? entry.item : '', at === index, entry.recipe !== null, () => select(at)));
      const entry = spec.recipes[index];
      detail = entry ? recipePage(entry) : [];
    } else if (tab === 'scenes') {
      heading = `SCENKI · ${tabs[3].count}`;
      entries = spec.scenes.map((entry, at) => row(entry.title ?? '???', entry.where, '', at === index, entry.title !== null, () => select(at)));
      const entry = spec.scenes[index];
      detail = entry ? scenePage(entry) : [];
    } else if (tab === 'choices') {
      heading = `WYBORY · ODPOWIEDZI ${answersKnown} Z ${answersAll}`;
      entries = spec.choices.map((entry, at) => {
        const have = known(entry.answers, ({ text }) => text !== null);
        return row(entry.title ?? '???', `${have} z ${entry.answers.length}`, have === entry.answers.length ? 'complete' : '', at === index, have > 0, () => select(at));
      });
      const entry = spec.choices[index];
      detail = entry ? choicePage(entry) : [];
    } else {
      heading = `MALUNKI DLA SAFED · ${spec.drawings.length}`;
      // The newest first.
      const order = spec.drawings.map((_, at) => spec.drawings.length - 1 - at);
      entries = order.map((at) => {
        const node = create('button', { type: 'button', className: 'thumb' }, drawingCanvas(spec.drawings[at]!));
        node.setAttribute('aria-pressed', String(at === index));
        node.setAttribute('aria-label', spec.drawings[at]!.subject);
        node.addEventListener('click', () => select(at));
        return node;
      });
      detail = drawingPage(spec.drawings, index);
    }
    const list = create('div', { className: tab === 'drawings' ? 'gallery' : 'entries' }, ...entries);
    if (tab === 'drawings' && entries.length === 0) list.append(create('p', { className: 'faint' }, 'Jeszcze nic tu nie ma.'));
    left.append(create('p', { className: 'leaf-title' }, heading), list);
    right.append(...detail);
    const book = create('div', { className: 'book' }, left, create('i', { className: 'spine' }), right);
    const bar = choice(tabs, tab, (id) => {
      tab = id;
      // The newest painting, or the first entry.
      index = id === 'drawings' ? Math.max(0, spec.drawings.length - 1) : 0;
      page = 0;
      render('tab');
    }, { label: 'Działy Kroniki', className: 'book-tabs' });
    // No title plate: the tabs take its place, leaving the book more room on a phone.
    const title = create('h1', { id: 'screen-title', className: 'visually-hidden' }, 'Kronika');
    const back = button(spec.backText, { icon: 'back', label: spec.backText, onClick: spec.onBack, className: 'ui-back' });
    root.replaceChildren(create('div', { className: 'ui-top chronicle-top' }, title, back, bar), book);
    if (focus === 'tab') bar.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
    else if (focus === 'entry') list.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    list.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  render(null);
  root.querySelector<HTMLElement>('.book-tabs [aria-selected="true"]')?.setAttribute('data-focus', '');
  return root;
}

