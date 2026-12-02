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

export interface AssetManifest {
  spritesheets: Record<string, SpritesheetSpec>;
}

export const animationKey = (sheet: string, animation: string): string => `${sheet}:${animation}`;
