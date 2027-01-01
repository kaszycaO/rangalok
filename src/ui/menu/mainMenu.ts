import type { RoomView } from '../../room/view';
import { create } from '../dom';
import { uiScale } from '../scale';
import { brushCount, button, icon, type IconName } from './kit';

export interface MainMenuSpec {
  view: RoomView;
  /** Only Multiplayer: the door leads there, and nothing of the Fabuła is shown. */
  storyLocked: boolean;
  /** Null without a save. */
  brushes: number | null;
  /** Where the game goes on, e.g. "Rozdz. I · Poziom 4"; null without a save: then the sign says "Zacznij". */
  whereNext: string | null;
  onContinue: () => void;
  onChapters: () => void;
  /** Multiplayer: for now only Fale, the waves for 1–6 players online. */
  onMultiplayer: () => void;
  onChronicle: () => void;
  onFurnish: () => void;
  /** Null without a save: there are no brushes to spend. */
  onShop: (() => void) | null;
  onNewGame: () => void;
  onAccount: () => void;
  /** Znajomi (§13 of Fale); with the number of requests waiting. */
  onFriends: () => void;
  friendRequests: number;
  onSettings: () => void;
}

const DOCK_KEY = 'garlic-girl:dock';
/** A phone keeps the room in sight, a computer keeps the menu at hand. */
const smallScreen = (): boolean => matchMedia('(max-height: 500px)').matches;

function dockOpen(): boolean {
  try {
    const stored = localStorage.getItem(DOCK_KEY);
    if (stored !== null) return stored === 'open';
  } catch {
    // Not remembered.
  }
  return !smallScreen();
}

function rememberDock(open: boolean): void {
  try {
    localStorage.setItem(DOCK_KEY, open ? 'open' : 'closed');
  } catch {
    // Opens as by default next time.
  }
}

function tile(name: IconName, text: string, onClick: () => void, className = ''): HTMLButtonElement {
  const node = create('button', { type: 'button', className: `tile ${className}` }, icon(name, 26), create('span', {}, text));
  node.addEventListener('click', onClick);
  return node;
}

/** Lomdi's room fills the screen; the door goes on with the game, the bar below opens everything else. */
export function mainMenu(spec: MainMenuSpec): HTMLElement {
  const { view } = spec;
  const title = create('h1', { id: 'screen-title', className: 'ui-logo' }, 'Rangalok');

  const goOn = spec.storyLocked ? spec.onMultiplayer : spec.onContinue;
  const signText = spec.storyLocked ? 'Graj' : spec.whereNext === null ? 'Zacznij' : 'Kontynuuj';
  const sign = create('button', { type: 'button', className: 'ui-main door-sign' }, create('b', {}, icon('next', 20), signText));
  sign.setAttribute('aria-label', signText);
  if (spec.whereNext !== null) sign.append(create('small', {}, spec.whereNext));
  sign.addEventListener('click', goOn);
  const ropes = create('div', { className: 'door-ropes' });
  ropes.setAttribute('aria-hidden', 'true');
  const door = create('button', { type: 'button', className: 'door-frame', tabIndex: -1 });
  door.setAttribute('aria-hidden', 'true');
  door.addEventListener('click', goOn);
  const heroine = create('div', { className: 'menu-heroine' });

  const corner = create(
    'div',
    { className: 'menu-corner' },
    ...(spec.brushes === null ? [] : [brushCount(spec.brushes)]),
    button(null, { icon: 'friends', label: spec.friendRequests > 0 ? `Znajomi, zaproszenia: ${spec.friendRequests}` : 'Znajomi', onClick: spec.onFriends, className: `square${spec.friendRequests > 0 ? ' badged' : ''}` }),
    button(null, { icon: 'account', label: 'Konto', onClick: spec.onAccount, className: 'square' }),
    button(null, { icon: 'settings', label: 'Ustawienia', onClick: spec.onSettings, className: 'square' }),
  );

  const nav = create(
    'nav',
    { id: 'dock', className: 'dock-bar' },
    ...(spec.storyLocked ? [] : [tile('chapters', 'Rozdziały', spec.onChapters), tile('chronicle', 'Kronika', spec.onChronicle), create('i', { className: 'dock-gap' })]),
    tile('furnish', 'Urządź', spec.onFurnish),
    ...(spec.onShop ? [tile('shop', 'Sklep', spec.onShop)] : []),
    create('i', { className: 'dock-gap' }),
    // Its own part: more modes than Fale will come, chosen in the Poczekalnia.
    tile('waves', 'Multiplayer', spec.onMultiplayer),
    ...(spec.storyLocked ? [] : [create('i', { className: 'dock-gap' }), tile('plus', 'Nowa gra', spec.onNewGame, 'quiet')]),
  );
  nav.setAttribute('aria-label', 'Menu gry');
  const tab = create('button', { type: 'button', className: 'dock-tab' }, icon('chevron', 16), create('span'));
  tab.setAttribute('aria-controls', 'dock');
  const dock = create('div', { className: 'dock' }, tab, nav);
  const setOpen = (open: boolean): void => {
    dock.classList.toggle('closed', !open);
    tab.setAttribute('aria-expanded', String(open));
    tab.lastElementChild!.textContent = open ? 'Schowaj' : 'Menu';
    nav.inert = !open;
  };
  setOpen(dockOpen());
  dock.addEventListener('transitionend', (event) => event.target === dock && dock.classList.remove('moving'));
  tab.addEventListener('click', () => {
    const open = dock.classList.contains('closed');
    dock.classList.add('moving');
    setOpen(open);
    rememberDock(open);
  });

  const root = create('div', { className: 'main-menu' }, door, ropes, sign, heroine, title, corner, dock);
  // The sign hangs over the door wherever the room puts it.
  const place = (): void => {
    if (!root.isConnected) {
      stop();
      return;
    }
    const scale = uiScale();
    const { left, top, width, height } = view.doorOnPage();
    root.style.setProperty('--door-left', `${left / scale}px`);
    root.style.setProperty('--door-top', `${top / scale}px`);
    root.style.setProperty('--door-width', `${width / scale}px`);
    root.style.setProperty('--door-height', `${height / scale}px`);
    // On a small screen the sign would reach under the title: it moves right, clear of it.
    root.style.removeProperty('--sign-shift');
    const logo = title.getBoundingClientRect();
    const board = sign.getBoundingClientRect();
    const gap = 12;
    if (board.left < logo.right + gap && board.top < logo.bottom + gap) root.style.setProperty('--sign-shift', `${(logo.right + gap - board.left) / scale}px`);
  };
  const stop = view.onDraw(place);
  requestAnimationFrame(place);
  sign.dataset['focus'] = '';
  return root;
}
