import { VIEW } from '../config/gameplay';

export interface Viewport {
  /** Logical game size. */
  width: number;
  height: number;
  /** CSS pixels per logical pixel. */
  zoom: number;
}

/**
 * Picks the largest integer number of physical pixels per logical pixel that
 * still shows the minimum view, so every pixel is drawn equally large. Extra
 * screen space reveals more of the world.
 */
export function computeViewport(cssWidth: number, cssHeight: number, pixelRatio: number): Viewport {
  const physicalWidth = cssWidth * pixelRatio;
  const physicalHeight = cssHeight * pixelRatio;
  const scale = Math.max(
    1,
    Math.floor(Math.min(physicalWidth / VIEW.minWidth, physicalHeight / VIEW.minHeight)),
  );
  return {
    width: Math.max(1, Math.ceil(physicalWidth / scale)),
    height: Math.max(1, Math.ceil(physicalHeight / scale)),
    zoom: scale / pixelRatio,
  };
}
