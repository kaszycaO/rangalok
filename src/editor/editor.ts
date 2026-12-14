import { TILE } from '../config/gameplay';
import { overlaps, type Box } from '../core/box';
import { npcSprite } from '../level/objects';
import { isSolid } from '../level/terrain';
import { textureAt } from '../level/textures';
import type { Area, Point } from '../level/types';
import { checkDistrict } from './district';
import { History } from './history';
import { kindOf, objectTypes, rulesFor, type DocKind, type EditorDoc, type Rules } from './kinds';
import {
  addObject,
  duplicate,
  erase,
  findArea,
  growArea,
  lineCells,
  paintTexture,
  pointOf,
  rectangleCells,
  removeSelected,
  setPoint,
  snap,
  type Cell,
  type Growth,
  type Layer,
  type Preset,
  type Selected,
} from './operations';
import { placeStamp, stampArea, stampSize, type Stamp } from './stamps';
import { pick, type Overlay, type View } from './view';

/** capture saves a rectangle as a stamp; stamp places the chosen one; any other is a type of object to place. */
export type Tool = 'select' | 'paint' | 'erase' | 'rectangle' | 'pick' | 'capture' | 'stamp' | (string & {});

type Drag =
  | { kind: 'pan' }
  | { kind: 'paint'; solid: boolean; last: Cell; gesture: symbol }
  | { kind: 'rectangle'; from: Cell; solid: boolean }
  | { kind: 'capture'; from: Cell }
  | { kind: 'marquee'; from: Point; base: readonly Selected[] }
  | { kind: 'move'; from: Point; origins: [Selected, Point][]; gesture: symbol };

const sameSelected = (a: Selected, b: Selected): boolean => a.objectId === b.objectId && a.landing === b.landing;

/** State of the editor and what the pointer does to it. */
export class Editor {
  readonly readOnly: boolean;
  tool: Tool = 'select';
  layer: Layer = 'terrain';
  /** What each layer is painted with; null on terrain is the look of the theme. */
  readonly textures: Record<Layer, string | null> = { terrain: null, backdrop: 'wall-brick' };
  snapping = true;
  selection: readonly Selected[] = [];
  /** Who a placed character is, or what a placed decor shows. */
  preset: Preset = {};
  /** The saved piece placed by the stamp tool. */
  stamp: Stamp | null = null;
  /** A Dzielnica shows its Strefy and problems over the ground. */
  showZones = true;
  /** Called with the rectangle drawn by the capture tool. */
  onCapture: (from: Cell, to: Cell) => void = () => {};
  private readonly view: View;
  private readonly history: History<EditorDoc>;
  private readonly onChange: () => void;
  private currentAreaId: string;
  private drag: Drag | null = null;
  private frame: Box | null = null;
  private ghost: Point | null = null;
  private readonly pointers = new Map<number, Point>();

  constructor(view: View, level: EditorDoc, readOnly: boolean, onChange: () => void) {
    this.view = view;
    this.history = new History(level);
    this.currentAreaId = level.main.id;
    this.readOnly = readOnly;
    this.onChange = onChange;
    this.bindPointer();
  }

  get level(): EditorDoc {
    return this.history.current;
  }

  get kind(): DocKind {
    return kindOf(this.level);
  }

  get rules(): Rules {
    return rulesFor(this.kind);
  }

