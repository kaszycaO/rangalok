import { finish, furnishing, type Finish, type Furnishing } from './catalog.ts';
import { Projection, type Point, type Spot } from './projection.ts';
import type { Placed, RoomData } from './store.ts';

const HEIGHT = 360;
/** Things in the room that bring back all its colours. */
const FULL_COLOR_ITEMS = 8;
/** The door in the back wall, in its pixels: frame included. */
const DOOR = { left: 0.07, top: 0.3, width: 112, frame: 8 } as const;
const GREY = { wall: '#b9ab9a', wallAccent: '#b9ab9a', floor: '#8a7564', floorAccent: '#7a6757', ceiling: '#d8cfc4', door: '#7d5a3c' };

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb;

/** Darkened by `light` and drained to grey by `color`, both 0–1. */
function paint(hex: string, light: number, color: number): string {
  const [r, g, b] = rgb(hex);
  const grey = 0.3 * r + 0.59 * g + 0.11 * b;
  return `rgb(${[r, g, b].map((value) => Math.round((grey + (value - grey) * color) * light)).join(' ')})`;
}

/** Draws the room on a canvas kept behind the screens. */
export class RoomView {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly images = new Map<string, HTMLImageElement>();
  private room: Readonly<RoomData>;
  private selected: string | null = null;
  private readonly listeners = new Set<() => void>();
  projection = new Projection(640, HEIGHT);

