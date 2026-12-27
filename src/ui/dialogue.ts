import { StoryRunner } from '../story/runner';
import { lookOf, nameOf, rememberNote, shownOptions, unmaskedLook } from '../story/relations';
import { choiceCharacters, HEROINE_ID, isChoice, isStage, type StageStep, type Choices, type ChoiceOption, type Lasting, type ChoiceStep, type Step, type Story } from '../story/types';
import { shuffled } from '../core/random';
import { create } from './dom';
import { actionOf } from '../core/keys';

export interface DialogueRequest {
  steps: readonly Step[];
  choices: Choices;
  /** Relations carried over from earlier games; see Lasting. */
  lasting?: Lasting;
  /** Reading again in the chronicle: nothing can be chosen. */
  readOnly?: boolean;
  /** What she wears on her portrait. */
  outfit?: string;
  /** Who stands on the left; the heroine when missing. */
  hero?: string;
  /** Characters drawn in colour. */
  colored?: ReadonlySet<string>;
  /** The world is in colour: the others wear their coloured portraits too, where one is drawn, but not those in `grey`. */
  inColor?: boolean;
  /** Characters whose scene of regaining colours is still to come. */
  grey?: ReadonlySet<string>;
  /** Scenes seen and books read: aliases and looks of characters depend on them; none when missing. */
  seen?: (sceneId: string) => boolean;
  /** Plays what happens between lines, or only its result when skipped; `left` when she walked away from the easel. */
  onStage?: (step: StageStep, skipped: boolean) => Promise<void | 'left'>;
  onChoose?: (step: ChoiceStep, option: ChoiceOption) => void;
  onEnd: () => void;
}

/** A choice of conversations; see Dialogue.ask. */
export interface TopicRequest extends Pick<DialogueRequest, 'outfit' | 'hero' | 'colored' | 'inColor' | 'grey' | 'seen'> {
  /** Who offers them, on the right. */
  character: string;
  /** Titles, and whether she has heard it already. */
  topics: { text: string; seen: boolean }[];
}

/** Letters per second. */
const TYPING_SPEED = 55;
/** The player may still be hammering the jump button. */
const GUARD_TIME = 350;
const NOTE_TIME = 1800;

/** A conversation: the heroine on the left, the other one on the right, between two bars. */
export class Dialogue {
  private readonly root: HTMLElement;
  private readonly story: Story;
  private readonly portrait: (characterId: string, outfit?: string) => string;
  /** Something is happening on the stage: nothing can be pressed. */
  private staging = false;
  private request: DialogueRequest | null = null;
  private colored = new Set<string>();
  /** A recolor has been played: her outfit is in colour from then on. */
  private recolored = false;
  /** Characters whose mask has fallen in this scene: their next look already. */
  private unmasked = new Set<string>();
  /** Looks put on by a step of this scene, e.g. Trytytka's red eyes after the bite: worn to its end. */
  private worn = new Map<string, string>();
  private runner: StoryRunner | null = null;
  private other: string | null = null;
  private fullText = '';
  private shown = 0;
  private typing = 0;
  private openedAt = 0;
  private noteTimer = 0;
  private readonly left = create('img', { className: 'portrait left', alt: '' });
  private readonly right = create('img', { className: 'portrait right', alt: '' });
  private readonly speaker = create('b');
  private readonly text = create('p');
  private readonly more = create('span', { className: 'more' }, '▼');
  private readonly answers = create('div', { className: 'answers' });
  private readonly note = create('div', { className: 'note', hidden: true });
  private readonly skip = create('button', { type: 'button', className: 'skip' }, 'Pomiń');

  constructor(root: HTMLElement, story: Story, portrait: (characterId: string, outfit?: string) => string) {
    this.root = root;
    this.story = story;
    this.portrait = portrait;
    root.append(
      create('div', { className: 'bar top' }),
      this.left,
      this.right,
      create('div', { className: 'bar bottom' }, this.speaker, this.text, this.more),
      this.answers,
      this.note,
      this.skip,
    );
    root.addEventListener('click', (event) => this.onClick(event));
    this.skip.addEventListener('click', (event) => {
      event.stopPropagation();
      if (this.guarded) return;
      void this.skipAhead();
    });
    window.addEventListener('keydown', (event) => this.onKey(event), { capture: true });
  }