  get area(): Area {
    return findArea(this.level, this.currentAreaId);
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  get isMain(): boolean {
    return this.area === this.level.main;
  }

  apply(level: EditorDoc, gesture: symbol | null = null): void {
    this.history.apply(level, gesture);
    this.refresh();
  }

  /** Opening is undoable too, so it never needs a confirmation. */
  open(level: EditorDoc): void {
    this.history.apply(level);
    this.showArea(level.main.id);
  }

  undo(): void {
    this.history.undo();
    this.refresh();
  }

  redo(): void {
    this.history.redo();
    this.refresh();
  }

  showArea(id: string): void {
    this.currentAreaId = id;
    this.selection = [];
    this.refresh();
    this.view.fit(this.area);
  }

  /** Objects of the other kind of document cannot be placed; those limited to the main map cannot go into a room. */
  isAllowed(type: string): boolean {
    return objectTypes(this.kind).includes(type) && (this.isMain || !this.rules(type).mainOnly);
  }

  setTool(tool: Tool, preset: Preset = {}): void {
    this.tool = tool;
    this.preset = preset;
    this.ghost = null;
    this.refresh();
  }

  useStamp(stamp: Stamp): void {
    this.stamp = stamp;
    this.setTool('stamp');
  }

  /** Grows or cuts the area; what was on the screen stays there. */
  grow(growth: Growth): void {
    const before = this.level;
    this.apply(growArea(this.level, this.area.id, growth));
    if (this.level !== before) this.view.pan(-(growth.left ?? 0) * TILE * this.view.scale, -(growth.top ?? 0) * TILE * this.view.scale);
  }

  setLayer(layer: Layer): void {
    this.layer = layer;
    this.usePainting();
  }

  setTexture(texture: string | null): void {
    this.textures[this.layer] = texture;
    this.usePainting();
  }

  /** Choosing what to paint with means painting. */
  private usePainting(): void {
    this.setTool(this.tool === 'paint' || this.tool === 'erase' ? this.tool : 'rectangle');
  }

  private fill(cells: readonly Cell[], solid: boolean, gesture: symbol | null = null): void {
    const { level, area, layer } = this;
    this.apply(solid ? paintTexture(level, area.id, layer, cells, this.textures[layer]) : erase(level, area.id, layer, cells), gesture);
  }

  /** Takes the layer and the texture from the picture. */
  private pickTexture({ column, row }: Cell): void {
    const { area, level } = this;
    const textures = level.textures ?? [];
    const solid = isSolid(area, column, row);
    const found = textureAt(solid ? area.skin : area.backdrop, textures, column, row);
    if (!solid && found === null) return;
    this.layer = solid ? 'terrain' : 'backdrop';
    this.textures[this.layer] = found;
    this.setTool('rectangle');
  }

  select(selection: readonly Selected[]): void {
    this.selection = selection;
    this.refresh();
  }

  /** Finds an object anywhere in the level and shows it. */
  reveal(areaId: string, objectId: string): void {
    if (this.area.id !== areaId) this.showArea(areaId);
    this.select([{ objectId, landing: null }]);
    const point = pointOf(this.area, this.selection[0]!);
    if (point) this.view.centerOn(point);
  }

  removeSelection(): void {
    this.apply(removeSelected(this.level, this.area.id, this.selection));
  }

  duplicateSelection(): void {
    const { level, ids } = duplicate(this.level, this.area.id, this.selection);
    if (ids.length === 0) return;
    this.apply(level);
    this.select(ids.map((objectId) => ({ objectId, landing: null })));
  }

  nudge(x: number, y: number): void {
    const gesture = Symbol('nudge');
    for (const selected of this.selection) {
      const point = pointOf(this.area, selected);
      if (point) this.apply(setPoint(this.level, this.area.id, selected, { x: point.x + x, y: point.y + y }), gesture);
    }
  }

  private refresh(): void {
    // Undo, removal or opening may have taken away what was selected or shown.
    this.currentAreaId = this.area.id;
    this.selection = this.selection.filter((selected) => pointOf(this.area, selected) !== null);
    this.draw();
    this.onChange();
  }

  private draw(): void {
    const type = this.objectTool;
    const { stamp } = this;
    const stampGhost =
      this.tool === 'stamp' && stamp && this.ghost
        ? { ...stampArea(stamp), at: { x: this.stampCorner(this.ghost).column * TILE, y: this.stampCorner(this.ghost).row * TILE } }
        : null;
    this.view.show({
      area: this.area,
      isMain: this.isMain,
      rules: this.rules,
      hints: this.isMain && this.kind === 'level',
      overlay: this.overlay,
      theme: this.level.theme,
      textures: this.level.textures ?? [],
      layer: this.layer,
      selection: this.selection,
      frame: this.frame,
      ghost: type && this.ghost ? { type, point: this.ghost, ...this.presetSprite(type) } : null,
      stampGhost,
    });
  }

  /** How many tiles wide a Klocek is, for snapping. */
  private blockTiles(blockId: string | undefined): number {
    return this.view.blockSpec(blockId)?.width ?? 1;
  }

  private get overlay(): Overlay | null {
    if (this.kind !== 'district' || !this.showZones) return null;
    const { zones, outside, marked } = checkDistrict(this.level);
    return { zones, outside, marked };
  }

  private presetSprite(type: string): { sprite?: string } {
    const { characterId, decorId, blockId } = this.preset;
    if (type === 'block') return { sprite: this.view.spriteOf({ id: '', type, x: 0, y: 0, blockId: blockId ?? '' }) ?? undefined };
    if (type === 'npc' || type === 'station') return { sprite: npcSprite(characterId ?? 'dadi') };
    if (type === 'decor' && decorId) return { sprite: this.view.spriteOf({ id: '', type, x: 0, y: 0, decorId }) ?? undefined };
    return {};
  }

  /** The stamp is centred on the pointer. */
  private stampCorner(point: Point): Cell {
    const { columns, rows } = stampSize(this.stamp!);
    return { column: Math.floor(point.x / TILE) - Math.floor(columns / 2), row: Math.floor(point.y / TILE) - Math.floor(rows / 2) };
  }

  private get objectTool(): string | null {
    return objectTypes(this.kind).includes(this.tool) ? this.tool : null;
  }

  // ---- Pointer ----

  private bindPointer(): void {
    const { canvas } = this.view;
    canvas.addEventListener('pointerdown', (event) => this.onDown(event));
    canvas.addEventListener('pointermove', (event) => this.onMove(event));
    canvas.addEventListener('pointerup', (event) => this.onUp(event));
    canvas.addEventListener('pointercancel', (event) => this.onUp(event));
    canvas.addEventListener('pointerleave', () => {
      if (this.pointers.size > 0) return;
      this.ghost = null;
      this.draw();
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        if (event.ctrlKey || event.metaKey) this.view.zoomAt(Math.exp(-event.deltaY / 300), event.clientX, event.clientY);
        else if (event.shiftKey) this.view.pan(-event.deltaY, 0);
        else this.view.pan(-event.deltaX, -event.deltaY);
      },
      { passive: false },
    );
  }

  private onDown(event: PointerEvent): void {
    event.preventDefault();
    // preventDefault keeps focus in an edited field; leaving it commits the value.
    (document.activeElement as HTMLElement | null)?.blur();
    this.view.canvas.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.drag) return;
    this.drag = this.readOnly || event.button !== 0 ? { kind: 'pan' } : this.startDrag(event);
    this.draw();
  }

