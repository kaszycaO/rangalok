import type { AssetManifest } from '../core/assets';
import { STATION_NPCS } from '../district/types';
import { decorSprite, npcSprite, OBJECTS, portraitSprite } from '../level/objects';
import type { ObjectType, OwnBlock, OwnTexture } from '../level/types';
import { LEVEL_ID } from '../level/validate';
import type { Story } from '../story/types';
import { create } from '../ui/dom';
import type { Editor } from './editor';
import { objectTypes } from './kinds';
import { CHARACTER_NOTES, DECOR_LABELS, LABELS } from './labels';
import type { Layer } from './operations';
import type { LibraryState, OwnKind } from './ownLibrary';
import type { Stamp } from './stamps';
import type { View } from './view';

/** The left panel: everything that can be put into a level, to search and choose from. */

type Group = 'objects' | 'characters' | 'decor' | 'pictures' | 'textures' | 'blocks' | 'stamps';

const GROUPS: [Group | 'all', string][] = [
  ['all', 'Wszystko'],
  ['objects', 'Obiekty'],
  ['characters', 'Postacie'],
  ['decor', 'Ozdoby'],
  ['textures', 'Tekstury'],
  ['blocks', 'Klocki'],
  ['stamps', 'Moje obiekty'],
];

const TITLES: Record<Group, string> = {
  objects: 'Obiekty gry',
  characters: 'Postacie',
  decor: 'Ozdoby',
  pictures: 'Inne grafiki jako ozdoby',
  textures: 'Tekstury',
  blocks: 'Klocki',
  stamps: 'Moje obiekty',
};

interface Entry {
  key: string;
  group: Group;
  label: string;
  note?: string;
  /** A sprite key, a data URL or a short sign. */
  picture: { sprite: string } | { url: string } | { sign: string };
  /** Small texture swatches are square tiles: a picture of the sheet. */
  swatch?: { url: string | null; inset: boolean };
  /** Why it cannot be used here, when it cannot. */
  blocked?: string;
  choose: () => void;
  chosen: () => boolean;
  remove?: () => void;
  rename?: () => void;
  /** Opens it in the pixel editor. */
  edit?: () => void;
}

export interface CatalogSources {
  assets: AssetManifest | null;
  story: Story;
  stamps: readonly Stamp[];
  onRemoveStamp: (stamp: Stamp) => void;
  onRenameStamp: (stamp: Stamp) => void;
  own: OwnCatalog;
}

/** Own Tekstury and Klocki of the server, and what may be done with them. */
export interface OwnCatalog {
  textures: Readonly<Record<string, OwnTexture>>;
  blocks: Readonly<Record<string, OwnBlock>>;
  admin: boolean;
  state: LibraryState;
  onDraw: (kind: OwnKind, id: string | null) => void;
  onRemove: (kind: OwnKind, id: string) => void;
}

/** Objects with their own entries elsewhere: every character, every decor, every Klocek and each seller of a Dzielnica. */
const GENERIC: string[] = ['npc', 'decor', 'block', 'station'];
const SIGNS: Partial<Record<string, string>> = { start: '▶', trigger: '🎬', bubble: '💬', arena: '⚔', wave: '≋', entry: '⇥', landing: '⤓', zone: '◎', bossArena: '⚔' };
const OBJECT_PICTURES: Partial<Record<string, string>> = { start: 'heroine' };
/** Who sells at a Stanowisko NPC of a Dzielnica. */
const STATION_NAMES: Record<string, string> = { dadi: 'Dadi', hulia: 'Hulia', sovereign: 'Sovereign', artist: 'Uliczny artysta', stanislaw: 'Pan Stanisław' };

let filter: Group | 'all' = 'all';
let query = '';
let built = '';
let entries: Entry[] = [];
/** What the last call was given: the search and the filters redraw with it. */
let latest: { editor: Editor; view: View; sources: CatalogSources } | null = null;

