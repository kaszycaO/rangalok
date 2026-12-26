import { WAVE_ENEMIES, type LevelObject, type Point, type ProcessionSettings, type StoryConditions } from '../level/types';
import { LEVEL_ID, MAX_DYBUK_RADIUS, MIN_DYBUK_RADIUS, validateLevel } from '../level/validate';
import type { AssetManifest } from '../core/assets';
import { FULL_COLOR } from '../core/colorMask';
import { EMPTY_STORY } from '../story/load';
import { isStage, type Step, type Story } from '../story/types';
import { answerKeys, validateLevelStory } from '../story/validate';
import { CONDITIONAL } from '../level/objects';
import { blocksUsed } from '../level/own';
import { DEFAULT_PICTURE_SIZE, MAX_PICTURE_URL, PICTURE_SIZES, shrinkUpload, takesPicture } from '../level/picture';
import { MAX_SIGN_LINE, MAX_SIGN_LINES, signProblem, takesText } from '../level/sign';
import { create } from '../ui/dom';
import { ENTRY_ENEMIES, STATION_NPCS, type EntryEnemy } from '../district/types';
import { LAYER_NAMES, portraitOf, renderCatalog, type OwnCatalog } from './catalog';
import { asDistrictObject, checkDistrict, renameDistrict, setDistrictFields } from './district';
import { objectTypes } from './kinds';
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
  parseTopic,
  topicLine,
} from './operations';
import type { Stamp } from './stamps';
import type { View } from './view';

const TOOLS: [Tool, string, string][] = [
  ['select', 'Zaznacz', 'V'],
  ['paint', 'Maluj', 'B'],
  ['erase', 'Gumka', 'G'],
  ['rectangle', 'Prostokąt', 'R'],
  ['pick', 'Pobierz teksturę', 'I'],
  ['capture', 'Zapisz jako obiekt', 'O'],
];

let assets: AssetManifest | null = null;

/** What themes, decors and textures there are. */
export function setPanelAssets(value: AssetManifest): void {
  assets = value;
}

let story: Story = EMPTY_STORY;

/** What levels may refer to. */
export function setPanelStory(value: Story): void {
  story = value;
}

interface PanelContext {
  view: View;
  own: () => OwnCatalog;
  stamps: () => readonly Stamp[];
  onRemoveStamp: (stamp: Stamp) => void;
  onRenameStamp: (stamp: Stamp) => void;
}

let context: PanelContext | null = null;

export function setPanelContext(value: PanelContext): void {
  context = value;
}

/** Sections of the inspector closed by the designer stay closed across redraws. */
const closed = new Set<string>();
/** How many tiles the grow buttons add. */
let growBy = 10;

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

function section(title: string, children: HTMLElement[], summary = ''): HTMLElement {
  const details = create('details', { open: !closed.has(title) });
  details.addEventListener('toggle', () => (details.open ? closed.delete(title) : closed.add(title)));
  const head = create('summary', {}, create('span', { className: 'title' }, title));
  if (summary) head.append(create('span', { className: 'summary' }, summary));
  details.append(head, ...children);
  return details;
}

// Handlers read editor.level when they run: it may have changed since the panel was drawn.
function movePoint(editor: Editor, selected: Selected, change: Partial<Point>): void {
  const point = pointOf(editor.area, selected);
  if (point) editor.apply(setPoint(editor.level, editor.area.id, selected, { x: point.x, y: point.y, ...change }));
}

/** Draws the panels around the canvas from the editor's state. */
export function renderPanels(editor: Editor): void {
  renderTools(editor);
  if (context) {
    const { view, stamps, onRemoveStamp, onRenameStamp, own } = context;
    renderCatalog(editor, view, { assets, story, stamps: stamps(), onRemoveStamp, onRenameStamp, own: own() });
  }
  renderTabs(editor);
  renderInspector(editor);
  renderProblems(editor);
}

function renderTools(editor: Editor): void {
  const holder = byId('tool-buttons');
  if (holder.childElementCount === 0) {
    holder.append(
      ...TOOLS.map(([value, label, key]) => {
        const node = button(label, () => editor.setTool(value), { title: `${label} (${key})` });
        node.dataset['tool'] = value;
        return node;
      }),
    );
    const layers = byId('layer-buttons');
    layers.append(
      ...(Object.keys(LAYER_NAMES) as Layer[]).map((layer) => {
        const node = button(LAYER_NAMES[layer], () => editor.setLayer(layer), { title: `Maluj: ${LAYER_NAMES[layer]}` });
        node.dataset['layer'] = layer;
        return node;
      }),
    );
  }
  for (const node of holder.querySelectorAll<HTMLElement>('button')) node.setAttribute('aria-pressed', String(node.dataset['tool'] === editor.tool));
  for (const node of byId('layer-buttons').querySelectorAll<HTMLElement>('button')) {
    node.setAttribute('aria-pressed', String(node.dataset['layer'] === editor.layer));
  }
  const texture = editor.textures[editor.layer];
  byId('chosen-texture').textContent = texture === null ? (editor.layer === 'terrain' ? 'Motyw planszy' : 'Brak') : (context?.view.allTextures[texture]?.label ?? texture);
  const placing = editor.tool === 'stamp' ? editor.stamp?.name : objectTypes(editor.kind).includes(editor.tool) ? editor.rules(editor.tool).label : '';
  byId('placing').textContent = placing ? `Wstawiasz: ${placing}` : '';
}