  private startDrag(event: PointerEvent): Drag | null {
    const point = this.view.toLevel(event.clientX, event.clientY);
    const cell = this.view.toCell(event.clientX, event.clientY);
    const { tool } = this;
    if (tool === 'paint' || tool === 'erase') {
      const drag: Drag = { kind: 'paint', solid: tool === 'paint' && !event.altKey, last: cell, gesture: Symbol('paint') };
      this.paintTo(drag, cell);
      return drag;
    }
    if (tool === 'pick') {
      this.pickTexture(cell);
      return null;
    }
    if (tool === 'rectangle') {
      this.frame = cellFrame(cell, cell);
      return { kind: 'rectangle', from: cell, solid: !event.altKey };
    }
    if (tool === 'capture') {
      this.frame = cellFrame(cell, cell);
      return { kind: 'capture', from: cell };
    }
    if (tool === 'stamp') {
      if (this.stamp) {
        const { level, ids } = placeStamp(this.level, this.area.id, this.stamp, this.stampCorner(point));
        this.apply(level);
        this.select(ids.map((objectId) => ({ objectId, landing: null })));
      }
      return null;
    }
    if (tool !== 'select') {
      this.place(tool, point);
      return null;
    }
    const hit = pick(this.area, point, this.view.boxOf);
    if (!hit) {
      const base = event.shiftKey ? this.selection : [];
      this.select(base);
      return { kind: 'marquee', from: point, base };
    }
    const already = this.selection.some((selected) => sameSelected(selected, hit));
    if (event.shiftKey) {
      this.select(already ? this.selection.filter((selected) => !sameSelected(selected, hit)) : [...this.selection, hit]);
      return null;
    }
    if (!already) this.select([hit]);
    const origins = this.selection.map((selected): [Selected, Point] => {
      const { x, y } = pointOf(this.area, selected)!;
      return [selected, { x, y }];
    });
    return { kind: 'move', from: point, origins, gesture: Symbol('move') };
  }

