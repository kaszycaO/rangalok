import { describe, expect, it } from 'vitest';
import { HEROINE, VIEW } from '../src/config/gameplay';
import { InputState } from '../src/core/input';
import { JumpController } from '../src/core/jump';
import { computeViewport } from '../src/core/viewport';

describe('computeViewport', () => {
  it.each([
    ['iPhone SE', 667, 331, 2],
    ['iPhone 14', 750, 340, 3],
    ['iPad', 1080, 740, 2],
    ['Pixel 7', 863, 360, 2.625],
    ['desktop', 1920, 1080, 1],
  ])('fills %s with whole physical pixels', (_name, width, height, ratio) => {
    const view = computeViewport(width, height, ratio);
    expect(view.zoom * ratio).toBeCloseTo(Math.round(view.zoom * ratio));
    expect(view.width).toBeGreaterThanOrEqual(VIEW.minWidth);
    expect(view.height).toBeGreaterThanOrEqual(VIEW.minHeight);
    expect(view.width * view.zoom).toBeGreaterThanOrEqual(width - 0.001);
    expect(view.height * view.zoom).toBeGreaterThanOrEqual(height - 0.001);
  });
});

describe('JumpController', () => {
  const frame = { onGround: false, pressed: false, held: true, velocityY: 0, deltaMs: 16 };

  it('jumps from the ground once per press', () => {
    const jump = new JumpController();
    expect(jump.update({ ...frame, onGround: true, pressed: true })).toBe(-HEROINE.jumpSpeed);
    expect(jump.update({ ...frame, velocityY: -300 })).toBeNull();
  });

  it('accepts a late press only within coyote time', () => {
    const early = new JumpController();
    early.update({ ...frame, onGround: true });
    expect(early.update({ ...frame, pressed: true, deltaMs: HEROINE.coyoteTime - 1 })).toBe(-HEROINE.jumpSpeed);
    const late = new JumpController();
    late.update({ ...frame, onGround: true });
    expect(late.update({ ...frame, pressed: true, deltaMs: HEROINE.coyoteTime })).toBeNull();
  });

  it('remembers a press made just before landing', () => {
    const jump = new JumpController();
    jump.update({ ...frame, pressed: true });
    expect(jump.update({ ...frame, onGround: true })).toBe(-HEROINE.jumpSpeed);
  });

  it('cuts the jump once when released early', () => {
    const jump = new JumpController();
    jump.update({ ...frame, onGround: true, pressed: true });
    expect(jump.update({ ...frame, held: false, velocityY: -300 })).toBeCloseTo(-300 * HEROINE.jumpCutFactor);
    expect(jump.update({ ...frame, held: false, velocityY: -100 })).toBeNull();
  });
});

describe('InputState', () => {
  it('keeps an action held until every source releases it', () => {
    const input = new InputState();
    input.press('jump', 'touch');
    input.press('jump', 'Space');
    input.release('jump', 'touch');
    expect(input.isHeld('jump')).toBe(true);
    input.release('jump', 'Space');
    expect(input.isHeld('jump')).toBe(false);
  });

  it('reports a tap shorter than a frame exactly once', () => {
    const input = new InputState();
    input.press('jump', 'touch');
    input.release('jump', 'touch');
    expect(input.consume('jump')).toBe(true);
    expect(input.consume('jump')).toBe(false);
  });

  it('lets the latest direction win and falls back on release', () => {
    const input = new InputState();
    input.setDirection('KeyA', -1);
    input.setDirection('KeyD', 1);
    expect(input.direction).toBe(1);
    input.setDirection('KeyD', 0);
    expect(input.direction).toBe(-1);
  });
});