function renderTabs(editor: Editor): void {
  const tabs = allAreas(editor.level).map(({ id, name }) => {
    const tab = button(name, () => editor.showArea(id));
    tab.setAttribute('aria-pressed', String(editor.area.id === id));
    return tab;
  });
  if (!editor.readOnly && editor.kind === 'level') {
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
  const { area, selection } = editor;
  const parts: HTMLElement[] = [];
  const only = selection.length === 1 ? selection[0]! : null;
  const object = only ? area.objects.find(({ id }) => id === only.objectId) : undefined;

  if (only && object) {
    const point = pointOf(area, only)!;
    const suffix = only.landing === null ? '' : `: Punkt lądowania ${only.landing + 1}`;
    const behaviour = only.landing === null ? editor.rules(object.type).behaviour : undefined;
    parts.push(
      create('h2', {}, editor.rules(object.type).label + suffix),
      ...(behaviour ? [create('p', { className: 'behaviour' }, behaviour)] : []),
      ...objectExtras(editor, object),
      section('Położenie', [
        create('p', { className: 'id' }, object.id),
        create('div', { className: 'pair' }, numberField('X', point.x, (x) => movePoint(editor, only, { x })), numberField('Y', point.y, (y) => movePoint(editor, only, { y }))),
      ], `${point.x}, ${point.y}`),
    );
  } else if (selection.length > 1) {
    parts.push(create('h2', {}, `Zaznaczono: ${selection.length}`));
  } else {
    parts.push(create('p', { className: 'hint' }, 'Wybierz coś z katalogu po lewej i kliknij na planszy. Zaznaczony obiekt pokaże tu swoje ustawienia.'));
  }
  if (selection.length > 0) {
    parts.push(
      create(
        'div',
        { className: 'pair' },
        button('Powiel (Ctrl+D)', () => editor.duplicateSelection()),
        button('Usuń (Delete)', () => editor.removeSelection()),
      ),
    );
  }

  parts.push(areaSection(editor), editor.kind === 'district' ? districtSection(editor) : levelSection(editor));
  const panel = byId('inspector');
  // Keep the focus where it was, so Tab and arrow keys work across redraws.
  const controls = (): HTMLElement[] => [...panel.querySelectorAll<HTMLElement>('input, select, textarea, button, summary')];
  const focused = controls().indexOf(document.activeElement as HTMLElement);
  const scroll = panel.scrollTop;
  panel.replaceChildren(...parts);
  panel.scrollTop = scroll;
  if (focused >= 0) controls()[focused]?.focus();
}

function areaSection(editor: Editor): HTMLElement {
  const { area } = editor;
  const columns = area.terrain[0]!.length;
  const rows = area.terrain.length;
  const grow = (label: string, title: string, side: 'left' | 'right' | 'top' | 'bottom', sign: 1 | -1): HTMLButtonElement =>
    button(label, () => editor.grow({ [side]: sign * growBy }), { title, className: `grow-${side}` });
  const amount = create('input', { type: 'number', min: '1', max: '200', value: String(growBy) });
  amount.addEventListener('change', () => {
    const value = Math.round(Number(amount.value));
    if (Number.isFinite(value) && value >= 1) growBy = Math.min(200, value);
    amount.value = String(growBy);
  });
  const district = editor.kind === 'district';
  const parts: HTMLElement[] = [
    // A Dzielnica has one area, named like it.
    ...(district
      ? []
      : [
          field('Nazwa', area.name, (name) => {
            if (name === '' || name.length > 80) return false;
            editor.apply(updateArea(editor.level, area.id, (current) => ({ ...current, name })));
            return true;
          }),
        ]),
    create('div', { className: 'pair' },
      numberField('Kolumny', columns, (value) => editor.apply(resizeArea(editor.level, area.id, value, editor.area.terrain.length))),
      numberField('Wiersze', rows, (value) => editor.apply(resizeArea(editor.level, area.id, editor.area.terrain[0]!.length, value))),
    ),
    create('h3', {}, 'Dodaj albo utnij z boku'),
    create('label', {}, create('span', {}, 'Kratek'), amount),
    create(
      'div',
      { className: 'grow' },
      grow('+ Góra', 'Dodaj wiersze u góry', 'top', 1),
      grow('− Góra', 'Utnij wiersze u góry', 'top', -1),
      grow('+ Lewo', 'Dodaj kolumny z lewej: obiekty przesuną się razem z Terenem', 'left', 1),
      grow('− Lewo', 'Utnij kolumny z lewej', 'left', -1),
      grow('+ Prawo', 'Dodaj kolumny z prawej', 'right', 1),
      grow('− Prawo', 'Utnij kolumny z prawej', 'right', -1),
      grow('+ Dół', 'Dodaj wiersze na dole: ziemia ciągnie się w dół', 'bottom', 1),
      grow('− Dół', 'Utnij wiersze na dole', 'bottom', -1),
    ),
  ];
  if (!editor.isMain) parts.push(button('Usuń pomieszczenie', () => editor.apply(removeRoom(editor.level, area.id))));
  return section(district ? 'Obszar' : editor.isMain ? 'Mapa główna' : 'Ukryte pomieszczenie', parts, `${columns}×${rows}`);
}

/** The Dzielnica's own settings, its Strefy and the walls between them. */
function districtSection(editor: Editor): HTMLElement {
  const { level } = editor;
  const { zones, walls } = checkDistrict(level);
  const nameOfZone = (id: string): string => zones.find((zone) => zone.id === id)?.name ?? id;
  const zoneList = zones.map(({ id, name, start }) => {
    const marker = level.main.objects.find((object) => object.id === id);
    const text = `${name}${start ? ' (startowa)' : ''}`;
    return marker ? button(text, () => editor.reveal(level.main.id, id), { className: 'link' }) : create('p', {}, text);
  });
  const wallList = walls
    .filter(({ between }) => between.length > 0)
    .map(({ blocks, between }) => button(`${between.map(nameOfZone).join(' ↔ ')} (${blocks.length} bl.)`, () => editor.reveal(level.main.id, blocks[0]!), { className: 'link' }));
  return section('Dzielnica', [
    field('Id', level.id, (id) => {
      if (!LEVEL_ID.test(id)) return false;
      editor.apply({ ...editor.level, id });
      return true;
    }),
    field('Nazwa', level.name, (name) => {
      if (name === '' || name.length > 80) return false;
      editor.apply(renameDistrict(editor.level, name));
      return true;
    }),
    pick('Motyw', level.theme ?? '', [['', 'akademia'], ...themes()], (theme) => {
      const { theme: _, ...rest } = editor.level;
      editor.apply(theme === '' ? rest : { ...rest, theme });
    }),
    checkField('Pokaż Strefy i problemy', editor.showZones, (on) => {
      editor.showZones = on;
      editor.select(editor.selection);
    }),
    create('h3', {}, 'Strefy'),
    ...(zoneList.length > 0 ? zoneList : [create('p', { className: 'hint' }, 'Postaw znacznik Strefy, żeby ją nazwać.')]),
    create('h3', {}, 'Ściany z Szarych bloków'),
    ...(wallList.length > 0 ? wallList : [create('p', { className: 'hint' }, 'Żadna ściana nie oddziela jeszcze Stref.')]),
    create('p', { className: 'hint' }, 'Kolor nad podłogą to Strefa, do której dojdą tam wampiry. Szare: wampiry nie dojdą. Czerwone: problem z listy na dole.'),
  ], level.id);
}

const ENTRY_LABELS: Record<EntryEnemy, string> = {
  vampling: LABELS.vampling,
  batling: LABELS.batling,
  vampire: LABELS.vampire,
  guardVampire: LABELS.guardVampire,
  clerkVampire: LABELS.clerkVampire,
  waterVampire: LABELS.waterVampire,
  hedgeVampire: LABELS.hedgeVampire,
  lightVampire: LABELS.lightVampire,
  specialVampire: LABELS.specialVampire,
};

const STATION_LABELS: Record<string, string> = { dadi: 'Dadi (Czosnek)', hulia: 'Hulia (Cebula, Zupa)', sovereign: 'Sovereign (Ulepszenia)', artist: 'Uliczny artysta (Hazard)', stanislaw: 'Pan Stanisław (Posiłki)' };

/** Settings of the objects only a Dzielnica has. */
function districtExtras(editor: Editor, object: LevelObject): HTMLElement[] {
  const mark = asDistrictObject(object);
  const change = (fields: Record<string, unknown>): void => editor.apply(setDistrictFields(editor.level, object.id, fields));
  if (mark.type === 'entry') {
    const chosen = new Set(mark.types ?? []);
    const boxes = ENTRY_ENEMIES.map((enemy) =>
      checkField(ENTRY_LABELS[enemy], chosen.has(enemy), (on) => {
        const next = ENTRY_ENEMIES.filter((other) => (other === enemy ? on : chosen.has(other)));
        change({ types: next.length === 0 ? undefined : next });
      }),
    );
    return [section('Wypuszcza', [...boxes, create('p', { className: 'hint' }, 'Nic nie zaznaczone: każdy typ z Fali.')], chosen.size === 0 ? 'wszystkie' : String(chosen.size))];
  }
  if (mark.type === 'station') {
    const options = STATION_NPCS.map((npc): Option => [npc, STATION_LABELS[npc]!]);
    return [create('div', { className: 'who' }, characterPicture(mark.npc), pick('Sprzedawca', mark.npc, options, (npc) => change({ npc })))];
  }
  if (mark.type === 'zone') {
    const zone = checkDistrict(editor.level).zones.find(({ id }) => id === mark.id);
    return [
      field('Nazwa w grze', mark.name, (name) => {
        if (name === '' || name.length > 80) return false;
        change({ name });
        return true;
      }),
      create('p', { className: 'hint' }, zone ? `${zone.start ? 'Strefa startowa. ' : ''}Odcinków podłogi: ${zone.segments.length}.` : 'Ten znacznik nie wyznacza Strefy: zobacz problemy na dole.'),
    ];
  }
  if (mark.type === 'bossArena') {
    const tiles = (to: number): Option[] => Array.from({ length: to }, (_, index): Option => [String(index + 1), String(index + 1)]);
    return [
      pick('Szerokość (kratki)', String(mark.width), tiles(60), (value) => change({ width: Number(value) })),
      pick('Wysokość (kratki)', String(mark.height), tiles(30), (value) => change({ height: Number(value) })),
    ];
  }
  return [];
}

function levelSection(editor: Editor): HTMLElement {
  const { level } = editor;
  return section('Poziom', [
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
    ...(level.prologue ? [checkField('Lomdi w sari (wstęp w Rangaloku)', level.sari === true, (sari) => editor.apply({ ...editor.level, sari }))] : []),
    checkField('Świat w kolorze (zawsze)', level.inColor === true, (inColor) => editor.apply({ ...editor.level, inColor })),
    checkField('Koty (Kosma i Roma idą za Lomdi)', level.cats === true, (on) => {
      const { cats: _, ...rest } = editor.level;
      editor.apply(on ? { ...rest, cats: true } : rest);
    }),
    ...processionFields(editor),
    linesField('Okrzyki wampirów (jeden w wierszu)', level.taunts ?? [], (taunts) => {
      const { taunts: _, ...rest } = editor.level;
      editor.apply(taunts.length === 0 ? rest : { ...rest, taunts });
    }),
    numberField(`Barwy Lomdi (0–${FULL_COLOR})`, level.heroineColor ?? FULL_COLOR, (value) =>
      editor.apply({ ...editor.level, heroineColor: Math.min(FULL_COLOR, Math.max(0, value)) }),
    ),
  ], level.id);
}

const DEFAULT_PROCESSION: ProcessionSettings = { choice: '', ahead: '', scene: '', time: 30, wreaths: 6 };

/** Pochód: whether the level is one, and its settings. */
function processionFields(editor: Editor): HTMLElement[] {
  const { procession } = editor.level;
  const toggle = checkField('Pochód (osłaniaj idących)', procession !== undefined, (on) => {
    const { procession: _, ...rest } = editor.level;
    editor.apply(on ? { ...rest, procession: DEFAULT_PROCESSION } : rest);
  });
  if (!procession) return [toggle];
  const change = (part: Partial<ProcessionSettings>): void => editor.apply({ ...editor.level, procession: { ...procession, ...part } });
  const numbers = (to: number, step: number): Option[] => Array.from({ length: Math.floor(to / step) + 1 }, (_, index): Option => [String(index * step), String(index * step)]);
  const answers = answerKeys(story).map(([key, text]): Option => [key, `${key}: ${quote(text, 40)}`]);
  return [
    toggle,
    pick('Scenka z wyborem', procession.scene, [['', 'Wybierz'], ...sceneOptions()], (scene) => change({ scene })),
    pick('Odpowiedź „przodem”', procession.choice === '' ? '' : `${procession.choice}/${procession.ahead}`, [['', 'Wybierz'], ...answers], (key) => {
      const [choice = '', ahead = ''] = key.split('/');
      change({ choice, ahead });
    }),
    pick('Zapas czasu (s)', String(procession.time), numbers(90, 5), (value) => change({ time: Number(value) })),
    pick('Wianki na cały Pochód', String(procession.wreaths), numbers(20, 1), (value) => change({ wreaths: Number(value) })),
  ];
}

function linesField(label: string, lines: readonly string[], commit: (lines: string[]) => void): HTMLElement {
  const text = create('textarea', { rows: 4, value: lines.join('\n') });
  text.addEventListener('change', () => commit(text.value.split('\n').map((line) => line.trim()).filter((line) => line !== '')));
  return create('label', { className: 'tall' }, create('span', {}, label), text);
}

function checkField(label: string, checked: boolean, commit: (checked: boolean) => void): HTMLElement {
  const box = create('input', { type: 'checkbox', checked });
  box.addEventListener('change', () => commit(box.checked));
  return create('label', {}, create('span', {}, label), box);
}

/** An option: its value, its text and, optionally, the group it is listed under. */
type Option = [value: string, text: string, group?: string];

function pick(label: string, value: string, options: Option[], commit: (value: string) => void): HTMLElement {
  const select = create('select');
  // A value missing from the list stays visible, so the problem can be seen.
  const known: Option[] = options.some(([id]) => id === value) ? options : [[value, value || 'Wybierz…'], ...options];
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const [id, text, group] of known) {
    const option = create('option', { value: id }, text);
    if (!group) {
      select.append(option);
      continue;
    }
    if (!groups.has(group)) {
      const node = create('optgroup', { label: group });
      groups.set(group, node);
      select.append(node);
    }
    groups.get(group)!.append(option);
  }
  select.value = value;
  select.addEventListener('change', () => commit(select.value));
  return create('label', {}, create('span', {}, label), select);
}

