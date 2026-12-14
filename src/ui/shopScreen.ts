import type { SaveData } from '../core/save';
import { levelOf } from '../core/perks';
import { MIRROR_ID } from '../core/powers';
import { DECOR, EQUIPMENT, levelId, type Equipment, type RoomItem } from '../room/catalog';
import { buy } from '../room/purchase';
import { previewWith, type RoomStore } from '../room/store';
import type { RoomView } from '../room/view';
import { create } from './dom';
import { brushCount, button, choice } from './menu/kit';
import type { Screens } from './screens';
import { characterItem, READY_IDS, readyOf } from '../sim/looks';
import { lookPreview } from '../fale/lookSheets';

export interface ShopParts {
  screens: Screens;
  room: RoomStore;
  view: RoomView;
  save: SaveData;
  write: (save: SaveData) => boolean;
  onBought: () => void;
  /** A colour is earned: the mirror that puts them out is for sale. */
  colors: boolean;
}

type Category = 'all' | 'gear' | 'wallpaper' | 'flooring' | 'furniture' | 'trinket' | 'characters';

const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'all', label: 'Wszystko' },
  { id: 'gear', label: 'Wyposażenie' },
  { id: 'wallpaper', label: 'Tapety' },
  { id: 'flooring', label: 'Podłogi' },
  { id: 'furniture', label: 'Meble' },
  { id: 'trinket', label: 'Drobiazgi' },
  { id: 'characters', label: 'Postacie' },
];

/** Ready characters of Fale for Pędzle (docs/Fale-multiplayer.md §2.2): kept by the account, like the Wystrój. */
const CHARACTERS = READY_IDS.flatMap((ready) => {
  const { name, unlock } = readyOf(ready);
  return unlock.kind === 'shop' ? [{ id: characterItem(ready), ready, title: name, price: unlock.price }] : [];
});
const FURNITURE = new Set(['bed', 'desk', 'director-chair', 'rug', 'easel', 'floor-lamp', MIRROR_ID]);

const WARES: readonly RoomItem[] = [...EQUIPMENT, ...DECOR];
const isGear = (item: RoomItem): item is Equipment => 'effect' in item;

const categoryOf = (item: RoomItem): Exclude<Category, 'all'> =>
  isGear(item) ? 'gear' : item.kind === 'furnishing' ? (FURNITURE.has(item.id) ? 'furniture' : 'trinket') : item.kind;
const categoryLabel = (item: RoomItem): string => CATEGORIES.find(({ id }) => id === categoryOf(item))!.label;

function preview(item: RoomItem): HTMLElement {
  if (item.kind === 'furnishing') {
    const image = create('span', { className: 'preview' });
    // Only the first frame of a sheet.
    image.style.backgroundImage = `url("assets/${item.image}")`;
    image.style.aspectRatio = `${item.width} / ${item.height}`;
    image.style.setProperty('--frames', String(item.width));
    return image;
  }
  const swatch = create('span', { className: 'preview swatch' });
  swatch.style.background = `repeating-linear-gradient(45deg, ${item.base} 0 8px, ${item.accent} 8px 16px)`;
  return swatch;
}

/** The name of the chosen thing, with the way out of its preview. */
function chosenRow(title: string, kind: string, close: () => void): HTMLElement {
  return create(
    'div',
    { className: 'chosen' },
    create('b', {}, title),
    create('span', {}, kind),
    button(null, { icon: 'close', label: 'Zamknij podgląd', onClick: close, className: 'square chosen-close' }),
  );
}

