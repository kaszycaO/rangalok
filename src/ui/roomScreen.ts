import { finish, furnishing, surfacesOf, type Finish, type Furnishing } from '../room/catalog';
import type { Point } from '../room/projection';
import type { RoomStore } from '../room/store';
import type { RoomView } from '../room/view';
import { create } from './dom';
import { button, icon } from './menu/kit';
import type { Screens } from './screens';

export interface RoomParts {
  screens: Screens;
  store: RoomStore;
  view: RoomView;
  /** Null without a save: there is nothing to buy with. */
  onShop: (() => void) | null;
}

const STEP = 6;
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] };

function picture(item: Furnishing | Finish): HTMLElement {
  if (item.kind === 'furnishing') {
    const image = create('span', { className: 'preview' });
    image.style.backgroundImage = `url("assets/${item.image}")`;
    image.style.aspectRatio = `${item.width} / ${item.height}`;
    image.style.setProperty('--ratio', String(item.width / item.height));
    return image;
  }
  const swatch = create('span', { className: 'preview swatch' });
  swatch.style.background = `repeating-linear-gradient(45deg, ${item.base} 0 8px, ${item.accent} 8px 16px)`;
  return swatch;
}

/** Furnishing the room: things are dragged, or chosen and moved with arrows; put-away things wait in a full-screen box. */
export function showRoom(parts: RoomParts, back: () => void, chosen: string | null = null): void {
  const { screens, store, view } = parts;
  let selected = chosen;
  let drag: { pointer: number; offset: Point } | null = null;

  const leave = (): void => {
    view.show(store.room);
    back();
  };
  const stage = create('div', { className: 'stage' });
  const name = create('span', { className: 'name' });
  const toolbar = create(
    'div',
    { className: 'thing-tools' },
    name,
    button(null, { icon: 'back', label: 'Przesuń w lewo', onClick: () => nudge(-STEP, 0) }),
    button(null, { icon: 'next', label: 'Przesuń w prawo', onClick: () => nudge(STEP, 0) }),
    button('Schowaj', {
      onClick: () => {
        if (selected === null) return;
        store.hide(selected);
        select(null);
      },
    }),
  );
  toolbar.setAttribute('role', 'toolbar');
  const hint = create('p', { className: 'hint' }, 'Przeciągnij rzecz albo zaznacz ją i ', ...['←', '→', '↑', '↓'].map((key) => create('kbd', {}, key)));
  const heading = create('h1', { id: 'screen-title', className: 'furnishing-plate' }, icon('furnish', 20), 'URZĄDZASZ POKÓJ');
  const top = create(
    'div',
    { className: 'furnish-top' },
    heading,
    hint,
    create(
      'div',
      { className: 'end' },
      ...(parts.onShop ? [button('Sklep', { icon: 'shop', onClick: () => (view.show(store.room), parts.onShop!()) })] : []),
      button('Gotowe', { kind: 'main', icon: 'check', onClick: leave }),
    ),
  );
  // Put-away things wait in a full-screen box, so the tray never covers the room.
  let stashOpen = false;
  const stashButton = button('', { icon: 'plus', className: 'stash-open', onClick: () => openStash(true) });
  const stash = create('section', { className: 'stash' });
  stash.setAttribute('role', 'dialog');
  stash.setAttribute('aria-label', 'Schowane rzeczy');
  stash.hidden = true;

  const openStash = (open: boolean): void => {
    stashOpen = open;
    stash.hidden = !open;
    stashButton.hidden = open;
    top.inert = open;
    toolbar.inert = open;
    if (open) {
      fillStash();
      stash.querySelector<HTMLElement>('.slot, .ui-dark')?.focus({ preventScroll: true });
    } else {
      stashButton.focus({ preventScroll: true });
    }
  };

  const fillStash = (): void => {
    const { room } = store;
    const things = store.stored.map((item) => {
      const node = create('button', { type: 'button', className: 'slot' }, picture(item), create('span', {}, item.title));
      node.setAttribute('aria-label', `${item.title}: wyjmij do pokoju`);
      node.addEventListener('click', () => {
        store.put(item.id);
        openStash(false);
        select(item.id);
      });
      return node;
    });
    const finishes = room.owned.map(finish).filter((item) => item !== null).map((item) => {
      const used = room[item.kind] === item.id;
      const node = create('button', { type: 'button', className: `slot${used ? ' used' : ''}` }, picture(item), create('span', {}, item.title));
      node.setAttribute('aria-pressed', String(used));
      node.setAttribute('aria-label', `${item.title}: ${used ? 'zdejmij' : 'użyj'}`);
      node.addEventListener('click', () => {
        if (used) store.clear(item.kind);
        else store.put(item.id);
        openStash(false);
        update();
      });
      return node;
    });
    const empty = things.length === 0 ? [create('p', { className: 'empty' }, room.owned.length === 0 ? 'Pokój jest jeszcze pusty.' : 'Wszystko stoi w pokoju.')] : [];
    const more = parts.onShop ? [button('Kup więcej', { icon: 'shop', onClick: () => (view.show(store.room), parts.onShop!()) })] : [];
    stash.replaceChildren(
      create(
        'div',
        { className: 'stash-head' },
        button('Wróć', { icon: 'back', onClick: () => openStash(false) }),
        create('h2', {}, 'SCHOWANE'),
        create('span', { className: 'faint' }, 'Stuknij rzecz, żeby postawić ją w pokoju.'),
        ...more,
      ),
      create(
        'div',
        { className: 'stash-body' },
        create('div', { className: 'stash-grid' }, ...things, ...empty),
        ...(finishes.length > 0 ? [create('h3', {}, 'Tapety i podłogi'), create('div', { className: 'stash-grid' }, ...finishes)] : []),
      ),
    );
  };
  const countStash = (): void => {
    const count = store.stored.length;
    stashButton.replaceChildren(icon('plus', 20), create('span', {}, count > 0 ? `Schowane · ${count}` : 'Schowane'));
    stashButton.setAttribute('aria-label', `Schowane: ${count}`);
  };

  const place = (): void => {
    const box = selected === null ? null : view.boundsOnPage(selected);
    toolbar.hidden = box === null;
    if (!box) return;
    name.textContent = furnishing(selected!)?.title ?? '';
    const { width, height } = toolbar.getBoundingClientRect();
    const left = Math.min(window.innerWidth - width - 8, Math.max(8, box.left + box.width / 2 - width / 2));
    // Above the thing, or below it when there is no room above.
    const above = box.top - height - 12;
    toolbar.style.left = `${left}px`;
    toolbar.style.top = `${above >= 70 ? above : Math.min(window.innerHeight - height - 8, box.top + box.height + 12)}px`;
  };
  const update = (): void => {
    view.show(store.room, selected);
    countStash();
    place();
  };
  const select = (id: string | null): void => {
    selected = id;
    if (id !== null) {
      store.raise(id);
      store.write();
    }
    update();
  };
  // Where it is seen: a spot saved too near an edge is drawn moved in.
  const anchor = (id: string): Point => view.projection.toScreen(view.fit(store.room.placed.find((placed) => placed.id === id)!, furnishing(id)!));
  const moveTo = (id: string, point: Point): void => {
    const item = furnishing(id)!;
    const allowed = surfacesOf(item.placement);
    store.move(id, view.fit(view.projection.toSpot(point, view.projection.surfaceAt(point, allowed)), item));
    view.show(store.room, selected);
    place();
  };
  const nudge = (dx: number, dy: number): void => {
    if (selected === null) return;
    const { x, y } = anchor(selected);
    moveTo(selected, { x: x + dx, y: y + dy });
    store.write();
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

  const root = create('div', { className: 'furnish' }, stage, top, toolbar, stashButton, stash);
  screens.show({
    id: 'room',
    title: 'Urządź pokój',
    backdrop: 'menu',
    buttons: [],
    view: root,
    onBack: () => (stashOpen ? openStash(false) : selected === null ? leave() : select(null)),
    onKey: (event) => {
      const step = ARROWS[event.code];
      if (!step || stashOpen) return false;
      // Without a choice the arrows choose the bottom thing first.
      if (selected === null) select(store.room.placed[0]?.id ?? null);
      else nudge(...step);
      return true;
    },
  });
  update();
}
