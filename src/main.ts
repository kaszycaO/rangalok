import Phaser from 'phaser';
import '@fontsource/press-start-2p/latin.css';
import '@fontsource/press-start-2p/latin-ext.css';
import './style.css';
import { LevelError, loadFirstLevelId, loadLevel } from './level/load';
import { InputState } from './core/input';
import { computeViewport } from './core/viewport';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { blockBrowserGestures, setupFullscreen, setupRotateButton } from './ui/browser';
import { createHud } from './ui/hud';
import { bindKeyboard } from './ui/keyboard';
import { createTouchControls } from './ui/touchControls';

const element = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

// Fetch the pixel font early, so the first screen that uses it does not flash another one.
void document.fonts.load('16px "Press Start 2P"', 'Koniec żyć').catch(() => undefined);

const input = new InputState();
const touch = createTouchControls(element('controls'), input);
bindKeyboard(input);
blockBrowserGestures();
setupFullscreen(element<HTMLButtonElement>('fullscreen'), element('install-hint'));
setupRotateButton(document.querySelector<HTMLButtonElement>('#rotate button')!);

const viewport = () => computeViewport(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
const initial = viewport();
const gameScene = new GameScene(input, touch, () =>
  createHud(element('hud'), element('game-over'), (key) => game.textures.getBase64(key, 0)),
);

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
  physics: { default: 'arcade', arcade: { debug: false, customUpdate: true } },
  input: { keyboard: false, mouse: false, touch: false },
  scene: [new BootScene(() => void startLevel()), gameScene],
});

async function startLevel(): Promise<void> {
  try {
    const id = new URLSearchParams(location.search).get('level') ?? (await loadFirstLevelId());
    game.scene.start('game', await loadLevel(id));
  } catch (error) {
    const details = error instanceof LevelError ? error.details : ['Nieoczekiwany błąd.'];
    if (!(error instanceof LevelError)) console.error(error);
    const box = element('error');
    box.querySelector('ul')!.replaceChildren(
      ...details.map((text) => Object.assign(document.createElement('li'), { textContent: text })),
    );
    box.hidden = false;
  }
}

function resize(): void {
  const { width, height, zoom } = viewport();
  game.scale.setZoom(zoom);
  game.scale.resize(width, height);
}
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);

const portrait = matchMedia('(orientation: portrait)');
function updatePause(): void {
  const paused = portrait.matches || document.hidden;
  if (paused) {
    touch.reset();
    input.clear();
    if (game.scene.isActive('game')) game.scene.pause('game');
  } else if (game.scene.isPaused('game')) {
    game.scene.resume('game');
  }
}
portrait.addEventListener('change', updatePause);
document.addEventListener('visibilitychange', updatePause);
window.addEventListener('blur', () => {
  touch.reset();
  input.clear();
});
game.events.once(Phaser.Core.Events.READY, () => {
  // Loading may finish while the phone is upright.
  gameScene.events.on(Phaser.Scenes.Events.CREATE, updatePause);
});

(window as unknown as { garlicGirl: unknown }).garlicGirl = { game, gameScene };
