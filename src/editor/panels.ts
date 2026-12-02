import type { LevelObject, ObjectType, Point, StoryConditions } from '../level/types';
import { LEVEL_ID, validateLevel } from '../level/validate';
import type { AssetManifest } from '../core/assets';
import { FULL_COLOR } from '../core/colorMask';
import { EMPTY_STORY } from '../story/load';
import type { Story } from '../story/types';
import { answerKeys, validateLevelStory } from '../story/validate';
import { CONDITIONAL, decorSprite, OBJECTS } from '../level/objects';
import { create } from '../ui/dom';
import type { Editor, Tool } from './editor';
import { LABELS } from './labels';
import {
  addLandingPoint,
  addRoom,
  allAreas,
  linkPortals,
  pointOf,
  removeRoom,
  removeSelected,
  resizeArea,
  setPoint,
  setStory,
  updateArea,
  type Layer,
  type Selected,
} from './operations';

const TOOLS: [Tool, string, string][] = [
  ['select', 'Zaznacz', 'V'],
  ['paint', 'Maluj', 'B'],
  ['erase', 'Gumka', 'G'],
  ['rectangle', 'Prostokąt', 'R'],
  ['pick', 'Pobierz teksturę', 'I'],
];

let assets: AssetManifest | null = null;

/** What themes and decors there are. */
export function setPanelAssets(value: AssetManifest): void {
  assets = value;
}

let story: Story = EMPTY_STORY;

/** What levels may refer to. */
export function setPanelStory(value: Story): void {
  story = value;
}

const SWATCH = 28;

const byId = (id: string): HTMLElement => document.getElementById(id)!;

function button(label: string, onClick: () => void, properties: Partial<HTMLButtonElement> = {}): HTMLButtonElement {
  const node = create('button', { type: 'button', ...properties }, label);
  node.addEventListener('click', onClick);
  return node;
}

/** A field that commits on change; a refused value goes back to the previous one. */
function field(label: string, value: string | number, commit: (value: string) => boolean): HTMLElement {
  const input = create('input', { type: typeof value === 'number' ? 'number' : 'text', value: String(value) });
  input.addEventListener('change', () => {
    if (!commit(input.value.trim())) input.value = String(value);
  });
  return create('label', {}, create('span', {}, label), input);
}

const numberField = (label: string, value: number, commit: (value: number) => void): HTMLElement =>
  field(label, value, (text) => {
    const number = Number(text);
    if (text === '' || !Number.isFinite(number)) return false;
    commit(Math.round(number));
    return true;
  });

// Handlers read editor.level when they run: it may have changed since the panel was drawn.
function movePoint(editor: Editor, selected: Selected, change: Partial<Point>): void {
  const point = pointOf(editor.area, selected);
  if (point) editor.apply(setPoint(editor.level, editor.area.id, selected, { x: point.x, y: point.y, ...change }));
}

/** Draws the panels around the canvas from the editor's state. */
export function renderPanels(editor: Editor): void {
  renderPalette(editor);
  renderTabs(editor);
  renderInspector(editor);
  renderProblems(editor);
}

function renderPalette(editor: Editor): void {
  const tool = (value: Tool, label: string, hint = ''): HTMLButtonElement => {
    const node = button(label, () => editor.setTool(value), { title: hint ? `${label} (${hint})` : label });
    node.dataset['tool'] = value;
    node.setAttribute('aria-pressed', String(editor.tool === value));
    node.disabled = value in OBJECTS && !editor.isAllowed(value as ObjectType);
    return node;
  };
  byId('palette').replaceChildren(
    create('h2', {}, 'Narzędzia'),
    ...TOOLS.map(([value, label, hint]) => tool(value, label, hint)),
    ...textureSwatches(editor),
    create('h2', {}, 'Obiekty'),
    ...(Object.keys(OBJECTS) as ObjectType[]).map((type) => tool(type, LABELS[type])),
  );
}

