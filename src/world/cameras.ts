import { mayFlash, mayShake } from '../ui/calm';
import Phaser from 'phaser';

/**
 * Two cameras looking at the same place: the back one draws terrain and background, so that vampires can grey
 * them, and the front one draws everything else over them in full colour.
 */
export class Cameras {
  readonly back: Phaser.Cameras.Scene2D.Camera;
  readonly front: Phaser.Cameras.Scene2D.Camera;

  constructor(scene: Phaser.Scene) {
    this.back = scene.cameras.main.setRoundPixels(true);
    this.front = scene.cameras.add().setRoundPixels(true);
    const { events } = scene;
    const toFront = (object: Phaser.GameObjects.GameObject): void => {
      this.back.ignore(object);
    };
    scene.children.list.forEach(toFront);
    events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, toFront);
    events.once(Phaser.Scenes.Events.SHUTDOWN, () => events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, toFront));
  }

  /** Moves an object drawn in front, as everything is at first, to the back. */
  sendBack(object: Phaser.GameObjects.GameObject): void {
    object.cameraFilter = this.front.id;
  }

  get width(): number {
    return this.back.width;
  }

  get height(): number {
    return this.back.height;
  }

  /** The scroll as drawn: inside the bounds. */
  get scrollX(): number {
    return this.back.clampX(this.back.scrollX);
  }

  get scrollY(): number {
    return this.back.clampY(this.back.scrollY);
  }

  setScroll(x: number, y: number): void {
    this.back.setScroll(x, y);
    this.front.setScroll(x, y);
  }

  setBounds(x: number, y: number, width: number, height: number): void {
    this.back.setBounds(x, y, width, height);
    this.front.setBounds(x, y, width, height);
  }

  /** The whole view in one colour that fades; none for those who asked for fewer flashes. */
  flash(duration: number, red: number, green: number, blue: number): void {
    if (mayFlash()) this.front.flash(duration, red, green, blue);
  }

  /** Both at once: the built-in shake is random and would tear them apart. */
  shake(scene: Phaser.Scene, duration: number, distance: number): void {
    if (!mayShake()) return;
    const { back, front } = this;
    const tween = scene.tweens.addCounter({
      duration,
      onUpdate: () => {
        const left = 1 - tween.progress;
        const offset = (): number => Math.round((Math.random() * 2 - 1) * distance * left);
        const x = offset();
        const y = offset();
        for (const camera of [back, front]) camera.setPosition(x, y);
      },
      onComplete: () => {
        for (const camera of [back, front]) camera.setPosition(0, 0);
      },
    });
  }
}