const redraw = (): void => {
  built = '';
  if (latest) renderCatalog(latest.editor, latest.view, latest.sources);
};

const normal = (text: string): string => text.toLocaleLowerCase('pl').normalize('NFD').replace(/\p{M}/gu, '');

function entriesFor(editor: Editor, view: View, { assets, story, stamps, onRemoveStamp, onRenameStamp, own }: CatalogSources): Entry[] {
  const list: Entry[] = [];
  const sheets = assets?.spritesheets ?? {};
  const place = (type: string, preset = {}) => () => editor.setTool(type, preset);
  const blocked = (type: string): string | undefined => (editor.isAllowed(type) ? undefined : 'Tylko na mapie głównej');

  for (const type of objectTypes(editor.kind)) {
    if (GENERIC.includes(type)) continue;
    const sprite = OBJECT_PICTURES[type] ?? editor.rules(type).sprite;
    list.push({
      key: `object:${type}`,
      group: 'objects',
      label: editor.rules(type).label,
      note: type,
      picture: sprite ? { sprite } : { sign: SIGNS[type] ?? '?' },
      blocked: blocked(type),
      choose: place(type),
      chosen: () => editor.tool === type,
    });
  }

  if (editor.kind === 'district') {
    for (const npc of STATION_NPCS) {
      list.push({
        key: `station:${npc}`,
        group: 'objects',
        label: `Stanowisko: ${STATION_NAMES[npc]}`,
        note: `station · ${npc}`,
        picture: { sprite: npcSprite(npc) },
        choose: place('station', { characterId: npc }),
        chosen: () => editor.tool === 'station' && editor.preset.characterId === npc,
      });
    }
  }

  // Everyone the story knows and the game can draw; a level may not name anyone else. A Dzielnica has only its sellers.
  const characters = new Map(Object.entries(story.characters).map(([id, { name }]) => [id, name]));
  const named = new Map<string, number>();
  for (const name of characters.values()) named.set(name, (named.get(name) ?? 0) + 1);
  for (const [id, name] of characters) {
    if (!sheets[npcSprite(id)] || editor.kind === 'district') continue;
    const number = /-(\d+)$/.exec(id)?.[1];
    const label = (named.get(name) ?? 0) > 1 && number ? `${name} ${number}` : name;
    list.push({
      key: `character:${id}`,
      group: 'characters',
      label,
      note: [id, CHARACTER_NOTES[id]].filter(Boolean).join(' · '),
      picture: { sprite: npcSprite(id) },
      choose: place('npc', { characterId: id }),
      chosen: () => editor.tool === 'npc' && editor.preset.characterId === id,
    });
  }

  const decor = (decorId: string, label: string, sprite: string, group: Group): Entry => ({
    key: `decor:${decorId}`,
    group,
    label,
    note: decorId,
    picture: { sprite },
    choose: place('decor', { decorId }),
    chosen: () => editor.tool === 'decor' && editor.preset.decorId === decorId,
  });
  const prefix = decorSprite('');
  for (const key of Object.keys(sheets).filter((sheet) => sheet.startsWith(prefix))) {
    const id = key.slice(prefix.length);
    list.push(decor(id, DECOR_LABELS[id] ?? id, key, 'decor'));
  }
  // Any other picture can stand in the scenery too; tile sheets are painted instead.
  const pictureLabel = (key: string): string => {
    const object = (Object.keys(OBJECTS) as ObjectType[]).find((type) => OBJECTS[type].sprite === key);
    if (object) return LABELS[object];
    const character = /^(npc|portrait)-(.+?)(-color)?$/.exec(key);
    if (character) {
      const name = story.characters[character[2]!]?.name ?? character[2]!;
      return `${character[1] === 'portrait' ? 'Portret: ' : ''}${name}${character[3] ? ' (w kolorze)' : ''}`;
    }
    return key;
  };
  for (const key of Object.keys(sheets)) {
    const tiles = key === 'terrain' || key.startsWith('terrain-') || key.startsWith('texture-') || key.startsWith('block-');
    if (tiles || key.startsWith(prefix) || !LEVEL_ID.test(key) || sheets[decorSprite(key)]) continue;
    list.push(decor(key, `${pictureLabel(key)} (ozdoba)`, key, 'pictures'));
  }

  list.push(...textureEntries(editor, view, assets, own));
  // A Dzielnica has no Klocki.
  if (editor.kind === 'level') list.push(...blockEntries(editor, view, own));

  for (const stamp of stamps) {
    list.push({
      key: `stamp:${stamp.id}`,
      group: 'stamps',
      label: stamp.name,
      note: `${stamp.terrain[0]?.length ?? 0}×${stamp.terrain.length}`,
      picture: stamp.picture ? { url: stamp.picture } : { sign: '▦' },
      choose: () => editor.useStamp(stamp),
      chosen: () => editor.tool === 'stamp' && editor.stamp?.id === stamp.id,
      remove: () => onRemoveStamp(stamp),
      rename: () => onRenameStamp(stamp),
    });
  }
  return list;
}