/** Textures of this level first, so that it stays consistent; then all the others, in groups. */
function textureSwatches(editor: Editor): HTMLElement[] {
  const { layer, level } = editor;
  const specs = assets?.textures ?? {};
  const layers: [Layer, string][] = [['terrain', 'Teren'], ['backdrop', 'Tło']];
  const tabs = layers.map(([value, label]) => {
    const node = button(label, () => editor.setLayer(value));
    node.setAttribute('aria-pressed', String(layer === value));
    return node;
  });
  const swatch = (id: string | null, sheet: string, label: string, inset: boolean): HTMLElement => {
    const node = button('', () => editor.setTexture(id), { className: 'swatch', title: label });
    node.setAttribute('aria-label', label);
    node.setAttribute('aria-pressed', String(editor.textures[layer] === id));
    const file = assets?.spritesheets[sheet]?.file;
    if (file) node.style.backgroundImage = `url(../assets/${file})`;
    // The frame with every edge shows a window or a door whole; a wall is best seen from the inside.
    node.style.backgroundPosition = `${inset ? -15 * SWATCH : 0}px 0`;
    return node;
  };
  const known = (ids: string[]): HTMLElement[] =>
    ids.flatMap((id) => {
      const spec = specs[id];
      return spec ? [swatch(id, spec.sheet, spec.label, spec.inset === true)] : [];
    });
  const row = (title: string, nodes: HTMLElement[]): HTMLElement[] =>
    nodes.length === 0 ? [] : [create('h3', {}, title), create('div', { className: 'swatches' }, ...nodes)];
  const themed = level.theme !== undefined && assets?.spritesheets[`terrain-${level.theme}`] ? `terrain-${level.theme}` : 'terrain';
  const groups = [...new Set(Object.values(specs).map(({ group }) => group))];
  const chosen = editor.textures[layer];
  return [
    create('h2', {}, 'Tekstura'),
    create('div', { className: 'pair' }, ...tabs),
    create('p', { className: 'chosen' }, chosen === null ? 'Motyw planszy' : (specs[chosen]?.label ?? chosen)),
    ...row('W tej planszy', [...(layer === 'terrain' ? [swatch(null, themed, 'Motyw planszy', false)] : []), ...known(level.textures ?? [])]),
    ...groups.flatMap((group) => row(group, known(Object.keys(specs).filter((id) => specs[id]!.group === group)))),
  ];
}

function renderTabs(editor: Editor): void {
  const tabs = allAreas(editor.level).map(({ id, name }) => {
    const tab = button(name, () => editor.showArea(id));
    tab.setAttribute('aria-pressed', String(editor.area.id === id));
    return tab;
  });
  if (!editor.readOnly) {
    tabs.push(
      button('+ Pomieszczenie', () => {
        const { level, id } = addRoom(editor.level);
        editor.apply(level);
        editor.showArea(id);
      }),
    );
  }
  byId('tabs').replaceChildren(...tabs);
}

function renderInspector(editor: Editor): void {
  const { level, area, selection } = editor;
  const parts: HTMLElement[] = [];
  const only = selection.length === 1 ? selection[0]! : null;
  const object = only ? area.objects.find(({ id }) => id === only.objectId) : undefined;

  if (only && object) {
    const point = pointOf(area, only)!;
    const suffix = only.landing === null ? '' : `: Punkt lądowania ${only.landing + 1}`;
    parts.push(
      create('h2', {}, LABELS[object.type] + suffix),
      create('p', { className: 'id' }, object.id),
      numberField('X', point.x, (x) => movePoint(editor, only, { x })),
      numberField('Y', point.y, (y) => movePoint(editor, only, { y })),
      ...objectExtras(editor, object),
    );
  } else if (selection.length > 1) {
    parts.push(create('h2', {}, `Zaznaczono: ${selection.length}`));
  }
  if (selection.length > 0) {
    parts.push(
      button('Powiel (Ctrl+D)', () => editor.duplicateSelection()),
      button('Usuń (Delete)', () => editor.removeSelection()),
    );
  }

  const columns = area.terrain[0]!.length;
  const rows = area.terrain.length;
  parts.push(
    create('h2', {}, editor.isMain ? 'Mapa główna' : 'Ukryte pomieszczenie'),
    field('Nazwa', area.name, (name) => {
      if (name === '' || name.length > 80) return false;
      editor.apply(updateArea(editor.level, area.id, (current) => ({ ...current, name })));
      return true;
    }),
    numberField('Kolumny', columns, (value) => editor.apply(resizeArea(editor.level, area.id, value, editor.area.terrain.length))),
    numberField('Wiersze', rows, (value) => editor.apply(resizeArea(editor.level, area.id, editor.area.terrain[0]!.length, value))),
  );
  if (!editor.isMain) parts.push(button('Usuń pomieszczenie', () => editor.apply(removeRoom(editor.level, area.id))));
  parts.push(
    create('h2', {}, 'Poziom'),
    field('Id', level.id, (id) => {
      if (!LEVEL_ID.test(id)) return false;
      editor.apply({ ...editor.level, id });
      return true;
    }),
    field('Nazwa', level.name, (name) => {
      if (name === '' || name.length > 80) return false;
      editor.apply({ ...editor.level, name });
      return true;
    }),
    pick('Motyw', level.theme ?? '', [['', 'akademia'], ...themes()], (theme) => {
      const { theme: _, ...rest } = editor.level;
      editor.apply(theme === '' ? rest : { ...rest, theme });
    }),
    checkField('Dadi tłumaczy nowości', level.tutorials === true, (tutorials) => editor.apply({ ...editor.level, tutorials })),
    checkField('Wstęp (spacer bez skoku)', level.prologue === true, (prologue) => editor.apply({ ...editor.level, prologue })),
    linesField('Okrzyki wampirów (jeden w wierszu)', level.taunts ?? [], (taunts) => {
      const { taunts: _, ...rest } = editor.level;
      editor.apply(taunts.length === 0 ? rest : { ...rest, taunts });
    }),
    numberField('Barwy Lomdi (0–7)', level.heroineColor ?? FULL_COLOR, (value) =>
      editor.apply({ ...editor.level, heroineColor: Math.min(FULL_COLOR, Math.max(0, value)) }),
    ),
  );
  const panel = byId('inspector');
  // Keep the focus where it was, so Tab and arrow keys work across redraws.
  const controls = (): HTMLElement[] => [...panel.querySelectorAll<HTMLElement>('input, select, textarea, button')];
  const focused = controls().indexOf(document.activeElement as HTMLElement);
  panel.replaceChildren(...parts);
  if (focused >= 0) controls()[focused]?.focus();
}

