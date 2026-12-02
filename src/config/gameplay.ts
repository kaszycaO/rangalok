/** Every number that shapes how the game feels. Distances in logical px, times in ms. */
export const TILE = 16;

/** Longest time simulated in one frame; after a longer stall the game slows instead of skipping ahead. */
export const MAX_FRAME_TIME = 100;

export const VIEW = {
  minHeight: 12 * TILE,
  minWidth: 20 * TILE,
} as const;

export const HEROINE = {
  body: { width: 12, height: 26 },
  runSpeed: 130,
  groundAcceleration: 1100,
  airAcceleration: 750,
  deceleration: 1300,
  gravity: 950,
  maxFallSpeed: 420,
  jumpSpeed: 345,
  /** Upward speed kept when the jump button is released early. */
  jumpCutFactor: 0.4,
  coyoteTime: 100,
  jumpBufferTime: 120,
} as const;

export const CAMERA = { lookAhead: 36, lerp: 0.12 } as const;
