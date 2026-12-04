import type Phaser from 'phaser';
import { achievement, ACHIEVEMENT_IDS, provenBy, type AchievementId, type Achievements } from './core/achievements';
import type { Awards } from './ui/awards';
import type { Chronicle } from './core/chronicle';
import { FULL_COLOR } from './core/colorMask';
import type { InputState } from './core/input';
import { newGame, type Mode, type SaveData, SaveStore } from './core/save';
import { applyFinish, applyGameOver, beginLevel, Session } from './core/session';
import type { Settings } from './core/settings';
import { LevelError, loadChapters, loadLevel, loadTestLevel, TEST_LEVEL } from './level/load';
import type { Chapter, Level } from './level/types';
import type { GameScene } from './scenes/GameScene';
import { recipePages, scenePages, type Reading } from './story/pages';
import { recipesOf } from './story/recipes';
import { COOK_LINES, COOK_NAME, moodOf, onionsToGive, RECIPES_PER_ONION, trade, undoTrade } from './story/cook';
import type { SoundKey } from './config/sounds';
import { coloredCharacters, friendsOf, hasOffended, likesHer, relations } from './story/relations';
import { RECIPE_ITEMS, type Story, type StoryScene, type Recipe } from './story/types';
import type { Dialogue } from './ui/dialogue';
import type { Hud } from './ui/hud';
import { create } from './ui/dom';
import type { ScreenButton, Screens } from './ui/screens';
import { createSettingsForm } from './ui/settingsForm';
import { describeBuild } from './core/updates';
import { ARTIST_GREETINGS, ARTIST_NAME, buyPainting, paintingOf, prepareOffer } from './room/artist';
import { QUALITIES, type Painting } from './room/paintings';
import type { RoomStore } from './room/store';
import type { TouchControls } from './ui/touchControls';
import { encode, rewardFor } from './paint/drawing';
import { GALLERIST_ASK, GALLERIST_LINES, GALLERIST_NAME, hasCommission, SUBJECTS } from './paint/gallerist';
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
  awards: Awards;
  story: Story;
  hud: Hud;
  store: SaveStore;
  settings: Settings;
  onSettingsChange: () => void;
  showRoom: (back: () => void) => void;
  showShop: (save: SaveData, back: () => void) => void;
  room: RoomStore;
  /** Lomdi's paintings for Safed, shown on the easels. */
  drawings: DrawingStore;
  /** Something new is in the room. */
  onRoomChange: () => void;
  account: {
    /** The state or the session has changed elsewhere: the page must sign in again. */
    isOutdated: () => boolean;
    show: (back: () => void) => void;
  };
  update: {
    /** A newer version of the game has been published. */
    ready: () => boolean;
    /** Sends what is not saved yet and loads the newer version; false when it cannot now. */
    install: () => Promise<boolean>;
  };
  playSound: (key: SoundKey) => void;
  playMusic: (theme?: string) => void;
  setHeroineColor: (step: number) => void;
  pauseButton: HTMLElement;
  /** Elements that make sense only in the main menu. */
  menuOnly: HTMLElement;
}

const MODES: { mode: Mode; label: string; hint: string }[] = [
  { mode: 'easy', label: 'Łatwy', hint: 'Koniec żyć cofa do początku Poziomu' },
  { mode: 'classic', label: 'Klasyczny', hint: 'Koniec żyć cofa do początku Rozdziału' },
];

const AWARDS_ON_PAGE = 6;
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
const countOf = (ids: readonly string[], has: (id: string) => boolean): string => `${ids.filter(has).length} z ${ids.length}`;

/** Buttons turning pages. */
const pager = (close: string, onClose: () => void, index: number, count: number, turn: (to: number) => void): ScreenButton[] => [
  { label: close, onSelect: onClose },
  { label: 'Poprzednia', disabled: index === 0, onSelect: () => turn(index - 1) },
  { label: `${index + 1} / ${Math.max(1, count)}`, disabled: true },
  { label: 'Następna', disabled: index >= count - 1, onSelect: () => turn(index + 1) },
];

const outfitOf = (scene: StoryScene | undefined): { outfit?: string } => (scene?.outfit === undefined ? {} : { outfit: scene.outfit });

/** Moves between the menu, the game and its screens, and decides when to save. */
export class App {
  private readonly parts: AppParts;
  private chapters: Chapter[] = [];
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
      const resume = takeResume();
      const save = resume && this.loadSave();
      if (resume && save) await this.play(save, resume.fromWhite);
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

