import type Phaser from 'phaser';
import { achievement, ACHIEVEMENT_IDS, heldBack, opensRealMode, provenBy, RESCUES, type Achievement, type AchievementId, type Achievements } from './core/achievements';
import { colorsRestored } from './core/colors';
import { LAMPS, levelSummary, type Records } from './core/summary';
import { summaryView } from './ui/summary';
import { answersKnown, storyChoices } from './story/choices';
import { NO_PERKS, perksOf, type Perks } from './core/perks';
import { hasRed, hasYellow, heroineColorOf } from './core/powers';
import { bossScenes, endingScenes, levelScenes } from './story/replay';
import type { Awards } from './ui/awards';
import type { Chronicle } from './core/chronicle';
import { FULL_COLOR } from './core/colorMask';
import type { InputState } from './core/input';
import { newGame, type Mode, type SaveData, SaveStore } from './core/save';
import { applyFinish, applyGameOver, beginLevel, Session } from './core/session';
import type { Settings } from './core/settings';
import { addOwnAssets } from './world/own';
import { LevelError, loadAllChapters, loadChapters, loadLevel, loadTestLevel, TEST_LEVEL } from './level/load';
import { chapterLevelIds, prologuesOf, upcomingOf, type Chapter, type Level } from './level/types';
import type { GameScene } from './scenes/GameScene';
import { recipePages, scenePages, type Reading } from './story/pages';
import { bookPlaces, releasedStory, type Released } from './story/released';
import { recipesOf } from './story/recipes';
import { COOK_ID, moodOf, onionsToGive, RECIPES_PER_ONION, trade, undoTrade } from './story/cook';
import type { SoundKey } from './config/sounds';
import { allAnswered, castOf, chapterScenes, coloredCharacters, friendsOf, greyCharacters, worldInColor, hasOffended, lastingRelations, likesHer, lookOf, nameOf, refusal, relations, seenBefore, underAlias } from './story/relations';
import type { RoomView } from './room/view';
import { DECOR } from './room/catalog';
import { mainMenu } from './ui/menu/mainMenu';
import { chaptersView, levelsView, type Backdrop, type ChapterCard, type LevelCard } from './ui/menu/chapters';
import { MODE_LABELS, newGameView } from './ui/menu/newGame';
import { chronicleView, type BookEntry, type ChoiceEntry, type ChronicleTab, type RecipeEntry, type RelationEntry, type SceneEntry } from './ui/menu/chronicle';
import { accountView } from './ui/menu/account';
import { settingsView, type SettingsSpec } from './ui/menu/settings';
import { button, dialog } from './ui/menu/kit';
import { choiceCharacters, RECIPE_ITEMS, type Line, type Step, type Story, type StoryScene, type Recipe } from './story/types';
import type { Dialogue, DialogueRequest } from './ui/dialogue';
import type { Hud } from './ui/hud';
import { create } from './ui/dom';
import type { ScreenButton, Screens } from './ui/screens';
import { describeBuild } from './core/updates';
import { achievementIcon } from './core/achievementIcons';
import { ARTIST_ID, ARTIST_NAME, buyPainting, paintingOf, prepareOffer } from './room/artist';
import { isServed, serve, unserve } from './core/vendors';
import { QUALITIES, type Painting } from './room/paintings';
import type { RoomStore } from './room/store';
import type { TouchControls } from './ui/touchControls';
import { encode, rewardFor } from './paint/drawing';
import { askSteps, GALLERIST_NAME, handOverSteps, hasCommission, PAINT_NOW } from './paint/gallerist';
import { optionOf, pickFrom } from './story/talk';
import type { DrawingStore } from './paint/store';
import { newPaintState, showPaint, type PaintState } from './ui/paintScreen';

export interface AppParts {
  game: Phaser.Game;
  scene: GameScene;
  input: InputState;
  touch: TouchControls;
  screens: Screens;
  dialogue: Dialogue;
  chronicle: Chronicle;
  achievements: Achievements;
  /** The best of every level. */
  records: Records;
  awards: Awards;
  story: Story;
  hud: Hud;
  store: SaveStore;
  settings: Settings;
  onSettingsChange: () => void;
  /** Lets her move the buttons on the screen; null without a touch screen. */
  arrange: SettingsSpec['arrange'];
  showRoom: (back: () => void, onShop: (() => void) | null) => void;
  showShop: (save: SaveData, back: () => void, colors: boolean) => void;
  room: RoomStore;
  /** The room drawn behind the menu. */
  roomView: RoomView;
  /** A theme's backdrop from the asset manifest, for pictures in the menu. */
  backdropOf: (theme: string) => Backdrop | null;
  /** Lomdi's picture, for the account. */
  heroineImage: string;
  /** Null where the browser cannot do it. */
  fullscreen: { on: () => boolean; toggle: () => void } | null;
  /** Lomdi's paintings for Safed, shown on the easels. */
  drawings: DrawingStore;
  /** Something new is in the room. */
  onRoomChange: () => void;
  account: {
    /** The state or the session has changed elsewhere: the page must sign in again. */
    isOutdated: () => boolean;
    nick: string;
    admin: boolean;
    /** An admin has left her only Multiplayer; may change while the page is open. */
    storyLocked: () => boolean;
    /** Whether the game is safe on the server. */
    status: () => { text: string; good: boolean };
    /** Resolves with what went wrong; the page reloads otherwise. */
    logout: () => Promise<string>;
    password: (screens: Screens, back: () => void) => void;
    /** The numbers of Fale from the server (§14.2). */
    faleStats: () => Promise<[string, string][]>;
  };
  update: {
    /** A newer version of the game has been published. */
    ready: () => boolean;
    /** Sends what is not saved yet and loads the newer version; false when it cannot now. */
    install: () => Promise<boolean>;
  };
  playSound: (key: SoundKey) => void;
  /** The first of these with a track plays; see AudioPlayer.playMusic. */
  playMusic: (...keys: (string | undefined)[]) => void;
  setHeroineColor: (step: number) => void;
  pauseButton: HTMLElement;
  /** Elements that make sense only in the main menu. */
  menuOnly: HTMLElement;
  /** Fale, the game for 1–6 online (docs/Fale-multiplayer.md). */
  fale: { open: (exit: () => void) => Promise<void>; join: (code: string, exit: () => void) => void };
  /** Znajomi (§13 of Fale). */
  friends: {
    show: (back: () => void) => void;
    requests: number;
    statusVisible: { get: () => Promise<boolean>; set: (visible: boolean) => Promise<void> } | null;
  };
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
/** Survives the reload into a newer version, which starts the level the player chose. */
const RESUME_KEY = 'garlic-girl:resume';

function takeResume(): { fromWhite: boolean } | null {
  try {
    const text = sessionStorage.getItem(RESUME_KEY);
    sessionStorage.removeItem(RESUME_KEY);
    return text === null ? null : { fromWhite: text === 'white' };
  } catch {
    return null;
  }
}

function keepResume(fromWhite: boolean | null): void {
  try {
    if (fromWhite === null) sessionStorage.removeItem(RESUME_KEY);
    else sessionStorage.setItem(RESUME_KEY, fromWhite ? 'white' : 'menu');
  } catch {
    // The player starts the level again from the menu.
  }
}

/** Buttons turning pages. */
const pager = (close: string, onClose: () => void, index: number, count: number, turn: (to: number) => void): ScreenButton[] => [
  { label: close, onSelect: onClose },
  { label: 'Poprzednia', disabled: index === 0, onSelect: () => turn(index - 1) },
  { label: `${index + 1} / ${Math.max(1, count)}`, disabled: true },
  { label: 'Następna', disabled: index >= count - 1, onSelect: () => turn(index + 1) },
];

const artistSays = (text: string): Line => ({ speaker: ARTIST_ID, text });
const cookSays = (text: string): Line => ({ speaker: COOK_ID, text });

const outfitOf = (scene: StoryScene | undefined): { outfit?: string; hero?: string } => ({
  ...(scene?.outfit === undefined ? {} : { outfit: scene.outfit }),
  ...(scene?.hero === undefined ? {} : { hero: scene.hero }),
});

/** Moves between the menu, the game and its screens, and decides when to save. */
export class App {
  private readonly parts: AppParts;
  private chapters: Chapter[] = [];
  /** Also those still to come, for the menu. */
  private allChapters: Chapter[] = [];
  private levelsLoading: Promise<Map<string, Level>> | null = null;
  private levelsLoaded = new Map<string, Level>();
  private session: Session | null = null;
  private level: Level | null = null;
  /** A level opened by address is a test: it never touches the save. */
  private testing = false;
  private fromEditor = false;
  private playing = false;
  /** The painting for Safed, kept while Lomdi walks away from her within the level. */
  private easel: { levelId: string; subject: string; state: PaintState } | null = null;