/** Textures of this level first, so that it stays consistent; then all the others, own ones among them. */
function textureEntries(editor: Editor, view: View, assets: AssetManifest | null, own: OwnCatalog): Entry[] {
  const { layer, level } = editor;
  const specs = view.allTextures;
  const theme = level.theme !== undefined && assets?.spritesheets[`terrain-${level.theme}`] ? `terrain-${level.theme}` : 'terrain';
  const file = (sheet: string): string | null => {
    const name = assets?.spritesheets[sheet]?.file;
    return name ? `../assets/${name}` : null;
  };
  const entry = (id: string | null, sheet: string, label: string, note: string, inset: boolean): Entry => ({
    key: `texture:${layer}:${id ?? ''}`,
    group: 'textures',
    label,
    note,
    picture: { sprite: sheet },
    swatch: { url: (id !== null ? own.textures[id]?.image : undefined) ?? file(sheet), inset },
    choose: () => editor.setTexture(id),
    chosen: () => editor.textures[layer] === id && ['paint', 'rectangle', 'erase'].includes(editor.tool),
    ...(id !== null && own.admin && own.textures[id] ? { edit: () => own.onDraw('texture', id), remove: () => own.onRemove('texture', id) } : {}),
  });
  const used = new Set(level.textures ?? []);
  const known = Object.keys(specs).sort((a, b) => Number(used.has(b)) - Number(used.has(a)));
  return [
    ...(layer === 'terrain' ? [entry(null, theme, 'Motyw planszy', 'w tej planszy', false)] : []),
    ...known.map((id) => entry(id, specs[id]!.sheet, specs[id]!.label, used.has(id) ? `w tej planszy · ${specs[id]!.group}` : specs[id]!.group, specs[id]!.inset === true)),
    ...(own.admin ? [drawEntry('textures', 'Nowa tekstura', () => own.onDraw('texture', null))] : []),
  ];
}

/** Klocki of the game and own ones. */
function blockEntries(editor: Editor, view: View, own: OwnCatalog): Entry[] {
  const blocked = editor.isAllowed('block') ? undefined : 'Tylko na mapie głównej';
  return [
    ...Object.entries(view.allBlocks).map(([id, { sheet, label, width, height }]): Entry => ({
      key: `block:${id}`,
      group: 'blocks',
      label,
      note: `${width}×${height} · ${id}`,
      picture: { sprite: sheet },
      blocked,
      choose: () => editor.setTool('block', { blockId: id }),
      chosen: () => editor.tool === 'block' && editor.preset.blockId === id,
      ...(own.admin && own.blocks[id] ? { edit: () => own.onDraw('block', id), remove: () => own.onRemove('block', id) } : {}),
    })),
    ...(own.admin ? [drawEntry('blocks', 'Nowy klocek', () => own.onDraw('block', null))] : []),
  ];
}

