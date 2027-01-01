import { assignKey, copyKeys, DEFAULT_KEYS, KEY_ACTION_NAMES, KEY_ACTIONS, keyName, KEYS_PER_ACTION, removeKey, RESERVED_KEYS, type KeyAction } from '../../core/keys';
import { defaultSettings, SETTING_RANGES, type RangeSetting, type Settings, type ToggleSetting } from '../../core/settings';
import { mirrored, type TouchLayout } from '../../core/touchLayout';
import { mayFlash, mayShake } from '../calm';
import { create } from '../dom';
import { canScale } from '../scale';
import { button, choice, dialog, labelled, toggle } from './kit';

type Tab = 'sound' | 'video' | 'controls' | 'game' | 'account';

/** Keys the game keeps: shown, never changed. */
const FIXED_KEYS: [string, string][] = [
  ['Pauza', 'Esc · P'],
  ['Fale: Ping od razu', '1–9'],
];

/**
 * Sterowanie on a keyboard: every action with its keys. A key is taken off with a click on it; „+” waits for the
 * next key pressed and puts it on, taking it from any other action. Esc gives up waiting.
 */
function keysEditor(settings: Settings, onChange: () => void): HTMLElement {
  const status = create('p', { className: 'keys-status', role: 'status' });
  const grid = create('div', { className: 'keys' });
  let waiting: { action: KeyAction; stop: () => void } | null = null;
  const draw = (): void => {
    grid.replaceChildren(create('span', { className: 'head' }, 'AKCJA'), create('span', { className: 'head' }, 'KLAWISZE'));
    for (const action of KEY_ACTIONS) {
      const own = settings.keys[action];
      const chips = own.map((code) => {
        const chip = create('button', { type: 'button', className: 'key-chip', disabled: own.length === 1 }, create('kbd', {}, keyName(code)), create('span', { ariaHidden: 'true' }, '×'));
        chip.setAttribute('aria-label', own.length === 1 ? `${keyName(code)}: jedyny klawisz akcji ${KEY_ACTION_NAMES[action]}` : `Usuń klawisz ${keyName(code)} z akcji ${KEY_ACTION_NAMES[action]}`);
        chip.addEventListener('click', () => {
          settings.keys = removeKey(settings.keys, action, code);
          status.textContent = `Usunięto ${keyName(code)}.`;
          onChange();
          draw();
        });
        return chip;
      });
      const listening = waiting?.action === action;
      // Full, a new key takes the place of the first one.
      const full = own.length >= KEYS_PER_ACTION;
      const add = create('button', { type: 'button', className: `key-add${listening ? ' on' : ''}`, title: full ? `Zastąpi ${keyName(own[0]!)}` : '' }, listening ? 'Naciśnij klawisz…' : '+');
      add.setAttribute('aria-label', listening ? 'Naciśnij klawisz albo Esc' : `Dodaj klawisz do akcji ${KEY_ACTION_NAMES[action]}${full ? ` (zastąpi ${keyName(own[0]!)})` : ''}`);
      add.addEventListener('click', () => (listening ? stopWaiting('Bez zmian.') : listen(action)));
      grid.append(create('span', {}, KEY_ACTION_NAMES[action]), create('span', { className: 'key-list' }, ...chips, add));
    }
    for (const [name, keys] of FIXED_KEYS) grid.append(create('span', { className: 'faint' }, name), create('span', { className: 'key-list' }, create('kbd', { className: 'fixed' }, keys)));
  };
  const stopWaiting = (text: string): void => {
    waiting?.stop();
    waiting = null;
    status.textContent = text;
    draw();
    grid.querySelector<HTMLElement>('.key-add:not(:disabled)')?.focus({ preventScroll: true });
  };
  const listen = (action: KeyAction): void => {
    waiting?.stop();
    // Before the menus and the game hear it.
    const onKey = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (event.code === 'Escape') {
        stopWaiting('Bez zmian.');
        return;
      }
      if (RESERVED_KEYS.has(event.code) || !event.code) {
        status.textContent = `${keyName(event.code || event.key)} należy do gry. Wybierz inny klawisz.`;
        return;
      }
      const before = KEY_ACTIONS.find((other) => other !== action && settings.keys[other].includes(event.code));
      // No action is left without a key.
      if (before && settings.keys[before].length === 1) {
        status.textContent = `${keyName(event.code)} to jedyny klawisz akcji ${KEY_ACTION_NAMES[before]}. Najpierw daj jej inny.`;
        return;
      }
      settings.keys = assignKey(settings.keys, action, event.code);
      onChange();
      stopWaiting(before ? `${keyName(event.code)}: teraz ${KEY_ACTION_NAMES[action]}, już nie ${KEY_ACTION_NAMES[before]}.` : `${keyName(event.code)}: ${KEY_ACTION_NAMES[action]}.`);
    };
    window.addEventListener('keydown', onKey, true);
    waiting = { action, stop: () => window.removeEventListener('keydown', onKey, true) };
    const own = settings.keys[action];
    status.textContent = `${KEY_ACTION_NAMES[action]}: naciśnij klawisz${own.length >= KEYS_PER_ACTION ? ` (zastąpi ${keyName(own[0]!)})` : ''}. Esc – bez zmian.`;
    draw();
    grid.querySelector<HTMLElement>('.key-add.on')?.focus({ preventScroll: true });
  };
  draw();
  const restore = button('Domyślne klawisze', {
    className: 'quiet',
    onClick: () => {
      settings.keys = copyKeys(DEFAULT_KEYS);
      onChange();
      stopWaiting('Klawisze jak na początku.');
    },
  });
  // Gone with the tab: stop listening.
  const root = create('div', { className: 'keys-editor' }, grid, create('div', { className: 'keys-foot' }, status, restore));
  new MutationObserver((_, observer) => {
    if (root.isConnected) return;
    waiting?.stop();
    waiting = null;
    observer.disconnect();
  }).observe(document.body, { childList: true, subtree: true });
  return root;
}