  constructor(parts: AppParts) {
    this.parts = parts;
    parts.pauseButton.addEventListener('click', () => this.pause());
    window.addEventListener('keydown', ({ code }) => {
      if (code === 'Escape' || code === 'KeyP') this.pause();
    });
  }

  async start(testLevelId: string | null): Promise<void> {
    await this.guard(async () => {
      if (testLevelId !== null) {
        this.testing = true;
        this.fromEditor = testLevelId === TEST_LEVEL;
        await this.play(newGame('easy', this.fromEditor ? 'test' : testLevelId));
        return;
      }
      this.chapters = await loadChapters();
      this.allChapters = await loadAllChapters();
      const resume = takeResume();
      const save = resume && this.loadSave();
      if (resume && save && !this.parts.account.storyLocked()) await this.play(save, resume.fromWhite);
      else this.showMenu();
    });
  }

  /** A newer version is out: the menu loads it at once, play waits for the next menu or level. */
  onUpdate(): void {
    if (this.parts.screens.current === 'menu') void this.installUpdate(null);
  }

  /** Stops play and offers the pause menu; does nothing while other screens are open. */
  pause(): void {
    if (!this.playing || this.parts.screens.current !== null || this.parts.dialogue.active || this.parts.scene.busy) return;
    this.freeze();
    this.showPause();
  }

  // ---- Game events ----

  onCheckpoint(): void {
    this.parts.hud.toast(this.save() || this.testing ? 'Checkpoint!' : 'Checkpoint! (zapis niemożliwy)');
  }

  onScenes(ids: string[], insist = false): void {
    const { story, dialogue, chronicle, scene, game } = this.parts;
    const { data } = this.session!;
    const found = ids.flatMap((id) => (story.scenes[id] ? [{ id, content: story.scenes[id] }] : []));
    // One who likes her too little only sends her away; the scene waits for a better Relation.
    const refused = found.map(({ content }) => (insist ? null : refusal(story, data.choices, content, data.lasting)));
    const open = found.filter((_, index) => refused[index] === null);
    const scenes = open.map(({ content }) => content);
    // Walking away from the easel leaves its scene, and every one after it, to be played again.
    let leftAt: number | null = null;
    this.freeze();
    dialogue.play({
      steps: found.flatMap(({ content }, index) => {
        const instead = refused[index] ?? null;
        return instead === null ? content.steps : [instead];
      }),
      ...outfitOf(scenes[0]),
      choices: data.choices,
      lasting: data.lasting,
      ...this.portraitColors((id) => data.scenes.includes(id)),
      seen: seenBefore(story, found[0]?.id, (id) => data.scenes.includes(id)),
      onStage: async (step, skipped) => {
        if (step.stage === 'paint') {
          if (skipped || (await this.paintInScene(step.subject ?? ''))) return;
          leftAt = found.findIndex(({ content }) => content.steps.includes(step));
          return 'left';
        }
        game.scene.resume('game');
        await scene.perform(step, skipped);
        game.scene.pause('game');
      },
      onChoose: (step, option) => {
        data.choices[step.choice] = option.id;
        if (!this.testing) {
          chronicle.addAnswer(step.choice, option.id);
          // The next game begins with what the lasting characters think of her now.
          chronicle.setLasting(lastingRelations(story, data.choices, data.lasting));
        }
        if (hasOffended(story, data.choices)) this.earn('critic');
        // At once: neither death nor reloading takes an answer back.
        this.save();
      },
      onEnd: () => {
        for (const { id } of open.filter((scene) => leftAt === null || found.indexOf(scene) < leftAt)) {
          this.session!.markPlayed(id);
          if (!this.testing) chronicle.addScene(id, data.choices);
        }
        this.earn();
        if (scenes.some(({ over }) => over)) {
          this.endGame();
          return;
        }
        this.save();
        if (scenes.some(({ ends }) => ends)) {
          this.onFinish();
          return;
        }
        this.resume();
        // The phone may have been turned or the page hidden meanwhile.
        this.parts.scene.events.emit('playable');
      },
    });
  }

  /** Who is drawn in colour in a conversation: those who regained their colours, and everyone else in a world in colour. */
  private portraitColors(seen: (sceneId: string) => boolean): Pick<DialogueRequest, 'colored' | 'inColor' | 'grey'> {
    const { story } = this.parts;
    const colored = coloredCharacters(story, seen);
    if (this.level?.inColor) return { colored, inColor: true, grey: new Set() };
    return { colored, inColor: worldInColor(story, this.session!.data.choices, seen), grey: greyCharacters(story, seen) };
  }

  /** She chooses what to talk about; leaving without a word is allowed. */
  onTopics(characterId: string, ids: string[]): void {
    const { story, dialogue } = this.parts;
    const { data } = this.session!;
    const seen = (id: string): boolean => data.scenes.includes(id);
    this.freeze();
    void dialogue
      .ask({
        character: characterId,
        topics: ids.map((id) => ({ text: story.scenes[id]?.title ?? id, seen: seen(id) })),
        ...outfitOf(story.scenes[ids[0]!]),
        ...this.portraitColors(seen),
        seen,
      })
      .then((index) => {
        if (index === null) this.resume();
        else this.onScenes([ids[index]!]);
      });
  }

  onBook(id: string): void {
    const { story, chronicle } = this.parts;
    const book = story.books?.[id];
    if (!book) return;
    this.freeze();
    this.showReading(book, 'Odłóż', () => {
      const { data } = this.session!;
      if (!data.scenes.includes(id)) data.scenes.push(id);
      if (!this.testing) chronicle.addBook(id);
      this.earn();
      this.save();
      this.resume();
      this.parts.scene.events.emit('playable');
      // The finger that opened the book is still on the screen, perhaps above a button.
    }, 0, true);
  }

  onArtist(): void {
    const { data } = this.session!;
    const talk = this.parts.story.talk?.artist;
    if (isServed(data, 'artist')) {
      this.talk([artistSays(pickFrom(talk?.later))], { onEnd: () => this.leaveVendor() });
      return;
    }
    // The three are drawn once and kept; a test only borrows them.
    if (prepareOffer(data, data.levelId, this.parts.room, Math.random)) this.save();
    const greeting = pickFrom(talk?.greetings);
    if (this.artistOffer().length === 0) {
      this.talk([artistSays(pickFrom(talk?.soldOut))], { onEnd: () => this.leaveVendor() });
      return;
    }
    let look = false;
    this.talk(
      [
        artistSays(greeting),
        {
          choice: 'artist-look',
          character: ARTIST_ID,
          options: [optionOf('look', talk?.look, ARTIST_ID), optionOf('later', talk?.notToday, ARTIST_ID)],
        },
      ],
      { onChoose: (_step, option) => (look = option.id === 'look'), onEnd: () => (look ? this.showArtist() : this.leaveVendor()) },
    );
  }

  /** The level's paintings not bought yet. */
  private artistOffer(): Painting[] {
    const { data } = this.session!;
    return (data.offers[data.levelId] ?? []).map(paintingOf).filter((painting) => painting !== undefined && !this.parts.room.owns(painting.id)) as Painting[];
  }

  private showArtist(): void {
    const { screens } = this.parts;
    const { data } = this.session!;
    const leave = (): void => this.leaveVendor();
    screens.show({
      id: 'artist',
      guarded: true,
      title: ARTIST_NAME,
      text: [`Masz Pędzli: ${data.brushes}`],
      backdrop: 'dim',
      onBack: leave,
      buttons: this.artistOffer().map((painting): ScreenButton => {
        const poor = data.brushes < painting.price;
        const price = `${QUALITIES[painting.quality].label} · Pędzle: ${painting.price}`;
        return {
          label: painting.title,
          icon: create('img', { className: 'preview', src: `assets/${painting.image}`, alt: '' }),
          hint: poor ? `${price} (brakuje ${painting.price - data.brushes})` : price,
          disabled: poor || this.testing,
          onSelect: () => this.offerPainting(painting),
        };
      }),
      footer: [{ label: this.testing ? 'Odejdź (test: bez zakupów)' : 'Odejdź', onSelect: leave }],
    });
  }