  onScenes(ids: string[]): void {
    const { story, dialogue, chronicle, scene, game } = this.parts;
    const { data } = this.session!;
    const scenes = ids.map((id) => story.scenes[id]).filter((found) => found !== undefined);
    this.freeze();
    dialogue.play({
      steps: scenes.flatMap(({ steps }) => steps),
      ...outfitOf(scenes[0]),
      choices: data.choices,
      colored: coloredCharacters(story, (id) => data.scenes.includes(id)),
      onStage: async (step, skipped) => {
        game.scene.resume('game');
        await scene.perform(step, skipped);
        game.scene.pause('game');
      },
      onChoose: (step, option) => {
        data.choices[step.choice] = option.id;
        if (hasOffended(story, data.choices)) this.earn('critic');
        // At once: neither death nor reloading takes an answer back.
        this.save();
      },
      onEnd: () => {
        for (const id of ids) {
          if (!data.scenes.includes(id)) data.scenes.push(id);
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
    const { levelId } = data;
    this.freeze();
    // The three are drawn once and kept; a test only borrows them.
    if (prepareOffer(data, levelId, this.parts.room, Math.random)) this.save();
    const greeting = ARTIST_GREETINGS[Math.floor(Math.random() * ARTIST_GREETINGS.length)]!;
    this.showArtist(greeting);
  }

  private showArtist(greeting: string): void {
    const { screens, room } = this.parts;
    const { data } = this.session!;
    const leave = (): void => {
      this.resume();
      this.parts.scene.events.emit('playable');
    };
    const offer = (data.offers[data.levelId] ?? []).map(paintingOf).filter((painting) => painting !== undefined && !room.owns(painting.id)) as Painting[];
    screens.show({
      id: 'artist',
      guarded: true,
      title: ARTIST_NAME,
      text: offer.length === 0 ? ['Wszystkie moje obrazy wiszą już u pani! Proszę wrócić, jak namaluję nowe.'] : [greeting, `Masz Pędzli: ${data.brushes}`],
      backdrop: 'dim',
      onBack: leave,
      buttons: offer.map((painting): ScreenButton => {
        const poor = data.brushes < painting.price;
        const price = `${QUALITIES[painting.quality].label} · Pędzle: ${painting.price}`;
        return {
          label: painting.title,
          icon: create('img', { className: 'preview', src: `assets/${painting.image}`, alt: '' }),
          hint: poor ? `${price} (brakuje ${painting.price - data.brushes})` : price,
          disabled: poor || this.testing,
          onSelect: () => this.offerPainting(painting, () => this.showArtist(greeting), leave),
        };
      }),
      footer: [{ label: this.testing ? 'Odejdź (test: bez zakupów)' : 'Odejdź', onSelect: leave }],
    });
  }

  private offerPainting(painting: Painting, back: () => void, leave: () => void): void {
    const { screens, room, store, hud, onRoomChange, playSound } = this.parts;
    const { data } = this.session!;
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
            const result = buyPainting(painting, data.levelId, data, room, (save) => store.write(save), Math.random);
            if (result !== 'bought') {
              this.showArtistMessage('Ojej, coś poszło nie tak. Nie udało się zapisać zakupu.', back);
              return;
            }
            onRoomChange();
            hud.update(this.session!);
            playSound('page');
            this.showArtistMessage('Dziękuję, madam! Obraz czeka już w Twoim pokoju. Następnym razem pokażę nowe!', leave);
          },
        },
        { label: 'Nie teraz', onSelect: back },
      ],
    });
  }

  private showArtistMessage(text: string, onClose: () => void): void {
    this.parts.screens.show({
      id: 'artist-message',
      guarded: true,
      title: ARTIST_NAME,
      text: [text],
      backdrop: 'dim',
      onBack: onClose,
      buttons: [{ label: 'Dalej', onSelect: onClose }],
    });
  }

  onCook(): void {
    this.freeze();
    this.showCook();
  }

  private showCook(): void {
    const { story, chronicle, screens } = this.parts;
    const { data } = this.session!;
    const mood = moodOf(data, story, (id) => chronicle.hasRecipe(id));
    const leave = (): void => {
      this.resume();
      this.parts.scene.events.emit('playable');
    };
    const onions = onionsToGive(data).length;
    screens.show({
      id: 'cook',
      guarded: true,
      title: COOK_NAME,
      text: [COOK_LINES[mood], ...(mood === 'learned' ? [] : [`Cebule do oddania: ${onions}. Życia: ${data.lives}.`])],
      body: create('img', { className: 'portrait', src: 'assets/portraits/hulia.png', alt: '' }),
      backdrop: 'dim',
      onBack: leave,
      buttons: [
        ...(mood === 'ready' ? [{ label: 'Oddaj Cebulę', hint: `−1 życie, +${RECIPES_PER_ONION} Przepisy`, onSelect: () => this.giveOnion(leave) }] : []),
        { label: 'Odejdź', onSelect: leave },
      ],
    });
  }

  /** Saved at once: the onion and the life are gone for good. */
  private giveOnion(leave: () => void): void {
    const { story, chronicle, hud, playSound } = this.parts;
    const { data } = this.session!;
    const ids = trade(data, story, (id) => chronicle.hasRecipe(id), Math.random);
    if (ids.length === 0) return;
    if (!this.testing && !this.save()) {
      undoTrade(data);
      this.showCook();
      return;
    }
    if (!this.testing) for (const id of ids) chronicle.addRecipe(id);
    this.earn();
    hud.update(this.session!);
    playSound('page');
    const recipes = ids.flatMap((id) => (story.recipes?.[id] ? [story.recipes[id]] : []));
    this.showRecipesGiven(recipes, leave, 'No, Mysza, zapisuj, bo dwa razy nie powtarzam! Dobra, powtarzam, ale tylko w Kronice!');
  }

  private showRecipesGiven(recipes: Recipe[], leave: () => void, text = 'Przepisy są też w Kronice.'): void {
    const again = (): void => this.showRecipesGiven(recipes, leave);
    this.parts.screens.show({
      id: 'cook-given',
      guarded: true,
      title: COOK_NAME,
      text: [text],
      backdrop: 'dim',
      onBack: leave,
      buttons: [...recipes.map((recipe): ScreenButton => ({ label: recipe.title, hint: 'Nowy Przepis', onSelect: () => this.showReading(recipePages(recipe), 'Wróć', again) })), { label: 'Dalej', onSelect: leave }],
    });
  }

  onGallerist(): void {
    const { levelId } = this.session!.data;
    if (!hasCommission(this.session!.data, levelId)) return;
    this.freeze();
    if (this.easel?.levelId !== levelId) {
      this.easel = { levelId, subject: SUBJECTS[Math.floor(Math.random() * SUBJECTS.length)]!, state: newPaintState() };
    }
    const { subject, state } = this.easel;
    const leave = (): void => {
      this.resume();
      this.parts.scene.events.emit('playable');
    };
    const begun = state.cells.some((cell) => cell !== null);
    this.parts.screens.show({
      id: 'gallerist',
      guarded: true,
      title: GALLERIST_NAME,
      text: begun ? ['No i jak tam, kochana? Obraz już prawie gotowy?', `Temat: ${subject}.`] : [`${GALLERIST_ASK}${subject}.`, 'Zapłacę od 5 do 20 Pędzli, zależnie od tego, ile w nim pracy.'],
      body: create('img', { className: 'portrait', src: 'assets/portraits/safed.png', alt: '' }),
      backdrop: 'dim',
      onBack: leave,
      buttons: [
        { label: begun ? 'Maluję dalej' : 'Namaluję!', onSelect: () => this.paint(leave) },
        { label: 'Nie teraz', onSelect: leave },
      ],
    });
  }

  private paint(leave: () => void): void {
    const { subject, state } = this.easel!;
    showPaint(this.parts.screens, state, {
      title: GALLERIST_NAME,
      subject,
      onLeave: leave,
      onDone: () => this.handOver(leave),
    });
  }

  /** The drawing goes to the account, the brushes and her leaving to the save; together, or not at all. */
  private handOver(leave: () => void): void {
    const { drawings, hud, playSound, scene } = this.parts;
    const { data } = this.session!;
    const { subject, state } = this.easel!;
    const back = (): void => this.paint(leave);
    const reward = rewardFor(state.cells);
    if (reward === 0) {
      this.showGalleristMessage(GALLERIST_LINES.empty, back);
      return;
    }
    if (!this.testing) {
      data.brushes += reward;
      data.commissions.push(data.levelId);
      if (!this.save() || !drawings.add(encode(state.cells, subject))) {
        data.brushes -= reward;
        data.commissions.pop();
        this.save();
        this.showGalleristMessage(GALLERIST_LINES.failed, back);
        return;
      }
    } else {
      // A test keeps nothing; she leaves all the same.
      data.brushes += reward;
      data.commissions.push(data.levelId);
    }
    this.easel = null;
    hud.update(this.session!);
    playSound('page');
    scene.galleristLeaves();
    this.showGalleristMessage(`${GALLERIST_LINES.thanks} Masz ${reward} Pędzli.`, leave);
  }

  private showGalleristMessage(text: string, onClose: () => void): void {
    this.parts.screens.show({
      id: 'gallerist-message',
      guarded: true,
      title: GALLERIST_NAME,
      text: [text],
      body: create('img', { className: 'portrait', src: 'assets/portraits/safed.png', alt: '' }),
      backdrop: 'dim',
      onBack: onClose,
      buttons: [{ label: 'Dalej', onSelect: onClose }],
    });
  }

  onFeat(feat: 'combo' | 'breath'): void {
    this.earn(feat);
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
    applyGameOver(data, this.chapterOf(data.levelId)?.levels ?? [data.levelId]);
    this.save();
    this.freeze();
    this.parts.screens.show({
      id: 'game-over',
      title: 'Koniec żyć',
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
    const all = [level.main, ...level.hiddenRooms].flatMap(({ objects }) => objects);
    const brushes = all.filter(({ type }) => type === 'brush');
    const found = brushes.filter(({ id }) => this.session!.isCollected(id)).length;
    const next = this.nextLevel(level.id);
    if (level.prologue && next !== null) {
      this.finishPrologue(data, next, true);
      return;
    }
    this.earnAtFinish(data, level, found === brushes.length && brushes.length > 0, next === null);
    applyFinish(data, next);
    this.save();
    this.freeze();
    this.parts.screens.show({
      id: 'finish',
      title: next === null ? 'Rozdział ukończony!' : 'Poziom ukończony!',
      text: [`Pędzle: ${found} z ${brushes.length}`, `Życia: ${data.lives}`],
      guarded: true,
      buttons: [
        ...(next === null ? [] : [{ label: 'Następny poziom', onSelect: () => this.playSafely(data) }]),
        { label: 'Menu', onSelect: () => this.showMenu() },
      ],
    });
  }

  onColor(step: number): void {
    this.parts.setHeroineColor(step);
  }

  onMusic(key: string): void {
    this.parts.playMusic(key);
  }

  /** The story has come to a bad end: the game begins anew, only the chronicle remembers. */
  private endGame(): void {
    const { mode, levelId } = this.session!.data;
    const data = newGame(mode, levelId);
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
      if (data.mode === 'classic') earned.push('classic');
      const possible = friendsOf(story, (id) => (story.characters[id]?.relation ?? -1) >= 0);
      if (possible > 0 && friendsOf(story, (id) => likesHer(story, data.choices, id)) >= possible) earned.push('friends');
    }
    this.earn(...earned);
  }

  /** Also everything the chronicle proves. */
  private earn(...ids: AchievementId[]): void {
    const { achievements, awards, chronicle, story } = this.parts;
    if (this.testing) return;
    awards.announce(achievements.earn([...ids, ...provenBy(chronicle, story)]).map((id) => achievement(id).title));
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
    const { game, screens, menuOnly, account, showRoom, showShop } = this.parts;
    if (account.isOutdated()) {
      location.reload();
      return;
    }
    this.leaveGame();
    game.scene.stop('game');
    menuOnly.hidden = false;
    this.earn();
    const save = this.loadSave();
    void this.installUpdate(null);
    screens.show({
      id: 'menu',
      title: 'Rangalok',
      backdrop: 'menu',
      buttons: [
        ...(save
          ? [
              { label: 'Kontynuuj', onSelect: () => (this.isChapterDone(save) ? this.showLevels(save) : this.playSafely(save)) },
            ]
          : []),
        { label: 'Nowa gra', onSelect: () => this.showNewGame(save !== null) },
        ...(save && !this.isPrologue(save.levelId) ? [{ label: 'Poziomy', onSelect: () => this.showLevels(save) }] : []),
        { label: 'Kronika', onSelect: () => this.showChronicle(save, () => this.showMenu()) },
        { label: 'Mój pokój', onSelect: () => showRoom(() => this.showMenu()) },
        save ? { label: 'Sklep', onSelect: () => showShop(save, () => this.showMenu()) } : { label: 'Sklep', hint: 'Najpierw zacznij grę', disabled: true },
        { label: 'Ustawienia', onSelect: () => this.showSettings(() => this.showMenu()) },
        { label: 'Konto', onSelect: () => account.show(() => this.showMenu()) },
      ],
    });
  }

  /** Chapters are not loaded while testing, so there is no menu to return to. */
  private leaveTest(): void {
    if (this.fromEditor) window.close();
    // Still here: the browser closes only tabs opened by the editor.
    location.assign(this.fromEditor ? 'editor/' : location.pathname);
  }

  private showNewGame(overwrites: boolean): void {
    const back = (): void => this.showMenu();
    const choose = (mode: Mode): void => {
      const begin = (): void => {
        const { prologue, levels } = this.chapters[0]!;
        const data = newGame(mode, prologue ?? levels[0]!);
        this.parts.store.write(data);
        if (prologue === undefined || !this.knowsPrologue) this.playSafely(data);
        else this.offerPrologue(data);
      };
      if (!overwrites) {
        begin();
        return;
      }
      this.confirm('Zacząć od nowa?', 'Obecny zapis zostanie usunięty.', 'Tak, nowa gra', begin, back);
    };
    this.parts.screens.show({
      id: 'new-game',
      title: 'Wybierz tryb',
      text: ['Trybu nie można potem zmienić.'],
      backdrop: 'menu',
      onBack: back,
      buttons: [
        ...MODES.map(({ mode, label, hint }) => ({ label, hint, onSelect: () => choose(mode) })),
        { label: 'Wróć', onSelect: back },
      ],
    });
  }

  /** Its last scene has been seen in an earlier game. */
  private get knowsPrologue(): boolean {
    const { story, chronicle } = this.parts;
    return Object.entries(story.scenes).some(([id, { ends }]) => ends && chronicle.hasScene(id));
  }

  private offerPrologue(data: SaveData): void {
    this.parts.screens.show({
      id: 'prologue',
      title: 'Wstęp',
      text: ['Znasz już początek tej historii.'],
      backdrop: 'menu',
      onBack: () => this.showMenu(),
      buttons: [
        { label: 'Pomiń wstęp', onSelect: () => this.skipPrologue(data) },
        { label: 'Zagraj wstęp', onSelect: () => this.playSafely(data) },
        { label: 'Wróć', onSelect: () => this.showMenu() },
      ],
    });
  }

  private skipPrologue(data: SaveData): void {
    const next = this.nextLevel(data.levelId);
    if (next !== null) this.finishPrologue(data, next, false);
  }

  private showLevels(save: SaveData): void {
    const back = (): void => this.showMenu();
    const levels = this.chapters.flatMap((chapter) => chapter.levels);
    const start = (id: string): void => {
      const begin = (): void => {
        beginLevel(save, id);
        this.parts.store.write(save);
        this.playSafely(save);
      };
      if (save.checkpointId === null) begin();
      else this.confirm('Zacząć ten Poziom?', 'Stracisz ostatni Checkpoint.', 'Tak, zacznij', begin, () => this.showLevels(save));
    };
    this.parts.screens.show({
      id: 'levels',
      title: 'Poziomy',
      backdrop: 'menu',
      onBack: back,
      buttons: [
        ...levels.map((id, index): ScreenButton => {
          const completed = save.completed.includes(id);
          const button: ScreenButton = {
            label: `Poziom ${index + 1}`,
            // The next one is open too when it was added to the game after the chapter had been finished.
            disabled: !completed && id !== save.levelId && !save.completed.includes(levels[index - 1] ?? ''),
            onSelect: () => start(id),
          };
          if (completed) button.hint = 'Ukończony';
          return button;
        }),
        { label: 'Wróć', onSelect: back },
      ],
    });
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

  private showChronicle(save: SaveData | null, back: () => void): void {
    const again = (): void => this.showChronicle(save, back);
    const { story, chronicle, achievements } = this.parts;
    const ids = Object.keys(story.scenes);
    const books = Object.keys(story.books ?? {});
    const recipes = Object.keys(story.recipes ?? {});
    this.parts.screens.show({
      id: 'chronicle',
      title: 'Kronika',
      text: [`Scenki: ${countOf(ids, (id) => chronicle.hasScene(id))}`, `Książki: ${countOf(books, (id) => chronicle.hasBook(id))}`, `Przepisy: ${countOf(recipes, (id) => chronicle.hasRecipe(id))}`, `Osiągnięcia: ${countOf(ACHIEVEMENT_IDS, (id) => achievements.has(id as AchievementId))}`],
      backdrop: this.backdrop,
      onBack: back,
      buttons: [
        { label: 'Relacje', onSelect: () => this.showRelations(save, again) },
        { label: 'Scenki', onSelect: () => this.showScenes(again) },
        { label: 'Książki', onSelect: () => this.showBooks(again) },
        { label: 'Przepisy', onSelect: () => this.showRecipes(again) },
        { label: 'Osiągnięcia', onSelect: () => this.showAchievements(again) },
        { label: 'Wróć', onSelect: back },
      ],
    });
  }

  private showAchievements(back: () => void, index = 0): void {
    const { achievements, screens } = this.parts;
    const pages = Math.ceil(ACHIEVEMENT_IDS.length / AWARDS_ON_PAGE);
    const rows = ACHIEVEMENT_IDS.slice(index * AWARDS_ON_PAGE, (index + 1) * AWARDS_ON_PAGE).map((id) => {
      const { title, hint, secret } = achievement(id);
      const earned = achievements.has(id);
      const hidden = secret && !earned;
      return create('div', { className: earned ? 'award earned' : 'award' }, create('b', {}, hidden ? '???' : title), create('span', {}, hidden ? 'Ukryte osiągnięcie.' : hint));
    });
    screens.show({
      id: 'achievements',
      title: 'Osiągnięcia',
      text: [countOf(ACHIEVEMENT_IDS, (id) => achievements.has(id as AchievementId))],
      body: create('div', { className: 'awards' }, ...rows),
      backdrop: this.backdrop,
      onBack: back,
      buttons: [],
      footer: pager('Wróć', back, index, pages, (to) => this.showAchievements(back, to)),
    });
  }

  private showRelations(save: SaveData | null, back: () => void): void {
    const rows = relations(this.parts.story, save?.choices ?? {}, save?.scenes ?? []).map(({ name, label }) =>
      create('div', { className: 'relation' }, create('span', {}, label === null ? '???' : name), create('b', {}, label ?? '???')),
    );
    this.parts.screens.show({
      id: 'relations',
      title: 'Relacje',
      text: ['Zmieniają je Twoje odpowiedzi.'],
      body: create('div', { className: 'relations' }, ...rows),
      backdrop: this.backdrop,
      onBack: back,
      buttons: [{ label: 'Wróć', onSelect: back }],
    });
  }

  private showScenes(back: () => void, index = 0): void {
    const { story, chronicle, dialogue, screens } = this.parts;
    const pages = scenePages(story);
    const page = pages[index] ?? { chapter: '', section: '', part: 1, parts: 1, scenes: [] };
    const turn = (to: number): void => this.showScenes(back, to);
    // Names of places not reached yet would give the story away.
    const reached = pages.some(({ section, scenes }) => section === page.section && scenes.some((id) => chronicle.hasScene(id)));
    const part = page.parts > 1 ? ` (${page.part} z ${page.parts})` : '';
    const heading = page.section === '' ? '' : `${page.chapter}: ${reached ? page.section : '???'}${part}`;
    screens.show({
      id: 'scenes',
      title: 'Scenki',
      text: [heading],
      backdrop: this.backdrop,
      onBack: back,
      buttons: page.scenes.map((id): ScreenButton => {
        const scene = story.scenes[id];
        if (!scene || !chronicle.hasScene(id)) return { label: '???', disabled: true };
        const read = (): void => {
          screens.hide();
          const colored = coloredCharacters(story, (seen) => seen !== id && chronicle.hasScene(seen));
          dialogue.play({ steps: scene.steps, ...outfitOf(scene), choices: chronicle.choicesOf(id), colored, readOnly: true, onEnd: () => turn(index) });
        };
        return { label: scene.title, onSelect: read };
      }),
      footer: pager('Wróć', back, index, pages.length, turn),
    });
  }

  private showBooks(back: () => void): void {
    const { story, chronicle, screens } = this.parts;
    screens.show({
      id: 'collection',
      title: 'Książki',
      text: ['Leżą w Ukrytych pomieszczeniach.'],
      backdrop: this.backdrop,
      onBack: back,
      buttons: Object.entries(story.books ?? {}).map(([id, book]): ScreenButton =>
        chronicle.hasBook(id) ? { label: book.title, onSelect: () => this.showReading(book, 'Wróć', () => this.showBooks(back)) } : { label: '???', disabled: true },
      ),
      footer: [{ label: 'Wróć', onSelect: back }],
    });
  }

  private showRecipes(back: () => void, index = 0): void {
    const { story, chronicle, screens } = this.parts;
    const item = RECIPE_ITEMS[index]!;
    const turn = (to: number): void => this.showRecipes(back, to);
    screens.show({
      id: 'collection',
      title: 'Przepisy',
      text: [item === 'garlic' ? 'Czosnkowe, od Hulii' : 'Cebulowe, od Hulii'],
      backdrop: this.backdrop,
      onBack: back,
      buttons: recipesOf(story, item).map(([id, recipe]): ScreenButton =>
        chronicle.hasRecipe(id) ? { label: recipe.title, onSelect: () => this.showReading(recipePages(recipe), 'Wróć', () => turn(index)) } : { label: '???', disabled: true },
      ),
      footer: pager('Wróć', back, index, RECIPE_ITEMS.length, turn),
    });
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
    const { screens, settings, onSettingsChange } = this.parts;
    screens.show({
      id: 'settings',
      title: 'Ustawienia',
      body: create('div', {}, createSettingsForm(settings, onSettingsChange), create('span', { className: 'build' }, `Wersja ${describeBuild(__BUILD__)}`)),
      backdrop: this.backdrop,
      onBack: back,
      buttons: [{ label: 'Wróć', onSelect: back }],
    });
  }

  private confirm(title: string, text: string, label: string, onAccept: () => void, onBack: () => void): void {
    this.parts.screens.show({
      id: 'confirm',
      title,
      text: [text],
      backdrop: 'menu',
      onBack,
      buttons: [{ label: 'Anuluj', onSelect: onBack }, { label, onSelect: onAccept }],
    });
  }

  private showError(details: string[]): void {
    this.leaveGame();
    this.parts.game.scene.stop('game');
    const list = create('ul', {}, ...details.map((text) => create('li', {}, text)));
    this.parts.screens.show({
      id: 'error',
      title: 'Nie udało się wczytać planszy',
      body: list,
      backdrop: 'menu',
      buttons: this.testing || this.chapters.length > 0 ? [{ label: 'Menu', onSelect: () => this.showMenu() }] : [],
    });
  }

  // ---- Play ----

  /** `data` is saved already, so after a reload into a newer version the level starts from the save. */
  private playSafely(data: SaveData, fromWhite = false): void {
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
    this.level = level;
    this.session = new Session(data, (id) => likesHer(this.parts.story, data.choices, id));
    this.clearInput();
    this.parts.setHeroineColor(level.heroineColor ?? FULL_COLOR);
    this.setLook(level.prologue === true);
    this.parts.playMusic(level.theme);
    game.scene.start('game', { level, session: this.session, fromWhite });
    this.playing = true;
    menuOnly.hidden = true;
    hud.setVisible(!level.prologue);
    hud.update(this.session);
    touch.setVisible(true);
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
    this.parts.playMusic();
    hud.setVisible(false);
    touch.setVisible(false);
    pauseButton.hidden = true;
  }

  private clearInput(): void {
    this.parts.touch.reset();
    this.parts.input.clear();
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
    return this.chapters.find(({ prologue, levels }) => prologue === levelId || levels.includes(levelId));
  }

  private isPrologue(levelId: string): boolean {
    return this.chapters.some(({ prologue }) => prologue === levelId);
  }

  private nextLevel(levelId: string): string | null {
    const levels = this.chapterOf(levelId)?.levels ?? [];
    // A prologue is not among the levels, so the first one follows it.
    return levels[levels.indexOf(levelId) + 1] ?? null;
  }

  /** True once the last level is done; until then there is always somewhere to continue. */
  private isChapterDone(save: SaveData): boolean {
    return save.checkpointId === null && save.completed.includes(save.levelId) && this.nextLevel(save.levelId) === null;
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
