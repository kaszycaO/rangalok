export interface AnimationSpec {
  frames: number[];
  frameRate: number;
  repeat: boolean;
}

export interface SpritesheetSpec {
  file: string;
  frameWidth: number;
  frameHeight: number;
  /** Marks which colours come back when: see colorMask.ts. */
  mask?: string;
  /** The zones of the Manekin, coloured by each player (docs/Fale-multiplayer.md §2.1). */
  zones?: string;
  animations?: Record<string, AnimationSpec>;
}

/** 'main' and 'hiddenRoom', or a theme and the same with '-room'. */
export type BackgroundKey = string;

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

export interface TextureSpec {
  /** A sheet of 16 tiles, one for every set of exposed sides, like the terrain. */
  sheet: string;
  label: string;
  group: string;
  /** Has edges also against other textures: windows, doors. */
  inset?: boolean;
  /** Drawn in the editor and imported with a level: its editable copy is on the server, see own.ts. */
  own?: boolean;
}

/** A Klocek: a sheet of one frame of its whole size. */
export interface BlockSpec {
  sheet: string;
  label: string;
  /** In tiles. */
  width: number;
  height: number;
}

export interface AssetManifest {
  /** What terrain and backdrops can be painted with, in every theme. */
  textures: Record<string, TextureSpec>;
  /** Klocki drawn in the editor and imported with a level. */
  blocks?: Record<string, BlockSpec>;
  spritesheets: Record<string, SpritesheetSpec>;
  backgrounds: Record<BackgroundKey, BackgroundSpec>;
  sounds: Record<string, { file: string }>;
  /** Looped tracks: 'main', 'menu' for the menu screens, and one for each theme that has its own. */
  music: Record<string, { file: string }> & { main: { file: string } };
}

/** The background of an area, or the common one when the theme has none. */
export function backgroundKey({ backgrounds }: AssetManifest, theme: string | undefined, room: boolean): BackgroundKey {
  const own = `${theme}${room ? '-room' : ''}`;
  return backgrounds[own] ? own : room ? 'hiddenRoom' : 'main';
}

export const animationKey = (sheet: string, animation: string): string => `${sheet}:${animation}`;
export const maskSource = (key: string): string => `source:${key}`;
export const maskTexture = (key: string): string => `mask:${key}`;
export const zonesTexture = (key: string): string => `zones:${key}`;
export const backgroundTexture = (key: string, index: number): string => `background:${key}:${index}`;