/** Bought and upgraded only in a game of Real mode; it works there while it stands in the room. */
function gearFooter(parts: ShopParts, item: Equipment, again: (text: string) => void, close: () => void): HTMLElement[] {
  const { room, save } = parts;
  const level = levelOf(item.id, (id) => room.owns(id));
  const next = item.levels[level];
  const real = save.mode === 'real';
  const left = save.brushes - (next?.price ?? 0);
  const steps = create(
    'ol',
    { className: 'gear-levels' },
    ...item.levels.map(({ text }, index) => create('li', { className: index < level ? 'got' : '' }, text)),
  );
  const label = next === undefined ? (item.levels.length > 1 ? 'Pełne ulepszenie' : 'Kupione') : level === 0 ? `Kup za ${next.price}` : `Ulepsz za ${next.price}`;
  const buyButton = button(label, {
    kind: 'main',
    disabled: next === undefined || !real || left < 0,
    onClick: () => {
      const bought = buy({ id: levelId(item.id, level + 1), price: next!.price }, save, room, parts.write) === 'bought';
      if (bought) parts.onBought();
      again(bought ? (level === 0 ? `Kupione! ${item.title} już stoi w twoim pokoju.` : `Ulepszone: ${item.title}, poziom ${level + 1}.`) : 'Nie udało się zapisać zakupu.');
    },
  });
  const placed = room.room.placed.some(({ id }) => id === item.id);
  const note =
    next !== undefined && !real
      ? 'Tylko w grze w Trybie Rzeczywistym.'
      : next !== undefined && left < 0
        ? `Brakuje ${-left} Pędzli.`
        : level > 0 && !placed
          ? 'Schowane: działa tylko, gdy stoi w pokoju.'
          : next !== undefined
            ? `Zostanie: ${left} Pędzli`
            : 'Działa w Trybie Rzeczywistym, gdy stoi w pokoju.';
  return [
    chosenRow(item.title, item.haunted ? 'Nawiedzone' : 'Wyposażenie', close),
    steps,
    create('div', { className: 'buy' }, buyButton, create('span', {}, note)),
  ];
}