  private offerPainting(painting: Painting): void {
    const { screens, room, store, hud, onRoomChange, playSound } = this.parts;
    const { data } = this.session!;
    const back = (): void => this.showArtist();
    screens.show({
      id: 'painting',
      guarded: true,
      title: painting.title,
      text: [`Parodia: ${painting.original}.`, `${QUALITIES[painting.quality].label}. Pędzle: ${painting.price}. Zostanie ${data.brushes - painting.price}.`],
      body: create('img', { className: 'painting', src: `assets/${painting.image}`, alt: painting.title }),
      backdrop: 'dim',
      onBack: back,
      buttons: [
        {
          label: 'Kup',
          onSelect: () => {
            // He sells once a level: saved together with the purchase.
            serve(data, 'artist');
            const result = buyPainting(painting, data.levelId, data, room, (save) => store.write(save), Math.random);
            if (result !== 'bought') {
              unserve(data, 'artist');
              this.talk([artistSays(pickFrom(this.parts.story.talk?.artist?.failed))], { onEnd: back });
              return;
            }
            onRoomChange();
            hud.update(this.session!);
            playSound('page');
            this.talk([artistSays(pickFrom(this.parts.story.talk?.artist?.bought))], { onEnd: () => this.leaveVendor() });
          },
        },
        { label: 'Nie teraz', onSelect: back },
      ],
    });
  }

  onCook(): void {
    const { story, chronicle } = this.parts;
    const { data } = this.session!;
    const mood = moodOf(data, story, (id) => chronicle.hasRecipe(id));
    const talk = story.talk?.hulia;
    const lines: Step[] = [cookSays(pickFrom(talk?.[mood]))];
    if (mood !== 'ready') {
      this.talk(lines, { onEnd: () => this.leaveVendor() });
      return;
    }
    let give = false;
    this.talk(
      [
        ...lines,
        {
          narration:
            data.mode === 'real'
              ? `Za Cebulę: +${RECIPES_PER_ONION} Przepisy. Cebule do oddania: ${onionsToGive(data).length}.`
              : `Za Cebulę: −1 życie, +${RECIPES_PER_ONION} Przepisy. Cebule do oddania: ${onionsToGive(data).length}, życia: ${data.lives}.`,
        },
        {
          choice: 'cook-onion',
          character: COOK_ID,
          options: [optionOf('give', talk?.give, COOK_ID), optionOf('keep', talk?.keep, COOK_ID)],
        },
      ],
      { onChoose: (_step, option) => (give = option.id === 'give'), onEnd: () => (give ? this.giveOnion() : this.leaveVendor()) },
    );
  }

  /** Saved at once: the onion and the life are gone for good. */
  private giveOnion(): void {
    const { story, chronicle, hud, playSound } = this.parts;
    const { data } = this.session!;
    const leave = (): void => this.leaveVendor();
    const ids = trade(data, story, (id) => chronicle.hasRecipe(id), Math.random);
    if (ids.length === 0) {
      leave();
      return;
    }
    if (!this.testing && !this.save()) {
      undoTrade(data);
      this.talk([cookSays(pickFrom(story.talk?.hulia?.failed))], { onEnd: leave });
      return;
    }
    if (!this.testing) for (const id of ids) chronicle.addRecipe(id);
    this.earn();
    hud.update(this.session!);
    playSound('page');
    const recipes = ids.flatMap((id) => (story.recipes?.[id] ? [story.recipes[id]] : []));
    this.talk([cookSays(pickFrom(story.talk?.hulia?.recipes))], {
      onEnd: () => this.showRecipesGiven(recipes, leave),
    });
  }

  private showRecipesGiven(recipes: Recipe[], leave: () => void): void {
    const again = (): void => this.showRecipesGiven(recipes, leave);
    this.parts.screens.show({
      id: 'cook-given',
      guarded: true,
      title: 'Nowe Przepisy',
      text: ['Są też w Kronice.'],
      backdrop: 'dim',
      onBack: leave,
      buttons: [...recipes.map((recipe): ScreenButton => ({ label: recipe.title, hint: 'Nowy Przepis', onSelect: () => this.showReading(recipePages(recipe), 'Wróć', again) })), { label: 'Dalej', onSelect: leave }],
    });
  }

  onGallerist(): void {
    const { levelId } = this.session!.data;
    if (!hasCommission(this.session!.data, levelId)) return;
    if (this.easel?.levelId !== levelId) {
      this.easel = { levelId, subject: pickFrom(this.parts.story.talk?.safed?.subjects), state: newPaintState() };
    }
    const { subject, state } = this.easel;
    let paintNow = false;
    this.talk(askSteps(this.parts.story.talk?.safed, subject, state.cells.some((cell) => cell !== null)), {
      onChoose: (_step, option) => (paintNow = option.id === PAINT_NOW),
      onEnd: () => (paintNow ? this.paint() : this.leaveVendor()),
    });
  }

  /** A conversation with the artist, Hulia or Safed stands the game still; its choices are never saved among those of the story. */
  private talk(steps: Step[], { onChoose, onEnd }: Pick<DialogueRequest, 'onChoose' | 'onEnd'>): void {
    this.freeze();
    this.parts.screens.hide();
    this.parts.dialogue.play({ steps, choices: {}, ...(onChoose ? { onChoose } : {}), onEnd });
  }

  private leaveVendor(): void {
    this.resume();
    this.parts.scene.events.emit('playable');
  }

  private paint(): void {
    const { subject, state } = this.easel!;
    showPaint(this.parts.screens, state, {
      title: GALLERIST_NAME,
      subject,
      onLeave: () => this.leaveVendor(),
      onDone: () => this.handOver(),
    });
  }

  /** A painting asked in a scene, e.g. the palace for Pianisty: no pay, no failure; too little paint only asks for more. True when it is given. */
  private paintInScene(subject: string): Promise<boolean> {
    const { dialogue, drawings, screens, playSound } = this.parts;
    const state = newPaintState();
    dialogue.setHidden(true);
    return new Promise((resolve) => {
      const done = (given: boolean): void => {
        screens.hide();
        dialogue.setHidden(false);
        resolve(given);
      };
      const open = (): void =>
        showPaint(screens, state, {
          title: 'Sztaluga',
          subject,
          paid: false,
          onLeave: () => done(false),
          onDone: () => {
            if (rewardFor(state.cells) === 0) {
              this.parts.hud.toast('Za mało farby na obraz. Maluj dalej.', 1600);
              open();
              return;
            }
            // Kept among her paintings, as Safed's are; a test keeps nothing.
            if (!this.testing) drawings.add(encode(state.cells, subject));
            playSound('page');
            done(true);
          },
        });
      open();
    });
  }

  /** The drawing goes to the account, the brushes and her leaving to the save; together, or not at all. */
  private handOver(): void {
    const { drawings, hud, playSound, scene } = this.parts;
    const { data } = this.session!;
    const { subject, state } = this.easel!;
    const reward = rewardFor(state.cells);
    const back = (): void => this.paint();
    if (reward === 0) {
      this.talk(handOverSteps(this.parts.story.talk?.safed, 'empty', 0), { onEnd: back });
      return;
    }
    data.brushes += reward;
    data.commissions.push(data.levelId);
    // A test keeps nothing; she leaves all the same.
    if (!this.testing && (!this.save() || !drawings.add(encode(state.cells, subject)))) {
      data.brushes -= reward;
      data.commissions.pop();
      this.save();
      this.talk(handOverSteps(this.parts.story.talk?.safed, 'failed', 0), { onEnd: back });
      return;
    }
    this.easel = null;
    hud.update(this.session!);
    playSound('page');
    this.talk(handOverSteps(this.parts.story.talk?.safed, 'paid', reward), {
      onEnd: () => {
        this.leaveVendor();
        scene.galleristLeaves();
      },
    });
  }

  onFeat(feat: 'combo' | 'breath' | 'nobodyLeft'): void {
    this.earn(feat);
  }

  onRescue(): void {
    if (this.testing) return;
    if (this.parts.achievements.tally('rescued') >= RESCUES) this.earn('rescuer');
  }

  onHurt(deadly: boolean): void {
    if (!this.parts.settings.vibration) return;
    navigator.vibrate?.(deadly ? 200 : 80);
  }

  /** Saved at once, so reloading the page does not give the life back. */
  onDeath(): void {
    this.save();
  }

  onGameOver(): void {
    const { data } = this.session!;
    const real = data.mode === 'real';
    this.freeze();
    void this.guard(async () => {
      // Real mode keeps the story, but the bosses' scenes play again.
      const replay = !real ? new Set<string>() : this.parts.settings.replayScenes ? 'all' : bossScenes(this.parts.story, (await this.levelData()).values());
      // Real mode goes back to the first level of the game: the pilot has no vampires to fear.
      applyGameOver(data, this.chapterOf(data.levelId)?.levels ?? [data.levelId], this.chapters[0]?.levels[0] ?? data.levelId, replay);
      this.save();
      this.showGameOver(data, real);
    });
  }

