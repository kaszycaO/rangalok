/**
 * The heroine regains her colours step by step. A mask image, as large as her sheet, marks with these colours
 * which pixels come back at which step; unmarked ones come back last. Hue alone would not do: skin is reddish too.
 */
export const MASK_STEPS: readonly (readonly [number, number, number])[] = [
  [255, 0, 0], // 1 nails
  [0, 255, 0], // 2 lips
  [0, 0, 255], // 3 hem of the sari
  [255, 255, 0], // 4 all the red
  [255, 0, 255], // 5 yellow and orange
  [0, 255, 255], // 6 blue and green
];
export const FULL_COLOR = MASK_STEPS.length + 1;
/** All the red is back: the colour of the first chapter. */
export const RED_STEP = 4;
/** The yellow and the orange are back: the colour of the second chapter. */
export const YELLOW_STEP = 5;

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
