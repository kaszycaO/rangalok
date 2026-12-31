import { describe, expect, it } from 'vitest';
import { unlockedCharacters } from '../src/fale/characters';
import { parseClientMessage } from '../src/sim/protocol';
import { DEFAULT_COLORS, DEFAULT_LOOK, MANEKIN_GREY, mixColors, parseCharacters, parseLook, randomLook, recolor, ZONE_MASK, ZONES } from '../src/sim/looks';
import type { Story } from '../src/story/types';

describe('Postać gracza (§2)', () => {
  it('takes only whole looks of known zones and characters', () => {
    expect(parseLook(DEFAULT_LOOK)).toEqual(DEFAULT_LOOK);
    expect(parseLook({ kind: 'ready', id: 'dadi' })).toEqual({ kind: 'ready', id: 'dadi' });
    expect(parseLook({ kind: 'ready', id: 'lomdi' })).toBeNull();
    expect(parseLook({ kind: 'manekin', colors: { ...DEFAULT_COLORS, hair: 'red' } })).toBeNull();
    expect(parseLook({ kind: 'manekin', colors: { ...DEFAULT_COLORS, wings: '#ffffff' } })).toEqual(DEFAULT_LOOK);
    expect(parseClientMessage(JSON.stringify({ type: 'look', look: { kind: 'ready', id: 'nobody' } }))).toBeNull();
  });

  it('keeps three projects and eight shades at most', () => {
    const many = { designs: [DEFAULT_LOOK, DEFAULT_LOOK, DEFAULT_LOOK, DEFAULT_LOOK, 'x'], chosen: 2, shades: ['#000000', '#111111', 'zly', ...Array.from({ length: 9 }, (_, n) => `#00000${n}`)] };
    const characters = parseCharacters(JSON.stringify(many));
    expect(characters.designs).toHaveLength(3);
    expect(characters.chosen).toBe(2);
    expect(characters.shades).toHaveLength(8);
    expect(parseCharacters('{"chosen": 5}')).toEqual({ designs: [DEFAULT_LOOK], chosen: 0, shades: [], classId: 'basic', wheel: ['wave', 'dance', 'thanks', 'oops'] });
    expect(parseCharacters('{"classId": "tank"}').classId).toBe('tank');
    expect(parseCharacters('{"classId": "pirate"}').classId).toBe('basic');
  });

  it('mixes paints in OKLab: in steps, without grey mud', () => {
    expect(mixColors(['#d3122f', '#d3122f'], [3, 7])).toBe('#d3122f');
    expect(mixColors(['#ffffff', '#1b0b1e'], [10, 0])).toBe('#ffffff');
    const pink = mixColors(['#d3122f', '#ffffff'], [5, 5]);
    expect(pink).toMatch(/^#[0-9a-f]{6}$/);
    // The middle of red and yellow stays bright and warm: an orange, not a brown.
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(mixColors(['#d3122f', '#ffc233'], [1, 1]).slice(at, at + 2), 16)) as [number, number, number];
    expect(r).toBeGreaterThan(220);
    expect(g).toBeGreaterThan(100);
    expect(b).toBeLessThan(80);
  });

  it('colours each zone of the Manekin by its own brightness, and leaves the rest', () => {
    const pixel = (r: number, g: number, b: number): number[] => [r, g, b, 255];
    const pixels = new Uint8ClampedArray([...pixel(MANEKIN_GREY, MANEKIN_GREY, MANEKIN_GREY), ...pixel(100, 100, 100), ...pixel(27, 11, 30)]);
    const mask = new Uint8ClampedArray([...ZONE_MASK.top, 255, ...ZONE_MASK.hair, 255, 0, 0, 0, 0]);
    const colors = { ...DEFAULT_COLORS, top: '#4080c0', hair: '#204060' };
    expect([...recolor(pixels, mask, colors)]).toEqual([0x40, 0x80, 0xc0, 255, 0x10, 0x20, 0x30, 255, 27, 11, 30, 255]);
  });

  it('draws a random Manekin from the given colours', () => {
    const look = randomLook(['#ffffff', '#1b0b1e'], () => 0.99);
    expect(look.kind === 'manekin' && ZONES.every((zone) => look.colors[zone] === '#1b0b1e')).toBe(true);
  });

  it('opens a character of the story once she has spoken in the Kronika, and the others once owned', () => {
    const story = {
      scenes: {
        met: { steps: [{ choice: 'c', character: 'chotu', options: [{ id: 'a', text: '', reply: [{ speaker: 'dadi', text: '' }] }] }] },
        later: { steps: [{ speaker: 'izabela', text: '' }] },
      },
    } as unknown as Pick<Story, 'scenes'>;
    const open = unlockedCharacters(story, (id) => id === 'met', (id) => id === 'character-hulia');
    expect([...open].sort()).toEqual(['dadi', 'hulia']);
  });
});