  private showGameOver(data: SaveData, real: boolean): void {
    this.parts.screens.show({
      id: 'game-over',
      title: 'Koniec żyć',
      ...(real ? { text: ['Od pierwszego Poziomu. Zdobyte Pędzle i Twoje wybory zostają, a Pędzle w Poziomach czekają na Ciebie znowu.', `Pędzle: ${data.brushes}. Kup coś w Sklepie, będzie łatwiej.`] } : {}),
      guarded: true,
      buttons: [
        { label: 'Zacznij od nowa', onSelect: () => this.playSafely(data) },
        { label: 'Menu', onSelect: () => this.showMenu() },
      ],
    });
  }

  onFinish(): void {
    const { data } = this.session!;
    const level = this.level!;
    const next = this.nextLevel(level.id);
    if (level.prologue && next !== null) {
      this.finishPrologue(data, next, true);
      return;
    }
    const summary = levelSummary(level, data);
    const { brushes } = summary;
    this.earnAtFinish(data, level, brushes.have === brushes.need && brushes.need > 0, this.endsChapter(level.id));
    void this.earnColors(data);
    const beaten = this.testing ? null : this.parts.records.add(level.id, summary);
    this.earnLamps();
    // A finished chapter gives its colour for good, to every game of the account: the red, and with it the dash.
    // Its last level finishes it; the epilogue after it is played with the new colour.
    const chapter = this.endsChapter(level.id) ? this.chapterOf(level.id) : undefined;
    if (chapter && !this.testing) this.parts.chronicle.addChapter(chapter.id);
    if (chapter === this.chapters[0] && chapter !== undefined) data.dash = true;
    if (chapter === this.chapters[1] && chapter !== undefined) data.joy = true;
    applyFinish(data, next);
    this.save();
    this.freeze();
    const epilogue = this.chapterOf(level.id)?.epilogue === level.id;
    const waiting = next === null && this.followingLevel(level.id) !== null;
    this.parts.screens.show({
      id: 'finish',
      title: chapter ? 'Rozdział ukończony!' : epilogue ? 'Epilog ukończony!' : 'Poziom ukończony!',
      ...(waiting ? { text: ['Następny Poziom już wkrótce.'] } : {}),
      body: summaryView(summary, beaten),
      guarded: true,
      buttons: [
        ...(next === null ? [] : [{ label: chapter ? 'Epilog' : 'Następny poziom', onSelect: () => this.playSafely(data) }]),
        { label: 'Menu', onSelect: () => this.showMenu() },
      ],
    });
  }

  onColor(step: number): void {
    this.parts.setHeroineColor(step);
  }

  onMusic(...keys: (string | undefined)[]): void {
    this.parts.playMusic(...keys);
  }

  /** The story has come to a bad end: the game begins anew, only the chronicle remembers. */
  private endGame(): void {
    const { mode, levelId } = this.session!.data;
    const data = newGame(mode, levelId, 0, this.parts.chronicle.lasting);
    if (!this.testing) this.parts.store.write(data);
    this.freeze();
    this.parts.playSound('gameOver');
    this.parts.screens.show({
      id: 'game-end',
      title: 'Koniec gry',
      guarded: true,
      buttons: [
        { label: 'Zacznij od nowa', onSelect: () => this.playSafely(data) },
        { label: 'Menu', onSelect: () => this.showMenu() },
      ],
    });
  }

  private earnAtFinish(data: SaveData, { main }: Level, allBrushes: boolean, last: boolean): void {
    const { story } = this.parts;
    const earned: AchievementId[] = [];
    if (data.flawless) earned.push(main.objects.some(({ type }) => type === 'boss') ? 'firstTerm' : 'flawless');
    if (allBrushes) earned.push('brushes');
    if (last) {
      earned.push('reality');
      if (data.mode === 'classic') earned.push('classic');
      if (data.mode === 'real') earned.push('realist');
      // Everyone of the chapter just finished.
      const cast = castOf(story, chapterScenes(story, this.chapterIndexOf(data.levelId)));
      const possible = friendsOf(story, (id) => (story.characters[id]?.relation ?? -1) >= 0, cast);
      if (possible > 0 && friendsOf(story, (id) => likesHer(story, data.choices, id, data.lasting), cast) >= possible) earned.push('friends');
    }
    this.earn(...earned);
  }

  /** How many vampires of each chapter achievement's chapter have been defeated in this game. */
  private colorProgress(save: SaveData, levels: ReadonlyMap<string, Level>): Partial<Record<AchievementId, { have: number; need: number }>> {
    const progress: Partial<Record<AchievementId, { have: number; need: number }>> = {};
    for (const id of ACHIEVEMENT_IDS) {
      const { chapter: chapterId } = achievement(id) as Achievement;
      const chapter = chapterId === undefined ? undefined : this.chapters.find((one) => one.id === chapterId);
      if (!chapter) continue;
      const found = chapter.levels.map((levelId) => levels.get(levelId)).filter((level) => level !== undefined);
      if (found.length === chapter.levels.length) progress[id] = colorsRestored(save, found);
    }
    return progress;
  }

  /** Every vampire of a chapter defeated in this game brings all its colours back. */
  private async earnColors(data: SaveData): Promise<void> {
    if (this.testing) return;
    const progress = this.colorProgress(data, await this.levelData());
    this.earn(...(Object.entries(progress) as [AchievementId, { have: number; need: number }][]).filter(([, { have, need }]) => need > 0 && have >= need).map(([id]) => id));
  }

  /** Levels of each chapter whose every lamp has been lit, in some game. */
  private lampProgress(): Partial<Record<AchievementId, { have: number; need: number }>> {
    const progress: Partial<Record<AchievementId, { have: number; need: number }>> = {};
    for (const id of ACHIEVEMENT_IDS) {
      const chapter = this.chapters.find((one) => one.id === (achievement(id) as Achievement).lamps);
      if (!chapter) continue;
      progress[id] = { have: chapter.levels.filter((levelId) => (this.parts.records.of(levelId)?.lamps ?? 0) >= LAMPS).length, need: chapter.levels.length };
    }
    return progress;
  }

  private earnLamps(): void {
    const progress = Object.entries(this.lampProgress()) as [AchievementId, { have: number; need: number }][];
    this.earn(...progress.filter(([, { have, need }]) => need > 0 && have >= need).map(([id]) => id));
  }

  /** Also everything the chronicle proves. */
  private earn(...ids: AchievementId[]): void {
    const { achievements, awards, chronicle, story } = this.parts;
    if (this.testing) return;
    awards.announce(achievements.earn([...ids, ...provenBy(chronicle, story)].filter((id) => !heldBack(id))).map((id) => achievement(id).title));
  }

  /** Straight on, without a summary. */
  private finishPrologue(data: SaveData, next: string, fromWhite: boolean): void {
    applyFinish(data, next);
    if (!this.testing) this.parts.store.write(data);
    this.playSafely(data, fromWhite);
  }

  // ---- Screens ----

  private showMenu(): void {
    if (this.testing) {
      this.leaveTest();
      return;
    }
    const { game, screens, menuOnly, account, roomView } = this.parts;
    if (account.isOutdated()) {
      location.reload();
      return;
    }
    this.leaveGame();
    game.scene.stop('game');
    menuOnly.hidden = false;
    this.earn();
    // Without the Fabuła she has no game to go on with; it waits on the account.
    const storyLocked = account.storyLocked();
    const save = storyLocked ? null : this.loadSave();
    void this.installUpdate(null);
    void this.levelData();
    const back = (): void => this.showMenu();
    roomView.show(this.parts.room.room);
    screens.show({
      id: 'menu',
      title: 'Rangalok',
      backdrop: 'menu',
      buttons: [],
      view: mainMenu({
        view: roomView,
        storyLocked,
        brushes: save?.brushes ?? null,
        whereNext: save ? this.whereNext(save) : null,
        onContinue: () => (save ? (this.nowhereToGo(save) ? this.showLevels(save, this.chapterIndexOf(save.levelId)) : this.playSafely(save)) : this.showNewGame(null)),
        onChapters: () => this.showChapters(save),
        onMultiplayer: () => void this.parts.fale.open(back),
        onChronicle: () => this.showChronicle(save, back),
        onFurnish: () => this.showFurnishing(save),
        onShop: save ? () => this.showShop(save, back) : null,
        onNewGame: () => this.showNewGame(save),
        onAccount: () => this.showAccount(),
        onFriends: () => this.parts.friends.show(back),
        friendRequests: this.parts.friends.requests,
        onSettings: () => this.showSettings(back),
      }),
    });
  }

  /** An admin has locked or unlocked the Fabuła: the menu shows it at once, a game being played ends with its Poziom. */
  onStoryLock(): void {
    if (this.parts.screens.current === 'menu') this.showMenu();
  }

  /** From an invitation of a friend: into Fale and her Poczekalnia (§13). */
  joinFale(code: string): void {
    this.parts.fale.join(code, () => this.showMenu());
  }

