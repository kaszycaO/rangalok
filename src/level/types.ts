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
  | 'gallerist'
  | 'hook';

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

/** Kocimiętka: a place where it may stand. A big one is always there, and the cats stay with it. */
export interface CatnipObject extends BaseObject {
  type: 'catnip';
  big?: boolean;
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
  /** More conversations to choose from by their titles, the scene above first; each with its own conditions. */
  topics?: Topic[];
}

/** One of the conversations a character offers. */
export interface Topic extends Pick<StoryConditions, 'after' | 'until' | 'liked' | 'answered'> {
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
  /** A picture uploaded in the editor, as a small PNG data URL: shown in a frame instead of decorId, see picture.ts. */
  image?: string;
  /** Tabliczka: what is written on the board, up to three lines; see sign.ts. */
  text?: string;
}

/** Attacks of a mini-boss, see MiniBoss. */
export const MINI_ATTACKS = ['scream', 'brushes', 'shield', 'burst', 'bat', 'hair'] as const;
export type MiniAttack = (typeof MINI_ATTACKS)[number];
/** Attacks only without a mask. */
export const UNMASKED_ATTACKS: readonly MiniAttack[] = ['bat', 'hair'];

/**
 * A fight in the middle of a level: on entering it the walls close, `introScene` plays and the mini-boss fights;
 * She stands in it before the fight, with no mark to talk: coming near drops Mury Areny on both sides and plays `introScene`.
 * She cannot be beaten: with one hit of `hits` left she runs away in `fleeScene`, which holds the choice of her Relation.
 * She fights at every meeting: introScene and fleeScene play again, gone once she has fled in this visit.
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
}

/** A stop of the procession (Przystanek): the march halts here and it is a checkpoint, reached by the procession, not by her. */
export interface StopObject extends BaseObject {
  type: 'stop';
  /** Zapas czasu here in seconds, when she went ahead; the level's when missing. */
  time?: number;
}

/** A member of the procession; it walks from the first stop to the finish. */
export interface MarcherObject extends BaseObject {
  type: 'marcher';
  /** A named member (portrait, own sprite); a resident when missing. */
  characterId?: string;
  /** Vampires ignore it, e.g. Bechehra, Pianisty and Piedmont; it does not count for the defeat. */
  untargetable?: boolean;
  /** Walks in its colours whatever the world and the story, e.g. Pianisty in Przenosiny; needs a `-color` sprite. */
  colored?: boolean;
}

/** Vampires of a wave. */
export const WAVE_ENEMIES = ['vampling', 'batling', 'guardVampire', 'specialVampire'] as const;
export type WaveEnemy = (typeof WAVE_ENEMIES)[number];

/** Fala: vampires that come out here once the procession leaves the stop before it (or `stopId`). */
export interface WaveObject extends BaseObject {
  type: 'wave';
  enemy: WaveEnemy;
  count: number;
  /** Seconds after the departure before the first one. */
  delay: number;
  /** Seconds between them. */
  every: number;
  /** The stop whose departure starts it; the nearest stop on its left when missing. */
  stopId?: string;
}

/** Szary blok z Dybukiem: a grey block the dash breaks; its Dybuk comes out somewhere within `radius` tiles of it and stays there. */
export interface DybukBlockObject extends BaseObject {
  type: 'dybukBlock';
  /** Tiles from the block's middle. */
  radius: number;
}

/** A Klocek: stands like terrain, drawn in the editor; whole tiles, its size given by its spec. */
export interface BlockObject extends BaseObject {
  type: 'block';
  /** In the manifest's `blocks`, or the level's own ones. */
  blockId: string;
}

