import { BREATH } from '../config/gameplay.ts';

/** Timing of the garlic breath: a second of breathing, then a cooldown. */
export class BreathController {
  private activeLeft = 0;
  private cooldownLeft = 0;
  /** Changed by Ulepszenia in Fale (Dłużej, Oddech jak smok). */
  duration: number;
  cooldown: number = BREATH.cooldown;

  constructor(duration: number = BREATH.duration) {
    this.duration = duration;
  }

  get active(): boolean {
    return this.activeLeft > 0;
  }

  /** 1 right after a breath, 0 when ready. */
  get cooldownFraction(): number {
    return this.cooldownLeft / this.cooldown;
  }

  start(hasGarlic: boolean): boolean {
    if (!hasGarlic || this.active || this.cooldownLeft > 0) return false;
    this.activeLeft = this.duration;
    return true;
  }

  update(deltaMs: number, hasGarlic: boolean): void {
    if (!this.active) {
      this.cooldownLeft = Math.max(0, this.cooldownLeft - deltaMs);
      return;
    }
    this.activeLeft = hasGarlic ? Math.max(0, this.activeLeft - deltaMs) : 0;
    if (!this.active) this.cooldownLeft = this.cooldown;
  }

  reset(): void {
    this.activeLeft = 0;
    this.cooldownLeft = 0;
  }
}