  private onMove(event: PointerEvent): void {
    const before = this.pointers.get(event.pointerId);
    const now = { x: event.clientX, y: event.clientY };
    const point = this.view.toLevel(now.x, now.y);
    if (!before) {
      if (this.readOnly) return;
      const type = this.objectTool;
      if (this.tool === 'stamp') this.ghost = point;
      else if (type) this.ghost = this.isAllowed(type) ? snap(type, point, this.isSnapping(event), this.rules, this.blockTiles(this.preset.blockId)) : null;
      else return;
      this.draw();
      return;
    }
    const other = [...this.pointers].find(([id]) => id !== event.pointerId)?.[1];
    this.pointers.set(event.pointerId, now);
    const { drag } = this;
    if (!drag) return;
    if (drag.kind === 'pan') {
      if (other) {
        const distance = (p: Point): number => Math.hypot(p.x - other.x, p.y - other.y);
        const middle = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
        this.view.zoomAt(distance(now) / Math.max(1, distance(before)), middle.x, middle.y);
      }
      const share = other ? 0.5 : 1;
      this.view.pan((now.x - before.x) * share, (now.y - before.y) * share);
    } else if (drag.kind === 'paint') {
      this.paintTo(drag, this.view.toCell(now.x, now.y));
    } else if (drag.kind === 'rectangle' || drag.kind === 'capture') {
      this.frame = cellFrame(drag.from, this.view.toCell(now.x, now.y));
      this.draw();
    } else if (drag.kind === 'marquee') {
      this.frame = frameOf(drag.from, point);
      const inside = this.area.objects
        .filter((object) => overlaps(this.view.boxOf(object), this.frame!))
        .map(({ id }): Selected => ({ objectId: id, landing: null }))
        .filter((selected) => !drag.base.some((chosen) => sameSelected(chosen, selected)));
      this.select([...drag.base, ...inside]);
    } else {
      this.moveTo(drag, point, this.isSnapping(event));
    }
  }

  private onUp(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
    if (this.pointers.size > 0) return;
    const { drag } = this;
    this.drag = null;
    this.frame = null;
    if (drag?.kind === 'rectangle' && event.type === 'pointerup') {
      const cells = rectangleCells(this.clampCell(drag.from), this.clampCell(this.view.toCell(event.clientX, event.clientY)));
      this.fill(cells, drag.solid);
    }
    if (drag?.kind === 'capture' && event.type === 'pointerup') {
      this.onCapture(this.clampCell(drag.from), this.clampCell(this.view.toCell(event.clientX, event.clientY)));
    }
    this.draw();
  }

  private isSnapping(event: PointerEvent): boolean {
    return this.snapping !== event.altKey;
  }

  private paintTo(drag: Extract<Drag, { kind: 'paint' }>, cell: Cell): void {
    this.fill(lineCells(drag.last, cell), drag.solid, drag.gesture);
    drag.last = cell;
  }

  private place(type: string, point: Point): void {
    if (!this.isAllowed(type)) return;
    const { level, id } = addObject(this.level, this.area.id, type, snap(type, point, this.snapping, this.rules, this.blockTiles(this.preset.blockId)), this.preset);
    if (id === '') return;
    this.apply(level);
    this.select([{ objectId: id, landing: null }]);
  }

  private moveTo(drag: Extract<Drag, { kind: 'move' }>, point: Point, snapping: boolean): void {
    let { level } = this;
    for (const [selected, origin] of drag.origins) {
      const object = this.area.objects.find(({ id }) => id === selected.objectId)!;
      const tiles = this.blockTiles(object.type === 'block' ? object.blockId : undefined);
      const target = snap(object.type, { x: origin.x + point.x - drag.from.x, y: origin.y + point.y - drag.from.y }, snapping, this.rules, tiles);
      const current = pointOf(findArea(level, this.area.id), selected)!;
      if (current.x !== target.x || current.y !== target.y) level = setPoint(level, this.area.id, selected, target);
    }
    this.apply(level, drag.gesture);
  }

  /** Keeps a rectangle dragged far outside from creating a huge list of cells. */
  private clampCell({ column, row }: Cell): Cell {
    const { terrain } = this.area;
    return {
      column: Math.min(terrain[0]!.length - 1, Math.max(0, column)),
      row: Math.min(terrain.length - 1, Math.max(0, row)),
    };
  }
}

const frameOf = (a: Point, b: Point): Box => ({
  left: Math.min(a.x, b.x),
  right: Math.max(a.x, b.x),
  top: Math.min(a.y, b.y),
  bottom: Math.max(a.y, b.y),
});

const cellFrame = (a: Cell, b: Cell): Box => ({
  left: Math.min(a.column, b.column) * TILE,
  right: (Math.max(a.column, b.column) + 1) * TILE,
  top: Math.min(a.row, b.row) * TILE,
  bottom: (Math.max(a.row, b.row) + 1) * TILE,
});