  /**
   * Which conversation, by its title; null when she leaves without one.
   * Looks like the answers of a choice, though nothing is remembered.
   */
  ask(request: TopicRequest): Promise<number | null> {
    return new Promise((resolve) => {
      let chosen: number | null = null;
      const { character, topics, ...looks } = request;
      // Leaving and skipping end it like a conversation.
      this.request = { ...looks, steps: [], choices: {}, onEnd: () => resolve(chosen) };
      this.runner = null;
      this.colored = new Set(request.colored);
      this.recolored = false;
      this.unmasked.clear();
      this.worn.clear();
      this.other = character;
      delete this.left.dataset['shown'];
      this.staging = false;
      this.openedAt = performance.now();
      this.note.hidden = true;
      this.root.hidden = false;
      this.root.classList.remove('staging');
      this.root.classList.add('choosing');
      this.showPortrait(this.left, this.hero, true);
      this.showPortrait(this.right, character, false);
      this.speaker.textContent = '';
      this.root.dataset['side'] = 'left';
      this.text.className = '';
      this.type('');
      const pick = (index: number | null) => (event: Event): void => {
        event.stopPropagation();
        if (this.guarded) return;
        chosen = index;
        this.end();
      };
      const buttons = topics.map(({ text, seen }, index) => {
        const button = create('button', { type: 'button', className: seen ? 'seen' : '' }, text);
        button.addEventListener('click', pick(index));
        return button;
      });
      const leave = create('button', { type: 'button', className: 'leave' }, 'Nic, dziękuję');
      leave.addEventListener('click', pick(null));
      this.answers.replaceChildren(...buttons, leave);
      buttons[0]?.focus({ preventScroll: true });
    });
  }

  get active(): boolean {
    return this.request !== null;
  }

  play(request: DialogueRequest): void {
    this.request = request;
    this.runner = new StoryRunner(request.steps, request.choices, request.readOnly);
    this.colored = new Set(request.colored);
    this.recolored = false;
    this.unmasked.clear();
    this.worn.clear();
    this.other = this.findOther(request.steps);
    // The heroine may look different than in the last conversation.
    delete this.left.dataset['shown'];
    this.staging = false;
    this.openedAt = performance.now();
    this.note.hidden = true;
    this.root.hidden = false;
    this.render();
  }

  private get guarded(): boolean {
    return this.staging || performance.now() - this.openedAt < GUARD_TIME;
  }

  /** The first other person, so the place on the right is not empty while the heroine begins. */
  private findOther(steps: readonly Step[]): string | null {
    for (const step of steps) {
      if (isStage(step)) continue;
      if (step.facing !== undefined) return step.facing;
      if ('speaker' in step && step.speaker !== this.hero) return step.speaker;
      if (isChoice(step)) return choiceCharacters(step)[0] ?? null;
    }
    return null;
  }

  private render(): void {
    const step = this.runner?.current;
    if (!step) {
      this.end();
      return;
    }
    this.root.classList.toggle('staging', isStage(step));
    if (isStage(step)) {
      void this.perform(step);
      return;
    }
    const choosing = isChoice(step);
    this.answers.replaceChildren(...(choosing ? this.makeAnswers(step) : []));
    this.root.classList.toggle('choosing', choosing);
    const { hero } = this;
    const speakerId = choosing ? hero : 'speaker' in step ? step.speaker : null;
    if (speakerId !== null && speakerId !== hero) this.other = speakerId;
    else if (step.facing !== undefined) this.other = step.facing;
    this.showPortrait(this.left, hero, speakerId === hero);
    this.showPortrait(this.right, this.other, speakerId !== null && speakerId !== hero);
    this.speaker.textContent = speakerId === null ? '' : nameOf(this.story, speakerId, this.seen);
    this.root.dataset['side'] = speakerId === null ? 'none' : speakerId === hero ? 'left' : 'right';
    this.text.className = 'narration' in step ? 'narration' : 'style' in step ? (step.style ?? '') : '';
    if (choosing) {
      this.type('');
      this.answers.querySelector('button')?.focus({ preventScroll: true });
    } else {
      this.type('narration' in step ? step.narration : step.style === 'anger' ? step.text.toLocaleUpperCase('pl') : step.text);
    }
  }

  private get hero(): string {
    return this.request?.hero ?? HEROINE_ID;
  }

  private get seen(): (sceneId: string) => boolean {
    return this.request?.seen ?? (() => false);
  }

  /** Out of the way while a screen of the scene is open, e.g. the easel. */
  setHidden(hidden: boolean): void {
    this.root.hidden = hidden;
  }

  private async perform(step: StageStep): Promise<void> {
    this.type('');
    this.speaker.textContent = '';
    this.staging = true;
    const left = (await this.request?.onStage?.(step, false)) === 'left';
    this.staging = false;
    this.openedAt = performance.now();
    if (left) this.runner?.divert(step.left ?? []);
    else {
      this.afterStage(step);
      this.runner?.advance();
    }
    this.render();
  }

  private async skipAhead(): Promise<void> {
    const skipped = this.runner?.skip() ?? [];
    this.staging = true;
    for (const step of skipped) {
      await this.request?.onStage?.(step, true);
      this.afterStage(step);
    }
    this.staging = false;
    this.render();
  }

  private afterStage({ stage, actor, look }: StageStep): void {
    if (look !== undefined && actor !== undefined) this.worn.set(actor, look);
    if (stage === 'bloom' && actor !== undefined) this.colored.add(actor);
    if (stage === 'recolor') this.recolored = true;
    if (stage === 'unmask' && actor !== undefined) this.unmasked.add(actor);
  }

