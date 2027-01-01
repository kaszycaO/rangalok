/** Keys of the keyboard for each action, which the player may change in Ustawienia → Sterowanie. */
import type { Action } from './input';

/** What a key can do: the game's actions, walking, and the wheel of Pingi in Fale. */
export type KeyAction = 'left' | 'right' | Action | 'wheel';

export const KEY_ACTIONS: readonly KeyAction[] = ['left', 'right', 'jump', 'breath', 'interact', 'dash', 'vanish', 'swap', 'block', 'wheel'];

export const KEY_ACTION_NAMES: Record<KeyAction, string> = {
  left: 'W lewo',
  right: 'W prawo',
  jump: 'Skok',
  breath: 'Oddech',
  interact: 'Interakcja · Gotowe',
  dash: 'Zryw',
  vanish: 'Błękit',
  swap: 'Zmień atak',
  block: 'Blok mieczem (Wyprawa)',
  wheel: 'Pingi (Fale)',
};

export type KeyBindings = Record<KeyAction, string[]>;

/** At most this many keys for one action. */
export const KEYS_PER_ACTION = 3;

export const DEFAULT_KEYS: KeyBindings = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'ArrowUp', 'KeyW'],
  breath: ['KeyX'],
  interact: ['KeyE'],
  dash: ['KeyC', 'ShiftLeft', 'ShiftRight'],
  vanish: ['KeyV'],
  swap: ['KeyR'],
  block: ['KeyF'],
  wheel: ['KeyQ'],
};

/** Keys the game keeps for itself: Pauza (Esc, P), menus, Pingi by number, browser shortcuts. */
export const RESERVED_KEYS = new Set(['Escape', 'KeyP', 'Tab', 'Enter', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', ...Array.from({ length: 9 }, (_, index) => `Digit${index + 1}`)]);

export const copyKeys = (keys: KeyBindings): KeyBindings =>
  Object.fromEntries(KEY_ACTIONS.map((action) => [action, [...keys[action]]])) as KeyBindings;

/** Takes what is usable from stored keys; an action left without keys gets its defaults back. */
export function parseKeys(stored: unknown): KeyBindings {
  const keys = copyKeys(DEFAULT_KEYS);
  if (typeof stored !== 'object' || stored === null) return keys;
  const taken = new Set<string>();
  for (const action of KEY_ACTIONS) {
    const list = (stored as Record<string, unknown>)[action];
    if (!Array.isArray(list)) continue;
    const codes = list.filter((code): code is string => typeof code === 'string' && /^[A-Za-z0-9]{1,24}$/.test(code) && !RESERVED_KEYS.has(code) && !taken.has(code)).slice(0, KEYS_PER_ACTION);
    if (codes.length === 0) continue;
    keys[action] = codes;
    for (const code of codes) taken.add(code);
  }
  // A default may now belong to two actions: the stored one wins.
  for (const action of KEY_ACTIONS) {
    const own = (stored as Record<string, unknown>)[action];
    if (Array.isArray(own)) continue;
    keys[action] = keys[action].filter((code) => !taken.has(code));
  }
  return keys;
}

/** Puts a key on an action, taking it from any other action. */
export function assignKey(keys: KeyBindings, action: KeyAction, code: string): KeyBindings {
  const next = copyKeys(keys);
  for (const other of KEY_ACTIONS) next[other] = next[other].filter((one) => one !== code);
  next[action] = [...next[action], code].slice(-KEYS_PER_ACTION);
  return next;
}

export function removeKey(keys: KeyBindings, action: KeyAction, code: string): KeyBindings {
  const next = copyKeys(keys);
  next[action] = next[action].filter((one) => one !== code);
  return next;
}

const NAMES: Record<string, string> = {
  Space: 'Spacja',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift P',
  ControlLeft: 'Ctrl',
  ControlRight: 'Ctrl P',
  AltLeft: 'Alt',
  AltRight: 'Alt P',
  Backspace: '⌫',
  CapsLock: 'Caps',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
};

/** What is written on the key: KeyW → W, Space → Spacja. */
export function keyName(code: string): string {
  if (NAMES[code]) return NAMES[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return `Num ${code.slice(6)}`;
  return code;
}

/** The keys in use now; the page sets them from the settings. */
let current: KeyBindings = copyKeys(DEFAULT_KEYS);

export const currentKeys = (): KeyBindings => current;
export const setCurrentKeys = (keys: KeyBindings): void => {
  current = copyKeys(keys);
};

/** The first key of an action, to show on screen; empty when it has none. */
export const keyLabel = (action: KeyAction): string => {
  const code = current[action][0];
  return code ? keyName(code) : '';
};

/** The action of a key now. */
export function actionOf(code: string): KeyAction | null {
  for (const action of KEY_ACTIONS) if (current[action].includes(code)) return action;
  return null;
}
