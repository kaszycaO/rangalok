/** The parts of the HUD that Fale and a Wyprawa share: plates of the team, news, tags over the world, big words. */
import { keyLabel, type KeyAction } from '../core/keys';
import type { TeamPlayer } from './TeamScene';
import { create } from '../ui/dom';
import { icon } from '../ui/menu/kit';
import type { ClassId } from '../sim/classes';
import { classMark, heartCount, hearts, playerColor, playerNumber, playerTag, uiIcon, type UiIcon } from './ui';
import { NewsQueue } from './newsQueue';

export interface TeamActions {
  /** With the place of the thumb when held on a touch screen. */
  onWheel: (thumb: { x: number; y: number } | null) => void;
  onMenu: () => void;
}

/** What gives way when tags meet: names of players and of Elitarne; the rest stays where it is. */
export type Yielding = 'player' | 'foe';

interface Tag {
  node: HTMLElement;
  key: string;
  seen: boolean;
  x: number;
  y: number;
  /** Its size when whole, in CSS px; 0 until it is measured. */
  width: number;
  height: number;
  yields: Yielding | null;
  /** In a crowd only the number of a player is left. */
  small: boolean;
}

/** Players this close together, in CSS px, show only their numbers; they get the rest back a little further apart. */
const CROWD = { players: 2, apart: 10, width: 24, height: 22 } as const;

export type ToastKind = 'good' | 'bad' | 'info' | 'plain';

const TOAST_TIME = 2800;


/** A part of the HUD drawn again only when what it shows has changed. */
export class Part {
  readonly node: HTMLElement;
  private key = '';
  constructor(node: HTMLElement) {
    this.node = node;
  }
  draw(key: string, build: () => (Node | string)[]): void {
    if (key === this.key) return;
    this.key = key;
    this.node.replaceChildren(...build());
  }
  clear(): void {
    this.draw('', () => []);
  }
}

/** A key on a plate, only where there is a keyboard. */
export const keyBadge = (action: KeyAction): HTMLElement => create('span', { className: 'fale-key fh-key' }, keyLabel(action));

/** How a button of an action looks: taken as the attack, no Czosnek for it, ready in its colour, recharging, working now, or not hers yet. */
export type SlotState = 'chosen' | 'empty' | 'plain' | 'red' | 'blue' | 'wait' | 'active' | 'none';

/**
 * A button of an action as it is on the keyboard (canvas „Przyciski akcji: wszystkie stany”): the name above, the key
 * below. It only shows; the key does it. `count` is what is left to wait or to last.
 */
export function actionSlot(name: string, action: KeyAction, picture: Node, state: SlotState, count = ''): HTMLElement {
  const box = create('span', { className: 'fh-slot-box' }, create('span', { className: 'fh-slot-picture' }, picture));
  if (state === 'wait') box.append(create('span', { className: 'fh-slot-shade' }));
  if (count) box.append(create('b', { className: 'fh-slot-count' }, count));
  if (state !== 'none') box.append(keyBadge(action));
  const slot = create('div', { className: `fh-slot ${state}` }, create('span', { className: 'fh-slot-name' }, name), box);
  slot.dataset['action'] = action;
  return slot;
}

export const divider = (): HTMLElement => create('span', { className: 'fh-divider', ariaHidden: 'true' });

/** A bar that empties: the time of a Powalenie, of a Przerwa. */
export function drain(part: number, className = ''): HTMLElement {
  const fill = create('span');
  fill.style.width = `${Math.round(Math.max(0, Math.min(1, part)) * 100)}%`;
  return create('span', { className: `fh-drain ${className}` }, fill);
}

/** Restarts a one-time animation on a node. */
export function replay(node: Element, className: string): void {
  node.classList.remove(className);
  void (node as HTMLElement).offsetWidth;
  node.classList.add(className);
}

/** Her own trouble, under her plate. */
export interface MyState {
  text: string;
  bar: number | null;
  kind: string;
  hint?: string;
}

export function drawState(part: Part, state: MyState | null): void {
  part.draw(JSON.stringify(state && { ...state, bar: state.bar === null ? null : Math.round(state.bar * 50) }), () =>
    state
      ? [
          create(
            'div',
            { className: `fh-state fale-plate ${state.kind}` },
            create('b', {}, state.text),
            ...(state.hint ? [create('span', {}, state.hint)] : []),
            ...(state.bar !== null ? [drain(state.bar)] : []),
          ),
        ]
      : [],
  );
}

/** A friend in the corner: how she is, and what she is doing. */
export interface MateRow {
  index: number;
  nick: string;
  classId: ClassId;
  hearts: number;
  maxHearts: number;
  standing: boolean;
  text: string;
  kind: string;
  bar?: number;
  ready?: boolean;
}

/** What a player has just signalled, as long as its Ping or emotka lasts. */
export interface Signalled {
  icon: UiIcon;
  text: string;
}

