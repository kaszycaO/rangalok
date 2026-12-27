/** Usually −1, 0 or 1; a few answers weigh more, up to ±3 (see validateStory). */
export type Sentiment = -3 | -2 | -1 | 0 | 1 | 2 | 3;
export const MAX_SENTIMENT = 3;

/** A step that is said or asked, not staged. */
interface Facing {
  /**
   * Whose portrait is on the right from this step on, until someone else speaks. When missing: who spoke last, and at
   * the beginning of a scene the first one who will. For a scene that must not give away who is about to appear.
   */
  facing?: string;
}

export interface Line extends Facing {
  speaker: string;
  text: string;
  /** thought: the speaker only thinks it; anger: shouted, in capitals; laugh: laughed, in yellow and waving. */
  style?: LineStyle;
}

export const LINE_STYLES = ['thought', 'anger', 'laugh'] as const;

/** The colours of the heroine, one a chapter. */
export const COLORS = ['red', 'yellow', 'blue'] as const;
export type ColorId = (typeof COLORS)[number];

/** Styles of the heroine that need a colour: from her bite until she regains it she has no such feeling. */
export const STYLE_COLORS: Partial<Record<LineStyle, ColorId>> = { anger: 'red', laugh: 'yellow' };
export type LineStyle = (typeof LINE_STYLES)[number];

/** What happens, told without a speaker. */
export interface Narration extends Facing {
  narration: string;
}

export const STAGE_ACTIONS = ['vanish', 'approach', 'leave', 'enter', 'slam', 'bite', 'eat', 'draw', 'bloom', 'flash', 'retreat', 'ambush', 'rescue', 'drain', 'white', 'wait', 'appear', 'flee', 'burst', 'regain', 'holi', 'dance', 'glimpse', 'collapse', 'come', 'laugh', 'recolor', 'shield', 'face', 'crumble', 'scream', 'kneel', 'unmask', 'release', 'diwali', 'lamp', 'redEyes', 'paint', 'recall', 'soup', 'tangle'] as const;
/** Stage actions that need an actor. */
export const ACTED: readonly (typeof STAGE_ACTIONS)[number][] = ['vanish', 'approach', 'leave', 'eat', 'draw', 'bloom', 'retreat', 'appear', 'flee', 'burst', 'glimpse', 'come', 'laugh', 'shield', 'face', 'crumble', 'scream', 'kneel', 'unmask', 'release', 'redEyes', 'soup', 'tangle'];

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
   * Chapter II: shield: the actor leaps between the heroine and whoever attacks her; face: the faceless one has a face for
   * a moment; crumble: the actor falls apart into a streak of `color` that floats away; scream: the actor screams and
   * the screen shakes; kneel; unmask: the actor's mask tears and falls; release: the actor's soul brightens and flies
   * home; diwali: lamps, rangoli and, with `grand`, fireworks over the whole city; lamp: the heroine sets down one lamp;
   * redEyes: the actor's eyes burn red while everything else goes grey; paint: the easel opens and Lomdi paints `subject`,
   * as for Safed but without pay; the scene goes on when the painting is given. When she walks away, `left` is said
   * instead of the rest and the scene is not seen: it plays again next time;
   * soup: the actor hands her a hot rosół, and she has all her strength back: lives and garlic, see Session.refresh;
   * tangle: Kosma leaps into the actor's hair and stays there until she flees (with `look`: her portrait with the cat).
   */
  stage: (typeof STAGE_ACTIONS)[number];
  /** Character id of an NPC in the same area. */
  actor?: string;
  portal?: string;
  /** Holi or Diwali with the whole city. */
  grand?: boolean;
  /** regain: which colour comes back, red when missing; crumble: the colour of the streak. */
  color?: ColorId;
  /** paint: what to paint, e.g. „pałac w Stradamiu”. */
  subject?: string;
  /** paint: what is said instead of the rest of the scene when she walks away from the easel. */
  left?: Step[];
  /** One of the actor's looks, worn from this step to the end of the scene, e.g. `vampire` once Trytytka's eyes burn red. */
  look?: string;
}

export interface ChoiceOption {
  /** Stable: saves remember the chosen option by it. */
  id: string;
  /** The heroine says it. */
  text: string;
  sentiment: Sentiment;
  /** Hidden until the Relation of the choice's character is at least this; see shownOptions. */
  requirement?: number;
  /** Hidden while the Relation of the choice's character is above this: a cold answer only for one who dislikes her; see shownOptions. */
  requirementMax?: number;
  /** May also lead the scene another way: levels can ask for the answer, see StoryConditions. */
  reply: (Line | Narration | StageStep)[];
}

export interface ChoiceStep extends Facing {
  /** Unique in the story and stable: saves refer to it. */
  choice: string;
  /** Whose relation the answer changes; with several, the Relation of each changes by the sentiment. */
  character: string | string[];
  options: ChoiceOption[];
}

export type Step = Line | Narration | ChoiceStep | StageStep;

export interface StoryScene {
  title: string;
  /** What the heroine wears on her portrait; the sari when missing. */
  outfit?: string;
  /** Who is on the left of the dialogue, when not the heroine: the one the player plays, e.g. Trytytka in Kraków. */
  hero?: string;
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
  /** Known under another name from the scene `after`, or from the start, until the scene `until` has been seen; the Relation is the same. */
  alias?: { name: string; until: string; after?: string; about?: string };
  /** Another name of the same person: the Relation is the one of that character. */
  sameAs?: string;
  /** Made of the heroine's memory: golden glow, a little see-through. */
  echo?: boolean;
  /** Other portraits and sprites over time: the first one whose scene has been seen, e.g. `mask` for portrait-trytytka-mask. */
  /** Without `after` it is worn only in a scene that puts it on, see StageStep.look, e.g. Trytytka with Kosma in her hair. Those come last. */
  looks?: { look: string; after?: string }[];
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
  /** Hits that beat it; BOSS.hits when missing. */
  hits?: number;
  /** The fight stops when this many hits are left and the scenes play: the phase ends without the last hits. */
  interruptAt?: number;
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
  /** The level of the fight; the one without a level fights in every other. */
  level?: string;
  phases: BossPhase[];
  /** Last scene: the grand one when at least `friends` characters like the heroine. `absent`: those not at the feast, who do not count. */
  finale: { grand: string; modest: string; friends: number; absent?: string[] };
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
  /** Every chapter's boss, once the story files are merged; see bossOf. */
  bosses?: BossStory[];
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
/** Everyone whose Relation the choice changes. */
export const choiceCharacters = ({ character }: ChoiceStep): string[] => (Array.isArray(character) ? character : [character]);
/** The boss of a level. */
export const bossOf = ({ boss, bosses }: Pick<Story, 'boss' | 'bosses'>, levelId: string): BossStory | undefined => {
  const all = bosses ?? (boss ? [boss] : []);
  return all.find(({ level }) => level === levelId) ?? all.find(({ level }) => level === undefined);
};
