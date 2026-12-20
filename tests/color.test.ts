import { describe, expect, it } from 'vitest';
import { applyMask, FULL_COLOR, luminance, MASK_STEPS } from '../src/core/colorMask';
import { newGame } from '../src/core/save';
import { Session } from '../src/core/session';
import { visibleCircles } from '../src/core/zones';
import { createLevel } from '../src/editor/operations';
import { validateLevel } from '../src/level/validate';

describe('heroine colours', () => {
  const COLOR = [200, 100, 50, 255];
  const pixels = new Uint8ClampedArray([...COLOR, ...COLOR, ...COLOR]);
  // The first step, the fourth step, unmarked.
  const mask = new Uint8ClampedArray([...MASK_STEPS[0]!, 255, ...MASK_STEPS[3]!, 255, 0, 0, 0, 0]);
  const colored = (step: number): boolean[] => {
    const result = applyMask(pixels, mask, step);
    return [0, 4, 8].map((i) => result[i] === 200);
  };

  it('come back step by step', () => {
    expect(colored(0)).toEqual([false, false, false]);
    expect(colored(1)).toEqual([true, false, false]);
    expect(colored(4)).toEqual([true, true, false]);
    expect(colored(FULL_COLOR - 1)).toEqual([true, true, false]);
    expect(colored(FULL_COLOR)).toEqual([true, true, true]);
  });

  it('turn into greys of the same brightness and keep transparency', () => {
    const grey = luminance(200, 100, 50);
    expect([...applyMask(pixels, mask, 0).slice(0, 4)]).toEqual([grey, grey, grey, 255]);
    expect([...applyMask(new Uint8ClampedArray([9, 8, 7, 0]), mask, 0)]).toEqual([9, 8, 7, 0]);
  });

  it('are limited in a level', () => {
    expect(validateLevel({ ...createLevel(), heroineColor: 3 }).errors).toEqual([]);
    expect(validateLevel({ ...createLevel(), heroineColor: FULL_COLOR + 1 }).errors).toHaveLength(1);
  });
});

it('only circles reaching into the view are used, nearest first', () => {
  const view = { x: 0, y: 0, width: 100, height: 100 };
  const circle = (x: number) => ({ x, y: 50, radius: 20 });
  expect(visibleCircles([circle(-30), circle(-10), circle(130), circle(50)], view, 9)).toEqual([circle(-10), circle(50)]);
  expect(visibleCircles([circle(-10), circle(50)], view, 1)).toEqual([circle(50)]);
});

it('stains stay in their area until the vampires return', () => {
  const session = new Session(newGame('easy', 'level-1'));
  for (let i = 0; i < 50; i++) session.addStain('main', { x: i, y: 0, radius: 5, color: 0 });
  expect(session.stainsIn('main')).toHaveLength(40);
  expect(session.stainsIn('room')).toEqual([]);
  session.die();
  expect(session.stainsIn('main')).toEqual([]);
});
