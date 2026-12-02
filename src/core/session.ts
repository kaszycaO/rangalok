import { INVULNERABLE_TIME, STARTING_LIVES } from '../config/gameplay';

export type ItemType = 'brush' | 'garlic' | 'onion';
export type DeathResult = 'died' | 'gameOver';
export type HitResult = 'ignored' | 'garlicLost' | DeathResult;

/** What the heroine owns and what has changed in the level. */
export class Session {
  lives = STARTING_LIVES;
  brushes = 0;
  hasGarlic = false;
  private invulnerableLeft = 0;
  private readonly collected = new Map<string, ItemType>();
  private readonly defeated = new Set<string>();

  update(deltaMs: number): void {
    this.invulnerableLeft = Math.max(0, this.invulnerableLeft - deltaMs);
  }

  get invulnerable(): boolean {
    return this.invulnerableLeft > 0;
  }

  collect(id: string, type: ItemType): void {
    if (this.collected.has(id)) return;
    this.collected.set(id, type);
    if (type === 'brush') this.brushes++;
    else if (type === 'onion') this.lives++;
    else this.hasGarlic = true;
  }

  isCollected(id: string): boolean {
    return this.collected.has(id);
  }

  defeat(id: string): void {
    this.defeated.add(id);
  }

  isDefeated(id: string): boolean {
    return this.defeated.has(id);
  }

  /** A vampire or turpentine touched the heroine. */
  hit(): HitResult {
    if (this.invulnerable) return 'ignored';
    if (!this.hasGarlic) return this.die();
    this.hasGarlic = false;
    this.invulnerableLeft = INVULNERABLE_TIME;
    return 'garlicLost';
  }

  /** Takes a life whatever the protection: a hit without garlic, or a hole. */
  die(): DeathResult {
    this.lives--;
    this.hasGarlic = false;
    this.invulnerableLeft = INVULNERABLE_TIME;
    this.defeated.clear();
    this.restore('garlic');
    return this.lives > 0 ? 'died' : 'gameOver';
  }

  /** Begins again after a game over. Returning onions is safe from farming: lives are reset too. */
  restart(): void {
    this.lives = STARTING_LIVES;
    this.restore('onion');
  }

  private restore(type: ItemType): void {
    for (const [id, collectedType] of this.collected) {
      if (collectedType === type) this.collected.delete(id);
    }
  }
}
