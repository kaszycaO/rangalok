export const LEVEL_FORMAT_VERSION = 1;

export interface Point {
  x: number;
  y: number;
}

interface BaseObject extends Point {
  /** Stable and unique in the level: saves refer to collected items by it. */
  id: string;
}

export type SimpleObjectType =
  | 'start'
  | 'finish'
  | 'checkpoint'
  | 'brush'
  | 'garlic'
  | 'onion'
  | 'easel'
  | 'turpentine'
  | 'vampling'
  | 'vampireMother';

export interface SimpleObject extends BaseObject {
  type: SimpleObjectType;
}

export interface PortalObject extends BaseObject {
  type: 'portal';
  targetPortalId: string;
}

export interface VampireObject extends BaseObject {
  type: 'vampire';
  landingPoints: Point[];
}

/** A character to talk to. */
export interface NpcObject extends BaseObject {
  type: 'npc';
  characterId: string;
  /** Empty when the character has nothing to say. */
  sceneId: string;
}

/** Plays a scene once, when the heroine crosses its column. */
export interface TriggerObject extends BaseObject {
  type: 'trigger';
  sceneId: string;
}

/** A speech bubble with one of the lines, shown once per visit when the heroine comes near. */
export interface BubbleObject extends BaseObject {
  type: 'bubble';
  /** The heroine's bubble stays above her, any other above this point. */
  characterId: string;
  lines: string[];
}

/** x and y point at the bottom centre of the object, in pixels. */
export type LevelObject = SimpleObject | PortalObject | VampireObject | NpcObject | TriggerObject | BubbleObject;
export type ObjectType = LevelObject['type'];

/** One continuous space: the main map or a hidden room. */
export interface Area {
  id: string;
  name: string;
  /** Rows from top to bottom, one character per tile: '#' is solid, '.' is empty. */
  terrain: string[];
  objects: LevelObject[];
}

export interface Level {
  formatVersion: typeof LEVEL_FORMAT_VERSION;
  id: string;
  name: string;
  /** Whether Dadi explains new things here. */
  tutorials?: boolean;
  /** Colours the heroine has regained, 0 to 7; all of them when missing. See colorMask.ts. */
  heroineColor?: number;
  main: Area;
  hiddenRooms: Area[];
}

export interface Chapter {
  id: string;
  name: string;
  /** Level ids in play order. */
  levels: string[];
}

export interface ChapterList {
  chapters: Chapter[];
}
