import { create } from './dom';
import { button } from './menu/kit';

export interface ScreenButton {
  label: string;
  onSelect?: () => void;
  /** Smaller text under the label. */
  hint?: string;
  disabled?: boolean;
  /** Shown before the label. */
  icon?: HTMLElement;
}

export interface ScreenSpec {
  id: string;
  title: string;
  text?: string[];
  body?: HTMLElement;
  buttons: ScreenButton[];
  /** Always visible at the bottom. */
  footer?: ScreenButton[];
  /** Where the keyboard begins; the first button when missing. */
  focusFooter?: 'last';
  /** The main menu has its own background; other screens dim the game. */
  backdrop?: 'menu' | 'dim' | 'white';
  /** A window of the newer look (kit.ts), for everything but the story. */
  modern?: boolean;
  /** Ignore input at first: the player may still be hammering the jump button. */
  guarded?: boolean;
  /** Escape key. */
  onBack?: () => void;
  /** Replaces the title, the text and the buttons: a screen laid out by itself. It names itself with an element of id `screen-title`. */
  view?: HTMLElement;
  /** With a `view`: the page it lies over, seen through the shade but out of reach. */
  behind?: HTMLElement;
  /** Keys the screen handles itself, e.g. arrows turning a carousel; true when handled. */
  onKey?: (event: KeyboardEvent) => boolean;
}

const GUARD_TIME = 500;

/** A page that only shows: no focus, no clicks, and its title is not the one of the window. */
function asleep(page: HTMLElement): HTMLElement {
  page.classList.add('behind');
  page.inert = true;
  page.setAttribute('aria-hidden', 'true');
  for (const node of page.querySelectorAll('[id]')) node.removeAttribute('id');
  for (const node of page.querySelectorAll<HTMLElement>('[data-focus]')) delete node.dataset['focus'];
  return page;
}

/** A title, a few words and buttons: the first one is the main action. */
function windowOf({ title, text = [], body, buttons }: ScreenSpec): HTMLElement {
  const section = create(
    'section',
    { className: 'ui-dialog small ui-plain' },
    create('h1', { id: 'screen-title', className: 'ui-title' }, title),
    ...text.map((line) => create('p', { className: 'lead' }, line)),
    ...(body ? [body] : []),
    ...(buttons.length === 0
      ? []
      : [create('div', { className: 'ui-actions' }, ...buttons.map(({ label, disabled, onSelect }, index) => button(label, { kind: index === 0 && !body ? 'main' : 'dark', disabled: Boolean(disabled), ...(onSelect ? { onClick: onSelect } : {}) })).reverse())]),
  );
  return create('div', { className: 'ui-shade' }, section);
}