const themes = (): Option[] =>
  Object.keys(assets?.backgrounds ?? {})
    .filter((key) => key !== 'main' && key !== 'hiddenRoom' && !key.endsWith('-room'))
    .map((key) => [key, key]);

/** Scenes in the order of the story's chapters, Dadi's hints apart. */
function sceneOptions(): Option[] {
  const listed = new Set<string>();
  const options: Option[] = [];
  for (const { title: chapter, sections } of story.chapters ?? []) {
    for (const { title, scenes } of sections) {
      for (const id of scenes) {
        const scene = story.scenes[id];
        if (!scene || listed.has(id)) continue;
        listed.add(id);
        options.push([id, `${id}: ${scene.title}`, `${chapter} · ${title}`]);
      }
    }
  }
  for (const [id, { title }] of Object.entries(story.scenes)) {
    if (!listed.has(id)) options.push([id, `${id}: ${title}`, id.startsWith('dadi-') ? 'Podpowiedzi Dadi' : 'Inne scenki']);
  }
  return options;
}

const bookOptions = (): Option[] => Object.entries(story.books ?? {}).map(([id, { title }]): Option => [id, `${id}: ${title}`, 'Książki']);

const nameOf = (id: string): string => story.characters[id]?.name ?? id;

const quote = (text: string, length = 60): string => `„${text.length > length ? `${text.slice(0, length - 1)}…` : text}”`;