  /** Only an outfit of her own has a coloured portrait. */
  private get outfit(): string | undefined {
    const outfit = this.request?.outfit;
    return outfit !== undefined && this.recolored && !outfit.endsWith('-color') ? `${outfit}-color` : outfit;
  }

  /** In a world in colour, everyone not waiting for their colours. */
  private worldLook(characterId: string): string | undefined {
    return this.request?.inColor === true && this.request.grey?.has(characterId) !== true ? 'color' : undefined;
  }

  private showPortrait(image: HTMLImageElement, characterId: string | null, speaking: boolean): void {
    image.hidden = characterId === null;
    if (characterId === null) return;
    const later = (look: string | undefined): string | undefined => (this.unmasked.has(characterId) ? unmaskedLook(this.story, characterId, look) : look);
    const look =
      characterId === HEROINE_ID
        ? this.outfit
        : this.colored.has(characterId)
          ? 'color'
          : (this.worn.get(characterId) ?? later(lookOf(this.story, characterId, this.seen)) ?? this.worldLook(characterId));
    const shown = `${characterId} ${look ?? ''}`;
    if (image.dataset['shown'] !== shown) {
      image.dataset['shown'] = shown;
      image.src = this.portrait(characterId, look);
    }
    image.classList.toggle('speaking', speaking);
    image.classList.toggle('echo', this.story.characters[characterId]?.echo === true);
  }

  private makeAnswers(step: ChoiceStep): HTMLElement[] {
    // The kind one must not always be in the same place.
    const shown = shownOptions(this.story, this.request?.choices ?? {}, step, this.request?.lasting);
    return shuffled(Math.random, shown).map((option) => {
      // Gold for one a friend may say, cold blue for one only a foe would.
      const className = option.requirement !== undefined ? 'unlocked' : option.requirementMax !== undefined ? 'cold' : '';
      const button = create('button', { type: 'button', className }, option.text);
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        if (this.guarded) return;
        this.openedAt = performance.now();
        this.runner?.choose(option.id);
        this.request?.onChoose?.(step, option);
        if (option.sentiment !== 0) this.showNote(rememberNote(choiceCharacters(step).map((id) => nameOf(this.story, id, this.seen)), option.sentiment));
        this.render();
      });
      return button;
    });
  }

  private type(text: string): void {
    cancelAnimationFrame(this.typing);
    this.fullText = text;
    this.shown = 0;
    this.text.textContent = '';
    this.more.hidden = true;
    const start = performance.now();
    const step = (now: number): void => {
      this.shown = Math.min(text.length, Math.floor(((now - start) * TYPING_SPEED) / 1000));
      this.text.textContent = text.slice(0, this.shown);
      if (this.shown < text.length) this.typing = requestAnimationFrame(step);
      else this.more.hidden = text === '';
    };
    this.typing = requestAnimationFrame(step);
  }

  private next(): void {
    const step = this.runner?.current;
    if (!step || this.guarded || isChoice(step)) return;
    if (isStage(step)) return;
    if (this.shown < this.fullText.length) {
      cancelAnimationFrame(this.typing);
      this.shown = this.fullText.length;
      this.text.textContent = this.fullText;
      this.more.hidden = false;
      return;
    }
    this.runner?.advance();
    if (this.runner?.current && isChoice(this.runner.current)) this.openedAt = performance.now();
    this.render();
  }

  private showNote(text: string): void {
    this.note.textContent = text;
    this.note.hidden = false;
    clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => (this.note.hidden = true), NOTE_TIME);
  }

  private end(): void {
    cancelAnimationFrame(this.typing);
    this.root.hidden = true;
    this.root.classList.remove('staging');
    const { onEnd } = this.request!;
    this.request = null;
    this.runner = null;
    onEnd();
  }

  private onClick(event: Event): void {
    event.stopPropagation();
    this.next();
  }

  /** While a conversation lasts, keys belong to it. */
  private onKey(event: KeyboardEvent): void {
    if (!this.active) return;
    event.stopPropagation();
    const { code } = event;
    const buttons = [...this.answers.querySelectorAll('button')];
    if (code === 'ArrowDown' || code === 'ArrowUp') {
      event.preventDefault();
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(index + (code === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      return;
    }
    // Space and Enter always; and her own keys of Interakcja and Oddech, as she has set them.
    const action = actionOf(code);
    if (code !== 'Space' && code !== 'Enter' && action !== 'interact' && action !== 'breath') return;
    // The focused answer is pressed by the browser itself.
    if (buttons.includes(document.activeElement as HTMLButtonElement) && (code === 'Space' || code === 'Enter')) {
      if (event.repeat) event.preventDefault();
      return;
    }
    event.preventDefault();
    if (!event.repeat) this.next();
  }
}
