import type { Session } from '../core/session';

export interface Hud {
  update(session: Session): void;
  showGameOver(onRestart: () => void): void;
}

/** Icons come from the game's own sprites, so replacing an asset changes the HUD too. */
export function createHud(root: HTMLElement, gameOver: HTMLElement, icon: (key: string) => string): Hud {
  const lives = root.querySelector<HTMLElement>('[data-hud="lives"]')!;
  const brushes = root.querySelector<HTMLElement>('[data-hud="brushes"]')!;
  const garlic = root.querySelector<HTMLImageElement>('img[data-icon="garlic"]')!;
  for (const image of root.querySelectorAll<HTMLImageElement>('img')) image.src = icon(image.dataset['icon']!);
  root.hidden = false;

  let shown = '';
  return {
    update(session) {
      const state = `${session.lives}/${session.brushes}/${session.hasGarlic}`;
      if (state === shown) return;
      shown = state;
      lives.textContent = String(session.lives);
      brushes.textContent = String(session.brushes);
      garlic.classList.toggle('missing', !session.hasGarlic);
    },
    showGameOver(onRestart) {
      const button = gameOver.querySelector('button')!;
      gameOver.hidden = false;
      button.onclick = () => {
        button.onclick = null;
        button.blur();
        gameOver.hidden = true;
        onRestart();
      };
      // Focus lets Enter restart on a keyboard; a held Space must not trigger it by accident.
      button.onkeydown = (event) => {
        if (event.code === 'Space') event.preventDefault();
      };
      button.onkeyup = button.onkeydown;
      button.focus();
    },
  };
}