/** The first lines of a scene, so that it can be told apart without opening the story. */
function scenePreview(sceneId: string): HTMLElement | null {
  const scene = story.scenes[sceneId];
  if (!scene) return null;
  const line = (step: Step): string => {
    if ('speaker' in step) return `${nameOf(step.speaker)}: ${quote(step.text)}`;
    if ('narration' in step) return `(${step.narration})`;
    if ('choice' in step) return `Wybór Lomdi: ${step.options.length} odpowiedzi, Relacja z ${(Array.isArray(step.character) ? step.character : [step.character]).map(nameOf).join(', ')}`;
    if (isStage(step)) return `[${step.stage}${step.actor ? `: ${nameOf(step.actor)}` : ''}]`;
    return '';
  };
  const shown = scene.steps.slice(0, 4).map(line);
  const more = scene.steps.length - shown.length;
  const flags = [scene.ends ? 'kończy Poziom' : '', scene.over ? 'kończy grę' : ''].filter(Boolean).join(', ');
  return create(
    'div',
    { className: 'preview' },
    create('strong', {}, scene.title + (flags ? ` (${flags})` : '')),
    ...shown.map((text) => create('p', {}, text)),
    ...(more > 0 ? [create('p', { className: 'more' }, `…i jeszcze ${more}`)] : []),
  );
}

