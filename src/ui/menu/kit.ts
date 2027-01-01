import { create } from '../dom';

/** Pixel icons of the menu, drawn on a 24 × 24 grid. */
const ICONS = {
  next: '<path fill="currentColor" d="M7 4h3v2h3v2h3v2h2v4h-2v2h-3v2h-3v2H7z"/>',
  back: '<path fill="currentColor" d="M17 4h-3v2h-3v2H8v2H6v4h2v2h3v2h3v2h3z"/>',
  chevron: '<path fill="currentColor" d="M4 7h3v3h3v3h4v-3h3V7h3v3h-3v3h-3v3h-4v-3H7v-3H4z"/>',
  close: '<path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" d="M5 5l14 14M19 5 5 19"/>',
  account: '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></g>',
  friends: '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square"><circle cx="8.5" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M2.5 20c0-3.5 3-5 6-5s6 1.5 6 5M15 14.5c3.5 0 6.5 1.5 6.5 5"/></g>',
  settings: '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square"><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></g>',
  chapters: '<g fill="none" stroke="#FDB51E" stroke-width="2.5" stroke-linecap="square"><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/></g>',
  chronicle: '<g fill="none" stroke="#FDB51E" stroke-width="2.5" stroke-linecap="square"><path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z"/><path d="M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"/></g>',
  book: '<g fill="none" stroke="#FDB51E" stroke-width="2.5" stroke-linecap="square"><path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z"/><path d="M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"/></g>',
  furnish: '<g fill="none" stroke="#FF4F8B" stroke-width="2.5" stroke-linecap="square"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></g>',
  shop: '<g fill="none" stroke="#FF4F8B" stroke-width="2.5" stroke-linecap="square"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></g>',
  waves: '<g fill="none" stroke="#4DA3FF" stroke-width="2.5" stroke-linecap="square"><path d="M2 9c3-3 5-3 7 0s4 3 7 0 4-3 6 0"/><path d="M2 16c3-3 5-3 7 0s4 3 7 0 4-3 6 0"/></g>',
  plus: '<path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" d="M12 5v14M5 12h14"/>',
  check: '<path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" d="M5 12l5 5 9-10"/>',
  trophy: '<path fill="currentColor" d="M5 3h14v2h3v5h-2v2h-3v2h-2v3h3v4H6v-4h3v-3H7v-2H4v-2H2V5h3zm0 4v3h1V7zm13 0v3h1V7z"/>',
  bolt: '<path fill="currentColor" d="M13 2h-3v2H8v6H5v3h3v2h2v7h3v-2h2v-6h3v-3h-3V8h-2z"/>',
  pause: '<path fill="currentColor" d="M6 4h4v16H6zM14 4h4v16h-4z"/>',
  copy: '<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square"><rect x="8" y="8" width="12" height="12"/><path d="M16 4H4v12"/></g>',
  reroll: '<path fill="currentColor" d="M6 4h10v2h2v2h2v5h-3V9h-2V7H7v2H5v6h2v2h6v-2h-2v-2h5v6h-2v-1h-2v2H6v-2H4v-2H2V8h2V6h2z"/>',
  logout: '<path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" d="M10 4H4v16h6M14 8l4 4-4 4M8 12h10"/>',
} as const;
/** Things of the game are its own pixel pictures, of public/assets/ui, here too. */
const PICTURES = ['brush', 'lock'] as const;

export type IconName = keyof typeof ICONS | (typeof PICTURES)[number];

export function icon(name: IconName, size = 22): SVGSVGElement {
  if (name === 'brush' || name === 'lock') {
    const template = document.createElement('template');
    template.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 11 11" aria-hidden="true"><image href="assets/ui/${name}.png" width="11" height="11" style="image-rendering: pixelated"/></svg>`;
    return template.content.firstElementChild as SVGSVGElement;
  }
  const template = document.createElement('template');
  template.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return template.content.firstElementChild as SVGSVGElement;
}

export interface ButtonOptions {
  /** Yellow for the main action, dark for the others. */
  kind?: 'main' | 'dark';
  icon?: IconName;
  /** The icon after the text, as a way forward. */
  iconAfter?: boolean;
  /** For a button with an icon alone. */
  label?: string;
  className?: string;
  disabled?: boolean;
  onClick?: () => void;
}

export function button(text: string | null, { kind = 'dark', icon: name, iconAfter, label, className, disabled, onClick }: ButtonOptions = {}): HTMLButtonElement {
  const node = create('button', { type: 'button', className: `ui-${kind}${className ? ` ${className}` : ''}`, disabled: Boolean(disabled) });
  if (text !== null) node.append(create('span', {}, text));
  if (name) {
    if (iconAfter) node.append(icon(name));
    else node.prepend(icon(name));
  }
  if (label) node.setAttribute('aria-label', label);
  if (onClick) node.addEventListener('click', onClick);
  return node;
}

/** How many brushes there are, with the brush icon. */
export const brushCount = (brushes: number): HTMLElement =>
  create('div', { className: 'ui-brushes', title: 'Pędzle' }, icon('brush'), create('span', {}, String(brushes)));

