export interface AnimationSpec {
  frames: number[];
  frameRate: number;
  repeat: boolean;
}

export interface SpritesheetSpec {
  file: string;
  frameWidth: number;
  frameHeight: number;
  animations?: Record<string, AnimationSpec>;
}

export type BackgroundKey = 'main' | 'hiddenRoom';

export interface BackgroundLayer {
  file: string;
  /** 0 stands still, 1 moves with the terrain. */
  parallax: number;
  /** The edge of the view the image is attached to. */
  anchor: 'top' | 'bottom';
}

export interface BackgroundSpec {
  /** Fills what the layers leave empty. */
  color: string;
  /** From the farthest; each repeats sideways. */
  layers: BackgroundLayer[];
}

export interface AssetManifest {
  spritesheets: Record<string, SpritesheetSpec>;
  backgrounds: Record<BackgroundKey, BackgroundSpec>;
  sounds: Record<string, { file: string }>;
  /** One track, looped for the whole game. */
  music: { file: string };
}

export const animationKey = (sheet: string, animation: string): string => `${sheet}:${animation}`;
export const backgroundTexture = (key: string, index: number): string => `background:${key}:${index}`;
