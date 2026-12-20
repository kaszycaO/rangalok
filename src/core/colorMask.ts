/**
 * The heroine regains her colours step by step. A mask image, as large as her sheet, marks with these colours
 * which pixels come back at which step; unmarked ones come back last. Hue alone would not do: skin is reddish too.
 */
export const MASK_STEPS: readonly (readonly [number, number, number])[] = [
  [255, 0, 0], // 1 nails
  [0, 255, 0], // 2 lips
  [0, 0, 255], // 3 hem of the sari
  [255, 255, 0], // 4 all the red
  [255, 128, 0], // 5 golden earrings
  [128, 0, 255], // 6 bracelets
  [0, 255, 128], // 7 a marigold in her hair
  [255, 0, 128], // 8 the embroidery of the sari
  [255, 0, 255], // 9 yellow and orange
  [0, 255, 255], // 10 blue and green
];
export const FULL_COLOR = MASK_STEPS.length + 1;
/** All the red is back: the colour of the first chapter. */
export const RED_STEP = 4;
/** The yellow and the orange are back: the colour of the second chapter. */
export const YELLOW_STEP = 9;
/** Before all of it, the yellow comes back a piece a level in the second chapter: what she has when a level begins. */
export const YELLOW_PIECES = { earrings: 5, bracelets: 6, marigold: 7, embroidery: 8 } as const;

export const luminance = (r: number, g: number, b: number): number => Math.round(0.299 * r + 0.587 * g + 0.114 * b);

/** RGBA pixels with everything above the given step turned grey. */
export function applyMask(pixels: Uint8ClampedArray, mask: Uint8ClampedArray, step: number): Uint8ClampedArray {
  const result = new Uint8ClampedArray(pixels);
  if (step >= FULL_COLOR) return result;
  for (let i = 0; i < result.length; i += 4) {
    if (result[i + 3] === 0 || pixelStep(mask, i) <= step) continue;
    const grey = luminance(result[i]!, result[i + 1]!, result[i + 2]!);
    result[i] = result[i + 1] = result[i + 2] = grey;
  }
  return result;
}

function pixelStep(mask: Uint8ClampedArray, i: number): number {
  if (mask[i + 3] === 0) return FULL_COLOR;
  const index = MASK_STEPS.findIndex(([r, g, b]) => mask[i] === r && mask[i + 1] === g && mask[i + 2] === b);
  return index < 0 ? FULL_COLOR : index + 1;
}
