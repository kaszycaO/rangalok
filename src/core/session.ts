import { INVULNERABLE_TIME, STARTING_LIVES } from '../config/gameplay';
import type { ItemType, SaveData } from './save';
import type { StoryConditions } from '../level/types';
import type { Stain } from './zones';

export type { ItemType } from './save';

const MAX_STAINS = 40;

export type DeathResult = 'died' | 'gameOver';
export type HitResult = 'ignored' | 'garlicLost' | DeathResult;

/** Rules of one visit to a level. Everything worth saving lives in the save data. */
export class Session {
  readonly data: SaveData;
  private invulnerableLeft = 0;
  private readonly defeated = new Set<string>();
  private readonly stains = new Map<string, Stain[]>();

  private readonly likes: (characterId: string) => boolean;

  constructor(data: SaveData, likes: (characterId: string) => boolean = () => false) {
    this.data = data;
    this.likes = likes;
  }

  get lives(): number {
    return this.data.lives;
  }

  get brushes(): number {
    return this.data.brushes;
  }

  get hasGarlic(): boolean {
    return this.data.hasGarlic;
  }

  get invulnerable(): boolean {
    return this.invulnerableLeft > 0;
  }

  update(deltaMs: number): void {
    this.invulnerableLeft = Math.max(0, this.invulnerableLeft - deltaMs);
  }

  collect(id: string, type: ItemType): void {
    if (this.isCollected(id)) return;
    (this.data.collected[this.data.levelId] ??= {})[id] = type;
    if (type === 'brush') this.data.brushes++;
    else if (type === 'onion') this.data.lives++;
    else this.data.hasGarlic = true;
  }

  /** True the first time only: an item that comes back hides nothing more. */
  search(id: string): boolean {
    const key = `${this.data.levelId}/${id}`;
    if (this.data.searched.includes(key)) return false;
    this.data.searched.push(key);
    return true;
  }

  /** An item that comes back. */
  release(id: string): void {
    delete this.data.collected[this.data.levelId]?.[id];
  }

  isCollected(id: string): boolean {
    return Object.hasOwn(this.data.collected[this.data.levelId] ?? {}, id);
  }

  hasSeen(sceneId: string): boolean {
    return this.data.scenes.includes(sceneId);
  }

  private hasAnswered(key: string): boolean {
    const [choice = '', option] = key.split('/');
    return this.data.choices[choice] === option;
  }

  /** Whether something of the story belongs here now. */
  allows({ after, until, liked, answered }: StoryConditions): boolean {
    return (
      (after === undefined || this.hasSeen(after)) &&
      (until === undefined || !this.hasSeen(until)) &&
      (liked === undefined || this.likes(liked)) &&
      (answered === undefined || this.hasAnswered(answered))
    );
  }

  defeat(id: string): void {
    this.defeated.add(id);
  }

  /** Colour given back by a defeated vampire; it lasts until the vampires return. */
  addStain(areaId: string, stain: Stain): void {
    const stains = this.stainsIn(areaId);
    if (stains.length >= MAX_STAINS) stains.shift();
    this.stains.set(areaId, [...stains, stain]);
  }

  stainsIn(areaId: string): Stain[] {
    return this.stains.get(areaId) ?? [];
  }

  isDefeated(id: string): boolean {
    return this.defeated.has(id);
  }

  /** A vampire or turpentine touched the heroine. */
  hit(): HitResult {
    if (this.invulnerable) return 'ignored';
    if (!this.data.hasGarlic) return this.die();
    this.data.hasGarlic = false;
    this.invulnerableLeft = INVULNERABLE_TIME;
    return 'garlicLost';
  }

  /** Takes a life whatever the protection: a hit without garlic, or a hole. */
  die(): DeathResult {
    this.data.lives--;
    this.data.flawless = false;
    this.data.hasGarlic = false;
    this.invulnerableLeft = INVULNERABLE_TIME;
    this.defeated.clear();
    this.stains.clear();
    restore(this.data, [this.data.levelId], 'garlic');
    return this.data.lives > 0 ? 'died' : 'gameOver';
  }
}

function restore(data: SaveData, levelIds: readonly string[], type: ItemType): void {
  for (const levelId of levelIds) {
    const items = data.collected[levelId] ?? {};
    for (const [id, itemType] of Object.entries(items)) {
      if (itemType === type) delete items[id];
    }
  }
}

/** Goes to the beginning of a level. Its garlic is back; brushes and onions stay collected. */
export function beginLevel(data: SaveData, levelId: string): void {
  data.levelId = levelId;
  data.checkpointId = null;
  data.flawless = true;
  restore(data, [levelId], 'garlic');
}

/** Applies a game over. Returning onions is safe from farming: lives are reset too. */
export function applyGameOver(data: SaveData, chapterLevels: readonly string[]): void {
  data.lives = STARTING_LIVES;
  data.hasGarlic = false;
  if (data.mode === 'easy') {
    restore(data, [data.levelId], 'onion');
    beginLevel(data, data.levelId);
    return;
  }
  restore(data, chapterLevels, 'onion');
  data.completed = data.completed.filter((id) => !chapterLevels.includes(id));
  beginLevel(data, chapterLevels[0] ?? data.levelId);
}

/** Marks the level as completed and moves on to the next one, if any. */
export function applyFinish(data: SaveData, nextLevelId: string | null): void {
  if (!data.completed.includes(data.levelId)) data.completed.push(data.levelId);
  beginLevel(data, nextLevelId ?? data.levelId);
}
