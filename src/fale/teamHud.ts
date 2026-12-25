/** The parts of the HUD that Fale and a Wyprawa share: plates of the team, news, tags over the world, big words. */
import { keyLabel, type KeyAction } from '../core/keys';
import type { TeamPlayer } from './TeamScene';
import { create } from '../ui/dom';
import { icon } from '../ui/menu/kit';
import type { ClassId } from '../sim/classes';
import { classMark, hearts, playerColor, playerNumber, playerTag, uiIcon, type UiIcon } from './ui';

export interface TeamActions {
  /** With the place of the thumb when held on a touch screen. */
  onWheel: (thumb: { x: number; y: number } | null) => void;
  onMenu: () => void;
}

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
      const plate = create('div', { className: `fh-mate fale-plate ${row.kind}` });
      plate.style.setProperty('--player', playerColor(row.index));
      const top = create('div', { className: 'fh-mate-row' }, playerNumber(row.index), ...classMark(row.classId, 1), create('b', { className: 'fh-nick' }, row.nick));
      if (row.kind === 'bad') top.append(uiIcon('help'), create('span', { className: 'fh-mate-text' }, row.text));
      else {
        if (row.standing) top.append(hearts(row.hearts, row.maxHearts, 1));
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
  protected readonly world = create('div', { className: 'fh-world' });
  protected readonly edges = create('div', { className: 'fh-edges' });
  protected readonly count = new Part(create('div', { className: 'fh-count' }));
  protected readonly wheelButton: HTMLButtonElement;
  protected readonly menuButton: HTMLButtonElement;
  /** Tags over the world by key, placed every frame; those not placed go. */
  private readonly tags = new Map<string, { node: HTMLElement; key: string; seen: boolean }>();
  /** By player, set by the scene in every frame. */
  signals: ReadonlyMap<number, Signalled> = new Map();
  private announce: { kicker: string; text: string; left: number } | null = null;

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
    // Under the touch buttons and the menus, which come later in the page.
    const controls = document.getElementById('controls');
    if (controls) controls.before(this.root);
    else document.body.append(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    if (visible) return;
    this.toasts.replaceChildren();
    for (const { node } of this.tags.values()) node.remove();
    this.tags.clear();
    this.edges.replaceChildren();
    this.announce = null;
    this.count.clear();
  }

  /** The big words now, or nothing. */
  protected drawShout(delta: number): void {
    if (this.announce) {
      this.announce.left -= delta;
      const { kicker, text } = this.announce;
      if (this.announce.left <= 0) this.announce = null;
      else {
        this.count.draw(`shout-${kicker}-${text}`, () => [create('span', { className: 'fh-kicker fale-plate' }, kicker), create('span', { className: 'fh-big wave' }, text)]);
        return;
      }
    }
    this.count.clear();
  }

  /** Short news under the Fala plate. */
  toast(text: string, kind: ToastKind = 'plain', image?: UiIcon): void {
    const node = create('div', { className: `fh-toast ${kind}` }, ...(image ? [uiIcon(image)] : []), text);
    this.toasts.prepend(node);
    while (this.toasts.childElementCount > 3) this.toasts.lastElementChild?.remove();
    setTimeout(() => node.remove(), TOAST_TIME);
  }

  /** Big words in the middle for a moment: a new Fala. */
  shout(kicker: string, text: string): void {
    this.announce = { kicker, text, left: 1800 };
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

  /** A tag at a place on the screen, in CSS px; built again only when `key` changes. */
  tag(id: string, x: number, y: number, key: string, build: () => HTMLElement): void {
    let tag = this.tags.get(id);
    if (!tag) {
      tag = { node: create('div', { className: 'fh-tag' }), key: '', seen: true };
      this.world.append(tag.node);
      this.tags.set(id, tag);
    }
    tag.seen = true;
    if (tag.key !== key) {
      tag.key = key;
      tag.node.replaceChildren(build());
    }
    tag.node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  endWorld(): void {
    for (const [id, tag] of this.tags) {
      if (tag.seen) continue;
      tag.node.remove();
      this.tags.delete(id);
    }
  }

  /** Friends down out of sight: a plate at the edge of the screen, toward them (§10). */
  drawEdges(edges: { index: number; nick: string; left: number; tiles: number; side: 'left' | 'right'; top: number }[]): void {
    const key = JSON.stringify(edges.map((edge) => ({ ...edge, left: Math.ceil(edge.left / 1000), top: Math.round(edge.top / 8) })));
    if (this.edges.dataset['key'] === key) return;
    this.edges.dataset['key'] = key;
    this.edges.replaceChildren(
      ...edges.map((edge) => {
        const plate = create(
          'div',
          { className: `fh-edge ${edge.side}` },
          uiIcon('help'),
          create('span', { className: 'fh-edge-text' }, create('b', {}, `${edge.nick} · ${Math.ceil(edge.left / 1000)} s`), create('small', {}, `${edge.tiles} ${edge.tiles === 1 ? 'kafel' : edge.tiles % 10 >= 2 && edge.tiles % 10 <= 4 && (edge.tiles % 100 < 12 || edge.tiles % 100 > 14) ? 'kafle' : 'kafli'} stąd`)),
          icon(edge.side === 'right' ? 'next' : 'back', 22),
        );
        plate.style.setProperty('--player', playerColor(edge.index));
        plate.style.top = `${Math.round(edge.top)}px`;
        return plate;
      }),
    );
  }
}

/** The tag over another player: number, nick, hearts or the time to revive her. */
export function playerLabel(index: number, player: TeamPlayer): HTMLElement {
  const node = create('div', { className: 'fh-player' }, playerTag(index, player.nick, player.classId));
  if (player.away > 0) node.append(create('span', { className: 'fh-player-note' }, `rozłączenie · ${Math.ceil(player.away / 1000)} s`));
  else if (player.state === 'downed') node.append(create('span', { className: 'fh-player-note bad' }, player.rising ? 'Cebula' : `${Math.ceil(player.downedLeft / 1000)} s`));
  else node.append(hearts(player.hearts, player.maxHearts, 1));
  return node;
}
