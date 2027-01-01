import { TILE } from '../config/gameplay';
import type { AssetManifest, BlockSpec, TextureSpec } from '../core/assets';
import { ownBlockKey, ownBlockSpecs, ownTextureKey, ownTextureSpecs } from '../level/own';
import { boxAt, type Box } from '../core/box';
import type { Segment } from '../district/navigation';
import { decorKey, npcSprite } from '../level/objects';
import { framedCanvas, mountOf, pictureInColor, pictureKey, type Mount } from '../level/picture';
import { signCanvas, signInColor, signKey, takesText } from '../level/sign';
import { areaSize, EMPTY, isSolid, terrainFrame } from '../level/terrain';
import { backdropFrame, textureAt } from '../level/textures';
import type { Area, LevelObject, OwnAssets, Point } from '../level/types';
import { CHECKPOINT_GAP, checkpointHints } from '../level/validate';
import { asDistrictObject } from './district';
import { rulesFor, type Rules } from './kinds';
import type { Cell, Layer, Selected } from './operations';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 6;
const LANDING_RADIUS = 6;

/** A Dzielnica's Strefy and problems, drawn over its ground. */
export interface Overlay {
  zones: { name: string; start: boolean; segments: Segment[] }[];
  /** Ground where vampires never come. */
  outside: Segment[];
  /** Ground the problems are about. */
  marked: Segment[];
}

export interface Scene {
  area: Area;
  isMain: boolean;
  /** What each type of object is, for the kind of document shown. */
  rules: Rules;
  /** Lines suggesting where checkpoints go, in a Poziom. */
  hints: boolean;
  overlay: Overlay | null;
  theme: string | undefined;
  textures: readonly string[];
  layer: Layer;
  selection: readonly Selected[];
  /** Marquee or rectangle being drawn. */
  frame: Box | null;
  /** Object about to be placed, with its own picture for a character or a decor. */
  ghost: { type: string; point: Point; sprite?: string } | null;
  /** Saved piece about to be placed, at its top left corner. */
  stampGhost: { area: Area; textures: readonly string[]; at: Point } | null;
}

interface Sprite {
  image: CanvasImageSource;
  width: number;
  height: number;
}

