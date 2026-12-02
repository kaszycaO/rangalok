export interface ScreenButton {
  label: string;
  onSelect?: () => void;
  /** Smaller text under the label. */
  hint?: string;
  disabled?: boolean;
}

export interface ScreenSpec {
  id: string;
  title: string;
  text?: string[];
  body?: HTMLElement;
  buttons: ScreenButton[];
  /** The main menu has its own background; other screens dim the game. */
  backdrop?: 'menu' | 'dim';
  /** Ignore input at first: the player may still be hammering the jump button. */
  guarded?: boolean;
  /** Escape key. */
  onBack?: () => void;
}

const GUARD_TIME = 500;

export function create<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  properties: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

/** Shows one full-screen panel at a time over the game. */
export class Screens {
  private readonly root: HTMLElement;
  private spec: ScreenSpec | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('keydown', (event) => this.onKey(event));
  }

  get current(): string | null {
    return this.spec?.id ?? null;
  }

  show(spec: ScreenSpec): void {
    this.spec = spec;
    const buttons = spec.buttons.map(({ label, hint, disabled, onSelect }) => {
      const button = create('button', { type: 'button', disabled: Boolean(disabled || spec.guarded) }, label);
      if (hint) button.append(create('small', {}, hint));
      if (onSelect) button.addEventListener('click', onSelect);
      return button;
    });
    const heading = create('h1', { id: 'screen-title' }, spec.title);
    const intro = create('div', { className: 'intro' }, heading, ...(spec.text ?? []).map((line) => create('p', {}, line)));
    const actions = create('div', { className: 'actions' }, ...(spec.body ? [spec.body] : []), ...buttons);
    this.root.replaceChildren(create('div', { className: 'panel' }, intro, actions));
    this.root.dataset['screen'] = spec.id;
    this.root.dataset['backdrop'] = spec.backdrop ?? 'dim';
    this.root.hidden = false;
    this.root.scrollTop = 0;

    if (!spec.guarded) {
      this.focusFirst();
      return;
    }
    setTimeout(() => {
      if (this.spec !== spec) return;
      spec.buttons.forEach(({ disabled }, index) => (buttons[index]!.disabled = Boolean(disabled)));
      this.focusFirst();
    }, GUARD_TIME);
  }

  hide(): void {
    this.spec = null;
    this.root.hidden = true;
    this.root.replaceChildren();
    delete this.root.dataset['screen'];
  }

  private focusable(): HTMLButtonElement[] {
    return [...this.root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  }

  private focusFirst(): void {
    this.focusable()[0]?.focus({ preventScroll: true });
  }

  private onKey(event: KeyboardEvent): void {
    // Keys pressed in a menu never reach the game.
    event.stopPropagation();
    if (event.code === 'Escape') {
      this.spec?.onBack?.();
    } else if (event.code === 'ArrowDown' || event.code === 'ArrowUp') {
      event.preventDefault();
      const items = this.focusable();
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(index + (event.code === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (event.repeat) {
      event.preventDefault();
    }
  }
}