  private showFurnishing(save: SaveData | null): void {
    const again = (): void => this.showFurnishing(save);
    this.parts.showRoom(() => this.showMenu(), save ? () => this.showShop(save, again) : null);
  }

  private showShop(save: SaveData, back: () => void): void {
    this.parts.showShop(save, back, this.redEarned(save));
  }

  /** The first chapter finished in any game: the chronicle keeps it with the account. Games and records from before it count too. */
  private redEarned(save: SaveData | null): boolean {
    const first = this.chapters[0];
    const last = first?.levels.at(-1);
    if (!first || last === undefined) return false;
    const { chronicle, records } = this.parts;
    if (!chronicle.hasChapter(first.id) && (save?.dash || save?.completed.includes(last) || records.of(last) !== undefined)) chronicle.addChapter(first.id);
    return chronicle.hasChapter(first.id);
  }

  /** The second chapter finished in any game: the yellow, and with it Podskok radości. */
  private yellowEarned(save: SaveData | null): boolean {
    const second = this.chapters[1];
    const last = second?.levels.at(-1);
    if (!second || last === undefined) return false;
    const { chronicle, records } = this.parts;
    if (!chronicle.hasChapter(second.id) && (save?.joy || save?.completed.includes(last) || records.of(last) !== undefined)) chronicle.addChapter(second.id);
    return chronicle.hasChapter(second.id);
  }

  /** e.g. "Rozdz. I · Poziom 4". */
  private whereNext(save: SaveData): string {
    const index = this.chapterIndexOf(save.levelId);
    const chapter = this.chapters[index];
    const number = ROMAN[index] ?? String(index + 1);
    if (!chapter) return '';
    if (this.nowhereToGo(save)) return chapter.levels.every((id) => save.completed.includes(id)) ? `Rozdz. ${number} ukończony` : `Rozdz. ${number} · Już wkrótce`;
    if (prologuesOf(chapter).includes(save.levelId)) return `Rozdz. ${number} · Pilot`;
    if (chapter.epilogue === save.levelId) return `Rozdz. ${number} · Epilog`;
    const at = chapter.levels.indexOf(save.levelId);
    return `Rozdz. ${number} · ${at === chapter.levels.length - 1 ? 'Boss' : `Poziom ${at + 1}`}`;
  }

  private chapterIndexOf(levelId: string): number {
    return Math.max(0, this.chapters.findIndex((chapter) => chapterLevelIds(chapter).includes(levelId)));
  }

  /** The levels of every chapter, loaded once, for the cards and the chronicle. */
  private levelData(): Promise<Map<string, Level>> {
    this.levelsLoading ??= (async () => {
      const ids = this.chapters.flatMap(chapterLevelIds);
      const found = await Promise.all(ids.map((id) => loadLevel(id).catch(() => null)));
      this.levelsLoaded = new Map(found.filter((level) => level !== null).map((level) => [level.id, level]));
      return this.levelsLoaded;
    })();
    return this.levelsLoading;
  }

  private backdropOf(theme: string | undefined): Backdrop | null {
    return this.parts.backdropOf(theme ?? 'main');
  }

  /** Book ids of a level: in its hidden rooms and behind grey blocks in the main map. */
  private booksIn(level: Level | undefined): string[] {
    const areas = level ? [level.main, ...level.hiddenRooms] : [];
    return areas.flatMap(({ objects }) => objects.flatMap((object) => (object.type === 'book' ? [object.bookId] : [])));
  }

  private showChapters(save: SaveData | null): void {
    void this.guard(async () => {
      const levels = await this.levelData();
      const { chronicle } = this.parts;
      const back = (): void => this.showMenu();
      const done = (ids: readonly string[]): boolean => ids.length > 0 && ids.every((id) => save?.completed.includes(id));
      const cards = this.allChapters.map((chapter, index): ChapterCard => {
        const number = ROMAN[index] ?? String(index + 1);
        const previous = this.allChapters[index - 1];
        // A chapter whose every level is still to come waits like one without levels.
        const open = this.released(chapter).length > 0 && (!previous || done(previous.levels));
        const books = this.released(chapter).flatMap((id) => this.booksIn(levels.get(id)));
        const playIndex = this.chapters.findIndex(({ id }) => id === chapter.id);
        return {
          number,
          color: chapter.color ?? '#FDB51E',
          title: open ? (chapter.title ?? chapter.name) : null,
          tagline: chapter.tagline ?? '',
          description: chapter.description ?? '',
          state: open ? 'open' : 'locked',
          lockText: previous && !done(previous.levels) ? `Ukończ Rozdział ${ROMAN[index - 1] ?? index}` : 'Już wkrótce',
          progress: { done: chapter.levels.filter((id) => save?.completed.includes(id)).length, all: chapter.levels.length },
          books: books.length > 0 ? { found: books.filter((id) => chronicle.hasBook(id)).length, all: books.length } : null,
          backdrop: this.backdropOf(chapter.theme),
          action: save ? { label: 'Wybierz poziom', onClick: () => this.showLevels(save, playIndex) } : { label: 'Nowa gra', onClick: () => this.showNewGame(null) },
        };
      });
      const view = chaptersView({ cards, start: save ? this.chapterIndexOf(save.levelId) : 0, brushes: save?.brushes ?? null, soonBackdrop: this.backdropOf('ogrody'), onBack: back });
      this.parts.screens.show({ id: 'chapters', title: 'Rozdziały', backdrop: 'menu', buttons: [], view: view.element, onKey: view.onKey, onBack: back });
    });
  }

  private showLevels(save: SaveData, chapterIndex: number): void {
    void this.guard(async () => {
      const levels = await this.levelData();
      const { chronicle, story } = this.parts;
      const chapter = this.chapters[chapterIndex]!;
      const back = (): void => this.showChapters(save);
      // A later chapter begins with its prologue the first time.
      const previous = this.chapters[chapterIndex - 1];
      const previousDone = previous !== undefined && previous.levels.length > 0 && previous.levels.every((id) => save.completed.includes(id));
      const start = (id: string): void => {
        const begin = (): void => {
          const prologue = prologuesOf(chapter);
          // Played to its end before: the whole prologue, not only its first part.
          const first = id === chapter.levels[0] && chapterIndex > 0 && prologue.length > 0 && !save.completed.includes(prologue.at(-1)!);
          beginLevel(save, first ? prologue[0]! : id);
          this.parts.store.write(save);
          this.playSafely(save);
        };
        if (save.checkpointId === null) begin();
        else this.confirm('Zacząć ten Poziom?', 'Stracisz ostatni Checkpoint.', 'Tak, zacznij', begin, () => this.showLevels(save, chapterIndex));
      };
      const inPrologue = prologuesOf(chapter).includes(save.levelId);
      // The epilogue is the last card, open once the chapter is finished.
      const ids = [...chapter.levels, ...(chapter.epilogue === undefined ? [] : [chapter.epilogue])];
      const cards = ids.map((id, index): LevelCard => {
        const level = levels.get(id);
        const epilogue = id === chapter.epilogue;
        const boss = index === chapter.levels.length - 1;
        const about = chapter.about?.[id];
        const completed = save.completed.includes(id);
        const upcoming = this.isUpcoming(id);
        const now = id === save.levelId && !completed;
        // The next one is open too when it was added to the game after the chapter had been finished.
        const open = completed || now || (!inPrologue && index > 0 && save.completed.includes(ids[index - 1]!)) || (index === 0 && previousDone);
        const state = upcoming ? 'locked' : completed ? 'done' : now ? 'now' : open ? 'open' : 'locked';
        const checkpoints = (level?.main.objects ?? []).filter(({ type }) => type === 'checkpoint').sort((a, b) => a.x - b.x);
        const checkpoint = now && save.checkpointId !== null ? checkpoints.findIndex((object) => object.id === save.checkpointId) + 1 : 0;
        const books = this.booksIn(level);
        const book = books[0];
        const card: LevelCard = {
          kicker: epilogue ? 'EPILOG' : boss ? 'BOSS' : `POZIOM ${index + 1}`,
          title: level?.name ?? id,
          caption: about?.caption ?? level?.name ?? id,
          mark: epilogue ? 'E' : boss ? 'B' : String(index + 1),
          description: about?.description ?? '',
          state,
          status: upcoming ? 'JUŻ WKRÓTCE' : { done: 'UKOŃCZONY', now: checkpoint > 0 ? `W TOKU · CHECKPOINT ${checkpoint}` : 'W TOKU', open: 'OTWARTY', locked: 'ZABLOKOWANY' }[state],
          action:
            state === 'locked'
              ? null
              : state === 'now'
                ? { label: 'Graj', note: checkpoint > 0 ? `od lampki diya nr ${checkpoint}` : 'od początku', onClick: () => this.playSafely(save) }
                : { label: state === 'done' ? 'Zagraj ponownie' : 'Graj', onClick: () => start(id) },
          lockText: upcoming ? 'Już wkrótce' : epilogue ? 'Ukończ Rozdział' : inPrologue && index === 0 ? 'Ukończ Pilota' : `Ukończ ${index === 0 ? 'poprzedni Rozdział' : `Poziom ${index}`}`,
          backdrop: this.backdropOf(level?.theme),
        };
        if (book !== undefined && !upcoming) card.book = chronicle.hasBook(book) ? (story.books?.[book]?.title ?? '???') : null;
        const record = this.parts.records.of(id);
        card.record = record ? { goals: record.goals, time: record.time } : null;
        return card;
      });
      // A later chapter's prologue is a card of its own before the first level, to be played again.
      const pilot = chapterIndex > 0 ? this.pilotCard(save, chapter, levels, previousDone, start) : null;
      const current = ids.indexOf(save.levelId);
      const first = current >= 0 ? current : Math.max(0, ids.findIndex((id) => !save.completed.includes(id)));
      const view = levelsView({
        chapter: { number: ROMAN[chapterIndex] ?? String(chapterIndex + 1), title: chapter.title ?? chapter.name, color: chapter.color ?? '#FDB51E' },
        cards: pilot ? [pilot, ...cards] : cards,
        start: pilot ? (inPrologue ? 0 : first + 1) : first,
        brushes: save.brushes,
        onBack: back,
      });
      this.parts.screens.show({ id: 'levels', title: 'Poziomy', backdrop: 'menu', buttons: [], view: view.element, onKey: view.onKey, onBack: back });
    });
  }

