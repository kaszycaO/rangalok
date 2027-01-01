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
  // Never below 100%: that is the smallest comfortable touch target.
  buttonSize: { min: 100, max: 150, step: 10 },
  buttonOpacity: { min: 30, max: 100, step: 10 },
} as const satisfies Partial<Record<keyof Settings, Range>>;

export type RangeSetting = keyof typeof SETTING_RANGES;
export type ToggleSetting = 'leftHanded' | 'vibration' | 'replayScenes' | 'mutePings';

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
  for (const key of ['leftHanded', 'vibration', 'replayScenes', 'mutePings'] as const) {
    const value = stored[key];
    if (typeof value === 'boolean') settings[key] = value;
  }
  settings.layout = parseLayout(stored.layout);
  settings.keys = parseKeys(stored.keys);
  return settings;
}