  constructor(canvas: HTMLCanvasElement, room: Readonly<RoomData>) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d')!;
    this.room = room;
    window.addEventListener('resize', () => this.draw());
    // The canvas may be narrowed beside a panel.
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  /** Called after every drawing, e.g. to keep something over the door. Returns how to stop. */
  onDraw(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The door with its frame, in pixels of the page. */
  doorOnPage(): { left: number; top: number; width: number; height: number } {
    const { projection: p } = this;
    const { left, top, width, height } = this.canvas.getBoundingClientRect();
    const [x, y] = [p.width * DOOR.left - DOOR.frame, p.height * DOOR.top - DOOR.frame];
    const [a, b] = [p.project(x, y, 1), p.project(x + DOOR.width + 2 * DOOR.frame, p.height, 1)];
    const [scaleX, scaleY] = [width / p.width, height / HEIGHT];
    return { left: left + a.x * scaleX, top: top + a.y * scaleY, width: (b.x - a.x) * scaleX, height: (b.y - a.y) * scaleY };
  }

  show(room: Readonly<RoomData>, selected: string | null = null): void {
    this.room = room;
    this.selected = selected;
    this.draw();
  }

  /** A place on the page in the pixels of the room. */
  fromPage(x: number, y: number): Point {
    const { left, top, width, height } = this.canvas.getBoundingClientRect();
    return { x: ((x - left) / width) * this.projection.width, y: ((y - top) / height) * HEIGHT };
  }

  /** Where a placed thing is, in pixels of the page; null when it is not in the room. */
  boundsOnPage(id: string): { left: number; top: number; width: number; height: number } | null {
    const placed = this.room.placed.find((one) => one.id === id);
    const item = placed && furnishing(id);
    if (!placed || !item) return null;
    const { x, y, width, height } = this.bounds(placed, item);
    const box = this.canvas.getBoundingClientRect();
    const [scaleX, scaleY] = [box.width / this.projection.width, box.height / HEIGHT];
    return { left: box.left + x * scaleX, top: box.top + y * scaleY, width: width * scaleX, height: height * scaleY };
  }

  /** The thing on top at a point. */
  at(point: Point): string | null {
    const found = this.ordered().reverse().find(({ placed, item }) => {
      const { x, y, width, height } = this.bounds(placed, item);
      // Small things still need room for a finger.
      const [extraX, extraY] = [Math.max(0, 40 - width) / 2, Math.max(0, 40 - height) / 2];
      return point.x >= x - extraX && point.x <= x + width + extraX && point.y >= y - extraY && point.y <= y + height + extraY;
    });
    return found?.placed.id ?? null;
  }

  private ordered(): { placed: Placed; item: Furnishing }[] {
    const layer = { wall: 0, rug: 1, hang: 2, stand: 3 } as const;
    return this.room.placed
      .flatMap((placed) => {
        const item = furnishing(placed.id);
        return item ? [{ placed, item }] : [];
      })
      // Those standing nearer hide those behind; otherwise the last one moved is on top.
      .sort((a, b) => layer[a.item.placement] - layer[b.item.placement] || (a.item.placement === 'stand' ? b.placed.v - a.placed.v : 0));
  }

  /** Size at the front of the room. */
  private size({ width, height, scale }: Furnishing): { width: number; height: number } {
    const factor = scale / this.projection.scaleAt(1);
    return { width: width * factor, height: height * factor };
  }

  /** The spot moved in so that the whole thing stays on its surface, not only the point it hangs or stands on. */
  fit<T extends Spot>(spot: T, item: Furnishing): T {
    const { width, height } = this.size(item);
    const across = width / this.projection.width / 2;
    const down = height / this.projection.height / 2;
    const within = (value: number, half: number): number => (half >= 0.5 ? 0.5 : Math.min(1 - half, Math.max(half, value)));
    const { surface } = spot;
    // On a side wall `u` is the depth, along which the thing lies.
    if (surface === 'left' || surface === 'right' || surface === 'back') return { ...spot, u: within(spot.u, across), v: within(spot.v, down) };
    if (item.placement === 'rug') return { ...spot, u: within(spot.u, across), v: within(spot.v, down) };
    return { ...spot, u: within(spot.u, across) };
  }

  /** The four corners: upper left, upper right, lower right, lower left. */
  private corners(stored: Placed, item: Furnishing): Point[] {
    const { projection } = this;
    const { width, height } = this.size(item);
    const placed = this.fit(stored, item);
    const { surface, u, v } = placed;
    const depth = projection.depthOf(placed);
    if (surface === 'left' || surface === 'right') {
      const x = surface === 'left' ? 0 : projection.width;
      // Unlike its height, depth is foreshortened.
      const half = width / projection.width / 2;
      const ends = surface === 'left' ? [u - half, u + half] : [u + half, u - half];
      const top = v * projection.height - height / 2;
      return [
        projection.project(x, top, ends[0]!),
        projection.project(x, top, ends[1]!),
        projection.project(x, top + height, ends[1]!),
        projection.project(x, top + height, ends[0]!),
      ];
    }
    if (item.placement === 'rug') {
      const x = u * projection.width - width / 2;
      const half = height / projection.height / 2;
      const { height: floor } = projection;
      return [
        projection.project(x, floor, v + half),
        projection.project(x + width, floor, v + half),
        projection.project(x + width, floor, v - half),
        projection.project(x, floor, v - half),
      ];
    }
    const scale = projection.scaleAt(depth);
    const anchor = projection.toScreen(placed);
    const left = anchor.x - (width * scale) / 2;
    const top = anchor.y - height * scale * (surface === 'back' ? 0.5 : surface === 'floor' ? 1 : 0);
    return [
      { x: left, y: top },
      { x: left + width * scale, y: top },
      { x: left + width * scale, y: top + height * scale },
      { x: left, y: top + height * scale },
    ];
  }

  private bounds(placed: Placed, item: Furnishing): { x: number; y: number; width: number; height: number } {
    const points = this.corners(placed, item);
    const xs = points.map(({ x }) => x);
    const ys = points.map(({ y }) => y);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }

  private image(path: string): HTMLImageElement | null {
    let image = this.images.get(path);
    if (!image) {
      image = new Image();
      image.addEventListener('load', () => this.draw());
      image.src = `assets/${path}`;
      this.images.set(path, image);
    }
    return image.complete && image.naturalWidth > 0 ? image : null;
  }

  private draw(): void {
    const { canvas, context } = this;
    const [shownWidth, shownHeight] = [canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight];
    const aspect = Math.min(2.6, Math.max(1.2, shownWidth / Math.max(1, shownHeight)));
    const width = Math.round(HEIGHT * aspect);
    if (canvas.width !== width || canvas.height !== HEIGHT) {
      canvas.width = width;
      canvas.height = HEIGHT;
      this.projection = new Projection(width, HEIGHT);
    }
    context.imageSmoothingEnabled = false;
    this.drawShell();
    for (const { placed, item } of this.ordered()) this.drawItem(placed, item);
    for (const listener of this.listeners) listener();
  }

  private polygon(points: readonly Point[], color: string): void {
    const { context } = this;
    context.fillStyle = color;
    context.beginPath();
    for (const { x, y } of points) context.lineTo(x, y);
    context.closePath();
    context.fill();
  }

  private drawShell(): void {
    const { projection: p, context, room } = this;
    const color = Math.min(1, (room.placed.length + Number(room.wallpaper !== null) + Number(room.flooring !== null)) / FULL_COLOR_ITEMS);
    const { width: w, height: h } = p;
    const wallpaper = finish(room.wallpaper);
    const flooring = finish(room.flooring);
    const wall = wallpaper?.base ?? GREY.wall;
    const wallAccent = wallpaper?.accent ?? GREY.wallAccent;

    this.polygon([p.project(0, 0, 0), p.project(w, 0, 0), p.project(w, 0, 1), p.project(0, 0, 1)], paint(GREY.ceiling, 0.95, color));
    this.drawFloor(flooring?.base ?? GREY.floor, flooring?.accent ?? GREY.floorAccent, flooring?.pattern ?? 'planks', color);
    this.drawWall((along, down) => p.project(0, down * h, along), wall, wallAccent, wallpaper, 0.84, color, 8);
    this.drawWall((along, down) => p.project(w, down * h, along), wall, wallAccent, wallpaper, 0.9, color, 8);
    this.drawWall((along, down) => p.project(along * w, down * h, 1), wall, wallAccent, wallpaper, 0.98, color, Math.round((16 * w) / 640));
    this.drawDoor(color);
    this.drawLight();

    context.strokeStyle = 'rgb(27 11 30 / 0.55)';
    context.lineWidth = 2;
    context.beginPath();
    for (const [x, y] of [[0, 0], [w, 0], [w, h], [0, h]] as const) {
      const [front, back] = [p.project(x, y, 0), p.project(x, y, 1)];
      context.moveTo(front.x, front.y);
      context.lineTo(back.x, back.y);
    }
    const [a, b] = [p.project(0, 0, 1), p.project(w, h, 1)];
    context.rect(a.x, a.y, b.x - a.x, b.y - a.y);
    context.stroke();
  }

  /** `at` maps a place on the wall to the screen. */
  private drawWall(at: (along: number, down: number) => Point, base: string, accent: string, finishing: Finish | null, light: number, color: number, columns: number): void {
    const quad = (left: number, top: number, right: number, bottom: number): Point[] => [at(left, top), at(right, top), at(right, bottom), at(left, bottom)];
    this.polygon(quad(0, 0, 1, 1), paint(base, light, color));
    const pattern = finishing?.pattern;
    const accentColor = paint(accent, light, color);
    if (pattern === 'stripes') {
      for (let i = 0; i < columns; i += 2) this.polygon(quad(i / columns, 0, (i + 1) / columns, 1), accentColor);
    } else if (pattern === 'mandala') {
      const rows = 7;
      for (let i = 0; i < columns; i++) {
        for (let j = 0; j < rows; j++) {
          const [x, y] = [(i + 0.5) / columns, (j + (i % 2 === 0 ? 0.35 : 0.75)) / rows];
          const [dx, dy] = [0.3 / columns, 0.3 / rows];
          this.polygon([at(x, y - dy), at(x + dx, y), at(x, y + dy), at(x - dx, y)], accentColor);
          this.polygon([at(x, y - dy / 2), at(x + dx / 2, y), at(x, y + dy / 2), at(x - dx / 2, y)], paint(base, light, color));
        }
      }
    }
    this.polygon(quad(0, 0.95, 1, 1), paint('#fff1d6', light * 0.9, color));
  }

  private drawFloor(base: string, accent: string, pattern: Finish['pattern'], color: number): void {
    const { projection: p } = this;
    const { width: w, height: h } = p;
    const quad = (left: number, front: number, right: number, back: number): Point[] =>
      [p.project(left * w, h, front), p.project(right * w, h, front), p.project(right * w, h, back), p.project(left * w, h, back)];
    this.polygon(quad(0, 0, 1, 1), paint(base, 1, color));
    const accentColor = paint(accent, 1, color);
    const columns = Math.round((14 * w) / 640);
    if (pattern === 'checks') {
      const rows = 7;
      for (let i = 0; i < columns; i++) {
        for (let j = i % 2; j < rows; j += 2) this.polygon(quad(i / columns, j / rows, (i + 1) / columns, (j + 1) / rows), accentColor);
      }
      return;
    }
    for (let i = 0; i < columns; i += 2) this.polygon(quad(i / columns, 0, (i + 1) / columns, 1), accentColor);
  }

  private drawDoor(color: number): void {
    const { projection: p, context } = this;
    const { width: w, height: h } = p;
    const box = (x: number, y: number, width: number, height: number, hex: string): void => {
      const [a, b] = [p.project(x, y, 1), p.project(x + width, y + height, 1)];
      context.fillStyle = paint(hex, 0.95, color);
      context.fillRect(Math.round(a.x), Math.round(a.y), Math.round(b.x - a.x), Math.round(b.y - a.y));
    };
    const left = w * DOOR.left;
    const top = h * DOOR.top;
    const [width, height] = [DOOR.width, h - top];
    box(left - DOOR.frame, top - DOOR.frame, width + 2 * DOOR.frame, height + DOOR.frame, '#4e3524');
    box(left, top, width, height, GREY.door);
    for (const [x, y, panelHeight] of [[14, 18, 92], [62, 18, 92], [14, 130, 100], [62, 130, 100]] as const) box(left + x, top + y, 36, panelHeight, '#694a30');
    box(left + 96, top + 116, 8, 14, '#e0b24c');
  }

  /** The windows are behind the viewer: bright panes on the floor, dusk further on. */
  private drawLight(): void {
    const { projection: p, context } = this;
    const { width: w, height: h } = p;
    for (const [left, right] of [[0.32, 0.46], [0.49, 0.63]] as const) {
      for (const [front, back] of [[0.02, 0.3], [0.34, 0.66]] as const) {
        const skew = (depth: number): number => depth * 0.06;
        const point = (x: number, depth: number): Point => p.project((x + skew(depth)) * w, h, depth);
        this.polygon([point(left, front), point(right, front), point(right, back), point(left, back)], 'rgb(255 236 170 / 0.3)');
      }
    }
    const [a, b] = [p.project(0, 0, 1), p.project(w, h, 1)];
    const dusk = context.createLinearGradient(0, a.y, 0, b.y);
    dusk.addColorStop(0, 'rgb(30 10 40 / 0.3)');
    dusk.addColorStop(1, 'rgb(30 10 40 / 0.1)');
    context.fillStyle = dusk;
    context.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
  }

  private drawItem(placed: Placed, item: Furnishing): void {
    const { context } = this;
    const image = this.image(item.image);
    const points = this.corners(placed, item);
    const [upperLeft, upperRight, lowerRight, lowerLeft] = points as [Point, Point, Point, Point];
    if (image) {
      if (placed.surface === 'left' || placed.surface === 'right') this.drawColumns(image, item, points);
      else if (item.placement === 'rug') this.drawRows(image, item, points);
      else {
        if (item.placement === 'stand') {
          context.fillStyle = 'rgb(27 11 30 / 0.25)';
          context.beginPath();
          context.ellipse((lowerLeft.x + lowerRight.x) / 2, lowerLeft.y - 1, (lowerRight.x - lowerLeft.x) * 0.48, 5, 0, 0, Math.PI * 2);
          context.fill();
        }
        const [x, y] = [Math.round(upperLeft.x), Math.round(upperLeft.y)];
        context.drawImage(image, 0, 0, item.width, item.height, x, y, Math.round(upperRight.x - upperLeft.x), Math.round(lowerLeft.y - upperLeft.y));
      }
    }
    if (placed.id !== this.selected) return;
    context.lineWidth = 2;
    context.setLineDash([6, 4]);
    context.strokeStyle = '#fdb51e';
    context.beginPath();
    for (const { x, y } of points) context.lineTo(x, y);
    context.closePath();
    context.stroke();
    context.setLineDash([]);
    // Handles in the corners.
    for (const { x, y } of points) {
      context.fillStyle = '#2a1426';
      context.fillRect(Math.round(x) - 4, Math.round(y) - 4, 8, 8);
      context.fillStyle = '#fdb51e';
      context.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
    }
  }

  /** On a side wall: thin vertical strips, each as tall as its depth allows. */
  private drawColumns(image: HTMLImageElement, item: Furnishing, points: readonly Point[]): void {
    const [upperLeft, upperRight, lowerRight, lowerLeft] = points as [Point, Point, Point, Point];
    const { projection: p } = this;
    const wall = upperLeft.x < p.width / 2 ? 'left' : 'right';
    const span = upperRight.x - upperLeft.x;
    const depthAt = (x: number): number => p.depthOf(p.toSpot({ x, y: 0 }, wall));
    const [from, to] = [depthAt(upperLeft.x), depthAt(upperRight.x)];
    for (let x = Math.floor(upperLeft.x); x < upperRight.x; x++) {
      const share = Math.min(1, Math.max(0, (x + 0.5 - upperLeft.x) / span));
      const texture = Math.min(1, Math.max(0, (depthAt(x + 0.5) - from) / (to - from)));
      const top = upperLeft.y + (upperRight.y - upperLeft.y) * share;
      const bottom = lowerLeft.y + (lowerRight.y - lowerLeft.y) * share;
      this.context.drawImage(image, Math.min(item.width - 1, Math.floor(texture * item.width)), 0, 1, item.height, x, top, 1, bottom - top);
    }
  }

  /** On the floor: thin rows, each as wide as its depth allows. */
  private drawRows(image: HTMLImageElement, item: Furnishing, points: readonly Point[]): void {
    const [upperLeft, upperRight, lowerRight, lowerLeft] = points as [Point, Point, Point, Point];
    const { projection: p } = this;
    const span = lowerLeft.y - upperLeft.y;
    const depthAt = (y: number): number => p.depthOf(p.toSpot({ x: 0, y }, 'floor'));
    const [from, to] = [depthAt(upperLeft.y), depthAt(lowerLeft.y)];
    for (let y = Math.floor(upperLeft.y); y < lowerLeft.y; y++) {
      const share = Math.min(1, Math.max(0, (y + 0.5 - upperLeft.y) / span));
      const texture = Math.min(1, Math.max(0, (depthAt(y + 0.5) - from) / (to - from)));
      const left = upperLeft.x + (lowerLeft.x - upperLeft.x) * share;
      const right = upperRight.x + (lowerRight.x - upperRight.x) * share;
      this.context.drawImage(image, 0, Math.min(item.height - 1, Math.floor(texture * item.height)), item.width, 1, left, y, right - left, 1);
    }
  }
}
