import type { EnemyType } from '../entities/Enemy';

/** Vampires give themselves away in the dark by their red eyes; bats, by their yellow ones. */
export const EYE_RED = 0xff2d4b;
export const EYE_YELLOW = 0xffe14a;

/** Two eyes on a frame of a sheet, in pixels from its top left, as drawn facing right. */
export interface Eyes {
  columns: readonly [number, number];
  row: number;
  width: number;
  height: number;
  color: number;
}

const pair = (left: number, right: number, row: number, width = 2, height = 2, color = EYE_RED): Eyes => ({ columns: [left, right], row, width, height, color });
/** The eyes of every grown vampire standing in its 32 × 32 frame. */
const FACE = pair(13, 17, 7);

/** Where each kind has its eyes on its sheet (public/assets/sprites), by frame where they move. */
export const EYES: Partial<Record<EnemyType, (frame: number) => Eyes>> = {
  // Frames 3 and 4 are the bat it turns into.
  vampire: (frame) => (frame === 3 || frame === 4 ? pair(13, 17, 14, 2, 1, EYE_YELLOW) : FACE),
  vampling: (frame) => pair(13, 17, frame === 1 ? 16 : 17, 2, 1),
  // Hidden (0–2) only its eyes are above the water.
  waterVampire: (frame) => (frame <= 2 ? pair(13, 17, 26, 2, 1) : pair(13, 17, frame === 4 ? 8 : 7)),
  hedgeVampire: () => FACE,
  lightVampire: () => FACE,
  guardVampire: () => FACE,
  clerkVampire: () => FACE,
  specialVampire: () => FACE,
  dybuk: () => pair(13, 17, 11),
  vampireMother: (frame) => pair(19, 26, frame === 1 ? 16 : 15, 3, 3),
  batling: () => pair(6, 9, 7, 1, 1, EYE_YELLOW),
};

/** A spot of light, in world pixels. */
export interface Glint {
  x: number;
  y: number;
  width: number;
  height: number;
  color: number;
}

/** The eyes of a frame whose top left is at `left`, `top`; mirrored when it faces left. */
export const eyesAt = (eyes: Eyes, left: number, top: number, frameWidth: number, flipped: boolean): Glint[] =>
  eyes.columns.map((column) => ({
    x: left + (flipped ? frameWidth - column - eyes.width : column),
    y: top + eyes.row,
    width: eyes.width,
    height: eyes.height,
    color: eyes.color,
  }));

/** Eyes close now and then, each pair at its own moment (`seed` in 0–1). */
export const blinks = (time: number, seed: number, every: number, length: number): boolean => (time + seed * every) % every < length;
