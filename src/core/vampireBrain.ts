import { VAMPIRE } from '../config/gameplay';
import { between, type Random } from './random';

export type VampirePhase = 'standing' | 'warning' | 'flying';

/** Decides when a vampire becomes a bat and which spot it flies to. */
export class VampireBrain {
  phase: VampirePhase = 'standing';
  spot = 0;
  target = 0;
  private readonly spotCount: number;
  private readonly random: Random;
  private readonly onFlight: () => void;
  private left: number;

  constructor(spotCount: number, random: Random, onFlight: () => void = () => undefined) {
    this.spotCount = spotCount;
    this.random = random;
    this.onFlight = onFlight;
    this.left = between(random, VAMPIRE.standTime);
  }

  /** 0 at take-off, 1 at landing. */
  get flightProgress(): number {
    return this.phase === 'flying' ? 1 - this.left / VAMPIRE.flightTime : 0;
  }

  update(deltaMs: number, inView: boolean): void {
    // Out of sight it waits, but always finishes a started flight.
    if (this.phase === 'standing' && !inView) return;
    this.left -= deltaMs;
    if (this.left > 0) return;
    if (this.phase === 'standing') {
      this.phase = 'warning';
      this.left = VAMPIRE.warningTime;
    } else if (this.phase === 'warning') {
      this.takeOff();
    } else {
      this.phase = 'standing';
      this.spot = this.target;
      this.left = between(this.random, VAMPIRE.standTime);
    }
  }

  /** Scared by the breath: a bat at once, without the warning. */
  flee(): void {
    if (this.phase !== 'flying') this.takeOff();
  }

  private takeOff(): void {
    this.phase = 'flying';
    this.onFlight();
    this.left = VAMPIRE.flightTime;
    const others = Array.from({ length: this.spotCount }, (_, index) => index).filter((index) => index !== this.spot);
    this.target = others[Math.floor(this.random() * others.length)] ?? this.spot;
  }
}
