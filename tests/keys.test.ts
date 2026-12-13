import { afterEach, describe, expect, it } from 'vitest';
import { actionOf, assignKey, copyKeys, DEFAULT_KEYS, keyLabel, keyName, KEYS_PER_ACTION, parseKeys, removeKey, setCurrentKeys } from '../src/core/keys';
import { parseSettings } from '../src/core/settings';

describe('keys of the keyboard (Ustawienia → Sterowanie)', () => {
  afterEach(() => setCurrentKeys(DEFAULT_KEYS));

  it('keeps the game’s keys when nothing is stored', () => {
    expect(parseKeys(undefined)).toEqual(DEFAULT_KEYS);
    expect(parseSettings(null).keys).toEqual(DEFAULT_KEYS);
  });

  it('moves a key from another action, and keeps at most three for one', () => {
    let keys = assignKey(DEFAULT_KEYS, 'breath', 'KeyW');
    expect(keys.breath).toEqual(['KeyX', 'KeyW']);
    expect(keys.jump).toEqual(['Space', 'ArrowUp']);
    keys = assignKey(keys, 'dash', 'KeyF');
    expect(keys.dash).toHaveLength(KEYS_PER_ACTION);
    expect(keys.dash).toEqual(['ShiftLeft', 'ShiftRight', 'KeyF']);
    // The defaults are never changed in place.
    expect(DEFAULT_KEYS.jump).toEqual(['Space', 'ArrowUp', 'KeyW']);
  });

  it('takes a key off', () => {
    expect(removeKey(DEFAULT_KEYS, 'jump', 'KeyW').jump).toEqual(['Space', 'ArrowUp']);
  });

  it('reads stored keys and throws away what is broken, reserved or taken twice', () => {
    const keys = parseKeys({ jump: ['KeyK', 'Escape', 'Digit3', 7], breath: ['KeyK', 'KeyL'], dash: 'KeyC', vanish: [] });
    expect(keys.jump).toEqual(['KeyK']);
    expect(keys.breath).toEqual(['KeyL']);
    expect(keys.dash).toEqual(DEFAULT_KEYS.dash);
    expect(keys.vanish).toEqual(DEFAULT_KEYS.vanish);
  });

  it('gives a default key to the action that stored it, not to its old one', () => {
    const keys = parseKeys({ breath: ['KeyE'] });
    expect(keys.breath).toEqual(['KeyE']);
    expect(keys.interact).toEqual([]);
  });

  it('survives a trip through the stored settings', () => {
    const settings = parseSettings(null);
    settings.keys = assignKey(settings.keys, 'swap', 'KeyT');
    expect(parseSettings(JSON.stringify(settings)).keys.swap).toEqual(['KeyR', 'KeyT']);
  });

  it('tells the action of a key and the name on it, as set now', () => {
    expect(actionOf('KeyQ')).toBe('wheel');
    setCurrentKeys(assignKey(copyKeys(DEFAULT_KEYS), 'wheel', 'KeyG'));
    expect(actionOf('KeyG')).toBe('wheel');
    expect(keyLabel('wheel')).toBe('Q');
    expect(keyName('Space')).toBe('Spacja');
    expect(keyName('KeyG')).toBe('G');
  });
});
