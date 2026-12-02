import type Phaser from 'phaser';
import type { Chronicle } from './core/chronicle';
import { FULL_COLOR } from './core/colorMask';
import type { InputState } from './core/input';
import { newGame, type Mode, type SaveData, SaveStore } from './core/save';
import { applyFinish, applyGameOver, beginLevel, Session } from './core/session';
import type { Settings } from './core/settings';
import { LevelError, loadChapters, loadLevel, loadTestLevel, TEST_LEVEL } from './level/load';
import type { Chapter, Level } from './level/types';
import type { GameScene } from './scenes/GameScene';
import { relations } from './story/relations';
import type { Story } from './story/types';
import type { Dialogue } from './ui/dialogue';
import type { Hud } from './ui/hud';
import { create } from './ui/dom';
import type { ScreenButton, Screens } from './ui/screens';
import { createSettingsForm } from './ui/settingsForm';
import type { TouchControls } from './ui/touchControls';

export interface AppParts {
  game: Phaser.Game;
  scene: GameScene;
  input: InputState;
  touch: TouchControls;
  screens: Screens;
  dialogue: Dialogue;
  chronicle: Chronicle;
  story: Story;
  hud: Hud;
  store: SaveStore;
  settings: Settings;
  onSettingsChange: () => void;
  setHeroineColor: (step: number) => void;
  pauseButton: HTMLElement;
  /** Elements that make sense only in the main menu. */
  menuOnly: HTMLElement;
}

const MODES: { mode: Mode; label: string; hint: string }[] = [
  { mode: 'easy', label: 'Łatwy', hint: 'Koniec żyć cofa do początku Poziomu' },
  { mode: 'classic', label: 'Klasyczny', hint: 'Koniec żyć cofa do początku Rozdziału' },
];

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
      this.showMenu();
    });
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
    const { story, dialogue, chronicle } = this.parts;
    const { data } = this.session!;
    this.freeze();
    dialogue.play({
      steps: ids.flatMap((id) => story.scenes[id]?.steps ?? []),
      choices: data.choices,
      onChoose: (step, option) => {
        data.choices[step.choice] = option.id;
        // At once: neither death nor reloading takes an answer back.
        this.save();
      },
      onEnd: () => {
        for (const id of ids) {
          if (!data.scenes.includes(id)) data.scenes.push(id);
          if (!this.testing) chronicle.addScene(id, data.choices);
        }
        this.save();
        this.resume();
        // The phone may have been turned or the page hidden meanwhile.
        this.parts.scene.events.emit('playable');
      },
    });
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

  // ---- Screens ----

  private showMenu(): void {
    if (this.testing) {
      this.leaveTest();
      return;
    }
    const { game, screens, menuOnly } = this.parts;
    this.leaveGame();
    game.scene.stop('game');
    menuOnly.hidden = false;
    const save = this.loadSave();
    screens.show({
      id: 'menu',
      title: 'The Garlic Girl',
      backdrop: 'menu',
      buttons: [
        ...(save
          ? [
              { label: 'Kontynuuj', onSelect: () => (this.isChapterDone(save) ? this.showLevels(save) : this.playSafely(save)) },
            ]
          : []),
        { label: 'Nowa gra', onSelect: () => this.showNewGame(save !== null) },
        ...(save ? [{ label: 'Poziomy', onSelect: () => this.showLevels(save) }] : []),
        { label: 'Kronika', onSelect: () => this.showChronicle(save, () => this.showMenu()) },
        { label: 'Ustawienia', onSelect: () => this.showSettings(() => this.showMenu()) },
        { label: 'Sklep', hint: 'Wkrótce', disabled: true },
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
        const data = newGame(mode, this.chapters[0]!.levels[0]!);
        this.parts.store.write(data);
        this.playSafely(data);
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
            disabled: !completed && id !== save.levelId,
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
    const { story, chronicle } = this.parts;
    const ids = Object.keys(story.scenes);
    this.parts.screens.show({
      id: 'chronicle',
      title: 'Kronika',
      text: [`Scenki: ${ids.filter((id) => chronicle.hasScene(id)).length} z ${ids.length}`],
      backdrop: this.backdrop,
      onBack: back,
      buttons: [
        { label: 'Relacje', onSelect: () => this.showRelations(save, again) },
        { label: 'Scenki', onSelect: () => this.showScenes(again) },
        { label: 'Książki', hint: 'Wkrótce', disabled: true },
        { label: 'Przepisy', hint: 'Wkrótce', disabled: true },
        { label: 'Wróć', onSelect: back },
      ],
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

  private showScenes(back: () => void): void {
    const { story, chronicle, dialogue, screens } = this.parts;
    const again = (): void => this.showScenes(back);
    screens.show({
      id: 'scenes',
      title: 'Scenki',
      backdrop: this.backdrop,
      onBack: back,
      buttons: [
        { label: 'Wróć', onSelect: back },
        ...Object.entries(story.scenes).map(([id, { title, steps }]): ScreenButton => {
          if (!chronicle.hasScene(id)) return { label: '???', disabled: true };
          const read = (): void => {
            screens.hide();
            dialogue.play({ steps, choices: chronicle.choicesOf(id), readOnly: true, onEnd: again });
          };
          return { label: title, onSelect: read };
        }),
      ],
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
      body: createSettingsForm(settings, onSettingsChange),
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

  private playSafely(data: SaveData): void {
    void this.guard(() => this.play(data));
  }

  private async play(data: SaveData): Promise<void> {
    const { game, hud, touch, screens, pauseButton, menuOnly } = this.parts;
    // Another level may be loading only from a screen, so no second start can slip in.
    screens.show({ id: 'loading', title: 'Wczytywanie', buttons: [], backdrop: 'menu' });
    const level = this.fromEditor ? loadTestLevel() : await loadLevel(data.levelId);
    this.level = level;
    this.session = new Session(data);
    this.clearInput();
    this.parts.setHeroineColor(level.heroineColor ?? FULL_COLOR);
    game.scene.start('game', { level, session: this.session });
    this.playing = true;
    menuOnly.hidden = true;
    hud.setVisible(true);
    hud.update(this.session);
    touch.setVisible(true);
    pauseButton.hidden = false;
    screens.hide();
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
    return this.chapters.find(({ levels }) => levels.includes(levelId));
  }

  private nextLevel(levelId: string): string | null {
    const levels = this.chapterOf(levelId)?.levels ?? [];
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
