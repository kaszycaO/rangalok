import type Phaser from 'phaser';
import { decode, EASEL_CANVAS, shrink, type Drawing } from '../paint/drawing';

/** One texture per drawing, made once; its name comes from its content, so a changed list never shows a wrong one. */
export function drawingTexture(textures: Phaser.Textures.TextureManager, drawing: Drawing): string {
  let hash = 2166136261;
  for (const char of drawing.palette.join('') + drawing.pixels) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const key = `drawing-${(hash >>> 0).toString(36)}`;
  if (textures.exists(key)) return key;
  const { width, height } = EASEL_CANVAS;
  const texture = textures.createCanvas(key, width, height);
  if (!texture) return key;
  shrink(decode(drawing)).forEach((color, index) => {
    texture.context.fillStyle = color;
    texture.context.fillRect(index % width, Math.floor(index / width), 1, 1);
  });
  texture.refresh();
  return key;
}