/** Other objects of the level that play the same scene: it is shown only once. */
function sharedScene(editor: Editor, object: LevelObject, sceneId: string): HTMLElement[] {
  if (sceneId === '') return [];
  const others = allAreas(editor.level).flatMap((area) =>
    area.objects
      .filter((other) => other.id !== object.id && 'sceneId' in other && other.sceneId === sceneId)
      .map((other) => button(`${LABELS[other.type]} ${other.id}`, () => editor.reveal(area.id, other.id), { className: 'link' })),
  );
  return others.length === 0 ? [] : [create('p', { className: 'uwaga' }, 'Ta scenka jest też w:'), ...others];
}

/** Says in words when the object is there. */
function conditionSummary({ after, until, liked, answered }: StoryConditions): string {
  const title = (id: string): string => story.scenes[id]?.title ?? story.books?.[id]?.title ?? id;
  const parts = [
    after ? `po „${title(after)}”` : '',
    until ? `do „${title(until)}”` : '',
    liked ? `gdy ${nameOf(liked)} lubi Lomdi` : '',
    answered ? `po odpowiedzi ${quote(answerKeys(story).find(([key]) => key === answered)?.[1] ?? answered, 30)}` : '',
  ].filter(Boolean);
  return parts.length === 0 ? 'zawsze' : parts.join(', ');
}

