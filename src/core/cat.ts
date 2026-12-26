import { CAT, CATNIP } from '../config/gameplay';
import { between, type Random } from './random';

export interface Spot {
  x: number;
  y: number;
}

interface Crumb extends Spot {
  /** She stood there: a cat may stop. */
  ground: boolean;
  /** Way from the first crumb, in pixels. */
  at: number;
}

/** Her way since she came here. Cats walk it after her, so they get wherever she has got. */
export class Trail {
  private crumbs: Crumb[] = [];

  /** Begins anew, e.g. where a portal has put her. */
  start({ x, y }: Spot): void {
    this.crumbs = [{ x, y, ground: true, at: 0 }];
  }

  get end(): number {
    return this.crumbs.at(-1)?.at ?? 0;
  }

  add(x: number, y: number, ground: boolean): void {
    const last = this.crumbs.at(-1);
    if (!last) return this.start({ x, y });
    const way = Math.hypot(x - last.x, y - last.y);
    // Landing counts even when it is no step further.
    if (way < 2 && !(ground && !last.ground)) return;
    this.crumbs.push({ x, y, ground, at: last.at + way });
  }

  /** Where the way leads after `at` pixels. */
  spot(at: number): Spot & { ground: boolean } {
    const next = this.crumbs.findIndex((crumb) => crumb.at >= at);
    const to = this.crumbs[next < 0 ? this.crumbs.length - 1 : next]!;
    const from = this.crumbs[Math.max(0, (next < 0 ? this.crumbs.length : next) - 1)]!;
    const part = to.at === from.at ? 1 : Math.min(1, Math.max(0, (at - from.at) / (to.at - from.at)));
    return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part, ground: from.ground && to.ground };
  }

  /** The last place to stop on the way up to `at`, not before `from`. */
  rest(at: number, from: number): number {
    for (let index = this.crumbs.length - 1; index >= 0; index--) {
      const crumb = this.crumbs[index]!;
      if (crumb.at < from) break;
      // Between two crumbs on the ground one can stop anywhere.
      if (crumb.ground && crumb.at <= at) return this.crumbs[index + 1]?.ground ? Math.min(at, this.crumbs[index + 1]!.at) : crumb.at;
    }
    return from;
  }

  /** Nobody goes back before `at`. */
  forget(at: number): void {
    const keep = this.crumbs.findIndex((crumb) => crumb.at >= at) - 1;
    if (keep > 0) this.crumbs.splice(0, keep);
  }
}

/** A vampire as a cat sees it. */
export interface Prey extends Spot {
  /** A cat defeats it; a bigger one is only dazed. */
  small: boolean;
  /** Dazed already: no need to. */
  dazed: boolean;
}

export interface CatView<P extends Prey> {
  deltaMs: number;
  heroineX: number;
  trail: Trail;
  prey: readonly P[];
  /** Fresh catnip here. */
  catnip: readonly Spot[];
  /** Nothing solid between two places. */
  clear(from: Spot, to: Spot): boolean;
  /** Whether a cat can stand there. */
  canStand(x: number, y: number): boolean;
}

export type CatMood = 'follow' | 'pounce' | 'back' | 'fury' | 'lured' | 'rolling';

export interface CatEvents<P> {
  /** Vampires hit in this step. */
  hit: P[];
  /** The fury has just begun. */
  fury: boolean;
  /** The catnip it has just reached. */
  sniffed: Spot | null;
}

interface Leap {
  from: Spot;
  time: number;
  length: number;
}

/**
 * Kosma or Roma: walks after the heroine, jumps at vampires near it, cannot resist catnip. One with `wild` has a fury
 * now and then: it dashes both ways along the floor and bowls over the vampires it meets.
 */
export class CatBrain<P extends Prey> {
  x = 0;
  y = 0;
  mood: CatMood = 'follow';
  /** Which way it looks. */
  facing: -1 | 1 = 1;
  moving = false;
  /** While above 0 it does not care for vampires. */
  dullLeft = 0;
  private at = 0;
  private restLeft = 0;
  private furyIn: number;
  private furyLeft = 0;
  private rollLeft = 0;
  private direction: -1 | 1 = 1;
  private target: P | null = null;
  private nip: Spot | null = null;
  private leap: Leap | null = null;
  /** Bowled over in this fury. */
  private readonly bowled = new Set<P>();
  private readonly gap: number;
  private readonly wild: boolean;
  private readonly random: Random;

  constructor({ gap, wild }: { gap: number; wild: boolean }, random: Random) {
    this.gap = gap;
    this.wild = wild;
    this.random = random;
    this.furyIn = between(random, CAT.fury.every);
  }

  /** Beside her, at the beginning of her trail. */
  start({ x, y }: Spot): void {
    this.calm();
    Object.assign(this, { x, y, at: 0, moving: false });
  }

  /** From somewhere else back to her, e.g. out of Trytytka's hair. */
  returnFrom({ x, y }: Spot): void {
    this.calm();
    this.x = x;
    this.y = y;
    this.goBack();
  }

  private calm(): void {
    Object.assign(this, { mood: 'follow', target: null, nip: null, leap: null, furyLeft: 0 });
    this.bowled.clear();
  }

  /** How far on her way it is: nobody needs the trail before that. */
  get progress(): number {
    return this.at;
  }

  /** What it is after now, so that the other cat takes another one. */
  get chased(): P | null {
    return this.target;
  }