export function drawMateRows(part: Part, rows: readonly MateRow[], signals: ReadonlyMap<number, Signalled>): void {
  part.draw(JSON.stringify([rows, [...signals]]), () =>
    rows.map((row) => {
      const plate = create('div', { className: `fh-mate fale-plate ${row.kind}${row.standing && row.kind !== 'bad' ? ' well' : ''}`, title: row.nick });
      plate.style.setProperty('--player', playerColor(row.index));
      const top = create('div', { className: 'fh-mate-row' }, playerNumber(row.index), ...classMark(row.classId, 1), create('b', { className: 'fh-nick' }, row.nick));
      if (row.kind === 'bad') {
        // "DO WSKRZESZENIA · 15 s": a small phone has room for the seconds only.
        const [said = '', left] = row.text.split(' · ');
        top.append(uiIcon('help'), create('span', { className: 'fh-mate-text' }, create('span', { className: left ? 'fh-mate-said' : '' }, left ? `${said} · ` : said), left ?? ''));
      } else {
        if (row.standing) top.append(hearts(row.hearts, row.maxHearts, 1), create('b', { className: 'fh-heart-count', ariaHidden: 'true' }, `${heartCount(row.hearts)}/${row.maxHearts}`));
        if (row.text) top.append(create('span', { className: 'fh-mate-text' }, row.text));
        if (row.ready) top.append(uiIcon('check', { alt: 'Gotowe', className: 'fh-ready' }));
      }
      plate.append(top);
      if (row.bar !== undefined) plate.append(drain(row.bar));
      const signal = signals.get(row.index);
      if (signal) plate.append(create('div', { className: 'fh-mate-signal' }, uiIcon(signal.icon), signal.text));
      return plate;
    }),
  );
}

export abstract class TeamHud {
  readonly root = create('div', { className: 'fale-hud', hidden: true });
  protected readonly toasts = create('div', { className: 'fh-toasts', role: 'status' });
  /** The one thing picked up that is shown now, under the other news. */
  protected readonly find = create('div', { className: 'fh-toasts', role: 'status' });
  private readonly finds = new NewsQueue<HTMLElement>((node) => this.find.replaceChildren(...(node ? [node] : [])));
  protected readonly world = create('div', { className: 'fh-world' });
  protected readonly count = new Part(create('div', { className: 'fh-count' }));
  protected readonly wheelButton: HTMLButtonElement;
  protected readonly menuButton: HTMLButtonElement;
  /** Tags over the world by key, placed every frame; those not placed go. */
  private readonly tags = new Map<string, Tag>();
  /** By player, set by the scene in every frame. */
  signals: ReadonlyMap<number, Signalled> = new Map();
  private announce: { kicker: string; text: string; names: string; left: number } | null = null;

  constructor(actions: TeamActions) {
    this.wheelButton = create('button', { type: 'button', className: 'fh-button fh-wheel fale-plate' }, uiIcon('pin'), keyBadge('wheel'));
    this.wheelButton.setAttribute('aria-label', 'Pingi i emotki');
    // A thumb holds it and slides to a Ping; a mouse clicks it open.
    this.wheelButton.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') return;
      event.preventDefault();
      const box = this.wheelButton.getBoundingClientRect();
      actions.onWheel({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    });
    this.wheelButton.addEventListener('click', (event) => {
      if ((event as PointerEvent).pointerType === 'mouse' || event.detail === 0) actions.onWheel(null);
    });
    this.menuButton = create('button', { type: 'button', className: 'fh-button fale-plate' }, icon('pause', 20));
    this.menuButton.setAttribute('aria-label', 'Menu (mecz trwa dalej)');
    this.menuButton.addEventListener('click', actions.onMenu);
  }