/** Shows one full-screen panel at a time over the game. */
export class Screens {
  private readonly root: HTMLElement;
  private spec: ScreenSpec | null = null;
  /** The button of the game she opened the window from with the keyboard; the focus goes back to it. */
  private opener: HTMLElement | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('keydown', (event) => this.onKey(event));
    // A button of the touch controls opens a window under the finger still on it. Lifted, it would press whatever lies there:
    // only a press that began in a window counts in it. A click of the keyboard or a script has no `detail`.
    let began = false;
    window.addEventListener('pointerdown', ({ target }) => void (began = target instanceof Node && root.contains(target)), true);
    root.addEventListener('click', (event) => {
      if (event.detail === 0 || began) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    // A tapped tab that is drawn anew takes the focus away with it: the keys then go to the page, and still belong to the screen.
    document.addEventListener('keydown', (event) => {
      if (event.target === document.body && this.spec && !this.spec.guarded) this.onKey(event);
    }, true);
  }

  get current(): string | null {
    return this.spec?.id ?? null;
  }

  show(spec: ScreenSpec): void {
    this.spec = spec;
    if (spec.view) {
      this.showView(spec, spec.view);
      return;
    }
    if (spec.modern) {
      this.showView(spec, windowOf(spec));
      return;
    }
    const make = (list: readonly ScreenButton[]): HTMLButtonElement[] => list.map(({ label, hint, disabled, icon, onSelect }) => {
      const button = create('button', { type: 'button', disabled: Boolean(disabled || spec.guarded) }, label);
      if (icon) button.prepend(icon);
      if (hint) button.append(create('small', {}, hint));
      if (onSelect) button.addEventListener('click', onSelect);
      return button;
    });
    const buttons = make(spec.buttons);
    const footer = make(spec.footer ?? []);
    const heading = create('h1', { id: 'screen-title' }, spec.title);
    const intro = create('div', { className: 'intro' }, heading, ...(spec.text ?? []).map((line) => create('p', {}, line)));
    const actions = create('div', { className: 'actions' }, ...(spec.body ? [spec.body] : []), ...buttons);
    const panel = create('div', { className: 'panel' }, intro, actions);
    if (footer.length > 0) panel.append(create('div', { className: 'footer' }, ...footer));
    this.root.replaceChildren(panel);
    this.reveal(spec, false);

    if (!spec.guarded) {
      this.focusFirst();
      return;
    }
    setTimeout(() => {
      if (this.spec !== spec) return;
      spec.buttons.forEach(({ disabled }, index) => (buttons[index]!.disabled = Boolean(disabled)));
      spec.footer?.forEach(({ disabled }, index) => (footer[index]!.disabled = Boolean(disabled)));
      this.focusFirst();
    }, GUARD_TIME);
  }

  private showView(spec: ScreenSpec, view: HTMLElement): void {
    this.root.replaceChildren(...(spec.behind ? [asleep(spec.behind)] : []), view);
    this.reveal(spec, true);
    const first = view.querySelector<HTMLElement>('[data-focus]') ?? this.focusable()[0];
    first?.focus({ preventScroll: true });
  }

  /** What lies behind the window has changed meanwhile. */
  redrawBehind(node: HTMLElement): void {
    this.root.querySelector(':scope > .behind')?.replaceWith(asleep(node));
  }

  private reveal(spec: ScreenSpec, laidOut: boolean): void {
    if (this.root.hidden) {
      const { activeElement } = document;
      this.opener = activeElement instanceof HTMLElement && activeElement.matches('button:focus-visible') ? activeElement : null;
    }
    this.coverGame(true);
    this.root.dataset['screen'] = spec.id;
    this.root.dataset['backdrop'] = spec.backdrop ?? 'dim';
    this.root.classList.toggle('laid-out', laidOut);
    this.root.hidden = false;
    this.root.scrollTop = 0;
  }

  hide(): void {
    this.spec = null;
    this.root.hidden = true;
    this.root.replaceChildren();
    delete this.root.dataset['screen'];
    this.coverGame(false);
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = null;
  }

  /** The keyboard does not go under the window, to buttons of the HUD that cannot be seen. */
  private coverGame(covered: boolean): void {
    for (const hud of document.querySelectorAll<HTMLElement>('.fale-hud')) hud.inert = covered;
  }

  private focusable(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')].filter((node) => !node.closest('[inert]'));
  }

  private focusFirst(): void {
    const items = this.focusable();
    (this.spec?.focusFooter === 'last' ? items.at(-1) : items[0])?.focus({ preventScroll: true });
  }

  private onKey(event: KeyboardEvent): void {
    // Keys pressed in a menu never reach the game.
    event.stopPropagation();
    const typing = event.target instanceof HTMLInputElement && event.target.type !== 'range';
    if (!typing && this.spec?.onKey?.(event)) {
      event.preventDefault();
    } else if (event.code === 'Escape') {
      this.spec?.onBack?.();
    } else if (typing || (event.target instanceof HTMLInputElement && (event.code === 'ArrowLeft' || event.code === 'ArrowRight'))) {
      return;
    } else if (event.code === 'ArrowDown' || event.code === 'ArrowUp' || event.code === 'ArrowRight' || event.code === 'ArrowLeft') {
      event.preventDefault();
      const items = this.focusable();
      const index = items.indexOf(document.activeElement as HTMLElement);
      items[(index + (event.code === 'ArrowDown' || event.code === 'ArrowRight' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (event.repeat) {
      event.preventDefault();
    }
  }
}