/** The bar on top of the full-screen menus: the way back, the name, the brushes. */
export function topBar(back: { text: string; onClick: () => void }, title: string | Node, brushes: number | null): HTMLElement {
  const heading = create('h1', { id: 'screen-title', className: 'ui-plate' });
  heading.append(title);
  return create(
    'div',
    { className: 'ui-top' },
    button(back.text, { icon: 'back', onClick: back.onClick, className: 'ui-back' }),
    heading,
    brushes === null ? create('div', { className: 'ui-spacer' }) : brushCount(brushes),
  );
}

/** A window over the dimmed room or game. */
export function dialog(title: string, onClose: () => void, className: string, ...content: Node[]): HTMLElement {
  const heading = create('h1', { id: 'screen-title', className: 'ui-title' }, title);
  const head = create('div', { className: 'ui-head' }, heading, button(null, { icon: 'close', label: 'Zamknij', onClick: onClose, className: 'ui-close' }));
  const section = create('section', { className: `ui-dialog ${className}` }, head, ...content);
  section.setAttribute('role', 'dialog');
  section.setAttribute('aria-labelledby', 'screen-title');
  return create('div', { className: 'ui-shade' }, section);
}

/** A question over a laid-out page, which waits under it; Escape and the cross close it. */
export function askOver(page: HTMLElement, title: string, className: string, content: (close: () => void) => Node[]): () => void {
  const under = [...page.children] as HTMLElement[];
  const before = document.activeElement;
  const close = (): void => {
    if (!shade.isConnected) return;
    shade.remove();
    for (const node of under) node.inert = false;
    if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
  };
  const shade = dialog(title, close, className, ...content(close));
  shade.classList.add('ask-over');
  // The page has its own title.
  const heading = shade.querySelector('#screen-title')!;
  heading.id = 'ask-title';
  shade.querySelector('section')!.setAttribute('aria-labelledby', 'ask-title');
  shade.addEventListener('keydown', (event) => {
    if (event.code !== 'Escape') return;
    event.stopPropagation();
    close();
  });
  for (const node of under) node.inert = true;
  page.append(shade);
  (shade.querySelector<HTMLElement>('input, [data-focus], .ui-main') ?? shade.querySelector('button'))?.focus({ preventScroll: true });
  return close;
}

/** Buttons of which one is chosen: tabs, filters, sizes. */
export function choice<T extends string>(
  options: readonly { id: T; label: string; count?: string }[],
  chosen: T,
  onChoose: (id: T) => void,
  { role = 'tab', label, className = '' }: { role?: 'tab' | 'radio'; label: string; className?: string },
): HTMLElement {
  const list = create('div', { className: `ui-choice ${className}` });
  list.setAttribute('role', role === 'tab' ? 'tablist' : 'radiogroup');
  list.setAttribute('aria-label', label);
  for (const option of options) {
    const node = create('button', { type: 'button' }, option.label);
    if (option.count !== undefined) node.append(create('span', { className: 'count' }, option.count));
    node.setAttribute('role', role);
    node.setAttribute(role === 'tab' ? 'aria-selected' : 'aria-checked', String(option.id === chosen));
    node.dataset['id'] = option.id;
    node.addEventListener('click', () => onChoose(option.id));
    list.append(node);
  }
  return list;
}

/** An on/off switch. */
export function toggle(label: string, on: boolean, onChange: (on: boolean) => void): HTMLButtonElement {
  const node = create('button', { type: 'button', className: 'ui-toggle' }, create('span'));
  node.setAttribute('aria-label', label);
  node.setAttribute('aria-pressed', String(on));
  node.addEventListener('click', () => {
    const next = node.getAttribute('aria-pressed') !== 'true';
    node.setAttribute('aria-pressed', String(next));
    onChange(next);
  });
  return node;
}

/** A label with a short note under it. */
export const labelled = (text: string, note?: string): HTMLElement =>
  create('span', { className: 'ui-label' }, text, ...(note ? [create('small', {}, note)] : []));

/** Copies `text`, and says so for a while. Where the browser does not let it, `shown` is marked for her to copy. */
export function copyButton(text: string, shown: HTMLElement, label: string, className?: string): HTMLButtonElement {
  const node = button('Kopiuj', { icon: 'copy', label, ...(className ? { className } : {}) });
  const words = node.querySelector('span')!;
  let back = 0;
  const say = (said: string): void => {
    words.textContent = said;
    node.setAttribute('aria-label', said);
    window.clearTimeout(back);
    back = window.setTimeout(() => {
      words.textContent = 'Kopiuj';
      node.setAttribute('aria-label', label);
    }, 2000);
  };
  node.addEventListener('click', () => {
    const byHand = (): void => {
      getSelection()?.selectAllChildren(shown);
      say('Skopiuj ręcznie');
    };
    // Absent on a page without https.
    const { clipboard } = navigator as { clipboard?: Clipboard };
    if (clipboard) clipboard.writeText(text).then(() => say('Skopiowano'), byHand);
    else byHand();
  });
  return node;
}
