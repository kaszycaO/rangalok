/** Plays a Wyprawa with the buttons of a player: for the tests, the balance and the measuring of the network. */
import { FOES } from '../src/config/expedition.ts';
import { TILE } from '../src/config/gameplay.ts';
import type { Edge } from '../src/district/navigation.ts';
import { foeBox, isActive, type Foe } from '../src/sim/expedition/foes.ts';
import { chestPrice, nearest } from '../src/sim/expedition/loot.ts';
import { isStanding, type Run } from '../src/sim/expedition/state.ts';
import { isAway } from '../src/sim/expedition/wardens.ts';
import { columnX, PathField, segmentOf } from '../src/sim/paths.ts';
import { NO_INPUT, type PlayerInput, type WeaponId } from '../src/sim/player.ts';

interface Point {
  x: number;
  y: number;
}

const RANGE: Record<WeaponId, number> = { breath: 46, cloves: 120, knife: 150, stake: 190, boomerang: 120, bomb: 130, paste: 40, censer: 40, torch: 46, sword: 30, spikes: 0 };

/** A thing not reached in this time is left. */
const PATIENCE = 45_000;

const placeOf = ({ x, y }: Point): string => `${Math.round(x)},${Math.round(y)}`;

export class Bot {
  private field: PathField | null = null;
  private fieldFor = '';
  private edge: Edge | null = null;
  private jumping = 0;
  private stuck = 0;
  private lastX = 0;
  private pressed = false;
  private readonly index: number;
  /** Time in a Kraina after which it goes for the Posąg whatever is left. */
  patience: number;

  constructor(index: number, patience = 260_000) {
    this.index = index;
    this.patience = patience;
  }

  /** Things it could not get to in time, and since when it has been after the one it wants. */
  private readonly given = new Set<string>();
  private wanted = '';
  private wantedSince = 0;

  private landId = '';
  private landTime = 0;

  input(run: Run): PlayerInput {
    const player = run.players[this.index]!;
    if (!isStanding(player)) return NO_INPUT;
    if (this.landId !== run.land.id + run.completed) {
      this.landId = run.land.id + run.completed;
      this.landTime = run.time;
      this.field = null;
      this.edge = null;
      this.given.clear();
    }
    const { body } = player.mover;
    const input: PlayerInput = { ...NO_INPUT };
    const fallen = run.players.find((other, at) => at !== this.index && other.state === 'downed' && Math.hypot(other.mover.body.x - body.x, other.mover.body.y - body.y) < 30 * TILE);
    const thing = this.thing(run);
    const wanted = thing ? placeOf(thing) : '';
    if (wanted !== this.wanted) {
      this.wanted = wanted;
      this.wantedSince = run.time;
    } else if (thing && thing !== run.statue && run.gates.length === 0 && run.time - this.wantedSince > PATIENCE) this.given.add(wanted);
    const goal: Point | null = fallen ? fallen.mover.body : (thing ?? this.quarry(run));
    if (goal) this.walk(run, goal, input);
    if (fallen && Math.abs(fallen.mover.body.x - body.x) < 18 && Math.abs(fallen.mover.body.y - body.y) < 14) return { ...NO_INPUT, interact: true };
    // A Brama has another beside it: only right at the one it wants.
    if (!fallen && thing && nearest(body, [thing]) && (run.gates.length === 0 || Math.abs(thing.x - body.x) < 8)) {
      // Pressed, let go, pressed again.
      input.interact = !this.pressed;
      input.direction = 0;
    }
    this.pressed = input.interact;
    this.fight(run, input);
    return input;
  }

  /** What it would use now: a thing on the ground, a Skrzynka it can pay for, the Posąg, a Brama. */
  private thing(run: Run): Point | null {
    const player = run.players[this.index]!;
    const { body } = player.mover;
    // What it is after already, before anything as near: between two it would turn back for ever.
    const near = (points: readonly Point[]): Point | null => points.find((point) => placeOf(point) === this.wanted) ?? [...points].sort((a, b) => Math.hypot(a.x - body.x, a.y - body.y) - Math.hypot(b.x - body.x, b.y - body.y))[0] ?? null;
    const drop = near(run.drops.filter(({ loot, curse, x, y }) => curse === null && !this.given.has(placeOf({ x, y })) && this.takes(player.arms.slots, loot) && !(loot === 'onion' && player.onions > 0)));
    if (drop) return drop;
    const late = run.time - this.landTime > this.patience;
    const plain = run.land.objects.filter((object) => object.type === 'chest' && object.hard);
    const closed = run.chests.filter((chest) => !chest.opened && !this.given.has(placeOf(chest)) && !plain.some((hard) => hard.x === chest.x && hard.y === chest.y));
    const chest = near(closed.filter((one) => chestPrice(one, player.powers.dear) <= player.brushes));
    if (chest) return chest;
    if (run.gates.length > 0) {
      if (player.vote !== null) return null;
      return run.gates.find(({ kind }) => kind === 'throne') ?? run.gates[0]!;
    }
    if (run.statue?.state === 'idle' && (late || closed.length === 0)) return run.statue;
    return null;
  }

  /** A Broń only into a free slot: it would swap two of them for ever. It does not know how to fight with the Kołki alone. */
  private takes(slots: readonly (WeaponId | null)[], loot: string): boolean {
    if (loot === 'spikes' || loot === 'crasher') return false;
    return !Object.hasOwn(RANGE, loot) || (slots.includes(null) && !slots.includes(loot as WeaponId));
  }