/** Draws an area on a canvas and converts between screen and level coordinates. */
export class View {
  readonly canvas: HTMLCanvasElement;
  private context: CanvasRenderingContext2D;
  private readonly sprites = new Map<string, Sprite>();
  private specs: Record<string, TextureSpec> = {};
  private blockSpecs: Record<string, BlockSpec> = {};
  /** What the manifest has, before the own ones are added. */
  private builtIn: { textures: Record<string, TextureSpec>; blocks: Record<string, BlockSpec> } = { textures: {}, blocks: {} };
  /** Own pictures as last given: a changed one is loaded again. */
  private ownImages = new Map<string, string>();
  private own: OwnAssets = {};
  private x = 0;
  private y = 0;
  private zoom = 2;
  private scene: Scene | null = null;
  private queued = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d')!;
    new ResizeObserver(() => this.invalidate()).observe(canvas);
  }

  /** Names drawn in this frame, so that one does not cover another. */
  private labels: { x: number; y: number; width: number }[] = [];
  /** A sprite that fails to load is drawn as a labelled box. */
  async loadSprites(base: string): Promise<AssetManifest> {
    const manifest = (await (await fetch(`${base}manifest.json`)).json()) as AssetManifest;
    const { spritesheets } = manifest;
    this.builtIn = { textures: manifest.textures, blocks: manifest.blocks ?? {} };
    this.setOwn(this.own);
    await Promise.all(
      Object.entries(spritesheets).map(async ([key, { file, frameWidth, frameHeight }]) => {
        const image = new Image();
        image.src = base + file;
        try {
          await image.decode();
          this.sprites.set(key, { image, width: frameWidth, height: frameHeight });
        } catch {
          console.warn(`Nie wczytano ${file}`);
        }
      }),
    );
    this.invalidate();
    return manifest;
  }

  /** Own Tekstury and Klocki beside the game's, see own.ts; theirs win where both have an id. */
  setOwn(own: OwnAssets): void {
    this.own = own;
    this.specs = { ...this.builtIn.textures, ...ownTextureSpecs({ own }) };
    this.blockSpecs = { ...this.builtIn.blocks, ...ownBlockSpecs({ own }) };
    const wanted = [
      ...Object.entries(own.textures ?? {}).map(([id, { image }]) => [ownTextureKey(id), image, TILE, TILE] as const),
      ...Object.entries(own.blocks ?? {}).map(([id, { image, width, height }]) => [ownBlockKey(id), image, width * TILE, height * TILE] as const),
    ];
    for (const [key, url, width, height] of wanted) {
      if (this.ownImages.get(key) === url) continue;
      this.ownImages.set(key, url);
      const image = new Image();
      image.src = url;
      image
        .decode()
        .then(() => {
          if (this.ownImages.get(key) !== url) return;
          this.sprites.set(key, { image, width, height });
          this.thumbnails.delete(key);
          this.invalidate();
          this.onOwnLoaded();
        })
        .catch(() => console.warn(`Nie wczytano ${key}`));
    }
    this.invalidate();
  }

  /** Called when an own picture is ready, e.g. to redraw the catalog. */
  onOwnLoaded: () => void = () => {};

  /** A Klocek of the game or an own one. */
  blockSpec(id: string | undefined): BlockSpec | undefined {
    return id === undefined ? undefined : this.blockSpecs[id];
  }

  get allBlocks(): Readonly<Record<string, BlockSpec>> {
    return this.blockSpecs;
  }

  get allTextures(): Readonly<Record<string, TextureSpec>> {
    return this.specs;
  }

  /** Screen pixels per level pixel. */
  get scale(): number {
    return this.zoom;
  }

  hasSprite(key: string): boolean {
    return this.sprites.has(key);
  }

  private get rules(): Rules {
    return this.scene?.rules ?? LEVEL_RULES;
  }

  /** The picture of an object as placed in the level. */
  spriteOf(object: LevelObject): string | null {
    const type: string = object.type;
    if (type === 'station') {
      const station = asDistrictObject(object);
      return station.type === 'station' ? npcSprite(station.npc) : null;
    }
    if (object.type === 'npc') return npcSprite(object.characterId);
    if (object.type === 'marcher' && object.characterId !== undefined) return npcSprite(object.characterId);
    if (object.type === 'block') return this.blockSpecs[object.blockId]?.sheet ?? null;
    if (object.type === 'decor' && takesText(object.decorId) && object.text) return this.sign(object.text, object.decorId) ?? decorKey(object.decorId, (key) => this.sprites.has(key));
    if (object.type === 'decor') return (object.image && this.picture(object.image, pictureInColor(object.decorId, false), mountOf(object.decorId))) ?? decorKey(object.decorId, (key) => this.sprites.has(key));
    if (object.type === 'catnip' && object.big) return 'catnip-big';
    return this.rules(object.type).sprite;
  }

  /** Uploaded pictures being framed: until one is ready its decor shows its own sheet. */
  private readonly framing = new Set<string>();

  /** The sheet of an uploaded picture in its frame, grey as the editor shows the world unless the frame is coloured; null until it is ready. */
  private picture(url: string, inColor: boolean, mount: Mount): string | null {
    const key = pictureKey(url, inColor, mount);
    if (this.sprites.has(key)) return key;
    if (!this.framing.has(key)) {
      this.framing.add(key);
      framedCanvas(url, inColor, mount)
        .then((canvas) => {
          this.sprites.set(key, { image: canvas, width: canvas.width, height: canvas.height });
          this.invalidate();
        })
        .catch(() => console.warn('Nie wczytano wgranej grafiki.'));
    }
    return null;
  }

  /** The sheet of a Tabliczka with its text, grey as the editor shows the world unless it is always coloured; null until it is drawn. */
  private sign(text: string, decorId: string): string | null {
    const inColor = signInColor(decorId, false);
    const key = signKey(text, decorId, inColor);
    if (this.sprites.has(key)) return key;
    if (!this.framing.has(key)) {
      this.framing.add(key);
      signCanvas(text, decorId, inColor)
        .then((canvas) => {
          this.sprites.set(key, { image: canvas, width: canvas.width, height: canvas.height });
          this.invalidate();
        })
        .catch(() => console.warn('Nie narysowano tabliczki.'));
    }
    return null;
  }

  /** What the pointer can grab: the picture of a character or a decor, the rules' size of anything else. */
  boxOf = (object: LevelObject): Box => {
    const own = ['npc', 'decor', 'station'].includes(object.type);
    const sprite = own ? this.sprites.get(this.spriteOf(object) ?? '') : undefined;
    if (sprite) return boxAt(object.x, object.y, sprite.width, sprite.height);
    const block = object.type === 'block' ? this.blockSpecs[object.blockId] : undefined;
    return block ? boxAt(object.x, object.y, block.width * TILE, block.height * TILE) : objectBox(object, this.rules);
  };

  private readonly thumbnails = new Map<string, string>();

  /** The first frame of a sheet fitted into a square, as a data URL; null until it has loaded. */
  thumbnail(key: string, size = 40): string | null {
    const cached = this.thumbnails.get(key);
    if (cached) return cached;
    const sprite = this.sprites.get(key);
    if (!sprite) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const c = canvas.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    const scale = Math.min(size / sprite.width, size / sprite.height);
    const width = sprite.width * scale;
    const height = sprite.height * scale;
    c.drawImage(sprite.image, 0, 0, sprite.width, sprite.height, (size - width) / 2, (size - height) / 2, width, height);
    const url = canvas.toDataURL();
    this.thumbnails.set(key, url);
    return url;
  }

  /** A whole area drawn small, for the picture of a saved piece. */
  snapshot(area: Area, theme: string | undefined, textures: readonly string[], rules: Rules = LEVEL_RULES, size = 80): string {
    const { width, height } = areaSize(area);
    const scale = Math.min(size / width, size / height, 2);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const saved = { context: this.context, x: this.x, y: this.y, zoom: this.zoom, cull: this.cull, scene: this.scene };
    this.context = canvas.getContext('2d')!;
    this.x = 0;
    this.y = 0;
    this.zoom = scale;
    this.cull = width;
    try {
      const c = this.context;
      c.setTransform(scale, 0, 0, scale, 0, 0);
      this.labels = [];
      c.imageSmoothingEnabled = false;
      const scene: Scene = { area, isMain: false, rules, hints: false, overlay: null, theme, textures, layer: 'terrain', selection: [], frame: null, ghost: null, stampGhost: null };
      this.scene = scene;
      this.drawBackdrop(scene);
      this.drawTerrain(scene);
      for (const object of inDrawOrder(area.objects)) this.drawObject(object, []);
    } finally {
      Object.assign(this, saved);
    }
    return canvas.toDataURL();
  }

  /** Width of the level seen, in pixels; terrain beyond it is not drawn. */
  private cull: number | null = null;

  show(scene: Scene): void {
    this.scene = scene;
    this.invalidate();
  }

  toLevel(clientX: number, clientY: number): Point {
    const box = this.canvas.getBoundingClientRect();
    return { x: this.x + (clientX - box.left) / this.zoom, y: this.y + (clientY - box.top) / this.zoom };
  }

  toCell(clientX: number, clientY: number): Cell {
    const { x, y } = this.toLevel(clientX, clientY);
    return { column: Math.floor(x / TILE), row: Math.floor(y / TILE) };
  }

  /** Used by end-to-end tests. */
  toClient({ x, y }: Point): Point {
    const box = this.canvas.getBoundingClientRect();
    return { x: box.left + (x - this.x) * this.zoom, y: box.top + (y - this.y) * this.zoom };
  }

  pan(deltaX: number, deltaY: number): void {
    this.x -= deltaX / this.zoom;
    this.y -= deltaY / this.zoom;
    this.invalidate();
  }

  zoomAt(factor: number, clientX: number, clientY: number): void {
    const before = this.toLevel(clientX, clientY);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.zoom * factor));
    const after = this.toLevel(clientX, clientY);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
    this.invalidate();
  }

  centerOn({ x, y }: Point): void {
    this.x = x - this.canvas.clientWidth / this.zoom / 2;
    this.y = y - this.canvas.clientHeight / this.zoom / 2;
    this.invalidate();
  }

  /** Shows the whole height from the left edge. */
  fit(area: Area): void {
    const { height } = areaSize(area);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (this.canvas.clientHeight - 32) / height || 1));
    this.x = -16 / this.zoom;
    this.y = (height - this.canvas.clientHeight / this.zoom) / 2;
    this.invalidate();
  }

  private invalidate(): void {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      this.draw();
    });
  }

  private draw(): void {
    const { canvas, context: c, scene } = this;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#16050f';
    c.fillRect(0, 0, width, height);
    if (!scene) return;

    const scale = this.zoom * ratio;
    c.setTransform(scale, 0, 0, scale, -this.x * scale, -this.y * scale);
    this.labels = [];
    c.imageSmoothingEnabled = false;
    c.lineWidth = 1 / this.zoom;
    const size = areaSize(scene.area);
    c.fillStyle = scene.isMain ? '#ffad70' : '#331a5c';
    c.fillRect(0, 0, size.width, size.height);
    this.drawBackdrop(scene);
    // While the backdrop is painted, terrain must not hide it.
    c.globalAlpha = scene.layer === 'backdrop' ? 0.55 : 1;
    this.drawTerrain(scene);
    c.globalAlpha = 1;
    this.drawGrid(size.width, size.height);
    if (scene.hints) this.drawHints(scene.area, size.height);
    if (scene.overlay) this.drawOverlay(scene.overlay);
    // Scenery is behind everything, as in the game.
    for (const object of inDrawOrder(scene.area.objects)) this.drawObject(object, scene.selection);
    if (scene.ghost) {
      c.globalAlpha = 0.6;
      this.drawSprite(scene.ghost.type, scene.ghost.point, scene.ghost.sprite);
      c.globalAlpha = 1;
    }
    if (scene.stampGhost) this.drawStampGhost(scene, scene.stampGhost);
    if (scene.frame) {
      const { left, top, right, bottom } = scene.frame;
      c.fillStyle = 'rgb(255 255 255 / 0.2)';
      c.fillRect(left, top, right - left, bottom - top);
      this.outline(scene.frame, '#fff');
    }
  }

  private drawStampGhost(scene: Scene, { area, textures, at }: NonNullable<Scene['stampGhost']>): void {
    const { context: c } = this;
    c.save();
    c.translate(at.x, at.y);
    c.globalAlpha = 0.65;
    const own: Scene = { ...scene, area, textures };
    this.drawBackdrop(own);
    this.drawTerrain(own, true);
    for (const object of inDrawOrder(area.objects)) this.drawObject(object, []);
    c.globalAlpha = 1;
    c.restore();
    const { width, height } = areaSize(area);
    c.setLineDash([3, 3]);
    this.outline({ left: at.x, top: at.y, right: at.x + width, bottom: at.y + height }, '#fff');
    c.setLineDash([]);
  }

  private drawBackdrop({ area: { backdrop }, textures }: Scene): void {
    if (!backdrop) return;
    const { context: c } = this;
    backdrop.forEach((text, row) => {
      for (let column = 0; column < text.length; column++) {
        if (text[column] === EMPTY) continue;
        const spec = this.specs[textureAt(backdrop, textures, column, row) ?? ''];
        const sprite = this.sprites.get(spec?.sheet ?? 'terrain');
        const frame = backdropFrame(backdrop, column, row, spec?.inset === true);
        if (sprite) c.drawImage(sprite.image, frame * TILE, 0, TILE, TILE, column * TILE, row * TILE, TILE, TILE);
        // As in the game: darker than the terrain.
        c.fillStyle = 'rgb(20 5 25 / 0.2)';
        c.fillRect(column * TILE, row * TILE, TILE, TILE);
      }
    });
  }

  private drawTerrain({ area, textures, theme }: Scene, whole = false): void {
    const { context: c } = this;
    const plain = this.sprites.get(`terrain-${theme}`) ?? this.sprites.get('terrain');
    const seen = this.cull ?? this.canvas.clientWidth / this.zoom;
    const firstColumn = whole ? 0 : Math.max(0, Math.floor(this.x / TILE));
    const lastColumn = whole ? area.terrain[0]!.length - 1 : Math.min(area.terrain[0]!.length - 1, Math.floor((this.x + seen) / TILE));
    for (let row = 0; row < area.terrain.length; row++) {
      for (let column = firstColumn; column <= lastColumn; column++) {
        if (!isSolid(area, column, row)) continue;
        const frame = terrainFrame(area, column, row);
        const own = this.specs[textureAt(area.skin, textures, column, row) ?? ''];
        const sprite = (own && this.sprites.get(own.sheet)) ?? plain;
        if (sprite) c.drawImage(sprite.image, frame * TILE, 0, TILE, TILE, column * TILE, row * TILE, TILE, TILE);
        else {
          c.fillStyle = '#b4513a';
          c.fillRect(column * TILE, row * TILE, TILE, TILE);
        }
      }
    }
  }

  private drawGrid(width: number, height: number): void {
    const { context: c } = this;
    c.strokeStyle = 'rgb(0 0 0 / 0.12)';
    c.beginPath();
    for (let x = 0; x <= width; x += TILE) {
      c.moveTo(x, 0);
      c.lineTo(x, height);
    }
    for (let y = 0; y <= height; y += TILE) {
      c.moveTo(0, y);
      c.lineTo(width, y);
    }
    c.stroke();
  }

  /** Checkpoints are placed by hand; these lines only suggest where: every CHECKPOINT_GAP columns from the start. */
  private drawHints(area: Area, height: number): void {
    const { context: c } = this;
    checkpointHints(area).forEach((x, index) => {
      const hint = `${(index + 1) * CHECKPOINT_GAP} kol.`;
      c.strokeStyle = '#c2173f';
      c.setLineDash([4, 4]);
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, height);
      c.stroke();
      c.setLineDash([]);
      this.text(hint, x + 3, 12, '#7a0b2d');
    });
  }

  /** Each Strefa in its own colour over the room above its ground; problems in red. */
  private drawOverlay({ zones, outside, marked }: Overlay): void {
    const { context: c } = this;
    const fill = (segments: readonly Segment[], color: string): void => {
      c.fillStyle = color;
      for (const { row, first, last } of segments) c.fillRect(first * TILE, (row - 2) * TILE, (last - first + 1) * TILE, 2 * TILE);
    };
    zones.forEach(({ segments }, index) => fill(segments, ZONE_COLORS[index % ZONE_COLORS.length]!));
    fill(outside, 'rgb(40 30 50 / 0.35)');
    fill(marked, 'rgb(220 20 40 / 0.45)');
    for (const { row, first, last } of marked) this.outline({ left: first * TILE, right: (last + 1) * TILE, top: (row - 2) * TILE, bottom: row * TILE }, '#d0142a');
  }

  private drawObject(object: LevelObject, selection: readonly Selected[]): void {
    const { context: c } = this;
    const selected = selection.filter(({ objectId }) => objectId === object.id);
    this.drawSprite(object.type, object, this.spriteOf(object) ?? undefined);
    if (selected.some(({ landing }) => landing === null)) this.outline(this.boxOf(object), '#fff');
    const type: string = object.type;
    if (type === 'zone' || type === 'bossArena') this.drawDistrictMark(object, selected.length > 0);
    if (object.type === 'arena') {
      // Its walls, where the fight shuts her in.
      const half = (object.width * TILE) / 2;
      c.setLineDash([4, 3]);
      this.outline({ left: object.x - half, right: object.x + half, top: object.y - 6 * TILE, bottom: object.y }, '#e2246f');
      c.setLineDash([]);
    }
    if (object.type === 'dybukBlock') {
      // Where its Dybuk comes out and flies.
      c.setLineDash([4, 3]);
      c.strokeStyle = selected.length > 0 ? '#fff' : '#9fb4e0';
      c.beginPath();
      c.arc(object.x, object.y - TILE / 2, object.radius * TILE, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
    }
    if (object.type !== 'vampire') return;
    object.landingPoints.forEach((point, index) => {
      const chosen = selected.some(({ landing }) => landing === index);
      c.strokeStyle = chosen || selected.length > 0 ? '#fff' : '#5d1c55';
      c.setLineDash([3, 3]);
      c.beginPath();
      c.moveTo(object.x, object.y - LANDING_RADIUS);
      c.lineTo(point.x, point.y - LANDING_RADIUS);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = chosen ? '#fff' : '#7a3a7a';
      c.beginPath();
      c.arc(point.x, point.y - LANDING_RADIUS, LANDING_RADIUS, 0, Math.PI * 2);
      c.fill();
      this.text(String(index + 1), point.x - 2.5, point.y - 3.5, chosen ? '#5d1c55' : '#fff');
    });
  }

  /** The name of a Strefa above its marker; the room of a boss arena. */
  private drawDistrictMark(object: LevelObject, selected: boolean): void {
    const mark = asDistrictObject(object);
    if (mark.type === 'zone') {
      this.label(mark.name, mark.x - 8, mark.y - 18, selected ? '#fff' : '#2a0b29');
    } else if (mark.type === 'bossArena') {
      const half = (mark.width * TILE) / 2;
      this.context.setLineDash([4, 3]);
      this.outline({ left: mark.x - half, right: mark.x + half, top: mark.y - mark.height * TILE, bottom: mark.y }, '#e2246f');
      this.context.setLineDash([]);
    }
  }

  private drawSprite(type: string, { x, y }: Point, own?: string): void {
    const { context: c } = this;
    const { sprite: defaultKey, width, height, label } = this.rules(type);
    const key = own ?? defaultKey;
    const sprite = key === null ? undefined : (this.sprites.get(`${key}-${this.scene?.theme}`) ?? this.sprites.get(key));
    if (sprite) {
      c.drawImage(sprite.image, 0, 0, sprite.width, sprite.height, x - sprite.width / 2, y - sprite.height, sprite.width, sprite.height);
      return;
    }
    c.fillStyle = 'rgb(226 36 111 / 0.6)';
    c.fillRect(x - width / 2, y - height, width, height);
    this.label(label, x - width / 2, y - height - 2, '#3a0f35');
  }

  private outline({ left, top, right, bottom }: Box, color: string): void {
    this.context.strokeStyle = color;
    this.context.strokeRect(left, top, right - left, bottom - top);
  }

  private text(value: string, x: number, y: number, color: string): void {
    this.context.fillStyle = color;
    this.context.font = '8px system-ui, sans-serif';
    this.context.fillText(value, x, y);
  }

  /** The name of an object over it, above those that are there already. */
  private label(value: string, x: number, y: number, color: string): void {
    this.context.font = '8px system-ui, sans-serif';
    const width = this.context.measureText(value).width;
    const over = (top: number): boolean => this.labels.some((one) => x < one.x + one.width + 2 && one.x < x + width + 2 && Math.abs(top - one.y) < 8);
    let top = y;
    for (let tries = 0; tries < 6 && over(top); tries++) top -= 8;
    this.labels.push({ x, y: top, width });
    this.text(value, x, top, color);
  }
}

