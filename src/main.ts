import Phaser from 'phaser';
import '@fontsource/jersey-10/latin.css';
import '@fontsource/jersey-10/latin-ext.css';
import './ui/tokens.css';
import './style.css';
import './ui/menu/menu.css';
import './fale/fale.css';
import './fale/screens.css';
import './wyprawa/wyprawa.css';
import { chooseState, logout, showPassword, signIn } from './account/accountScreens';
import { createApi } from './account/api';
import { CloudStorage, localProfile } from './account/cloudStorage';
import { forgetAccount, lastAccount, rememberAccount } from './account/lastAccount';
import { keepForOffline } from './offline/register';
import { App } from './app';
import { AudioPlayer } from './core/audio';
import type { AssetManifest } from './core/assets';
import { Chronicle } from './core/chronicle';
import { InputState } from './core/input';
import { SaveStore } from './core/save';
import { parseSettings, type Settings } from './core/settings';
import { setCurrentKeys } from './core/keys';
import { fetchBuild, UpdateWatch } from './core/updates';
import { computeViewport } from './core/viewport';
import { RoomStore } from './room/store';
import { DrawingStore } from './paint/store';
import { RoomView } from './room/view';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { FaleScene } from './fale/FaleScene';
import { RunScene } from './wyprawa/RunScene';
import { FaleMode } from './fale/mode';
import { CharacterStore, unlockedCharacters } from './fale/characters';
import { Friends } from './friends/friends';
import { faleAchievements, faleRewards } from './fale/rewards';
import { LOBBY_PARAM } from './sim/protocol';
import { faleStatsRows, runStatsRows } from './fale/rankingScreens';
import { runAchievements, runRewards } from './wyprawa/rewards';
import type { RunStats } from './sim/expedition/records';
import type { FaleStats } from './sim/ranking';
import { portraitSprite } from './level/objects';
import { loadStory } from './story/load';
import { SpeechBubble } from './ui/bubble';
import { SmallBubbles } from './ui/lines';
import { Dialogue } from './ui/dialogue';
import { applyLayout, arrangeButtons } from './ui/arrange';
import { blockBrowserGestures, fullscreenSwitch, getStorage, setupFullscreen, setupRotateButton } from './ui/browser';
import { achievement, Achievements } from './core/achievements';
import { Records } from './core/summary';
import { Awards } from './ui/awards';
import { setCalm } from './ui/calm';
import { applyScale } from './ui/scale';
import { showShop } from './ui/shopScreen';
import { showRoom } from './ui/roomScreen';
import { createHud } from './ui/hud';
import { bindKeyboard } from './ui/keyboard';
import { Screens } from './ui/screens';
import { loadingScreen } from './ui/loading';
import { createTouchControls } from './ui/touchControls';

const element = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

console.info(`Rangalok ${__BUILD__}`);

// Fetch the pixel font early, so the first screen that uses it does not flash another one.
void document.fonts.load('16px "Jersey 10"', 'Koniec żyć').catch(() => undefined);

const storage = getStorage();
const SETTINGS_KEY = 'garlic-girl:settings';

function loadSettings(): Settings {
  try {
    return parseSettings(storage?.getItem(SETTINGS_KEY) ?? null);
  } catch {
    return parseSettings(null);
  }
}

const settings = loadSettings();

const audio = new AudioPlayer();
audio.listen(window);

function applySettings(): void {
  const { style, classList } = document.documentElement;
  style.setProperty('--button-scale', String(settings.buttonSize / 100));
  style.setProperty('--button-opacity', String(settings.buttonOpacity / 100));
  classList.toggle('left-handed', settings.leftHanded);
  // Interakcja would reach the button of the Pingi above it.
  classList.toggle('big-buttons', settings.buttonSize >= 120);
  applyLayout(element('controls'), settings.layout);
  setCurrentKeys(settings.keys);
  setCalm(settings);
  applyScale(settings.uiSize);
  audio.setVolumes(settings);
  audio.setMuteHidden(settings.muteHidden);
  classList.toggle('mates-folded', settings.foldMates);
}

function onSettingsChange(): void {
  applySettings();
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // The change still works until the page closes.
  }
}

applySettings();
const loading = loadingScreen(element('loading'), element('screen'));
const input = new InputState();
const touch = createTouchControls(element('controls'), input);
bindKeyboard(input);
blockBrowserGestures();
setupFullscreen(element<HTMLButtonElement>('fullscreen'), element('install-hint'), storage);
setupRotateButton(document.querySelector<HTMLButtonElement>('#rotate button')!);

const viewport = () => computeViewport(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
const initial = viewport();
const gameScene = new GameScene(input, touch);
const faleScene = new FaleScene(input, touch);
const runScene = new RunScene(input, touch);
const bootScene = new BootScene(() => void onAssetsReady(), (part) => loading.progress(part));
const storyLoading = loadStory();
const send = createApi('api/');

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: initial.width,
  height: initial.height,
  zoom: initial.zoom,
  pixelArt: true,
  // Smoothing clamps slow frames after start and resume, which plays the game in slow motion at 30 FPS.
  fps: { smoothStep: false },
  scale: { mode: Phaser.Scale.NONE },
  // Sound is played by AudioPlayer.
  audio: { noAudio: true },
  physics: { default: 'arcade', arcade: { debug: false, fixedStep: false, customUpdate: true } },
  input: { keyboard: false, mouse: false, touch: false },
  scene: [bootScene, gameScene, faleScene, runScene],
});