/** The room stays in sight on the left: a chosen thing is shown in it before buying. */
export function showShop(parts: ShopParts, back: () => void, chosen: string | null = null, category: Category = 'all', message?: string): void {
  const { screens, room, view, save } = parts;
  const again = (id: string | null, text?: string): void => showShop(parts, back, id, category, text);
  const leave = (): void => {
    view.show(room.room);
    back();
  };
  const selected = WARES.find(({ id }) => id === chosen && (id !== MIRROR_ID || parts.colors)) ?? null;
  const close = (): void => again(null);
  const owns = (id: string): boolean => room.owns(id);
  view.show(selected && !room.owns(selected.id) ? previewWith(room.room, selected.id) : room.room, selected?.kind === 'furnishing' ? selected.id : null);

  const wares = WARES.filter(({ id }) => id !== MIRROR_ID || parts.colors);
  const character = CHARACTERS.find(({ id }) => id === chosen) ?? null;
  const characterItems = category === 'all' || category === 'characters' ? CHARACTERS.map((ware) => {
    const owned = room.owns(ware.id);
    const node = create(
      'button',
      { type: 'button', className: `ware character${owned ? ' owned' : ''}` },
      lookPreview({ kind: 'ready', id: ware.ready }, { scale: 2, still: true }),
      create('b', {}, ware.title),
      create('span', { className: 'price' }, ...(owned ? ['Kupione'] : [brushCount(ware.price)])),
    );
    node.setAttribute('aria-label', `${ware.title}, ${owned ? 'Kupione' : `Pędzle: ${ware.price}`}`);
    node.setAttribute('aria-pressed', String(ware.id === chosen));
    node.addEventListener('click', () => (ware.id === chosen ? close() : again(ware.id)));
    return node;
  }) : [];
  const items = wares.filter((item) => category === 'all' || categoryOf(item) === category).map((item) => {
    const owned = room.owns(item.id);
    const level = isGear(item) ? levelOf(item.id, owns) : 0;
    const next = isGear(item) ? item.levels[level] : undefined;
    const done = isGear(item) ? next === undefined : owned;
    const state = done ? (isGear(item) && item.levels.length > 1 ? 'Pełne' : 'Kupione') : null;
    const className = `ware${done ? ' owned' : ''}${isGear(item) ? (item.haunted ? ' gear haunted' : ' gear') : ''}`;
    const price = next?.price ?? item.price;
    const node = create(
      'button',
      { type: 'button', className },
      preview(item),
      create('b', {}, item.title),
      ...(isGear(item) && !item.haunted ? [create('small', { className: 'level' }, `Poz. ${level}/${item.levels.length}`)] : []),
      create('span', { className: 'price' }, ...(state ? [state] : [brushCount(price)])),
    );
    node.setAttribute('aria-label', `${item.title}, ${state ?? `Pędzle: ${price}`}`);
    node.setAttribute('aria-pressed', String(item.id === chosen));
    node.addEventListener('click', () => (item.id === chosen ? close() : again(item.id)));
    return node;
  });

  const footer = create('div', { className: 'shop-footer' });
  if (message) footer.append(create('p', { className: 'shop-message' }, message));
  if (selected && isGear(selected)) {
    footer.append(...gearFooter(parts, selected, (text) => again(selected.id, text), close));
  } else if (selected) {
    const owned = room.owns(selected.id);
    const left = save.brushes - selected.price;
    const buyButton = button(owned ? 'Kupione' : `Kup za ${selected.price}`, {
      kind: 'main',
      disabled: owned || left < 0,
      onClick: () => {
        const bought = buy(selected, save, room, parts.write) === 'bought';
        if (bought) parts.onBought();
        again(selected.id, bought ? `Kupione! ${selected.title} już stoi w twoim pokoju.` : 'Nie udało się zapisać zakupu.');
      },
    });
    const placed = room.room.placed.some(({ id }) => id === selected.id);
    const note = owned ? (selected.id === MIRROR_ID && !placed ? 'Schowane: moce działają.' : 'Już stoi w twoim pokoju.') : left < 0 ? `Brakuje ${-left} Pędzli.` : `Zostanie: ${left} Pędzli`;
    footer.append(
      chosenRow(selected.title, categoryLabel(selected), close),
      ...(selected.id === MIRROR_ID ? [create('p', { className: 'mirror-note' }, 'Póki stoi w pokoju, Lomdi gra bez mocy kolorów: szara jak na początku, bez Zrywu. Dalsze Rozdziały i tak zostawiają jej moce poprzednich. Schowaj je, a moce wrócą.')] : []),
      create('div', { className: 'buy' }, buyButton, create('span', {}, note)),
    );
  } else if (character) {
    const owned = room.owns(character.id);
    const left = save.brushes - character.price;
    const buyButton = button(owned ? 'Kupione' : `Kup za ${character.price}`, {
      kind: 'main',
      disabled: owned || left < 0,
      onClick: () => {
        const bought = buy(character, save, room, parts.write) === 'bought';
        if (bought) parts.onBought();
        again(character.id, bought ? `Kupione! ${character.title} czeka w Falach: Postać → Gotowe postacie.` : 'Nie udało się zapisać zakupu.');
      },
    });
    footer.append(
      chosenRow(character.title, 'Postać do Fal', close),
      create('div', { className: 'buy' }, lookPreview({ kind: 'ready', id: character.ready }, { scale: 3 }), buyButton, create('span', {}, owned ? 'Należy do twojego konta.' : left < 0 ? `Brakuje ${-left} Pędzli.` : `Zostanie: ${left} Pędzli`)),
    );
  } else if (!message) {
    footer.append(create('p', { className: 'faint' }, 'Wybierz rzecz, żeby zobaczyć ją w pokoju.'));
  }

  const heading = create('h1', { id: 'screen-title', className: 'ui-title' }, 'Sklep');
  const panel = create(
    'section',
    { className: 'shop-panel' },
    create('div', { className: 'ui-head' }, heading, brushCount(save.brushes), button(null, { icon: 'close', label: 'Zamknij', onClick: leave, className: 'ui-close' })),
    choice(CATEGORIES, category, (id) => showShop(parts, back, chosen, id), { label: 'Kategorie', className: 'categories' }),
    create('div', { className: 'wares' }, ...items, ...characterItems),
    footer,
  );
  const label = selected && !room.owns(selected.id) ? [create('p', { className: 'preview-label' }, `Podgląd: ${selected.title}`)] : [];
  screens.show({ id: 'shop', backdrop: 'menu', title: 'Sklep', buttons: [], onBack: selected ? close : leave, view: create('div', { className: 'shop-screen' }, panel, ...label) });
  const focus = panel.querySelector<HTMLElement>(chosen ? '.ware[aria-pressed="true"]' : '.categories [aria-selected="true"]');
  focus?.focus({ preventScroll: true });
}