  /** The vampire it goes for: the nearest it can hurt. */
  private quarry(run: Run): Point | null {
    const { body } = run.players[this.index]!.mover;
    const foes = run.foes.filter((foe) => isActive(foe) && !(foe.type in FOES && foe.body.y > run.ways.grid.height));
    const boss = foes.find(({ warden }) => warden !== null);
    const foe = boss ?? foes.sort((a, b) => Math.hypot(a.body.x - body.x, a.body.y - body.y) - Math.hypot(b.body.x - body.x, b.body.y - body.y))[0];
    return foe?.body ?? run.statue;
  }

  private walk(run: Run, goal: Point, input: PlayerInput): void {
    const { graph } = run.ways;
    const { body } = run.players[this.index]!.mover;
    const towards = (x: number, slack = 3): void => void (input.direction = Math.abs(x - body.x) <= slack ? 0 : x > body.x ? 1 : -1);
    if (!body.blocked.down) {
      this.jumping = Math.max(0, this.jumping - 1);
      input.jump = this.jumping > 0;
      const { edge } = this;
      if (!edge) return towards(goal.x);
      // A run off the ledge keeps its speed: slowing over the free column would miss a landing farther on.
      const cleared = edge.kind === 'jump' ? body.y <= graph.segments[edge.to]!.row * TILE - 1 : Math.abs(body.x - columnX(edge.via)) < 10 || body.y >= graph.segments[edge.from]!.row * TILE + TILE / 2;
      return towards(columnX(cleared ? edge.landing : edge.via), 2);
    }
    const key = `${run.land.id},${Math.round(goal.x / TILE)},${Math.round(goal.y / TILE)}`;
    if (key !== this.fieldFor) {
      const target = graph.segmentBelow(goal.x, goal.y - 1);
      this.field = target ? new PathField(graph, target, goal.x) : null;
      this.fieldFor = key;
    }
    this.edge = null;
    this.stuck = Math.abs(body.x - this.lastX) < 0.5 ? this.stuck + 1 : 0;
    this.lastX = body.x;
    const segment = segmentOf(graph, body);
    const way = segment && this.field ? this.field.from(segment.index, body.x) : null;
    if (!way?.edge) towards(goal.x);
    else {
      const { edge } = way;
      const half = body.width / 2;
      const launch = Math.max(segment!.first * TILE + half - 5, Math.min((segment!.last + 1) * TILE - half + 5, columnX(edge.via)));
      this.edge = edge;
      if (edge.kind === 'drop') input.direction = columnX(edge.via) > body.x ? 1 : -1;
      else {
        towards(launch, 2);
        if (Math.abs(launch - body.x) <= 3) {
          input.jump = !run.players[this.index]!.mover.held.jump;
          this.jumping = 24;
        }
      }
    }
    if (this.stuck > 50) {
      input.jump = !run.players[this.index]!.mover.held.jump;
      this.jumping = 24;
      this.stuck = 0;
    }
  }

  private fight(run: Run, input: PlayerInput): void {
    const player = run.players[this.index]!;
    const { body } = player.mover;
    const { arms } = player;
    const threats = run.foes.filter((foe) => isActive(foe) && !isAway(foe));
    const distance = (foe: Foe): number => Math.max(0, Math.abs(foe.body.x - body.x) - foeBoxHalf(foe));
    const level = (foe: Foe): boolean => foeBox(foe).top < body.y - 4 && foe.body.y > body.y - 34;
    const near = threats.filter(level).sort((a, b) => distance(a) - distance(b))[0];
    if (!near) return;
    const weapon = arms.slots[arms.active];
    const other = arms.slots[arms.active === 0 ? 1 : 0];
    if (other && arms.waits[arms.active] > 300 && arms.waits[arms.active === 0 ? 1 : 0] === 0 && !player.breath.active) input.swap = !player.mover.held.swap;
    // About to be touched: the Blok, when it is ready.
    if (weapon === 'sword' && arms.guardWait === 0 && distance(near) < 12) input.block = !player.mover.held.block;
    const reach = weapon ? RANGE[weapon] * player.powers.reach : 0;
    const side = near.body.x > body.x ? 1 : -1;
    if (distance(near) < reach) {
      if (player.mover.facing !== side || player.breath.active) input.direction = distance(near) > 26 ? side : player.mover.facing !== side ? side : 0;
      input.breath = player.mover.facing === side || input.direction === side;
    }
    // Nothing ready: it waits a step back.
    const ready = arms.slots.some((slot, at) => slot !== null && arms.waits[at]! <= 0);
    if (!ready && !near.warden && !player.breath.active && distance(near) >= 26 && distance(near) < 60 && body.blocked.down) {
      input.direction = side === 1 ? -1 : 1;
      input.jump = false;
      this.jumping = 0;
      this.edge = null;
    }
    // Too near with nothing ready: over it or away.
    if (distance(near) < 26 && !player.breath.active && arms.waits[arms.active] > 0 && body.blocked.down && !near.warden) {
      input.jump = !player.mover.held.jump;
      this.jumping = 24;
      input.direction = side;
      this.edge = null;
    } else if (near.warden && distance(near) < 30 && !player.breath.active) {
      input.direction = side === 1 ? -1 : 1;
      input.dash = !player.mover.held.dash;
    }
    for (const threat of run.threats) {
      if (Math.abs(threat.x - body.x) < 40 && Math.abs(threat.y - (body.y - 10)) < 30 && body.blocked.down) {
        input.jump = !player.mover.held.jump;
        this.jumping = 24;
      }
    }
  }
}

const foeBoxHalf = (foe: Foe): number => (foe.body.width * foe.size) / 2;
