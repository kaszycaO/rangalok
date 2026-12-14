import { TILE } from '../config/gameplay.ts';
import { TileGrid } from '../sim/grid.ts';
import { NavGraph, VAMPIRE_REACH, type Reach, type Segment } from './navigation.ts';
import type { District, DistrictObject, ZoneObject } from './types.ts';

/** Column and row of a Szary blok. */
export const blockTile = ({ x, y }: Pick<DistrictObject, 'x' | 'y'>): [number, number] => [Math.floor(x / TILE), y / TILE - 1];

export const greyBlocks = (district: District): DistrictObject[] => district.objects.filter(({ type }) => type === 'greyBlock');

/** The Teren with every Szary blok that is still whole. */
export function districtGrid(district: District, broken: ReadonlySet<string> = new Set()): TileGrid {
  const grid = new TileGrid(district.terrain, { closedTop: true });
  for (const block of greyBlocks(district)) {
    if (!broken.has(block.id)) grid.set(...blockTile(block), true);
  }
  return grid;
}

export const districtGraph = (district: District, broken: ReadonlySet<string> = new Set(), reach: Reach = VAMPIRE_REACH): NavGraph =>
  new NavGraph(districtGrid(district, broken), reach);

/** Szare bloki touching each other: a wall is broken through as a whole. */
export function blockGroups(district: District): string[][] {
  const blocks = greyBlocks(district);
  const at = new Map(blocks.map((block) => [blockTile(block).join(','), block.id]));
  const seen = new Set<string>();
  const groups: string[][] = [];
  for (const block of blocks) {
    if (seen.has(block.id)) continue;
    const group: string[] = [];
    const queue = [block];
    seen.add(block.id);
    while (queue.length > 0) {
      const current = queue.pop()!;
      group.push(current.id);
      const [column, row] = blockTile(current);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const id = at.get(`${column + dc},${row + dr}`);
        if (id !== undefined && !seen.has(id)) {
          seen.add(id);
          queue.push(blocks.find((other) => other.id === id)!);
        }
      }
    }
    groups.push(group.sort());
  }
  return groups;
}

export interface Zone {
  id: string;
  name: string;
  /** The Strefa startowa, where the players appear. */
  start: boolean;
  /** The segment of its marker. */
  root: number;
  /** Segments of the graph with every block whole. */
  segments: number[];
}

/** Vampires of one Strefa walk into another. */
export interface Leak {
  from: string;
  to: string;
  /** The first segment of `to` they get to. */
  segment: Segment;
}

/**
 * Strefy of a Dzielnica, read from the graph with every block whole: a Strefa is everywhere vampires walk to
 * from its marker. Segments in no Strefa are where vampires never come, so no player may get there either.
 */
export class ZoneLayout {
  readonly district: District;
  readonly graph: NavGraph;
  readonly zones: Zone[] = [];
  /** Zone id by segment index. */
  private readonly bySegment = new Map<number, string>();
  /** Markers in a Strefa that already had one. */
  readonly extraMarkers: ZoneObject[] = [];
  /** Markers standing where no one can stand. */
  readonly strayMarkers: ZoneObject[] = [];
  /** Strefy not shut off from each other by whole blocks. */
  readonly leaks: Leak[] = [];

  constructor(district: District) {
    this.district = district;
    this.graph = districtGraph(district);
    const starts = district.objects.filter(({ type }) => type === 'start');
    for (const marker of district.objects.filter((object): object is ZoneObject => object.type === 'zone')) {
      const root = this.graph.segmentBelow(marker.x, marker.y);
      if (!root) {
        this.strayMarkers.push(marker);
        continue;
      }
      const segments = this.graph.reachable([root.index]);
      // Vampires walk both ways between the two markers: one Strefa.
      if (this.zones.some((zone) => segments.has(zone.root) && zone.segments.includes(root.index))) {
        this.extraMarkers.push(marker);
        continue;
      }
      this.zones.push({ id: marker.id, name: marker.name, start: false, root: root.index, segments: [...segments] });
    }
    for (const zone of this.zones) for (const index of zone.segments) if (!this.bySegment.has(index)) this.bySegment.set(index, zone.id);
    for (const zone of this.zones) {
      const own = new Set(zone.segments);
      zone.start = starts.some((start) => own.has(this.graph.segmentBelow(start.x, start.y)?.index ?? -1));
      for (const other of this.zones) {
        const entered = other === zone ? undefined : other.segments.find((index) => own.has(index));
        if (entered !== undefined) this.leaks.push({ from: zone.id, to: other.id, segment: this.graph.segments[entered]! });
      }
    }
  }

  get startZone(): Zone | null {
    return this.zones.find(({ start }) => start) ?? null;
  }

  zone(id: string): Zone | null {
    return this.zones.find((zone) => zone.id === id) ?? null;
  }

  zoneOfSegment(index: number): string | null {
    return this.bySegment.get(index) ?? null;
  }

  /** The Strefa an object stands (or hangs) in. */
  zoneOf(object: Pick<DistrictObject, 'x' | 'y'>): string | null {
    const segment = this.graph.segmentBelow(object.x, object.y);
    return segment ? this.zoneOfSegment(segment.index) : null;
  }

  /** Strefy under a segment of another graph, e.g. one with blocks broken: by the ground tiles they share. */
  zonesUnder(segment: Segment): Set<string> {
    const zones = new Set<string>();
    for (let column = segment.first; column <= segment.last; column++) {
      const here = this.graph.segmentAt(column, segment.row);
      const zone = here && this.zoneOfSegment(here.index);
      if (zone) zones.add(zone);
    }
    return zones;
  }

  /** The segment of a Strefa's marker in another graph. */
  rootIn(graph: NavGraph, zone: Zone): number | null {
    const { x, y } = this.district.objects.find(({ id }) => id === zone.id)!;
    return graph.segmentBelow(x, y)?.index ?? null;
  }

  /** Where vampires walk from a Strefa's marker in another graph, and the Strefy they get into. */
  walkFrom(graph: NavGraph, zone: Zone): { segments: Set<number>; zones: Set<string> } {
    const root = this.rootIn(graph, zone);
    const segments = root === null ? new Set<number>() : graph.reachable([root]);
    const zones = new Set([zone.id]);
    for (const index of segments) for (const id of this.zonesUnder(graph.segments[index]!)) zones.add(id);
    return { segments, zones };
  }

  /** Strefy the players can walk into once these blocks are broken: the Strefa startowa and every one vampires walk to from it. */
  openZones(broken: ReadonlySet<string>): Set<string> {
    const start = this.startZone;
    if (!start) return new Set();
    return this.walkFrom(broken.size === 0 ? this.graph : districtGraph(this.district, broken), start).zones;
  }

  /** Strefy a wall of blocks stands between: those that join when it alone is broken. */
  between(group: readonly string[]): string[] {
    const graph = districtGraph(this.district, new Set(group));
    const joined = new Set<string>();
    for (const zone of this.zones) {
      const { zones } = this.walkFrom(graph, zone);
      if (zones.size > 1) for (const id of zones) joined.add(id);
    }
    return [...joined].sort();
  }
}