const portrait = matchMedia('(orientation: portrait) and (pointer: coarse)');

async function onAssetsReady(): Promise<void> {
  const story = await storyLoading;
  const screens = new Screens(element('screen'));
  // Empty until it is known whose room it is.
  const roomView = new RoomView(element<HTMLCanvasElement>('room'), new RoomStore(null).room);
  roomView.show(new RoomStore(null).room);
  const { profile, offline } = await signIn(screens, send, localProfile(storage, lastAccount(storage)));
  rememberAccount(storage, profile);
  // A Poziom by its address is the Fabuła too.
  const testLevelId = profile.storyLocked ? null : new URLSearchParams(location.search).get('level');
  const cloud = new CloudStorage(storage, send, profile);
  // A test neither changes the save nor asks about it.
  if (testLevelId === null) {
    if (offline) cloud.openOffline();
    else if ((await cloud.open()) === 'conflict') await ((await chooseState(screens)) === 'local' ? cloud.useLocal() : cloud.useServer());
    const push = (): void => void cloud.push();
    window.addEventListener('online', push);
    window.addEventListener('pagehide', push);
    document.addEventListener('visibilitychange', push);
  }
  screens.hide();
  const gameStorage = testLevelId === null ? cloud : storage;
  const icon = (key: string): string => game.textures.getBase64(key, 0);
  document.documentElement.style.setProperty('--heroine', `url(${icon('heroine')})`);
  const hud = createHud(element('hud'), element('toast'), icon);
  const room = new RoomStore(gameStorage);
  roomView.show(room.room);
  const store = new SaveStore(gameStorage);
  const drawings = new DrawingStore(gameStorage);
  const chronicle = new Chronicle(gameStorage);
  const achievements = new Achievements(gameStorage);
  const awards = new Awards(element('award'));
  /** Osiągnięcia and Kamienie milowe of Fale her account has earned, also on another device (§15). */
  const claimFale = async (): Promise<void> => {
    try {
      const [stats, runs] = await Promise.all([send<FaleStats>('GET', 'fale/stats'), send<RunStats>('GET', 'wyprawa/stats')]);
      awards.announce(achievements.earn([...faleAchievements(stats), ...runAchievements(runs.feats)]).map((id) => achievement(id).title));
      const rewards = faleRewards(stats, (id) => room.owns(id), (id) => chronicle.hasScene(id)).filter(({ item }) => room.add(item));
      const found = runRewards(runs, (id) => room.owns(id)).filter(({ item }) => room.add(item));
      if (rewards.length + found.length === 0) return;
      if (rewards.length > 0) awards.announce(rewards.map(({ title }) => title), 'Nagroda za Fale');
      if (found.length > 0) awards.announce(found.map(({ title }) => title), 'Nagroda za Wyprawę');
      roomView.show(room.room);
    } catch {
      // Offline: next time.
    }
  };
  const menuOnly = element('menu-only');
  let joinFale: (code: string) => void = () => undefined;
  const friends = new Friends({
    send,
    screens,
    inMenu: () => !menuOnly.hidden && screens.current !== null && !fale.inMatch,
    joinFale: (code) => joinFale(code),
    onStoryLock: (locked) => {
      if (locked === Boolean(profile.storyLocked)) return;
      profile.storyLocked = locked;
      rememberAccount(storage, profile);
      app.onStoryLock();
    },
  });
  const fale = new FaleMode({
    game,
    screens,
    input,
    touch,
    menuOnly,
    pauseButton: element('pause'),
    settings,
    send,
    nick: profile.nick,
    characters: new CharacterStore(gameStorage),
    unlocked: () => unlockedCharacters(story, (id) => chronicle.hasScene(id), (id) => room.owns(id)),
    friends,
    onResult: () => void claimFale(),
    audio: { play: (key) => audio.play(key), music: (theme) => audio.playMusic(theme), musicLevel: (level, seconds) => audio.setMusicLevel(level, seconds) },
  });
  awards.instead = (award) => fale.award(award);
  const watch = new UpdateWatch(__BUILD__, () => fetchBuild(), () => app.onUpdate());
  const app = new App({
    game,
    scene: gameScene,
    input,
    touch,
    playSound: (key) => audio.play(key),
    playMusic: (...keys) => audio.playMusic(...keys),
    screens,
    hud,
    // A look without a portrait of its own, e.g. a coloured one not drawn, shows the plain portrait.
    dialogue: new Dialogue(element('dialogue'), story, (id, look) => {
      const key = portraitSprite(look === undefined ? id : `${id}-${look}`);
      return icon(game.textures.exists(key) ? key : portraitSprite(id));
    }),
    chronicle,
    achievements,
    records: new Records(gameStorage),
    awards,
    story,
    setHeroineColor: (step) => bootScene.setHeroineColor(step),
    store,
    settings,
    onSettingsChange,
    arrange: matchMedia('(any-pointer: coarse)').matches ? (layout, onDone) => arrangeButtons(element('controls'), layout, onDone) : null,
    showRoom: (back, onShop) => showRoom({ screens, store: room, view: roomView, onShop }, back),
    showShop: (save, back, colors) =>
      showShop({ screens, room, view: roomView, save, write: (data) => store.write(data), onBought: () => roomView.show(room.room), colors }, back),
    room,
    roomView,
    backdropOf: (theme) => {
      const manifest = game.cache.json.get('asset-manifest') as AssetManifest;
      const backdrop = manifest.backgrounds[theme];
      return backdrop ? { color: backdrop.color, layers: backdrop.layers.map(({ file, anchor }) => ({ file, anchor })) } : null;
    },
    heroineImage: icon('heroine'),
    fullscreen: fullscreenSwitch(),
    drawings,
    onRoomChange: () => roomView.show(room.room),
    account: {
      isOutdated: () => cloud.outdated,
      nick: profile.tag ?? profile.nick,
      admin: Boolean(profile.admin),
      storyLocked: () => Boolean(profile.storyLocked),
      status: () =>
        cloud.outdated
          ? { text: 'Gra jest otwarta gdzie indziej. Odśwież stronę.', good: false }
          : cloud.refused
            ? { text: 'Serwer odrzucił zapis. Gra zapisuje się na tym urządzeniu, spróbuje znowu przy następnej zmianie.', good: false }
            : cloud.pending
            ? { text: 'Zmiany czekają na wysłanie.', good: false }
            : cloud.disconnected
              ? { text: 'Brak połączenia. Gra zapisuje się na tym urządzeniu.', good: false }
              : { text: 'Zapis na serwerze jest aktualny.', good: true },
      logout: () => logout({ screens, send, profile, flush: () => cloud.flush() }, () => forgetAccount(storage)),
      password: (on, back) => showPassword({ screens: on, send, profile, flush: () => cloud.flush() }, () => back()),
      faleStats: async () => {
        const [stats, runs] = await Promise.all([send<FaleStats>('GET', 'fale/stats'), send<RunStats>('GET', 'wyprawa/stats')]);
        return [...faleStatsRows(stats), ...runStatsRows(runs)];
      },
    },
    update: {
      ready: () => watch.ready,
      install: async () => {
        // Unsent changes stay unsent while offline: the old version keeps running until the next chance.
        if (!(await cloud.flush())) return false;
        location.reload();
        return true;
      },
    },
    pauseButton: element('pause'),
    menuOnly: element('menu-only'),
    fale,
    friends,
  });
  joinFale = (code) => app.joinFale(code);
  if (testLevelId === null) void claimFale();
  if (testLevelId === null) friends.start();
  gameScene.connect(hud, app, audio, new SpeechBubble(element('bubble')), new SmallBubbles(element('lines')), story, drawings);
  element('screen').addEventListener('click', ({ target }) => {
    if (target instanceof Element && target.closest('button')) audio.play('button');
  });
  void audio.load(game.cache.json.get('asset-manifest') as AssetManifest, 'assets/');

  const pauseWhenUnplayable = (): void => {
    if (portrait.matches || document.hidden) app.pause();
  };
  portrait.addEventListener('change', pauseWhenUnplayable);
  document.addEventListener('visibilitychange', pauseWhenUnplayable);
  // A death or portal in progress cannot be paused at once; catch up when it ends.
  gameScene.events.on('playable', pauseWhenUnplayable);
  window.addEventListener('blur', () => {
    touch.reset();
    input.clear();
  });
  // Pages from the dev server are kept fresh by Vite; a test opened by the editor must not reload.
  if (!import.meta.env.DEV && testLevelId === null) watch.start();
  if (!import.meta.env.DEV) void keepForOffline();
  // Played elsewhere meanwhile: the menu starts anew and asks which game to keep.
  cloud.onConnected = () => {
    if (cloud.outdated && screens.current === 'menu') location.reload();
  };
  // A link from Discord leads straight into a Poczekalnia. Out of the address, so a reload does not go there again.
  const address = new URL(location.href);
  const code = address.searchParams.get(LOBBY_PARAM);
  if (code !== null) {
    address.searchParams.delete(LOBBY_PARAM);
    history.replaceState(history.state, '', address);
  }
  void app.start(testLevelId).then(() => {
    loading.done();
    if (code !== null && testLevelId === null) app.joinFale(code.slice(0, 12));
  });
}

function resize(): void {
  applyScale(settings.uiSize);
  const { width, height, zoom } = viewport();
  game.scale.setZoom(zoom);
  game.scale.resize(width, height);
}
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);

// Used by end-to-end tests.
(window as unknown as { garlicGirl: unknown }).garlicGirl = { game, gameScene };
