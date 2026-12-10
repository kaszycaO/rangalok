import { DEFAULT_SETTINGS, SETTING_RANGES, type RangeSetting, type Settings, type ToggleSetting } from '../../core/settings';
import { create } from '../dom';
import { button, choice, dialog, labelled, toggle } from './kit';

type Tab = 'sound' | 'video' | 'controls' | 'game' | 'account';

const KEYS: [string, string][] = [
  ['Ruch', '← → · A D'],
  ['Skok', 'Spacja · ↑ · W'],
  ['Czosnkowy oddech', 'X'],
  ['Interakcja (przytrzymaj: wskrzeszanie)', 'E'],
  ['Fale: pingi i emotki', 'Q · 1–9'],
  ['Fale: Błękit · Zmień (oddech/ząbki)', 'V · R'],
  ['Pauza', 'Esc · P'],
];

export interface SettingsSpec {
  settings: Settings;
  onChange: () => void;
  /** e.g. "6801736+ · 04.12 19:18": shown after "Wersja". */
  build: string;
  /** Null where the browser cannot do it. */
  fullscreen: { on: () => boolean; toggle: () => void } | null;
  onClose: () => void;
  tab?: Tab;
  /** Whether friends see her status (§13): kept on the server. Null without one. */
  statusVisible: { get: () => Promise<boolean>; set: (visible: boolean) => Promise<void> } | null;
}

function slider(settings: Settings, key: RangeSetting, label: string, onChange: () => void, note?: string): HTMLElement {
  const { min, max, step } = SETTING_RANGES[key];
  const value = create('output', {}, `${settings[key]}%`);
  const input = create('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(settings[key]) });
  input.setAttribute('aria-label', label);
  input.addEventListener('input', () => {
    settings[key] = Number(input.value);
    value.textContent = `${settings[key]}%`;
    onChange();
  });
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
      pane.replaceChildren(slider(settings, 'music', 'Muzyka', onChange), slider(settings, 'effects', 'Efekty', onChange));
    } else if (tab === 'video') {
      const rows: HTMLElement[] = [];
      if (spec.fullscreen) {
        const { on, toggle: flip } = spec.fullscreen;
        rows.push(create('div', { className: 'set' }, labelled('Pełny ekran'), toggle('Pełny ekran', on(), flip)));
      }
      if (rows.length === 0) rows.push(create('p', { className: 'faint' }, 'Gra sama dopasowuje obraz do ekranu.'));
      pane.replaceChildren(...rows);
    } else if (tab === 'game') {
      pane.replaceChildren(
        create('p', { className: 'section' }, 'TRYB RZECZYWISTY'),
        switcher(settings, 'replayScenes', 'Powtarzaj wszystkie Scenki', onChange, 'Za każdym razem, gdy grasz Poziom. Scenki Bossa wracają zawsze.'),
        create('p', { className: 'section' }, 'FALE'),
        switcher(settings, 'mutePings', 'Wycisz pingi graczy', onChange, 'Pingi i emotki innych graczy nie pojawiają się.'),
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
      const keys = create('div', { className: 'keys' }, create('span', { className: 'head' }, 'AKCJA'), create('span', { className: 'head' }, 'KLAWIATURA'));
      for (const [action, key] of KEYS) keys.append(create('span', {}, action), create('kbd', {}, key));
      const touch: HTMLElement[] = [
        create('p', { className: 'section' }, 'PRZYCISKI NA EKRANIE'),
        slider(settings, 'buttonSize', 'Rozmiar przycisków', onChange),
        slider(settings, 'buttonOpacity', 'Widoczność przycisków', onChange),
        switcher(settings, 'leftHanded', 'Strzałki po prawej', onChange, 'Dla leworęcznych: skok i oddech po lewej.'),
      ];
      if (typeof navigator.vibrate === 'function') touch.push(switcher(settings, 'vibration', 'Wibracje', onChange, 'Przy trafieniu.'));
      pane.replaceChildren(keys, ...touch);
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
      Object.assign(settings, DEFAULT_SETTINGS);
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
  // In the corner of the screen, for reports of bugs.
  shade.append(create('span', { className: 'build' }, `Wersja ${spec.build}`));
  return shade;
}