  step(view: CatView<P>, taken: P | null = null): CatEvents<P> {
    const events: CatEvents<P> = { hit: [], fury: false, sniffed: null };
    const { deltaMs } = view;
    this.dullLeft = Math.max(0, this.dullLeft - deltaMs);
    this.restLeft = Math.max(0, this.restLeft - deltaMs);
    const before = this.x;
    if (this.mood === 'follow') this.follow(view, taken, events);
    else if (this.mood === 'pounce') {
      const { target } = this;
      if (!target || this.fly(target, deltaMs)) {
        if (target) events.hit.push(target);
        this.restLeft = between(this.random, CAT.rest);
        this.goBack();
      }
    } else if (this.mood === 'back') {
      if (this.fly(view.trail.spot(this.at), deltaMs)) this.mood = 'follow';
    } else if (this.mood === 'lured') {
      if (this.fly(this.nip!, deltaMs)) {
        events.sniffed = this.nip;
        this.mood = 'rolling';
        this.rollLeft = CATNIP.roll;
        this.dullLeft = CATNIP.dull;
      }
    } else if (this.mood === 'rolling') {
      this.rollLeft -= deltaMs;
      if (this.rollLeft <= 0) this.goBack();
    } else this.rage(view, events);
    this.moving = this.x !== before || this.leap !== null;
    if (this.x !== before) this.facing = this.x > before ? 1 : -1;
    return events;
  }

  private follow(view: CatView<P>, taken: P | null, events: CatEvents<P>): void {
    const { trail, deltaMs } = view;
    const goal = Math.max(this.at, trail.rest(trail.end - this.gap, this.at));
    const behind = trail.end - this.at;
    // Left far behind, e.g. after a fury, it is simply there again.
    if (behind > CAT.lost) this.at = Math.max(this.at, trail.rest(trail.end - CAT.lost / 2, this.at));
    const speed = Math.min(CAT.speed.most, CAT.speed.walk + Math.max(0, behind - this.gap) * CAT.speed.hurry);
    this.at = Math.min(goal, this.at + (speed * deltaMs) / 1000);
    const { x, y, ground } = trail.spot(this.at);
    this.x = x;
    this.y = y;
    if (!ground) return;
    if (this.dullLeft === 0) {
      const nip = view.catnip.find((spot) => this.reaches(view, spot, CATNIP.smell));
      if (nip) {
        this.nip = nip;
        this.mood = 'lured';
        return;
      }
      if (this.restLeft === 0) {
        const near = view.prey.filter((one) => one !== taken && !one.dazed && this.reaches(view, one, CAT.sight));
        this.target = near.sort((a, b) => Math.abs(a.x - this.x) - Math.abs(b.x - this.x))[0] ?? null;
        if (this.target) {
          this.mood = 'pounce';
          return;
        }
      }
    }
    if (!this.wild || this.dullLeft > 0) return;
    this.furyIn -= deltaMs;
    // It needs a bit of floor to run on.
    if (this.furyIn > 0 || ![-CAT.fury.room, CAT.fury.room].some((dx) => view.canStand(this.x + dx, this.y))) return;
    this.furyIn = between(this.random, CAT.fury.every);
    this.furyLeft = CAT.fury.time;
    this.direction = this.random() < 0.5 ? -1 : 1;
    this.bowled.clear();
    this.mood = 'fury';
    events.fury = true;
  }

  private rage({ deltaMs, prey, canStand, heroineX }: CatView<P>, events: CatEvents<P>): void {
    this.furyLeft -= deltaMs;
    if (this.furyLeft <= 0) {
      this.goBack();
      return;
    }
    const next = this.x + (this.direction * CAT.fury.speed * deltaMs) / 1000;
    const away = Math.abs(next - heroineX) > CAT.fury.range && Math.sign(next - heroineX) === this.direction;
    if (away || !canStand(next, this.y)) {
      this.direction = this.direction === 1 ? -1 : 1;
      this.bowled.clear();
    } else this.x = next;
    for (const one of prey) {
      if (this.bowled.has(one) || Math.abs(one.x - this.x) > CAT.fury.reach.x || Math.abs(one.y - this.y) > CAT.fury.reach.y) continue;
      this.bowled.add(one);
      events.hit.push(one);
    }
  }

  private goBack(): void {
    this.mood = 'back';
    this.target = null;
    this.nip = null;
    this.leap = null;
  }

  /** In an arc to where the target is now; true once there. */
  private fly(to: Spot, deltaMs: number): boolean {
    if (!this.leap) {
      const from = { x: this.x, y: this.y };
      const way = Math.hypot(to.x - from.x, to.y - from.y);
      this.leap = { from, time: 0, length: Math.min(CAT.leap.longest, Math.max(CAT.leap.shortest, (way / CAT.leap.speed) * 1000)) };
    }
    const { leap } = this;
    leap.time += deltaMs;
    const part = Math.min(1, leap.time / leap.length);
    this.x = leap.from.x + (to.x - leap.from.x) * part;
    this.y = leap.from.y + (to.y - leap.from.y) * part - Math.sin(part * Math.PI) * CAT.leap.arc;
    if (part < 1) return false;
    this.leap = null;
    this.x = to.x;
    this.y = to.y;
    return true;
  }

  private reaches({ clear }: CatView<P>, to: Spot, range: { x: number; y: number }): boolean {
    return Math.abs(to.x - this.x) < range.x && Math.abs(to.y - this.y) < range.y && clear(this, to);
  }
}