  /** Into the page, once its parts are in. */
  protected attach(): void {
    // On a phone the plates of friends are only numbers and hearts: a tap shows the names for a moment.
    let hide = 0;
    this.root.querySelector('.fh-mates')?.addEventListener('click', ({ currentTarget }) => {
      const plates = currentTarget as HTMLElement;
      plates.classList.add('named');
      clearTimeout(hide);
      hide = window.setTimeout(() => plates.classList.remove('named'), 4000);
    });
    // Under the touch buttons and the menus, which come later in the page.
    const controls = document.getElementById('controls');
    if (controls) controls.before(this.root);
    else document.body.append(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    if (visible) return;
    this.toasts.replaceChildren();
    this.finds.clear();
    for (const { node } of this.tags.values()) node.remove();
    this.tags.clear();
    this.announce = null;
    this.count.clear();
  }

  /** The big words now, or nothing. */
  protected drawShout(delta: number): void {
    this.finds.update(performance.now());
    if (this.announce) {
      this.announce.left -= delta;
      const { kicker, text, names } = this.announce;
      if (this.announce.left <= 0) this.announce = null;
      else {
        this.count.draw(`shout-${kicker}-${text}`, () => [create('span', { className: 'fh-kicker fale-plate' }, kicker), create('span', { className: 'fh-big wave' }, text), ...(names ? [create('span', { className: 'fh-names fale-plate' }, names)] : [])]);
        return;
      }
    }
    this.count.clear();
  }

  /** Something picked up: smaller than other news and one at a time, the rest wait for their turn. */
  picked(text: string, kind: ToastKind, image: UiIcon | undefined, mine: boolean): void {
    this.finds.add(this.toastNode(text, `${kind} find`, image), mine);
  }

  private toastNode(text: string, kind: string, image?: UiIcon): HTMLElement {
    return create('div', { className: `fh-toast ${kind}` }, ...(image ? [uiIcon(image)] : []), text);
  }

  /** Short news under the Fala plate. */
  toast(text: string, kind: ToastKind = 'plain', image?: UiIcon): void {
    const node = this.toastNode(text, kind, image);
    this.toasts.prepend(node);
    while (this.toasts.childElementCount > 3) this.toasts.lastElementChild?.remove();
    setTimeout(() => node.remove(), TOAST_TIME);
  }

  /** Big words for a moment: a new Fala; `names` under them when there is more than one to name. */
  shout(kicker: string, text: string, names = ''): void {
    this.announce = { kicker, text, names, left: 1800 };
  }

  /** A Dymek over the world, looking like that of the story. */
  bubble(): HTMLElement {
    const node = create('div', { className: 'speech-bubble' });
    node.hidden = true;
    this.world.append(node);
    return node;
  }

  /** Starts a frame of tags over the world. */
  beginWorld(): void {
    for (const tag of this.tags.values()) tag.seen = false;
  }

  /** A tag at a place on the screen, in CSS px; built again only when `key` changes. One that yields makes room for the others. */
  tag(id: string, x: number, y: number, key: string, build: () => HTMLElement, yields: Yielding | null = null): void {
    let tag = this.tags.get(id);
    if (!tag) {
      tag = { node: create('div', { className: 'fh-tag' }), key: '', seen: true, x, y, width: 0, height: 0, yields, small: false };
      this.world.append(tag.node);
      this.tags.set(id, tag);
    }
    tag.seen = true;
    if (tag.key !== key) {
      tag.key = key;
      tag.node.replaceChildren(build());
      tag.width = 0;
    }
    tag.x = Math.round(x);
    tag.y = Math.round(y);
  }

  endWorld(): void {
    for (const [id, tag] of this.tags) {
      if (tag.seen) continue;
      tag.node.remove();
      this.tags.delete(id);
    }
    this.settle();
  }

  /** Puts every tag in its place: names that would lie over each other go one above the other, in a crowd only numbers stay. */
  private settle(): void {
    const tags = [...this.tags.values()];
    const yielding = tags.filter(({ yields }) => yields !== null);
    for (const tag of yielding.length > 0 ? tags : []) {
      if (tag.width > 0) continue;
      tag.node.classList.remove('small');
      const inside = tag.node.firstElementChild as HTMLElement | null;
      // Of the tag and not of what is in it, which has a scale of its own.
      tag.width = inside ? tag.node.offsetWidth : 0;
      tag.height = inside ? tag.node.offsetHeight : 0;
      tag.node.classList.toggle('small', tag.small);
    }
    const meet = (a: Tag, b: Tag, apart: number): boolean => Math.abs(a.x - b.x) < (a.width + b.width) / 2 + apart && Math.abs(a.y - b.y) < (a.height + b.height) / 2 + apart;
    const players = yielding.filter(({ yields }) => yields === 'player');
    for (const tag of players) {
      const small = players.filter((other) => other !== tag && meet(tag, other, tag.small ? CROWD.apart : 0)).length >= CROWD.players;
      if (small === tag.small) continue;
      tag.small = small;
      tag.node.classList.toggle('small', small);
    }
    const placed: { left: number; right: number; top: number; bottom: number }[] = [];
    const put = (tag: Tag): void => {
      const width = tag.small ? CROWD.width : tag.width;
      const height = tag.small ? CROWD.height : tag.height;
      const [left, right] = [tag.x - width / 2, tag.x + width / 2];
      let y = tag.y;
      if (tag.yields !== null) {
        for (let tries = 0; tries < 12; tries++) {
          const under = placed.find((box) => left < box.right && right > box.left && y - height < box.bottom && y > box.top);
          if (!under) break;
          y = under.top - 2;
        }
      }
      placed.push({ left, right, top: y - height, bottom: y });
      tag.node.style.transform = `translate(${tag.x}px, ${Math.round(y)}px)`;
    };
    for (const tag of tags) if (tag.yields === null) put(tag);
    for (const tag of players) put(tag);
    for (const tag of yielding) if (tag.yields === 'foe') put(tag);
  }
}

/** The tag over another player: number, nick, hearts or the time to revive her. */
export function playerLabel(index: number, player: TeamPlayer): HTMLElement {
  const node = create('div', { className: 'fh-player' }, playerTag(index, player.nick, player.classId));
  if (player.away > 0) node.append(create('span', { className: 'fh-player-note' }, `poza grą · ${Math.ceil(player.away / 1000)} s`));
  else if (player.state === 'downed') node.append(create('span', { className: 'fh-player-note bad' }, player.rising ? 'Cebula' : `${Math.ceil(player.downedLeft / 1000)} s`));
  else node.append(hearts(player.hearts, player.maxHearts, 1));
  return node;
}
