import { copyKeys, DEFAULT_KEYS, parseKeys, type KeyBindings } from './keys';
import { parseLayout, type TouchLayout } from './touchLayout';

export interface Settings {
  /** Percentages. */
  music: number;
  effects: number;
  buttonSize: number;
  buttonOpacity: number;
  leftHanded: boolean;
  /** Buttons on the screen she has moved (Ustawienia → Sterowanie → Rozłożenie przycisków). */
  layout: TouchLayout;
  vibration: boolean;
  /** Real mode: after a death every scene plays again, not only those of the bosses. Choices are still remembered. */
  replayScenes: boolean;
  /** Fale: Pingi and emotki of the other players are not shown (§9). */
  mutePings: boolean;
  /** Multiplayer: friends in the corner are only their numbers, and the seconds of who has fallen. */
  foldMates: boolean;
  /** Wyprawa: no news of what the others have picked up. */
  muteFinds: boolean;
  /** Ustawienia → Obraz: null follows the system (prefers-reduced-motion). */
  shake: boolean | null;
  fewFlashes: boolean | null;
  /** Wielkość interfejsu in %: of the menus and the HUD, on a computer and a tablet. */
  uiSize: number;
  /** No sound while the game is in another tab. */
  muteHidden: boolean;
  /** Keys of the keyboard for each action (Ustawienia → Sterowanie). */
  keys: KeyBindings;
}

interface Range {
  min: number;
  max: number;
  step: number;
}

export const SETTING_RANGES = {
  music: { min: 0, max: 100, step: 10 },
  effects: { min: 0, max: 100, step: 10 },
  // Every button stays at least 44 px wide, however small (style.css).
  buttonSize: { min: 80, max: 150, step: 10 },
  buttonOpacity: { min: 30, max: 100, step: 10 },
  uiSize: { min: 80, max: 150, step: 10 },
} as const satisfies Partial<Record<keyof Settings, Range>>;

export type RangeSetting = keyof typeof SETTING_RANGES;
export type ToggleSetting = 'leftHanded' | 'vibration' | 'replayScenes' | 'mutePings' | 'foldMates' | 'muteFinds' | 'muteHidden';

export const DEFAULT_SETTINGS: Settings = {
  music: 70,
  effects: 80,
  buttonSize: 100,
  buttonOpacity: 80,
  leftHanded: false,
  layout: {},
  vibration: true,
  replayScenes: false,
  mutePings: false,
  foldMates: false,
  muteFinds: false,
  shake: null,
  fewFlashes: null,
  uiSize: 100,
  muteHidden: true,
  keys: DEFAULT_KEYS,
};

/** The defaults, with keys of their own to change. */
export const defaultSettings = (): Settings => ({ ...DEFAULT_SETTINGS, layout: {}, keys: copyKeys(DEFAULT_KEYS) });

export const stepSetting = (key: RangeSetting, value: number, direction: -1 | 1): number => {
  const { min, max, step } = SETTING_RANGES[key];
  return Math.min(max, Math.max(min, value + direction * step));
};

/** Takes what is usable from stored settings and fills the rest with defaults. */
export function parseSettings(text: string | null): Settings {
  const settings = defaultSettings();
  let stored: Partial<Record<keyof Settings, unknown>> | null = null;
  try {
    stored = JSON.parse(text ?? 'null');
  } catch {
    // Damaged settings are replaced by defaults.
  }
  if (typeof stored !== 'object' || stored === null) return settings;
  for (const key of Object.keys(SETTING_RANGES) as RangeSetting[]) {
    const value = stored[key];
    const { min, max } = SETTING_RANGES[key];
    if (typeof value === 'number' && value >= min && value <= max) settings[key] = value;
  }
  for (const key of ['leftHanded', 'vibration', 'replayScenes', 'mutePings', 'foldMates', 'muteFinds', 'muteHidden', 'shake', 'fewFlashes'] as const) {
    const value = stored[key];
    if (typeof value === 'boolean') settings[key] = value;
  }
  settings.layout = parseLayout(stored.layout);
  settings.keys = parseKeys(stored.keys);
  return settings;
}