export interface SettingsSpec {
  settings: Settings;
  onChange: () => void;
  /** e.g. "6801736+ · 04.12 19:18": shown after "Wersja". */
  build: string;
  /** Null where the browser cannot do it. */
  fullscreen: { on: () => boolean; toggle: () => void } | null;
  onClose: () => void;
  tab?: Tab;
  /** Opens the buttons of the touch screen to be moved; `onDone` gets null when nothing is to change. Null without a touch screen. */
  arrange: ((layout: TouchLayout, onDone: (layout: TouchLayout | null) => void) => void) | null;
  /** Whether friends see her status (§13): kept on the server. Null without one. */
  statusVisible: { get: () => Promise<boolean>; set: (visible: boolean) => Promise<void> } | null;
}

function slider(settings: Settings, key: RangeSetting, label: string, onChange: () => void, note?: string, late = false): HTMLElement {
  const { min, max, step } = SETTING_RANGES[key];
  const value = create('output', {}, `${settings[key]}%`);
  const input = create('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(settings[key]) });
  input.setAttribute('aria-label', label);
  input.addEventListener('input', () => {
    settings[key] = Number(input.value);
    value.textContent = `${settings[key]}%`;
    if (!late) onChange();
  });
  // Changing the size of the slider itself while it is dragged would take it from under the pointer.
  if (late) input.addEventListener('change', onChange);
  return create('div', { className: 'set' }, labelled(label, note), input, value);
}

function switcher(settings: Settings, key: ToggleSetting, label: string, onChange: () => void, note?: string): HTMLElement {
  return create('div', { className: 'set' }, labelled(label, note), toggle(label, settings[key], (on) => {
    settings[key] = on;
    onChange();
  }));
}

/** Settings in tabs down the side; every change works at once. */
export function settingsView(spec: SettingsSpec): HTMLElement {
  const { settings, onChange } = spec;
  let tab: Tab = spec.tab ?? 'sound';
  const pane = create('div', { className: 'settings-pane' });
  const tabs = create('div');
  const render = (): void => {
    if (tab === 'sound') {
      pane.replaceChildren(slider(settings, 'music', 'Muzyka', onChange), slider(settings, 'effects', 'Efekty', onChange), switcher(settings, 'muteHidden', 'Wycisz w tle', onChange, 'Gdy gra jest w innej karcie.'));
    } else if (tab === 'video') {
      const rows: HTMLElement[] = [];
      if (spec.fullscreen) {
        const { on, toggle: flip } = spec.fullscreen;
        rows.push(create('div', { className: 'set' }, labelled('Pełny ekran'), toggle('Pełny ekran', on(), flip)));
      }
      if (canScale()) rows.push(slider(settings, 'uiSize', 'Wielkość interfejsu', onChange, 'Menu i napisy w grze. Nie urosną bardziej, niż mieści ekran.', true));
      rows.push(
        create('div', { className: 'set' }, labelled('Drgania ekranu', 'Przy trafieniach i wybuchach.'), toggle('Drgania ekranu', mayShake(), (on) => {
          settings.shake = on;
          onChange();
        })),
        create('div', { className: 'set' }, labelled('Ogranicz błyski', 'Bez białych rozbłysków ekranu i wampirów.'), toggle('Ogranicz błyski', !mayFlash(), (on) => {
          settings.fewFlashes = on;
          onChange();
        })),
      );
      pane.replaceChildren(...rows);
    } else if (tab === 'game') {
      pane.replaceChildren(
        create('p', { className: 'section' }, 'TRYB RZECZYWISTY'),
        switcher(settings, 'replayScenes', 'Powtarzaj wszystkie Scenki', onChange, 'Za każdym razem, gdy grasz Poziom. Scenki Bossa wracają zawsze.'),
        create('p', { className: 'section' }, 'MULTIPLAYER'),
        switcher(settings, 'mutePings', 'Wycisz pingi graczy', onChange, 'Pingi i emotki innych graczy nie pojawiają się.'),
        switcher(settings, 'foldMates', 'Zwiń listę drużyny', onChange, 'Same numery graczy. Kto padnie, nadal ma odliczanie.'),
        switcher(settings, 'muteFinds', 'Ukryj cudze Znaleziska', onChange, 'W Wyprawie widzisz tylko to, co podnosisz ty.'),
        // For reports of bugs.
        create('p', { className: 'build' }, `Wersja ${spec.build}`),
      );
    } else if (tab === 'account') {
      const visible = spec.statusVisible;
      if (!visible) {
        pane.replaceChildren(create('p', { className: 'faint' }, 'Bez połączenia z serwerem.'));
      } else {
        const row = create('div', { className: 'set' }, labelled('Pokazuj mój status znajomym', 'Offline, w menu albo w grze.'), create('span', { className: 'faint' }, '…'));
        pane.replaceChildren(row);
        void visible.get().then(
          (on) => row.lastElementChild!.replaceWith(toggle('Pokazuj mój status znajomym', on, (next) => void visible.set(next).catch(() => undefined))),
          () => (row.lastElementChild!.textContent = 'Brak połączenia z serwerem.'),
        );
      }
    } else {
      const keyboard = matchMedia('(any-pointer: fine)').matches ? [create('p', { className: 'section' }, 'KLAWIATURA'), keysEditor(settings, onChange)] : [];
      const touch: HTMLElement[] = [
        create('p', { className: 'section' }, 'PRZYCISKI NA EKRANIE'),
        slider(settings, 'buttonSize', 'Rozmiar przycisków', onChange),
        slider(settings, 'buttonOpacity', 'Widoczność przycisków', onChange),
        switcher(settings, 'leftHanded', 'Strzałki po prawej', () => {
          // What she has moved goes over to the other side too.
          settings.layout = mirrored(settings.layout);
          onChange();
        }, 'Dla leworęcznych: skok i oddech po lewej.'),
      ];
      const { arrange } = spec;
      if (arrange) {
        const open = button(Object.keys(settings.layout).length > 0 ? 'Zmień' : 'Ułóż', {
          label: 'Ułóż przyciski na ekranie',
          onClick: () => arrange(settings.layout, (layout) => {
            if (layout) {
              settings.layout = layout;
              onChange();
            }
            render();
            pane.querySelector<HTMLElement>('.set-layout button')?.focus({ preventScroll: true });
          }),
        });
        const row = create('div', { className: 'set set-layout' }, labelled('Rozłożenie przycisków', 'Przeciągnij każdy przycisk tam, gdzie ci wygodnie.'), open);
        touch.splice(1, 0, row);
      }
      if (typeof navigator.vibrate === 'function') touch.push(switcher(settings, 'vibration', 'Wibracje', onChange, 'Przy trafieniu.'));
      pane.replaceChildren(...keyboard, ...touch);
    }
    tabs.replaceChildren(
      choice(
        [
          { id: 'sound', label: 'Dźwięk' },
          { id: 'video', label: 'Obraz' },
          { id: 'controls', label: 'Sterowanie' },
          { id: 'game', label: 'Gra' },
          { id: 'account', label: 'Konto' },
        ],
        tab,
        (id) => {
          tab = id;
          render();
          tabs.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
        },
        { label: 'Działy ustawień', className: 'side-tabs' },
      ),
    );
  };
  render();
  tabs.querySelector<HTMLElement>('[aria-selected="true"]')!.dataset['focus'] = '';
  const restore = button('Przywróć domyślne', {
    className: 'quiet',
    onClick: () => {
      Object.assign(settings, defaultSettings());
      onChange();
      render();
    },
  });
  const shade = dialog(
    'Ustawienia',
    spec.onClose,
    'settings-window',
    create('div', { className: 'settings-body' }, tabs, pane),
    create('div', { className: 'ui-actions spread' }, restore, button('Gotowe', { kind: 'main', onClick: spec.onClose })),
  );
  return shade;
}
