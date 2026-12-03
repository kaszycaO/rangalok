import { finish, furnishing, surfacesOf } from '../room/catalog';
import type { Point } from '../room/projection';
import type { RoomStore } from '../room/store';
import type { RoomView } from '../room/view';
import { create } from './dom';
import type { ScreenButton, Screens } from './screens';

export interface RoomParts {
  screens: Screens;
  store: RoomStore;
  view: RoomView;
}

const STEP = 6;
const ON_PAGE = 6;

/** The room without the menu: things are dragged, or chosen and moved with arrows. */
export function showRoom(parts: RoomParts, back: () => void, chosen: string | null = null): void {
  const { screens, store, view } = parts;
  let selected = chosen;
  let drag: { pointer: number; offset: Point } | null = null;

  const hint = create('p', { className: 'hint' });
  const stage = create('div', { className: 'stage' });
  const tool = (label: string, onSelect: () => void): HTMLButtonElement => {
    const node = create('button', { type: 'button' }, label);
    node.addEventListener('click', onSelect);
    return node;
  };
  const leave = (): void => {
    view.show(store.room);
    back();
  };
  const hide = tool('Schowaj', () => {
    if (selected === null) return;
    store.hide(selected);
    select(null);
    things.focus();
  });
  const next = tool('Wybierz', () => {
    const ids = store.room.placed.map(({ id }) => id);
    // Choosing raises a thing, so the bottom one comes next.
    select(ids[0] ?? null);
  });
  const things = tool('Rzeczy', () => showThings(parts, () => showRoom(parts, back), (id) => showRoom(parts, back, id)));

  const select = (id: string | null): void => {
    selected = id;
    if (id !== null) {
      store.raise(id);
      store.write();
    }
    update();
  };
  const update = (): void => {
    const { room } = store;
    const item = selected === null ? null : furnishing(selected);
    hide.disabled = !item;
    next.disabled = room.placed.length === 0;
    hint.textContent = item ? item.title : room.owned.length === 0 ? 'Pokój jest jeszcze pusty.' : 'Przeciągnij rzecz, żeby ją przestawić.';
    view.show(room, selected);
  };
  const anchor = (id: string): Point => view.projection.toScreen(store.room.placed.find((placed) => placed.id === id)!);
  const moveTo = (id: string, point: Point): void => {
    const allowed = surfacesOf(furnishing(id)!.placement);
    store.move(id, view.projection.toSpot(point, view.projection.surfaceAt(point, allowed)));
    update();
  };

  stage.addEventListener('pointerdown', (event) => {
    if (drag) return;
    const point = view.fromPage(event.clientX, event.clientY);
    select(view.at(point));
    if (selected === null) return;
    const from = anchor(selected);
    drag = { pointer: event.pointerId, offset: { x: from.x - point.x, y: from.y - point.y } };
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', (event) => {
    if (drag?.pointer !== event.pointerId || selected === null) return;
    const point = view.fromPage(event.clientX, event.clientY);
    moveTo(selected, { x: point.x + drag.offset.x, y: point.y + drag.offset.y });
  });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    stage.addEventListener(type, (event) => {
      if (drag?.pointer !== event.pointerId) return;
      drag = null;
      store.write();
    });
  }

  const body = create('div', { className: 'room' }, stage, hint, create('div', { className: 'tools' }, tool('Wróć', leave), things, next, hide));
  body.addEventListener('keydown', (event) => {
    if (selected === null) return;
    const step = ({ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] } as Record<string, [number, number]>)[event.code];
    if (!step && event.code !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (!step) {
      select(null);
      return;
    }
    const { x, y } = anchor(selected);
    moveTo(selected, { x: x + step[0], y: y + step[1] });
    store.write();
  });
  screens.show({ id: 'room', title: 'Mój pokój', body, backdrop: 'menu', onBack: leave, buttons: [] });
  update();
}

/** What is in the box, and the walls and floors to choose from. */
function showThings(parts: RoomParts, back: () => void, placed: (id: string) => void, index = 0): void {
  const { screens, store } = parts;
  const { room } = store;
  const all: ScreenButton[] = [
    ...store.stored.map(({ id, title }): ScreenButton => ({
      label: title,
      hint: 'Wyjmij',
      onSelect: () => {
        store.put(id);
        placed(id);
      },
    })),
    ...room.owned.map(finish).filter((item) => item !== null).map(({ id, title, kind }): ScreenButton => {
      const used = room[kind] === id;
      return {
        label: title,
        hint: used ? 'Zdejmij' : 'Użyj',
        onSelect: () => {
          if (used) store.clear(kind);
          else store.put(id);
          back();
        },
      };
    }),
  ];
  const pages = Math.max(1, Math.ceil(all.length / ON_PAGE));
  const turn = (to: number): void => showThings(parts, back, placed, to);
  screens.show({
    id: 'collection',
    title: 'Rzeczy',
    text: [all.length === 0 ? 'Nic tu nie ma.' : `W pudełku: ${store.stored.length}`],
    backdrop: 'menu',
    onBack: back,
    buttons: all.slice(index * ON_PAGE, (index + 1) * ON_PAGE),
    footer: [
      { label: 'Wróć', onSelect: back },
      { label: 'Poprzednia', disabled: index === 0, onSelect: () => turn(index - 1) },
      { label: `${index + 1} / ${pages}`, disabled: true },
      { label: 'Następna', disabled: index >= pages - 1, onSelect: () => turn(index + 1) },
    ],
  });
}
