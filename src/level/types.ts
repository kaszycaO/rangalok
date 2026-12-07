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
  | 'greyBlock'
  | 'vampling'
  | 'vampireMother'
  | 'waterVampire'
  | 'lightVampire'
  | 'hedgeVampire'
  | 'clerkVampire'
  | 'batling'
  | 'guardVampire'
  | 'specialVampire'
  | 'hunter'
  | 'candle'
  | 'artist'
  | 'cook'
  | 'gallerist';

/** When something belongs to the story only for a while. */
export interface StoryConditions {
  /** Appears once this scene has been seen or this book read. */
  after?: string;
  /** Is gone once this scene has been seen or this book read. */
  until?: string;
  /** Only when this character likes the heroine. */
  liked?: string;
  /** Only after this answer, as `choice/option`. */
  answered?: string;
  /** Only when every answer given to this character had this sentiment, and there was at least one; see allAnswered. */
  allAnswers?: { character: string; sentiment: number; chapter?: string };
}

/** Conditions are used by items only, see CONDITIONAL. */
export interface SimpleObject extends BaseObject, StoryConditions {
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
export interface NpcObject extends BaseObject, StoryConditions {
  type: 'npc';
  characterId: string;
  /** Empty when the character has nothing to say. */
  sceneId: string;
}

/** Plays a scene once, when the heroine crosses its column. */
export interface TriggerObject extends BaseObject, StoryConditions {
  type: 'trigger';
  sceneId: string;
}

/** A speech bubble with one of the lines, shown once per visit when the heroine comes near. */
export interface BubbleObject extends BaseObject, StoryConditions {
  type: 'bubble';
  /** The heroine's bubble stays above her, any other above this point. */
  characterId: string;
  lines: string[];
}

/** Read by an interaction; it stays in its place. */
export interface BookObject extends BaseObject {
  type: 'book';
  bookId: string;
}

/** Izabela and then Vladimir. The level has no finish: it ends when both are beaten. */
export interface BossObject extends BaseObject {
  type: 'boss';
  /** Reached by winning the first phase; a fight resumed from it begins with the second. */
  checkpointId: string;
}

/** Scenery behind the heroine. */
export interface DecorObject extends BaseObject, StoryConditions {
  type: 'decor';
  /** Which picture: see decorKey. */
  decorId: string;
}

/** Attacks of a mini-boss, see MiniBoss. */
export const MINI_ATTACKS = ['scream', 'brushes', 'shield', 'burst', 'bat', 'hair'] as const;
export type MiniAttack = (typeof MINI_ATTACKS)[number];
/** Attacks only without a mask. */
export const UNMASKED_ATTACKS: readonly MiniAttack[] = ['bat', 'hair'];

/**
 * A fight in the middle of a level: on entering it the walls close, `introScene` plays and the mini-boss fights;
 * after `hits` hits she runs away (`fleeScene`) and `afterScene` waits for a conversation. Gone once fleeScene is seen.
 */
export interface ArenaObject extends BaseObject {
  type: 'arena';
  /** Who fights; the name on the health bar. */
  characterId: string;
  /** Tiles across, centred on x. */
  width: number;
  hits: number;
  attacks: MiniAttack[];
  /** Rests between attacks are this many times shorter. */
  pace?: number;
  /** She wears her mask: no bat, no hair. */
  masked?: boolean;
  introScene: string;
  fleeScene: string;
  afterScene: string;
}

/** x and y point at the bottom centre of the object, in pixels. */
export type LevelObject = SimpleObject | PortalObject | VampireObject | NpcObject | TriggerObject | BubbleObject | DecorObject | BookObject | BossObject | ArenaObject;
export type ObjectType = LevelObject['type'];

/** One continuous space: the main map or a hidden room. */
export interface Area {
  id: string;
  name: string;
  /** Rows from top to bottom, one character per tile: '#' is solid, '.' is empty. */
  terrain: string[];
  /** Textures of the terrain, in the same rows: a letter is a place in the level's textures, '.' is the look of the theme. */
  skin?: string[];
  /** Painted behind the terrain, without any effect on play; written like the skin, '.' is empty. */
  backdrop?: string[];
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
  /** Background, music and the look of things; see the asset manifest. */
  theme?: string;
  /** A calm walk: no jumping, no breath, no death. It ends with a scene instead of a finish. */
  prologue?: boolean;
  /** In a prologue she walks in her sari, not in her own clothes: the prologue happens in Rangalok, e.g. Holi in chapter II. */
  sari?: boolean;
  /** Who is played, when not Lomdi: a character id with a sheet of the heroine's animations, e.g. trytytka. */
  player?: string;
  /** Dark: only around the heroine and around lit candles can anything be seen. */
  night?: boolean;
  /** What vampires call out when they notice the heroine. */
  taunts?: string[];
  /** Texture ids used by skins and backdrops; see textures.ts. */
  textures?: string[];
  main: Area;
  hiddenRooms: Area[];
}

export interface Chapter {
  id: string;
  name: string;
  /** Played once before the others: one level, or several one after another (e.g. Holi, Kraków, Holi again). */
  prologue?: string | string[];
  /** Level ids in play order; none while the chapter is still to come. */
  levels: string[];
  /** Its colour's name, shown once the chapter is open, e.g. Czerwień. */
  title?: string;
  /** Its colour in the menu, as `#rrggbb`. */
  color?: string;
  /** The theme whose backdrop is its picture. */
  theme?: string;
  /** One sentence to draw the player in. */
  tagline?: string;
  description?: string;
  /** Short names and descriptions of its levels, by level id. */
  about?: Record<string, { caption: string; description: string }>;
}

export interface ChapterList {
  chapters: Chapter[];
  /** Level ids outside chapters, e.g. for tests. */
  other?: string[];
}

/** The levels of the prologue, in play order. */
export const prologuesOf = ({ prologue }: Pick<Chapter, 'prologue'>): string[] => (prologue === undefined ? [] : Array.isArray(prologue) ? prologue : [prologue]);

/** Every level of a chapter in play order, its prologue first. */
export const chapterLevelIds = (chapter: Pick<Chapter, 'prologue' | 'levels'>): string[] => [...prologuesOf(chapter), ...chapter.levels];
