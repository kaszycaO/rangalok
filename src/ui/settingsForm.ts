import { SETTING_RANGES, stepSetting, type RangeSetting, type Settings, type ToggleSetting } from '../core/settings';
import { create } from './screens';

const RANGES: [RangeSetting, string][] = [
  ['music', 'Muzyka'],
  ['effects', 'Efekty'],
  ['buttonSize', 'Rozmiar przycisków'],
  ['buttonOpacity', 'Widoczność przycisków'],
];
const TOGGLES: [ToggleSetting, string, string, string][] = [
  ['leftHanded', 'Strzałki', 'Po prawej', 'Po lewej'],
  ['vibration', 'Wibracje', 'Tak', 'Nie'],
];

/** Steppers instead of sliders: easier to hit with a thumb. */
export function createSettingsForm(settings: Settings, onChange: () => void): HTMLElement {
  const form = create('div', { className: 'settings' });

  for (const [key, label] of RANGES) {
    const value = create('output');
    const makeStep = (direction: -1 | 1): HTMLButtonElement => {
      const button = create('button', { type: 'button' }, direction < 0 ? '−' : '+');
      button.setAttribute('aria-label', `${label}: ${direction < 0 ? 'mniej' : 'więcej'}`);
      button.addEventListener('click', () => {
        settings[key] = stepSetting(key, settings[key], direction);
        refresh();
        onChange();
      });
      return button;
    };
    const less = makeStep(-1);
    const more = makeStep(1);
    const refresh = (): void => {
      value.textContent = `${settings[key]}%`;
      less.disabled = settings[key] <= SETTING_RANGES[key].min;
      more.disabled = settings[key] >= SETTING_RANGES[key].max;
    };
    refresh();
    form.append(create('div', { className: 'setting' }, create('span', {}, label), less, value, more));
  }

  for (const [key, label, on, off] of TOGGLES) {
    if (key === 'vibration' && typeof navigator.vibrate !== 'function') continue;
    const button = create('button', { type: 'button', className: 'toggle' });
    const refresh = (): void => {
      button.textContent = settings[key] ? on : off;
      button.setAttribute('aria-label', `${label}: ${button.textContent}`);
    };
    button.addEventListener('click', () => {
      settings[key] = !settings[key];
      refresh();
      onChange();
    });
    refresh();
    form.append(create('div', { className: 'setting' }, create('span', {}, label), button));
  }
  return form;
}