  /** The whole prologue of a chapter, from its first part: open with the chapter, played again once finished. */
  private pilotCard(save: SaveData, chapter: Chapter, levels: Map<string, Level>, previousDone: boolean, start: (id: string) => void): LevelCard | null {
    const prologue = prologuesOf(chapter);
    const id = prologue[0];
    if (id === undefined) return null;
    // The level the heroine is not, e.g. Plac Nowy, where Trytytka is played.
    const level = levels.get(prologue.find((part) => levels.get(part)?.player !== undefined) ?? id);
    const about = chapter.about?.[id];
    const now = prologue.includes(save.levelId);
    const done = !now && save.completed.includes(prologue.at(-1)!);
    const open = done || now || previousDone || save.completed.includes(chapter.levels[0] ?? '');
    const state = now ? 'now' : done ? 'done' : open ? 'open' : 'locked';
    return {
      kicker: 'PILOT',
      title: level?.name ?? id,
      caption: about?.caption ?? 'Pilot',
      mark: 'P',
      description: about?.description ?? '',
      state,
      status: { done: 'UKOŃCZONY', now: 'W TOKU', open: 'OTWARTY', locked: 'ZABLOKOWANY' }[state],
      action:
        state === 'locked'
          ? null
          : state === 'now'
            ? { label: 'Graj', onClick: () => this.playSafely(save) }
            : { label: done ? 'Zagraj ponownie' : 'Graj', onClick: () => start(id) },
      lockText: 'Ukończ poprzedni Rozdział',
      backdrop: this.backdropOf(level?.theme),
    };
  }

  /** Chapters are not loaded while testing, so there is no menu to return to. */
  private leaveTest(): void {
    if (this.fromEditor) window.close();
    // Still here: the browser closes only tabs opened by the editor.
    location.assign(this.fromEditor ? 'editor/' : location.pathname);
  }

  private showNewGame(save: SaveData | null): void {
    const back = (): void => this.showMenu();
    const start = (mode: Mode): void => {
      const first = this.chapters[0]!;
      const prologue = prologuesOf(first)[0];
      const data = newGame(mode, prologue ?? first.levels[0]!, 0, this.parts.chronicle.lasting);
      this.parts.store.write(data);
      if (prologue === undefined || !this.knowsPrologue) this.playSafely(data);
      else this.offerPrologue(data);
    };
    this.parts.screens.show({ id: 'new-game', title: 'Nowa gra', backdrop: 'menu', buttons: [], onBack: back, view: newGameView({ brushes: save?.brushes ?? null, realOpen: opensRealMode((id) => this.parts.achievements.has(id)), onStart: start, onClose: back }) });
  }

  /** Its last scene has been seen in an earlier game. */
  private get knowsPrologue(): boolean {
    const { story, chronicle } = this.parts;
    return Object.entries(story.scenes).some(([id, { ends }]) => ends && chronicle.hasScene(id));
  }

  private offerPrologue(data: SaveData): void {
    const back = (): void => this.showMenu();
    const text = create('p', { className: 'lead' }, 'Znasz już początek tej historii.');
    const actions = create(
      'div',
      { className: 'ui-actions' },
      button('Zagraj wstęp', { onClick: () => this.playSafely(data) }),
      button('Pomiń wstęp', { kind: 'main', icon: 'next', iconAfter: true, onClick: () => this.skipPrologue(data) }),
    );
    actions.lastElementChild!.setAttribute('data-focus', '');
    this.parts.screens.show({ id: 'prologue', title: 'Wstęp', backdrop: 'menu', buttons: [], onBack: back, view: dialog('Wstęp', back, 'small', text, actions) });
  }

  /** The whole prologue, also when it has several parts. */
  private skipPrologue(data: SaveData): void {
    const next = this.chapterOf(data.levelId)?.levels[0];
    if (next !== undefined) this.finishPrologue(data, next, false);
  }

  private showPause(message?: string): void {
    const { screens } = this.parts;
    const resume = (): void => this.resume();
    screens.show({
      id: 'pause',
      title: 'Pauza',
      ...(message ? { text: [message] } : {}),
      onBack: resume,
      buttons: [
        { label: 'Wznów', onSelect: resume },
        ...(this.level?.prologue && !this.testing && this.knowsPrologue
          ? [{ label: 'Pomiń wstęp', onSelect: () => this.skipPrologue(this.session!.data) }]
          : []),
        {
          label: 'Zapisz',
          disabled: this.testing,
          onSelect: () => this.showPause(this.save() ? 'Zapisano. Wrócisz do ostatniego Checkpointa.' : 'Nie udało się zapisać.'),
        },
        { label: 'Kronika', onSelect: () => this.showChronicle(this.session!.data, () => this.showPause()) },
        { label: 'Ustawienia', onSelect: () => this.showSettings(() => this.showPause()) },
        { label: 'Menu', onSelect: () => this.quit() },
      ],
    });
  }

  private quit(): void {
    if (this.testing || this.parts.store.isSaved(this.session!.data)) {
      this.showMenu();
      return;
    }
    const back = (): void => this.showPause();
    this.parts.screens.show({
      id: 'quit',
      modern: true,
      title: 'Wyjść do menu?',
      text: ['Masz niezapisane zdobycze.'],
      onBack: back,
      buttons: [
        {
          label: 'Zapisz i wyjdź',
          onSelect: () => (this.save() ? this.showMenu() : this.showPause('Nie udało się zapisać.')),
        },
        { label: 'Wyjdź bez zapisu', onSelect: () => this.showMenu() },
        { label: 'Wróć', onSelect: back },
      ],
    });
  }

  /** Where in the chronicle the player was: it opens there again. */
  private chronicleAt: { tab: ChronicleTab; index: number } = { tab: 'relations', index: 0 };

