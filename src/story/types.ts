export type Sentiment = -1 | 0 | 1;

export interface Line {
  speaker: string;
  text: string;
  /** thought: the speaker only thinks it; anger: shouted, in capitals. */
  style?: LineStyle;
}

export const LINE_STYLES = ['thought', 'anger'] as const;
export type LineStyle = (typeof LINE_STYLES)[number];

/** What happens, told without a speaker. */
export interface Narration {
  narration: string;
}

export const STAGE_ACTIONS = ['vanish', 'approach', 'leave', 'enter', 'slam', 'bite', 'eat', 'draw', 'bloom', 'flash', 'retreat', 'ambush', 'rescue', 'drain', 'white', 'wait', 'appear', 'flee', 'burst', 'regain', 'holi', 'dance', 'glimpse', 'collapse', 'come', 'laugh', 'recolor'] as const;

/** Something that happens on the screen between lines. */
export interface StageStep {
  /**
   * vanish: the actor disappears; approach: the actor leaps at the heroine; leave: the actor walks away;
   * retreat: the actor steps back; draw: the actor draws more of the rangoli; bloom: the rangoli and the actor regain
   * colours; flash: a photo is taken; ambush: vampires surround the heroine; rescue: garlic rains and drives them away;
   * enter: the heroine comes out of the portal `portal`; slam: a door; bite; eat: the actor hands her a zapiekanka; drain: all colours go out;
   * white: everything turns white; wait; appear: the boss comes out as the actor; flee: the boss runs away;
   * burst: the boss bursts into pigment; regain: the red returns to the heroine; holi: friends come and powder rains;
   * dance; glimpse: the actor is seen at the edge and gone; collapse: the heroine falls; come: the actor walks up to her
   * from the edge; laugh: the one who came laughs; recolor: the heroine and the whole world regain every colour and keep
   * them for the rest of the game, see worldInColor.
   */
  stage: (typeof STAGE_ACTIONS)[number];
  /** Character id of an NPC in the same area. */
  actor?: string;
  portal?: string;
  /** Holi with the whole city. */
  grand?: boolean;
}

export interface ChoiceOption {
  /** Stable: saves remember the chosen option by it. */
  id: string;
  /** The heroine says it. */
  text: string;
  sentiment: Sentiment;
  /** Hidden until the Relation of the choice's character is at least this; see shownOptions. */
  requirement?: number;
  /** May also lead the scene another way: levels can ask for the answer, see StoryConditions. */
  reply: (Line | Narration | StageStep)[];
}

export interface ChoiceStep {
  /** Unique in the story and stable: saves refer to it. */
  choice: string;
  /** Whose relation the answer changes. */
  character: string;
  options: ChoiceOption[];
}

export type Step = Line | Narration | ChoiceStep | StageStep;

export interface StoryScene {
  title: string;
  /** What the heroine wears on her portrait; the sari when missing. */
  outfit?: string;
  /** The level is over after it. */
  ends?: boolean;
  /** The whole game is over after it. */
  over?: boolean;
  /** Played only when the Relation with `character` is at least `relation`; else they refuse to talk, see refusingCharacter. */
  requirement?: SceneRequirement;
  steps: Step[];
}

export interface SceneRequirement {
  character: string;
  relation: number;
  /** What the character says instead; a narration that she passes by when missing. */
  refusal?: string;
}

/** Relations carried over from earlier games, by character id; they replace the value a lasting character begins with. */
export type Lasting = Readonly<Record<string, number>>;

export interface Character {
  name: string;
  /** Shown among relations; the value it begins with. */
  relation?: number;
  /** The Relation outlives the game: a new game begins with the value the last one reached, see Chronicle.lasting. */
  lasting?: boolean;
  /** Grey until this scene. */
  regains?: string;
  /** What they call the heroine, for the chronicle. */
  calls?: string;
  /** A few words about them in the chronicle. */
  about?: string;
}

/** Scenes in the order of the story, for the chronicle. */
export interface StoryChapter {
  title: string;
  sections: { title: string; scenes: string[] }[];
}