function characterPicture(characterId: string): HTMLElement {
  const url = context ? portraitOf(context.view, characterId) : null;
  const node = create('span', { className: 'portrait' });
  if (url) node.style.backgroundImage = `url(${url})`;
  return node;
}

function objectExtras(editor: Editor, object: LevelObject): HTMLElement[] {
  const { level, area } = editor;
  if (editor.kind === 'district' && object.type !== 'decor') return districtExtras(editor, object);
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
    return [create('label', {}, create('span', {}, 'Prowadzi do'), select), create('p', { className: 'hint' }, hint)];
  }
  if (object.type === 'vampire') {
    return [
      section('Punkty lądowania', [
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
      ], String(object.landingPoints.length)),
    ];
  }
  const parts: HTMLElement[] = [];
  const change = (part: Parameters<typeof setStory>[3]): void => editor.apply(setStory(editor.level, editor.area.id, object.id, part));
  if (object.type === 'npc' || object.type === 'bubble') {
    const characters = Object.entries(story.characters).map(([id, { name }]): Option => [id, `${name} (${id})`]);
    parts.push(create('div', { className: 'who' }, characterPicture(object.characterId), pick('Postać', object.characterId, characters, (characterId) => change({ characterId }))));
  }
  if (object.type === 'npc' || object.type === 'trigger') {
    const scenes = sceneOptions();
    if (object.type === 'npc') scenes.unshift(['', 'Nic nie mówi']);
    const preview = scenePreview(object.sceneId);
    parts.push(
      section(object.type === 'npc' ? 'Rozmowa' : 'Scenka', [
        pick('Scenka', object.sceneId, scenes, (sceneId) => change({ sceneId })),
        ...(preview ? [preview] : []),
        ...sharedScene(editor, object, object.sceneId),
      ], object.sceneId === '' ? 'brak' : object.sceneId),
    );
    if (object.type === 'npc') {
      const topics = object.topics ?? [];
      parts.push(
        section('Tematy do wyboru', [
          linesField('Scenka w wierszu, po niej warunki: po=, do=, lubi=, odp=', topics.map(topicLine), (lines) =>
            change({ topics: lines.flatMap((line) => parseTopic(line) ?? []) }),
          ),
        ], String(topics.length)),
      );
    }
  }
  if (object.type === 'bubble') {
    parts.push(section('Kwestie', [linesField('Jedna w wierszu, losowana', object.lines, (lines) => change({ lines }))], String(object.lines.length)));
  }
  if (object.type === 'book') {
    const books = Object.entries(story.books ?? {}).map(([id, { title }]): Option => [id, title]);
    parts.push(pick('Książka', object.bookId, books, (bookId) => change({ bookId })));
  }
  if (object.type === 'boss') {
    const checkpoints = editor.level.main.objects.filter(({ type }) => type === 'checkpoint').map(({ id }): Option => [id, id]);
    parts.push(pick('Checkpoint między fazami', object.checkpointId, [['', 'Wybierz'], ...checkpoints], (checkpointId) => change({ checkpointId })));
  }
  if (object.type === 'arena') {
    const characters = Object.entries(story.characters).map(([id, { name }]): Option => [id, `${name} (${id})`]);
    const scenes = (): Option[] => [['', 'Brak'], ...sceneOptions()];
    const numbers = (from: number, to: number, step = 1): Option[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => String(from + index * step)).map((value): Option => [value, value]);
    parts.push(
      create('div', { className: 'who' }, characterPicture(object.characterId), pick('Postać', object.characterId, characters, (characterId) => change({ characterId }))),
      pick('Szerokość (kratki)', String(object.width), numbers(8, 80, 2), (value) => change({ width: Number(value) })),
      pick('Trafienia', String(object.hits), numbers(2, 12), (value) => change({ hits: Number(value) })),
      pick('Tempo', String(object.pace ?? 1), [['0.75', 'Wolniej'], ['1', 'Zwykłe'], ['1.3', 'Szybciej'], ['1.6', 'Bardzo szybko']], (value) => change({ pace: Number(value) })),
      pick('Maska', object.masked ? 'yes' : 'no', [['yes', 'W masce'], ['no', 'Bez maski']], (value) => change({ masked: value === 'yes' })),
      section('Ataki', [linesField('Jeden w wierszu: scream, brushes, shield, burst, bat, hair', object.attacks, (attacks) => change({ attacks }))], String(object.attacks.length)),
      section('Scenki', [
        pick('Wejście', object.introScene, scenes(), (introScene) => change({ introScene })),
        pick('Ucieczka', object.fleeScene, scenes(), (fleeScene) => change({ fleeScene })),
      ], object.fleeScene || 'brak'),
    );
  }
  if (object.type === 'catnip') {
    parts.push(pick('Rodzaj', object.big ? 'yes' : 'no', [['no', 'Zwykła (czasem jest)'], ['yes', 'Duża (jest zawsze)']], (value) => change({ big: value === 'yes' })));
  }
  if (object.type === 'dybukBlock') {
    const tiles = Array.from({ length: MAX_DYBUK_RADIUS - MIN_DYBUK_RADIUS + 1 }, (_, index): Option => [String(MIN_DYBUK_RADIUS + index), String(MIN_DYBUK_RADIUS + index)]);
    parts.push(pick('Promień (kratki)', String(object.radius), tiles, (value) => change({ radius: Number(value) })));
  }
  if (object.type === 'stop') {
    const fallback = editor.level.procession;
    const numbers = (to: number, step: number): Option[] => [['', 'Jak w Poziomie'], ...Array.from({ length: Math.floor(to / step) + 1 }, (_, index): Option => [String(index * step), String(index * step)])];
    parts.push(
      pick(`Zapas czasu, s (Poziom: ${fallback?.time ?? '–'})`, object.time === undefined ? '' : String(object.time), numbers(90, 5), (value) => change({ time: value === '' ? NaN : Number(value) })),
    );
  }
  if (object.type === 'marcher') {
    const characters = Object.entries(story.characters).map(([id, { name }]): Option => [id, `${name} (${id})`]);
    parts.push(
      create('div', { className: 'who' }, ...(object.characterId ? [characterPicture(object.characterId)] : []), pick('Postać', object.characterId ?? '', [['', 'Mieszkaniec'], ...characters], (characterId) => change({ characterId }))),
      checkField('Nietykalny', object.untargetable === true, (untargetable) => change({ untargetable })),
      checkField('Kolorowy', object.colored === true, (colored) => change({ colored })),
    );
  }
  if (object.type === 'wave') {
    const stops = editor.level.main.objects.filter(({ type }) => type === 'stop').map(({ id }): Option => [id, id]);
    const seconds = (to: number): Option[] => Array.from({ length: to * 2 + 1 }, (_, index): Option => [String(index / 2), String(index / 2)]);
    parts.push(
      pick('Wampiry', object.enemy, WAVE_ENEMIES.map((enemy): Option => [enemy, LABELS[enemy]]), (enemy) => change({ enemy })),
      pick('Ile', String(object.count), Array.from({ length: 12 }, (_, index): Option => [String(index + 1), String(index + 1)]), (value) => change({ count: Number(value) })),
      pick('Pierwszy po (s)', String(object.delay), seconds(30), (value) => change({ delay: Number(value) })),
      pick('Kolejne co (s)', String(object.every), seconds(15), (value) => change({ every: Number(value) })),
      pick('Rusza z Przystanku', object.stopId ?? '', [['', 'Najbliższego z lewej'], ...stops], (stopId) => change({ stopId })),
    );
  }
  if (object.type === 'block') {
    const blocks = Object.entries(context?.view.allBlocks ?? {}).map(([id, { label, width, height }]): Option => [id, `${label} (${width}×${height})`]);
    parts.push(pick('Klocek', object.blockId, blocks, (blockId) => change({ blockId })));
  }
  if (object.type === 'decor') {
    const pictures = Object.keys(assets?.spritesheets ?? {})
      .filter((key) => LEVEL_ID.test(key) && key !== 'terrain' && !key.startsWith('terrain-') && !key.startsWith('texture-'))
      .map((key): Option => (key.startsWith('decor-') ? [key.slice('decor-'.length), key.slice('decor-'.length), 'Ozdoby'] : [key, key, 'Inne grafiki']));
    parts.push(pick('Wygląd', object.decorId, pictures, (decorId) => change({ decorId })));
    if (takesPicture(object.decorId) || object.image !== undefined) parts.push(pictureSection(object.image, (image) => change({ image })));
    if (takesText(object.decorId) || object.text !== undefined) parts.push(signSection(object.text ?? '', (text) => change({ text })));
  }
  if (CONDITIONAL.includes(object.type)) {
    const conditions = object as StoryConditions;
    const { after = '', until = '', liked = '', answered = '' } = conditions;
    const friends = Object.entries(story.characters).filter(([, { relation }]) => relation !== undefined).map(([id, { name }]): Option => [id, name]);
    const scenes = [...sceneOptions(), ...bookOptions()];
    const answers = answerKeys(story).map(([key, text]): Option => [key, `${key}: ${quote(text, 40)}`]);
    parts.push(
      section('Kiedy widoczna', [
        pick('Pojawia się po', after, [['', 'Od początku'], ...scenes], (after) => change({ after })),
        pick('Znika po', until, [['', 'Nie znika'], ...scenes], (until) => change({ until })),
        pick('Gdy lubi Lomdi', liked, [['', 'Zawsze'], ...friends], (liked) => change({ liked })),
        pick('Po Odpowiedzi', answered, [['', 'Każdej'], ...answers], (answered) => change({ answered })),
        create('p', { className: 'hint' }, '„Lubi” to Relacja co najmniej Życzliwa. Wszystkie warunki muszą być spełnione naraz.'),
      ], conditionSummary(conditions)),
    );
  }
  return parts;
}