function linesField(label: string, lines: readonly string[], commit: (lines: string[]) => void): HTMLElement {
  const text = create('textarea', { rows: 4, value: lines.join('\n') });
  text.addEventListener('change', () => commit(text.value.split('\n').map((line) => line.trim()).filter((line) => line !== '')));
  return create('label', {}, create('span', {}, label), text);
}

function checkField(label: string, checked: boolean, commit: (checked: boolean) => void): HTMLElement {
  const box = create('input', { type: 'checkbox', checked });
  box.addEventListener('change', () => commit(box.checked));
  return create('label', {}, create('span', {}, label), box);
}

function pick(label: string, value: string, options: [string, string][], commit: (value: string) => void): HTMLElement {
  const select = create('select');
  // A value missing from the list stays visible, so the problem can be seen.
  const known = options.some(([id]) => id === value) ? options : [[value, value || 'Wybierz…'] as [string, string], ...options];
  select.append(...known.map(([id, text]) => create('option', { value: id }, text)));
  select.value = value;
  select.addEventListener('change', () => commit(select.value));
  return create('label', {}, create('span', {}, label), select);
}

const themes = (): [string, string][] =>
  Object.keys(assets?.backgrounds ?? {})
    .filter((key) => key !== 'main' && key !== 'hiddenRoom' && !key.endsWith('-room'))
    .map((key) => [key, key]);

const decors = (): [string, string][] =>
  Object.keys(assets?.spritesheets ?? {})
    .filter((key) => key.startsWith(decorSprite('')))
    .map((key) => key.slice(decorSprite('').length))
    .map((id) => [id, id]);