const drawEntry = (group: Group, label: string, choose: () => void): Entry => ({
  key: `draw:${group}`,
  group,
  label,
  note: 'narysuj w edytorze pikseli',
  picture: { sign: '+' },
  choose,
  chosen: () => false,
});

/** Why own ones cannot be drawn here, when they cannot. */
function ownHint(own: OwnCatalog, group: 'textures' | 'blocks'): string | null {
  const what = group === 'textures' ? 'tekstury' : 'klocki';
  if (own.state === 'loading') return null;
  if (own.state === 'signed-out') return `Własne ${what} są na serwerze: zaloguj się w grze, żeby ich używać; rysuje je admin.`;
  if (own.state === 'offline') return `Nie udało się połączyć z serwerem: własnych ${group === 'textures' ? 'tekstur' : 'klocków'} teraz nie widać.`;
  return own.admin ? null : `Własne ${what} rysuje admin; tutaj możesz ich używać.`;
}

const SWATCH = 40;

function tile(entry: Entry, view: View): HTMLElement {
  const picture = create('span', { className: 'picture' });
  const { picture: source } = entry;
  if (entry.swatch) {
    // The frame with every edge shows a window or a door whole; a wall is best seen from the inside.
    picture.classList.add('swatch');
    if (entry.swatch.url) picture.style.backgroundImage = `url(${entry.swatch.url})`;
    picture.style.backgroundPosition = `${entry.swatch.inset ? -15 * SWATCH : 0}px 0`;
  } else if ('sprite' in source) {
    const url = view.thumbnail(source.sprite, SWATCH);
    if (url) picture.style.backgroundImage = `url(${url})`;
    else picture.textContent = '…';
  } else if ('url' in source) {
    picture.style.backgroundImage = `url(${source.url})`;
  } else {
    picture.textContent = source.sign;
  }
  const choose = create('button', { type: 'button', className: 'entry', title: entry.blocked ?? [entry.label, entry.note].filter(Boolean).join(' · '), disabled: entry.blocked !== undefined });
  choose.setAttribute('aria-label', entry.label);
  choose.dataset['key'] = entry.key;
  choose.append(picture, create('span', { className: 'label' }, entry.label), ...(entry.note ? [create('span', { className: 'note' }, entry.note)] : []));
  choose.addEventListener('click', entry.choose);
  if (!entry.remove && !entry.rename && !entry.edit) return choose;
  const actions = create('span', { className: 'actions' });
  if (entry.edit) {
    const edit = create('button', { type: 'button', title: `Rysuj: ${entry.label}` }, '✎');
    edit.addEventListener('click', entry.edit);
    actions.append(edit);
  }
  if (entry.rename) {
    const rename = create('button', { type: 'button', title: `Zmień nazwę: ${entry.label}` }, '✎');
    rename.addEventListener('click', entry.rename);
    actions.append(rename);
  }
  if (entry.remove) {
    const remove = create('button', { type: 'button', title: `Usuń: ${entry.label}` }, '✕');
    remove.addEventListener('click', entry.remove);
    actions.append(remove);
  }
  return create('div', { className: 'with-actions' }, choose, actions);
}