  private showChronicle(save: SaveData | null, back: () => void): void {
    const again = (): void => this.showChronicle(save, back);
    const { story, chronicle, dialogue, screens, drawings } = this.parts;
    const levels = this.levelsLoaded;
    // Sections of the story are named like the levels.
    const levelNamed = (name: string): Level | undefined => [...levels.values()].find((level) => level.name === name);
    const levelNumber = (id: string): string => {
      if (this.chapters.some(({ epilogue }) => epilogue === id)) return 'Epilog';
      const chapter = this.chapters.find(({ levels: ids }) => ids.includes(id));
      const at = chapter?.levels.indexOf(id) ?? -1;
      return at < 0 ? '' : at === chapter!.levels.length - 1 ? 'Boss' : `Poziom ${at + 1}`;
    };
    const sections = (story.chapters ?? []).flatMap(({ sections: list }) => list);
    const speaksIn = (sceneId: string, characterId: string): boolean =>
      (story.scenes[sceneId]?.steps ?? []).some((step) => ('speaker' in step && step.speaker === characterId) || ('choice' in step && choiceCharacters(step).includes(characterId)));
    const colored = coloredCharacters(story, (id) => chronicle.hasScene(id));
    const released = this.releasedStory();
    const sceneIds = Object.keys(story.scenes);
    // Someone met only in a Poziom w przygotowaniu is not in the chronicle yet.
    const metLater = (characterId: string): boolean => {
      const speaks = sceneIds.filter((id) => speaksIn(id, characterId));
      return speaks.length > 0 && !speaks.some((id) => released.scene(id));
    };

    const relationsList = relations(story, save?.choices ?? {}, save?.scenes ?? [], save?.lasting).filter(({ characterId }) => !metLater(characterId)).map(({ characterId, name, label }): RelationEntry => {
      const character = story.characters[characterId]!;
      const { calls, about: realAbout, regains, alias } = character;
      const regained = regains === undefined || colored.has(characterId);
      const known = (id: string): boolean => chronicle.hasScene(id);
      // Under an alias she is described as she was met.
      const about = underAlias(character, known) ? alias!.about : realAbout;
      const look = lookOf(story, characterId, known);
      const where = sections.filter(({ scenes }) => scenes.some((id) => chronicle.hasScene(id) && speaksIn(id, characterId))).map(({ title }) => title);
      return {
        name,
        label,
        ...(calls ? { calls } : {}),
        ...(about ? { about } : {}),
        where: where.join(', '),
        portrait: `assets/portraits/${characterId}${regains !== undefined && regained ? '-color' : look ? `-${look}` : ''}.png`,
        colored: regained,
      };
    });
    const places = bookPlaces(levels.values());
    const books = Object.entries(story.books ?? {}).filter(([id]) => released.book(id)).map(([id, book]): BookEntry => {
      const place = places.get(id);
      return { title: book.title, where: place ? levelNumber(place.levelId) : '', hiddenRoom: place?.hiddenRoom ?? false, pages: chronicle.hasBook(id) ? book.pages : null };
    });
    const recipes = RECIPE_ITEMS.flatMap((item) => recipesOf(story, item).map(([id, recipe]): RecipeEntry => ({ item, recipe: chronicle.hasRecipe(id) ? recipe : null })));
    const scenes = scenePages(story).filter(({ section }) => released.section(section)).flatMap(({ section, scenes: ids }) => {
      // Names of places not reached yet would give the story away.
      const reached = sections.some((one) => one.title === section && one.scenes.some((id) => chronicle.hasScene(id)));
      const backdrop = section ? this.backdropOf(levelNamed(section)?.theme) : null;
      return ids.map((id): SceneEntry => {
        const scene = story.scenes[id];
        const seen = scene !== undefined && chronicle.hasScene(id);
        return {
          title: seen ? scene.title : null,
          where: section === '' ? '' : reached ? section : '???',
          backdrop,
          watch: () => {
            screens.hide();
            const shown = coloredCharacters(story, (other) => other !== id && chronicle.hasScene(other));
            dialogue.play({ steps: scene!.steps, ...outfitOf(scene), choices: chronicle.choicesOf(id), colored: shown, seen: seenBefore(story, id, (other) => chronicle.hasScene(other)), readOnly: true, onEnd: again });
          },
        };
      });
    });
    const choices = storyChoices(story).filter(({ sceneId }) => released.scene(sceneId)).map(({ sceneId, section, step }): ChoiceEntry => {
      const known = chronicle.answersOf(step.choice);
      const reached = sections.some((one) => one.title === section && one.scenes.some((id) => chronicle.hasScene(id)));
      return {
        title: chronicle.hasScene(sceneId) || known.size > 0 ? (story.scenes[sceneId]?.title ?? null) : null,
        where: section === '' ? '' : reached ? section : '???',
        character: choiceCharacters(step).map((id) => nameOf(story, id, (scene) => chronicle.hasScene(scene))).join(', '),
        answers: step.options.map(({ id, text, sentiment }) => ({ text: known.has(id) ? text : null, sentiment, now: save?.choices[step.choice] === id })),
      };
    });
    screens.show({
      id: 'chronicle',
      title: 'Kronika',
      backdrop: this.backdrop,
      buttons: [],
      onBack: back,
      view: chronicleView({
        relations: relationsList,
        books,
        recipes,
        scenes,
        choices,
        drawings: drawings.all,
        at: this.chronicleAt,
        backText: this.playing ? 'Pauza' : 'Menu',
        onBack: back,
        onMove: (at) => (this.chronicleAt = at),
      }),
    });
    // Where the books lie is known once the levels are loaded.
    if (levels.size === 0) void this.levelData().then((map) => {
      this.levelsLoaded = map;
      if (screens.current === 'chronicle') again();
    });
  }

  private showAccount(): void {
    const { account, screens, achievements, chronicle, story, room, heroineImage } = this.parts;
    const back = (): void => this.showMenu();
    const save = this.loadSave();
    const again = (message?: string): void => {
      const status = message ? { text: message, good: false } : account.status();
      const released = this.releasedStory();
      const books = Object.keys(story.books ?? {}).filter((id) => released.book(id));
      const recipes = Object.keys(story.recipes ?? {});
      const counted: Partial<Record<AchievementId, { have: number; need: number }>> = {
        books: { have: books.filter((id) => chronicle.hasBook(id)).length, need: books.length },
        recipes: { have: recipes.filter((id) => chronicle.hasRecipe(id)).length, need: recipes.length },
        ...(save ? this.colorProgress(save, this.levelsLoaded) : {}),
        ...this.lampProgress(),
        paths: answersKnown(story, (choice) => chronicle.answersOf(choice), (id) => released.scene(id)),
      };
      const chaptersDone = this.chapters.filter(({ levels }) => levels.every((id) => save?.completed.includes(id))).length;
      const things = DECOR.length;
      screens.show({
        id: 'account',
        title: 'Konto',
        backdrop: 'menu',
        buttons: [],
        onBack: back,
        view: accountView({
          nick: account.nick,
          avatar: heroineImage,
          status,
          stats: [
            ...(account.storyLocked()
              ? []
              : ([
                  ['Tryb tej gry', save ? MODE_LABELS[save.mode] : '—'],
                  ['Rozdziały', `${chaptersDone} z ${this.allChapters.length}`],
                ] satisfies [string, string][])),
            ['Rzeczy w Pokoju', `${room.room.owned.filter((id) => DECOR.some((item) => item.id === id)).length} z ${things}`],
            ['Obrazy', String(room.room.owned.filter((id) => id.startsWith('painting-')).length)],
            ['Malunki', String(this.parts.drawings.all.length)],
          ],
          faleStats: account.faleStats,
          achievements: ACHIEVEMENT_IDS.map((id) => {
            const { title, hint, secret } = achievement(id);
            const progress = counted[id];
            const earned = achievements.has(id);
            const note = heldBack(id) && !earned ? ' Odblokuje się, gdy gra będzie miała wszystkie Rozdziały.' : '';
            return { title, icon: achievementIcon(id), hint: hint + note, secret: Boolean(secret), earned, ...(progress && progress.need > 0 ? { progress } : {}) };
          }),
          onPassword: () => account.password(screens, () => again()),
          onAdmin: account.admin ? () => location.assign('admin/') : null,
          onLogout: () => void account.logout().then((problem) => problem && again(problem)),
          onClose: back,
        }),
      });
    };
    again();
  }

  private showReading(reading: Reading, close: string, onClose: () => void, index = 0, guarded = false): void {
    const lines = (reading.pages[index] ?? '').split('\n').map((line) => create('p', {}, line));
    this.parts.screens.show({
      id: 'reading',
      guarded,
      title: reading.title,
      body: create('div', { className: 'page' }, ...lines),
      backdrop: this.backdrop,
      onBack: onClose,
      buttons: [],
      footer: pager(close, onClose, index, reading.pages.length, (to) => {
        this.parts.playSound('page');
        this.showReading(reading, close, onClose, to);
      }),
      focusFooter: 'last',
    });
  }

  private get backdrop(): 'menu' | 'dim' {
    return this.playing ? 'dim' : 'menu';
  }

  private showSettings(back: () => void): void {
    const { screens, settings, onSettingsChange, fullscreen } = this.parts;
    screens.show({
      id: 'settings',
      title: 'Ustawienia',
      backdrop: this.backdrop,
      buttons: [],
      onBack: back,
      view: settingsView({ settings, onChange: onSettingsChange, build: describeBuild(__BUILD__), fullscreen, onClose: back, arrange: this.parts.arrange, statusVisible: this.parts.friends.statusVisible }),
    });
  }

