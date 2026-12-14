import type Phaser from 'phaser';

/** Who speaks: where its feet are and how tall it is, while it is there. */
export interface Speaker {
  readonly x: number;
  readonly y: number;
  readonly displayHeight: number;
  readonly active: boolean;
}

export const LINE_EVENT = 'line';

/**
 * A small Dymek above whoever says it, e.g. Pianisty's chatter or Ruti's jokes: several speakers may talk at once,
 * and none of them takes the one Dymek of the screen. Lets anything in the scene speak without knowing the screen.
 */
export const sayAbove = (scene: Phaser.Scene, speaker: Speaker, text: string): void => {
  if (text !== '') scene.events.emit(LINE_EVENT, speaker, text);
};
