export type Sentiment = -1 | 0 | 1;

export interface Line {
  speaker: string;
  text: string;
  style?: 'thought';
}

/** What happens, told without a speaker. */
export interface Narration {
  narration: string;
}

export interface ChoiceOption {
  /** Stable: saves remember the chosen option by it. */
  id: string;
  /** The heroine says it. */
  text: string;
  sentiment: Sentiment;
  reply: (Line | Narration)[];
}

export interface ChoiceStep {
  /** Unique in the story and stable: saves refer to it. */
  choice: string;
  /** Whose relation the answer changes. */
  character: string;
  options: ChoiceOption[];
}

export type Step = Line | Narration | ChoiceStep;

export interface StoryScene {
  title: string;
  steps: Step[];
}

export interface Character {
  name: string;
  /** Shown among relations. */
  relation?: boolean;
}

export interface Story {
  characters: Record<string, Character>;
  /** Scenes shown at the first sight of something, by object type; also "stomp" and "pigment". */
  tutorials: Record<string, string>;
  scenes: Record<string, StoryScene>;
}

/** Chosen option ids by choice id. */
export type Choices = Record<string, string>;

export const HEROINE_ID = 'lomdi';
export const isChoice = (step: Step): step is ChoiceStep => 'choice' in step;