/** x and y point at the bottom centre of the object, in pixels. */
export type LevelObject = SimpleObject | CatnipObject | PortalObject | VampireObject | NpcObject | TriggerObject | BubbleObject | DecorObject | BookObject | BossObject | ArenaObject | StopObject | MarcherObject | WaveObject | BlockObject | DybukBlockObject;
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
  /** Everything here is in colour whatever the answers so far, also characters yet to regain theirs, e.g. Trytytka's Kraków; only frame-grey stays grey. */
  inColor?: boolean;
  /** Who is played, when not Lomdi: a character id with a sheet of the heroine's animations, e.g. trytytka. */
  player?: string;
  /** Dark: only around the heroine and around lit candles can anything be seen. */
  night?: boolean;
  /** Kosma and Roma walk after the heroine, see CatWalk. */
  cats?: boolean;
  /** Pochód: the level is a procession to guard, see ProcessionSettings. */
  procession?: ProcessionSettings;
  /** What vampires call out when they notice the heroine. */
  taunts?: string[];
  /** Texture ids used by skins and backdrops; see textures.ts. */
  textures?: string[];
  /** Own Tekstury and Klocki it uses, while it comes from the editor; see own.ts. */
  own?: OwnAssets;
  main: Area;
  hiddenRooms: Area[];
}

/** A Tekstura drawn in the editor: a PNG of 16 tiles in a row, as a data URL. */
export interface OwnTexture {
  label: string;
  group?: string;
  /** Has edges also against other textures: windows, doors. */
  inset?: boolean;
  image: string;
}

/** A Klocek drawn in the editor: a PNG of its whole size, as a data URL. */
export interface OwnBlock {
  label: string;
  /** In tiles. */
  width: number;
  height: number;
  image: string;
}

export interface OwnAssets {
  textures?: Record<string, OwnTexture>;
  blocks?: Record<string, OwnBlock>;
}

export interface Chapter {
  id: string;
  name: string;
  /** Played once before the others: one level, or several one after another (e.g. Holi, Kraków, Holi again). */
  prologue?: string | string[];
  /** Level ids in play order; none while the chapter is still to come. The last one finishes the chapter. */
  levels: string[];
  /** Played after the chapter is finished, with its new colour, e.g. to learn Podskok radości. */
  epilogue?: string;
  /**
   * Poziomy w przygotowaniu: the last levels, not released yet. Their cards say „Już wkrótce” and only an admin plays
   * them; the epilogue waits with the boss. See upcomingOf.
   */
  upcoming?: string[];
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

/** Every level of a chapter in play order, its prologue first and its epilogue last. */
export const chapterLevelIds = (chapter: Pick<Chapter, 'prologue' | 'levels' | 'epilogue'>): string[] => [
  ...prologuesOf(chapter),
  ...chapter.levels,
  ...(chapter.epilogue === undefined ? [] : [chapter.epilogue]),
];

/** The chapter's Poziomy w przygotowaniu: its `upcoming`, and its epilogue too while the boss is one of them. */
export function upcomingOf({ levels, upcoming = [], epilogue }: Pick<Chapter, 'levels' | 'upcoming' | 'epilogue'>): Set<string> {
  const ids = new Set(upcoming);
  if (epilogue !== undefined && ids.has(levels.at(-1) ?? '')) ids.add(epilogue);
  return ids;
}

/** What is wrong with a chapter's `upcoming`: only its own levels, the last ones in a row, no prologue or epilogue. */
export function upcomingProblems({ id, levels, upcoming }: Pick<Chapter, 'id' | 'levels' | 'upcoming'>): string[] {
  if (upcoming === undefined) return [];
  const problems = upcoming.filter((one) => !levels.includes(one)).map((one) => `rozdział ${id}: „${one}” w upcoming nie jest jego zwykłym Poziomem (Pilot i Epilog nie bywają w przygotowaniu).`);
  if (problems.length > 0) return problems;
  const tail = levels.slice(levels.length - new Set(upcoming).size);
  if (new Set(upcoming).size !== upcoming.length || !tail.every((one) => upcoming.includes(one))) {
    problems.push(`rozdział ${id}: w przygotowaniu mogą być tylko ostatnie Poziomy, po kolei do Bossa (${tail.join(', ') || 'żaden'}).`);
  }
  return problems;
}

/** A procession level: it walks by itself from stop to stop, and she keeps the vampires off it. */
export interface ProcessionSettings {
  /** The choice made at the start, and the option that sends her ahead with Zapas czasu; the other marches at once. */
  choice: string;
  ahead: string;
  /** The scene that asks it; it is asked again whenever the level begins anew. */
  scene: string;
  /** Zapas czasu at each stop, in seconds, unless the stop has its own. */
  time: number;
  /** Wreaths she takes from the cart at the start, for the whole way; a hook with one stops the waves by it for good. */
  wreaths: number;
}