/** Found in a hidden room. Its id shares the space of scene ids: conditions refer to both. */
export interface Book {
  title: string;
  pages: string[];
}

export const RECIPE_ITEMS = ['garlic', 'onion'] as const;
export type RecipeItem = (typeof RECIPE_ITEMS)[number];

/** Sometimes hidden in an item. */
export interface Recipe {
  title: string;
  item: RecipeItem;
  /** What Dadi says about it. */
  dadi: string;
  ingredients: string[];
  steps: string[];
}

/** One phase of the boss fight. */
export interface BossPhase {
  character: string;
  /** Said when attacking. */
  lines: string[];
  /** Said when breathed at. */
  breath: string;
  /** Scenes after the phase. */
  scenes: string[];
  /** Music theme while this phase lasts (a key of the manifest's music); the level's own when missing. */
  music?: string;
}

export interface BossStory {
  phases: BossPhase[];
  /** Last scene: the grand one when at least `friends` characters like the heroine. */
  finale: { grand: string; modest: string; friends: number };
}

/** A heroine's answer in a conversation with an NPC; the NPC replies with one of `reply`, or not at all. */
export interface TalkAnswer {
  text: string;
  reply?: string[];
}

/** Said in order. */
export type TalkSteps = (Line | Narration)[];

/** A conversation where the heroine chooses: first `steps`, then `now` (it happens) or `later`. */
export interface TalkOffer {
  steps: TalkSteps;
  now: TalkAnswer;
  later: TalkAnswer;
}

/** Hulia. Every list of lines is a pool: she says one of them at random. */
export interface CookTalk {
  /** Called out when Lomdi is near. */
  calls: string[];
  /** Lomdi has an onion to give. */
  ready: string[];
  noOnion: string[];
  /** Lomdi has too few lives to give. */
  weak: string[];
  /** Every recipe is known already. */
  learned: string[];
  /** Lomdi gave her an onion in this level already. */
  served: string[];
  give: TalkAnswer;
  keep: TalkAnswer;
  /** Before the recipes are shown. */
  recipes: string[];
  /** The trade could not be saved. */
  failed: string[];
}

/** Jaro. Every list of lines is a pool. */
export interface ArtistTalk {
  calls: string[];
  greetings: string[];
  look: TalkAnswer;
  notToday: TalkAnswer;
  /** Lomdi bought a painting in this level already. */
  later: string[];
  /** Every painting he has hangs in her room. */
  soldOut: string[];
  bought: string[];
  /** The purchase could not be saved. */
  failed: string[];
}

/** Safed. `{subject}` and `{reward}` are filled in by the game. */
export interface GalleristTalk {
  calls: string[];
  /** What she asks Lomdi to paint: one at random. */
  subjects: string[];
  /** The commission; `{subject}`. */
  offer: TalkOffer;
  /** When the painting is begun already; `{subject}`. */
  again: TalkOffer;
  /** Lomdi gives a painting with nothing on it. */
  empty: TalkSteps;
  /** The painting could not be saved. */
  failed: TalkSteps;
  /** She takes the painting and leaves; `{reward}`. */
  paid: TalkSteps;
}

/** What the NPCs who trade with the heroine say, by character id. */
export interface Talk {
  hulia?: CookTalk;
  artist?: ArtistTalk;
  safed?: GalleristTalk;
}

export interface Story {
  boss?: BossStory;
  talk?: Talk;
  books?: Record<string, Book>;
  recipes?: Record<string, Recipe>;
  chapters?: StoryChapter[];
  characters: Record<string, Character>;
  /** Scenes shown at the first sight of something, by object type; also "stomp" and "pigment". */
  tutorials: Record<string, string>;
  scenes: Record<string, StoryScene>;
}

/** Chosen option ids by choice id. */
export type Choices = Record<string, string>;

export const HEROINE_ID = 'lomdi';
export const isStage = (step: Step): step is StageStep => 'stage' in step;
export const isChoice = (step: Step): step is ChoiceStep => 'choice' in step;