/** Tabliczka: its text, a few short lines; an empty one leaves a blank board. */
function signSection(text: string, commit: (text: string) => void): HTMLElement {
  const area = create('textarea', { rows: MAX_SIGN_LINES, value: text });
  area.addEventListener('change', () => {
    const value = area.value.split('\n').map((line) => line.trim()).join('\n').trim();
    const problem = signProblem(value);
    if (problem) alert(`Tabliczka: ${problem}.`);
    else commit(value);
  });
  return section('Napis', [
    create('label', { className: 'tall' }, create('span', {}, 'Tekst'), area),
    create('p', { className: 'hint' }, `Do ${MAX_SIGN_LINES} linijek po ${MAX_SIGN_LINE} znaków, czcionką Dymków. Deska dopasowuje się do tekstu. Czyta się ją w biegu, bez Interakcji.`),
  ], text ? text.split('\n')[0]! : 'pusta');
}

/** Longest side of the next uploaded picture; kept between pictures, so a series comes out alike. */
let pictureSize: number = DEFAULT_PICTURE_SIZE;

/** Obraz z grafiką and Plakat: the uploaded picture, made small and kept in the level; an empty one is removed. */
function pictureSection(image: string | undefined, commit: (image: string) => void): HTMLElement {
  const input = create('input', { type: 'file', accept: 'image/*' });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const url = await shrinkUpload(file, pictureSize);
      if (url.length > MAX_PICTURE_URL) alert('Ta grafika jest za duża nawet po zmniejszeniu. Wybierz mniejszy rozmiar.');
      else commit(url);
    } catch {
      alert('Nie udało się wczytać tej grafiki. Spróbuj pliku PNG albo JPG.');
    }
  });
  const sizes = PICTURE_SIZES.map((size): Option => [String(size), `${size} px`]);
  return section('Grafika', [
    ...(image ? [create('img', { className: 'upload-preview', src: image, alt: 'Wgrana grafika' })] : []),
    pick('Dłuższy bok', String(pictureSize), sizes, (size) => (pictureSize = Number(size))),
    create('label', {}, create('span', {}, image ? 'Zmień grafikę' : 'Wgraj grafikę'), input),
    ...(image ? [button('Usuń grafikę', () => commit(''))] : []),
    create('p', { className: 'hint' }, 'Grafika zmniejsza się do wybranego rozmiaru i zapisuje w planszy; rama albo kartka plakatu dorysowuje się sama. W szarym świecie obraz jest szary, w kolorowym kolorowy. Żeby zmienić rozmiar, wgraj grafikę jeszcze raz.'),
  ], image ? 'wgrana' : 'brak');
}