const inDrawOrder = (objects: readonly LevelObject[]): LevelObject[] => [
  ...objects.filter(({ type }) => type === 'decor'),
  ...objects.filter(({ type }) => type !== 'decor'),
];

const LEVEL_RULES = rulesFor('level');

/** Strefy of a Dzielnica, told apart; see-through so the terrain shows. */
const ZONE_COLORS = ['rgb(60 200 120 / 0.28)', 'rgb(70 140 240 / 0.28)', 'rgb(240 190 40 / 0.3)', 'rgb(190 90 230 / 0.28)', 'rgb(40 200 210 / 0.28)', 'rgb(240 120 60 / 0.28)'];

export const objectBox = ({ type, x, y }: LevelObject, rules: Rules = LEVEL_RULES): Box => {
  const { width, height } = rules(type);
  return boxAt(x, y, Math.max(12, width), Math.max(12, height));
};

const contains = (box: Box, { x, y }: Point): boolean => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

/** The topmost thing under the point. */
export function pick(area: Area, point: Point, boxOf: (object: LevelObject) => Box = objectBox): Selected | null {
  for (const object of [...area.objects].reverse()) {
    if (object.type !== 'vampire') continue;
    const landing = object.landingPoints.findIndex(
      ({ x, y }) => Math.hypot(point.x - x, point.y - (y - LANDING_RADIUS)) <= LANDING_RADIUS + 2,
    );
    if (landing >= 0) return { objectId: object.id, landing };
  }
  const object = inDrawOrder(area.objects).reverse().find((candidate) => contains(boxOf(candidate), point));
  return object ? { objectId: object.id, landing: null } : null;
}