function objectExtras(editor: Editor, object: LevelObject): HTMLElement[] {
  const { level, area } = editor;
  if (object.type === 'portal') {
    const others = level.prologue ? allAreas(level).filter(({ id }) => id !== area.id) : editor.isMain ? level.hiddenRooms : [level.main];
    const select = create('select');
    select.append(create('option', { value: '' }, 'Wybierz…'));
    for (const { name, objects } of others) {
      for (const { id, type } of objects) {
        if (type === 'portal') select.append(create('option', { value: id }, `${name}: ${id}`));
      }
    }
    select.value = object.targetPortalId;
    select.addEventListener('change', () => {
      if (select.value !== '') editor.apply(linkPortals(editor.level, object.id, select.value));
    });
    const hint = level.prologue ? 'Cel może być w dowolnym innym miejscu.' : editor.isMain ? 'Portal w pomieszczeniu dodasz w jego zakładce.' : 'Cel musi być Portalem na mapie głównej.';
    return [create('label', {}, create('span', {}, 'Prowadzi do'), select), create('p', {}, hint)];
  }
  if (object.type === 'vampire') {
    return [
      ...object.landingPoints.map((_, index) => {
        const landing = { objectId: object.id, landing: index };
        return create(
          'div',
          { className: 'row' },
          button(`Punkt lądowania ${index + 1}`, () => editor.select([landing])),
          button('✕', () => editor.apply(removeSelected(editor.level, area.id, [landing])), {
            title: 'Usuń punkt',
            disabled: object.landingPoints.length === 1,
          }),
        );
      }),
      button('+ Punkt lądowania', () => editor.apply(addLandingPoint(editor.level, area.id, object.id))),
    ];
  }
  const parts: HTMLElement[] = [];
  const change = (part: Parameters<typeof setStory>[3]): void => editor.apply(setStory(editor.level, editor.area.id, object.id, part));
  if (object.type === 'npc' || object.type === 'bubble') {
    const characters = Object.entries(story.characters).map(([id, { name }]): [string, string] => [id, name]);
    parts.push(pick('Postać', object.characterId, characters, (characterId) => change({ characterId })));
  }
  if (object.type === 'npc' || object.type === 'trigger') {
    const scenes = Object.entries(story.scenes).map(([id, { title }]): [string, string] => [id, `${id}: ${title}`]);
    if (object.type === 'npc') scenes.unshift(['', 'Nic nie mówi']);
    parts.push(pick('Scenka', object.sceneId, scenes, (sceneId) => change({ sceneId })));
  }
  if (object.type === 'book') {
    const books = Object.entries(story.books ?? {}).map(([id, { title }]): [string, string] => [id, title]);
    parts.push(pick('Książka', object.bookId, books, (bookId) => change({ bookId })));
  }
  if (object.type === 'boss') {
    const checkpoints = editor.level.main.objects.filter(({ type }) => type === 'checkpoint').map(({ id }): [string, string] => [id, id]);
    parts.push(pick('Checkpoint między fazami', object.checkpointId, [['', 'Wybierz'], ...checkpoints], (checkpointId) => change({ checkpointId })));
  }
  if (object.type === 'decor') parts.push(pick('Wygląd', object.decorId, decors(), (decorId) => change({ decorId })));
  if (CONDITIONAL.includes(object.type)) {
    const { after = '', until = '', liked = '', answered = '' } = object as StoryConditions;
    const friends = Object.entries(story.characters).filter(([, { relation }]) => relation !== undefined).map(([id, { name }]): [string, string] => [id, name]);
    const scenes = [...Object.entries(story.scenes), ...Object.entries(story.books ?? {})].map(([id, { title }]): [string, string] => [id, `${id}: ${title}`]);
    parts.push(
      pick('Dopiero po scence', after, [['', 'Od początku'], ...scenes], (after) => change({ after })),
      pick('Znika po scence', until, [['', 'Nie znika'], ...scenes], (until) => change({ until })),
      pick('Tylko gdy lubi Lomdi', liked, [['', 'Zawsze'], ...friends], (liked) => change({ liked })),
      pick('Tylko po Odpowiedzi', answered, [['', 'Każdej'], ...answerKeys(story)], (answered) => change({ answered })),
    );
  }
  if (object.type === 'bubble') {
    parts.push(linesField('Kwestie (jedna w wierszu, losowana)', object.lines, (lines) => change({ lines })));
  }
  return parts;
}

export function findProblems(editor: Editor): { errors: string[]; warnings: string[] } {
  const { level, errors, warnings } = validateLevel(editor.level);
  if (level && story !== EMPTY_STORY) errors.push(...validateLevelStory(level, story));
  return { errors, warnings };
}

function renderProblems(editor: Editor): void {
  const { errors, warnings } = findProblems(editor);
  const item = (kind: string, message: string): HTMLElement => {
    const areas = allAreas(editor.level);
    const words = new Set(message.split(/[^A-Za-z0-9_-]+/));
    const owner = areas.find(({ objects }) => objects.some(({ id }) => words.has(id)));
    const target = owner?.objects.find(({ id }) => words.has(id));
    const text = `${kind}: ${message}`;
    return owner && target ? button(text, () => editor.reveal(owner.id, target.id), { className: kind }) : create('p', { className: kind }, text);
  };
  const problems = [...errors.map((message) => item('błąd', message)), ...warnings.map((message) => item('uwaga', message))];
  byId('problems').replaceChildren(
    ...(problems.length > 0 ? problems : [create('p', { className: 'ok' }, 'Plansza jest poprawna.')]),
  );
  (byId('undo') as HTMLButtonElement).disabled = !editor.canUndo;
  (byId('redo') as HTMLButtonElement).disabled = !editor.canRedo;
}