export function findProblems(editor: Editor): { errors: string[]; warnings: string[] } {
  if (editor.kind === 'district') {
    // The file of a Dzielnica carries no pictures: an own Tekstura must be in the game already.
    const missing = assets ? (editor.level.textures ?? []).filter((id) => !assets!.textures[id]) : [];
    return { errors: checkDistrict(editor.level).errors, warnings: missing.map((id) => `Tekstury „${id}” nie ma w grze: Dzielnica jej nie przeniesie, najpierw dodaj ją razem z jakimś Poziomem.`) };
  }
  const { level, errors, warnings } = validateLevel(editor.level);
  if (level && story !== EMPTY_STORY) errors.push(...validateLevelStory(level, story));
  // Known once the pictures have loaded: the game's in the manifest, own ones on the server.
  if (level && assets && context) {
    const { allTextures, allBlocks } = context.view;
    for (const id of level.textures ?? []) if (!allTextures[id]) warnings.push(`Nie ma tekstury „${id}”: ani w grze, ani wśród własnych na serwerze.`);
    for (const id of blocksUsed(level)) if (!allBlocks[id]) warnings.push(`Nie ma Klocka „${id}”: ani w grze, ani wśród własnych na serwerze.`);
  }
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
    ...(problems.length > 0 ? problems : [create('p', { className: 'ok' }, editor.kind === 'district' ? 'Dzielnica jest poprawna.' : 'Plansza jest poprawna.')]),
  );
  const test = byId('test') as HTMLButtonElement;
  test.disabled = editor.kind === 'district';
  test.title = test.disabled ? 'Fale nie mają jeszcze trybu gry.' : '';
  (byId('undo') as HTMLButtonElement).disabled = !editor.canUndo;
  (byId('redo') as HTMLButtonElement).disabled = !editor.canRedo;
}