/** Builds the panel once; later calls only mark what is chosen, unless what can be chosen has changed. */
export function renderCatalog(editor: Editor, view: View, sources: CatalogSources): void {
  latest = { editor, view, sources };
  const panel = document.getElementById('palette')!;
  if (!panel.querySelector('#catalog-search')) {
    const search = create('input', { id: 'catalog-search', type: 'search', placeholder: 'Szukaj: wampir, lampion, Dadi…' });
    search.setAttribute('aria-label', 'Szukaj w katalogu');
    search.addEventListener('input', () => {
      query = search.value;
      redraw();
    });
    const chips = create('div', { id: 'catalog-groups', className: 'chips' });
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', 'Rodzaj');
    for (const [group, label] of GROUPS) {
      const chip = create('button', { type: 'button' }, label);
      chip.dataset['group'] = group;
      chip.addEventListener('click', () => {
        filter = group;
        redraw();
      });
      chips.append(chip);
    }
    panel.replaceChildren(search, chips, create('div', { id: 'catalog-list' }));
  }
  for (const chip of panel.querySelectorAll<HTMLElement>('#catalog-groups button')) chip.setAttribute('aria-pressed', String(chip.dataset['group'] === filter));

  const signature = JSON.stringify([
    filter,
    query,
    editor.kind,
    editor.layer,
    editor.isMain,
    editor.level.theme,
    editor.level.textures,
    Object.keys(sources.assets?.spritesheets ?? {}).length,
    Object.keys(sources.story.characters).length,
    sources.stamps.map(({ id, name }) => id + name),
    view.hasSprite('heroine'),
    sources.own.admin,
    sources.own.state,
    Object.entries(view.allTextures).map(([id, { label }]) => id + label + (sources.own.textures[id]?.image.length ?? '')),
    Object.entries(view.allBlocks).map(([id, { label, sheet }]) => id + label + view.hasSprite(sheet) + (sources.own.blocks[id]?.image.length ?? '')),
  ]);
  const list = panel.querySelector<HTMLElement>('#catalog-list')!;
  if (signature !== built) {
    built = signature;
    entries = entriesFor(editor, view, sources);
    const words = normal(query).split(/\s+/).filter(Boolean);
    const shown = entries.filter(
      ({ group, label, note = '' }) =>
        (filter === 'all' || group === filter || (filter === 'decor' && group === 'pictures')) &&
        words.every((word) => normal(`${label} ${note} ${TITLES[group]}`).includes(word)),
    );
    const groups = [...new Set(shown.map(({ group }) => group))];
    const parts: HTMLElement[] = groups.flatMap((group) => [
      create('h2', {}, TITLES[group] + (group === 'textures' ? `: ${LAYER_NAMES[editor.layer]}` : '')),
      create('div', { className: `tiles ${group}` }, ...shown.filter((entry) => entry.group === group).map((entry) => tile(entry, view))),
      ...(group === 'textures' || group === 'blocks' ? [ownHint(sources.own, group)].filter((hint) => hint !== null).map((hint) => create('p', { className: 'hint' }, hint)) : []),
    ]);
    if (filter === 'blocks' && !groups.includes('blocks')) {
      const hint = ownHint(sources.own, 'blocks');
      parts.push(create('h2', {}, TITLES.blocks), create('p', { className: 'hint' }, hint ?? 'Nie ma jeszcze żadnego klocka.'));
    }
    if (filter === 'stamps' || (filter === 'all' && words.length === 0)) {
      if (!groups.includes('stamps')) parts.push(create('h2', {}, TITLES.stamps));
      parts.push(create('p', { className: 'hint' }, 'Zbuduj coś, wybierz „Zapisz jako obiekt” (O) i obrysuj to. Zapisane obiekty są tu, w każdej planszy.'));
    }
    if (shown.length === 0 && !(filter === 'blocks' && words.length === 0)) parts.push(create('p', { className: 'hint' }, 'Nic nie pasuje.'));
    list.replaceChildren(...parts);
  }
  for (const node of list.querySelectorAll<HTMLElement>('button.entry')) {
    const entry = entries.find(({ key }) => key === node.dataset['key']);
    node.setAttribute('aria-pressed', String(entry?.chosen() ?? false));
  }
}

export const LAYER_NAMES: Record<Layer, string> = { terrain: 'Teren', backdrop: 'Tło' };

/** The picture of a character for the inspector. */
export const portraitOf = (view: View, characterId: string): string | null =>
  view.thumbnail(portraitSprite(characterId), 48) ?? view.thumbnail(npcSprite(characterId), 48);