  /** A question over the room: the safe answer first. */
  private confirm(title: string, text: string, label: string, onAccept: () => void, onBack: () => void): void {
    const actions = create('div', { className: 'ui-actions' }, button('Anuluj', { onClick: onBack }), button(label, { kind: 'main', onClick: onAccept }));
    actions.firstElementChild!.setAttribute('data-focus', '');
    this.parts.screens.show({ id: 'confirm', title, backdrop: 'menu', buttons: [], onBack, view: dialog(title, onBack, 'small', create('p', { className: 'lead' }, text), actions) });
  }

  private showError(details: string[]): void {
    this.leaveGame();
    this.parts.game.scene.stop('game');
    const list = create('ul', {}, ...details.map((text) => create('li', {}, text)));
    this.parts.screens.show({
      id: 'error',
      modern: true,
      title: 'Nie udało się wczytać planszy',
      body: list,
      backdrop: 'menu',
      buttons: this.testing || this.chapters.length > 0 ? [{ label: 'Menu', onSelect: () => this.showMenu() }] : [],
    });
  }

  // ---- Play ----

  /** `data` is saved already, so after a reload into a newer version the level starts from the save. */
  private playSafely(data: SaveData, fromWhite = false): void {
    if (this.parts.account.storyLocked()) {
      this.showMenu();
      return;
    }
    void this.guard(async () => {
      if (this.parts.update.ready() && !this.testing) {
        this.parts.screens.show({ id: 'loading', title: fromWhite ? '' : 'Wczytywanie', buttons: [], backdrop: fromWhite ? 'white' : 'menu' });
        if (await this.installUpdate(fromWhite)) return;
      }
      await this.play(data, fromWhite);
    });
  }

  /** Only between levels: nothing since the last save is lost. `resume` starts the level after the reload. */
  private async installUpdate(resume: boolean | null): Promise<boolean> {
    if (this.testing || !this.parts.update.ready()) return false;
    keepResume(resume);
    if (await this.parts.update.install()) return true;
    keepResume(null);
    return false;
  }

  private async play(data: SaveData, fromWhite = false): Promise<void> {
    const { game, hud, touch, screens, pauseButton, menuOnly } = this.parts;
    // Another level may be loading only from a screen, so no second start can slip in.
    screens.show({ id: 'loading', title: fromWhite ? '' : 'Wczytywanie', buttons: [], backdrop: fromWhite ? 'white' : 'menu' });
    const level = this.fromEditor ? loadTestLevel() : await loadLevel(data.levelId);
    await addOwnAssets(game.textures, level);
    this.level = level;
    // A test can try everything; else the colours of the account, unless the grey mirror stands in the room:
    // it leaves the powers the level's chapter is made for.
    const placed = this.parts.room.room.placed.map(({ id }) => id);
    const chapter = this.chapterIndexOf(data.levelId);
    const red = this.testing || hasRed(this.redEarned(data), placed, chapter);
    data.dash = red;
    const yellow = this.testing || hasYellow(this.yellowEarned(data), placed, chapter);
    data.joy = yellow;
    this.session = new Session(data, (id) => likesHer(this.parts.story, data.choices, id, data.lasting), level.prologue ? NO_PERKS : this.perks);
    this.session.answeredAll = ({ character, sentiment, chapter }) => {
      const { story } = this.parts;
      const index = chapter === undefined ? -1 : this.chapters.findIndex(({ id }) => id === chapter);
      return allAnswered(story, data.choices, character, sentiment, index < 0 ? undefined : chapterScenes(story, index));
    };
    // The bosses' scenes play at every fight, and those that finish the level every time; every scene with the setting.
    const replayed = this.parts.settings.replayScenes ? 'all' : new Set([...bossScenes(this.parts.story, [level]), ...endingScenes(this.parts.story, level)]);
    // A procession begun anew asks its choice again.
    if (replayed !== 'all' && level.procession && data.checkpointId === null) replayed.add(level.procession.scene);
    this.session.replay(replayed, levelScenes(level));
    this.clearInput();
    const color = level.heroineColor ?? FULL_COLOR;
    // A test has the dash, but shows the colours the level gives her.
    this.parts.setHeroineColor(level.prologue || this.testing ? color : heroineColorOf(color, red, yellow));
    this.setLook(level.prologue === true);
    // A level's own track, else its theme's.
    this.parts.playMusic(level.id, level.theme);
    game.scene.start('game', { level, session: this.session, fromWhite });
    this.playing = true;
    menuOnly.hidden = true;
    hud.setVisible(!level.prologue);
    hud.update(this.session);
    touch.setVisible(true);
    touch.setDashVisible(data.dash && !level.prologue);
    pauseButton.hidden = false;
    screens.hide();
  }

  /** The prologue needs no buttons for jumping and breath. */
  private setLook(prologue: boolean): void {
    document.body.classList.remove('drained');
    document.body.classList.toggle('prologue', prologue);
  }

  private resume(): void {
    const { game, screens, touch, pauseButton } = this.parts;
    screens.hide();
    this.clearInput();
    touch.setVisible(true);
    pauseButton.hidden = false;
    game.scene.resume('game');
  }

  private freeze(): void {
    const { game, touch, pauseButton } = this.parts;
    touch.setVisible(false);
    pauseButton.hidden = true;
    this.clearInput();
    game.scene.pause('game');
  }

  private leaveGame(): void {
    const { hud, touch, pauseButton } = this.parts;
    this.playing = false;
    this.session = null;
    this.setLook(false);
    this.parts.playMusic('menu');
    hud.setVisible(false);
    touch.setVisible(false);
    pauseButton.hidden = true;
  }

  private clearInput(): void {
    this.parts.touch.reset();
    this.parts.input.clear();
  }

  /** Equipment standing in the room; the session uses it only in Real mode. */
  private get perks(): Perks {
    const { room } = this.parts;
    return perksOf(room.room.placed.map(({ id }) => id), (id) => room.owns(id));
  }

  private save(): boolean {
    return !this.testing && this.session !== null && this.parts.store.write(this.session.data);
  }

  /** A saved level may have been removed from the game since. */
  private loadSave(): SaveData | null {
    const save = this.parts.store.load();
    if (save && !this.chapterOf(save.levelId)) beginLevel(save, this.chapters[0]!.levels[0]!);
    return save;
  }

  private chapterOf(levelId: string): Chapter | undefined {
    return this.chapters.find((chapter) => chapterLevelIds(chapter).includes(levelId));
  }

  /** Its last level, not the epilogue, finishes a chapter. */
  private endsChapter(levelId: string): boolean {
    const chapter = this.chapterOf(levelId);
    return chapter !== undefined && chapter.levels.at(-1) === levelId;
  }

  /** The level after this one in its chapter, released or not. */
  private followingLevel(levelId: string): string | null {
    const chapter = this.chapterOf(levelId);
    if (!chapter) return null;
    // The prologue goes on with its next part, then with the first level.
    const ids = chapterLevelIds(chapter);
    return ids[ids.indexOf(levelId) + 1] ?? null;
  }

  /** The level to play after this one; none at the end of the chapter or before a Poziom w przygotowaniu. */
  private nextLevel(levelId: string): string | null {
    const next = this.followingLevel(levelId);
    return next !== null && this.isUpcoming(next) ? null : next;
  }

  /** Poziom w przygotowaniu: not released yet; an admin plays it all the same. */
  private isUpcoming(levelId: string): boolean {
    if (this.parts.account.admin) return false;
    const chapter = this.chapterOf(levelId);
    return chapter !== undefined && upcomingOf(chapter).has(levelId);
  }

  /** What of the story the chronicle shows: nothing of the Poziomy w przygotowaniu nor of those outside every chapter, except to an admin. */
  private releasedStory(): Released {
    const { account, story } = this.parts;
    const hidden = account.admin ? [] : [...this.chapters.flatMap((chapter) => [...upcomingOf(chapter)]), ...[...this.levelsLoaded.keys()].filter((id) => this.chapterOf(id) === undefined)];
    return releasedStory(story, this.levelsLoaded.values(), new Set(hidden), account.admin);
  }

  /** The levels of the chapter that can be played now. */
  private released(chapter: Chapter): string[] {
    return this.parts.account.admin ? chapter.levels : chapter.levels.filter((id) => !upcomingOf(chapter).has(id));
  }

  /** True once the last level is done; until then there is always somewhere to continue. */
  private isChapterDone(save: SaveData): boolean {
    return save.checkpointId === null && save.completed.includes(save.levelId) && this.nextLevel(save.levelId) === null;
  }

  /** Nothing to continue: the chapter is done, or the next level is still to come. */
  private nowhereToGo(save: SaveData): boolean {
    return this.isChapterDone(save) || this.isUpcoming(save.levelId);
  }

  private async guard(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      if (!(error instanceof LevelError)) console.error(error);
      this.showError(error instanceof LevelError ? error.details : ['Nieoczekiwany błąd.']);
    }
  }
}
