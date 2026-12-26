import { INVULNERABLE_TIME, startingLives } from '../config/gameplay';
import { newGame, type ItemType, type SaveData } from './save';
import { NO_PERKS, type Perks } from './perks';
import type { Random } from './random';
import { isServed, type VendorType } from './vendors';
import type { StoryConditions } from '../level/types';
import type { Stain } from './zones';

export type { ItemType } from './save';

const MAX_STAINS = 40;

export type DeathResult = 'died' | 'gameOver';
/** `dodged`: the hit missed her, by luck of the guardian statue. */
export type HitResult = 'ignored' | 'dodged' | 'garlicLost' | DeathResult;

/** Rules of one visit to a level. Everything worth saving lives in the save data. */
export class Session {
  readonly data: SaveData;
  private invulnerableLeft = 0;
  private readonly defeated = new Set<string>();
  private readonly stains = new Map<string, Stain[]>();
  private readonly talked = new Set<VendorType>();
  /** Grey blocks broken in this visit: they are back next time. */
  private readonly broken = new Set<string>();
  /** Scenes that play again in this visit though seen before ('all': every one). */
  private replayed: ReadonlySet<string> | 'all' = new Set();
  /** Scenes played in this visit: a replayed one plays once a visit. */
  private readonly played = new Set<string>();
  /** Scenes this level plays; see seenNow. */
  private here: ReadonlySet<string> = new Set();

  private readonly likes: (characterId: string) => boolean;
  /** Whether every answer to a character had a sentiment; see StoryConditions.allAnswers. */
  answeredAll: (condition: NonNullable<StoryConditions['allAnswers']>) => boolean = () => false;
  readonly perks: Perks;
  private readonly random: Random;
  private regrowLeft: number;

  /** Perks work only in Real mode; with them garlic waits at the start of a level. */
  constructor(data: SaveData, likes: (characterId: string) => boolean = () => false, perks: Perks = NO_PERKS, random: Random = Math.random) {
    this.data = data;
    this.likes = likes;
    this.perks = data.mode === 'real' ? perks : NO_PERKS;
    this.random = random;
    this.regrowLeft = this.perks.garlicRegrow ?? 0;
    if (this.perks.startGarlic && data.checkpointId === null) data.hasGarlic = true;
  }

  /** With the spare life of the haunted urn, while it lasts. */
  get lives(): number {
    return this.data.lives + (this.hasSpare ? 1 : 0);
  }

  private get hasSpare(): boolean {
    return this.perks.spareLife && !this.data.spareLost;
  }

  /** Onions collected in this game and not given to Hulia. */
  get onions(): number {
    const { collected, traded } = this.data;
    return Object.entries(collected).reduce(
      (count, [levelId, items]) => count + Object.entries(items).filter(([id, type]) => type === 'onion' && !traded.includes(`${levelId}/${id}`)).length,
      0,
    );
  }

  /** A reward without an item, e.g. from a procession that arrived. */
  addBrushes(count: number): void {
    this.data.brushes += count;
  }

  /** A hot meal: as many lives as a game begins with, never fewer than she has, and garlic. */
  refresh(): void {
    this.data.lives = Math.max(this.data.lives, startingLives(this.data.mode));
    this.data.hasGarlic = true;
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

  /** Returns true when lost garlic has just grown back. */
  update(deltaMs: number): boolean {
    this.data.levelTime += deltaMs;
    this.invulnerableLeft = Math.max(0, this.invulnerableLeft - deltaMs);
    const { garlicRegrow } = this.perks;
    if (garlicRegrow === null || this.data.hasGarlic) {
      this.regrowLeft = garlicRegrow ?? 0;
      return false;
    }
    this.regrowLeft -= deltaMs;
    if (this.regrowLeft > 0) return false;
    this.data.hasGarlic = true;
    return true;
  }

  /** Returns how many brushes it gave. */
  collect(id: string, type: ItemType): number {
    if (this.isCollected(id)) return 0;
    (this.data.collected[this.data.levelId] ??= {})[id] = type;
    if (type === 'brush') {
      const { brushValue, extraBrush } = this.perks;
      const count = brushValue * (extraBrush > 0 && this.random() < extraBrush ? 2 : 1);
      this.data.brushes += count;
      return count;
    }
    // In Real mode an onion is only for Hulia.
    if (type === 'onion' && this.data.mode !== 'real') this.data.lives++;
    else if (type === 'garlic') this.data.hasGarlic = true;
    return 0;
  }

  /** An item that comes back. */
  release(id: string): void {
    delete this.data.collected[this.data.levelId]?.[id];
  }

  isCollected(id: string): boolean {
    return Object.hasOwn(this.data.collected[this.data.levelId] ?? {}, id);
  }

  /** The artist or Hulia has been spoken to in this visit. */
  talkTo(type: VendorType): void {
    this.talked.add(type);
  }

  /** Something new from a vendor: not spoken to in this visit, and not sold or given here yet. */
  hasNewsFrom(type: VendorType): boolean {
    return !this.talked.has(type) && !isServed(this.data, type);
  }

  hasSeen(sceneId: string): boolean {
    return this.data.scenes.includes(sceneId);
  }

  /** Lets seen scenes play again in this visit: the bosses' always, every one with the setting. `here`: the scenes of this level. */
  replay(ids: ReadonlySet<string> | 'all', here: ReadonlySet<string> = new Set()): void {
    this.replayed = ids;
    this.here = here;
  }

  /** Seen, unless this level plays it again in this visit and it has not played yet: what comes after it waits for it again. */
  private seenNow(sceneId: string): boolean {
    return this.hasSeen(sceneId) && !(this.here.has(sceneId) && this.awaits(sceneId));
  }

  /** A scene to play now: never seen, or one to play again that has not played in this visit. */
  awaits(sceneId: string): boolean {
    if (this.played.has(sceneId)) return false;
    return !this.hasSeen(sceneId) || this.replayed === 'all' || this.replayed.has(sceneId);
  }

  /** The scene has played: it is seen for good and waits no more in this visit. */
  markPlayed(sceneId: string): void {
    this.played.add(sceneId);
    if (!this.hasSeen(sceneId)) this.data.scenes.push(sceneId);
  }

  private hasAnswered(key: string): boolean {
    const [choice = '', option] = key.split('/');
    return this.data.choices[choice] === option;
  }

  /** Whether something of the story belongs here now. */
  allows({ after, until, liked, answered, allAnswers }: StoryConditions): boolean {
    return (
      (allAnswers === undefined || this.answeredAll(allAnswers)) &&
      (after === undefined || this.seenNow(after)) &&
      (until === undefined || !this.seenNow(until)) &&
      (liked === undefined || this.likes(liked)) &&
      (answered === undefined || this.hasAnswered(answered))
    );
  }

  /** A hidden room has been entered. */
  visit(areaId: string): void {
    const key = `${this.data.levelId}/${areaId}`;
    if (!this.data.rooms.includes(key)) this.data.rooms.push(key);
  }

  breakBlock(id: string): void {
    this.broken.add(id);
  }

  isBroken(id: string): boolean {
    return this.broken.has(id);
  }

  /** Also remembered for the game, even if it comes back after a death. */
  defeat(id: string): void {
    this.defeated.add(id);
    const ids = (this.data.defeated[this.data.levelId] ??= []);
    if (!ids.includes(id)) ids.push(id);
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
    if (this.perks.dodge > 0 && this.random() < this.perks.dodge) {
      this.invulnerableLeft = INVULNERABLE_TIME;
      return 'dodged';
    }
    if (!this.data.hasGarlic) return this.die();
    this.data.hasGarlic = false;
    this.invulnerableLeft = INVULNERABLE_TIME;
    return 'garlicLost';
  }

  /** A vampire's light took her garlic: no hit, so no protection after it. Returns whether she had any. */
  loseGarlic(): boolean {
    if (!this.data.hasGarlic) return false;
    this.data.hasGarlic = false;
    return true;
  }

  /** Takes a life whatever the protection: a hit without garlic, or a hole. */
  die(): DeathResult {
    if (this.hasSpare) this.data.spareLost = true;
    else this.data.lives--;
    this.data.flawless = false;
    this.data.levelDeaths++;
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
      if (itemType === type && !data.traded.includes(`${levelId}/${id}`)) delete items[id];
    }
  }
}

/** Goes to the beginning of a level. Its garlic is back; brushes and onions stay collected. */
export function beginLevel(data: SaveData, levelId: string): void {
  data.levelId = levelId;
  data.checkpointId = null;
  data.flawless = true;
  data.levelTime = 0;
  data.levelDeaths = 0;
  restore(data, [levelId], 'garlic');
}

/**
 * Applies a game over. Returning onions is safe from farming: lives are reset too.
 * Real mode begins the whole game anew at `firstLevel`, with all its brushes and onions back in their places.
 * Only the brushes earned and the story stay: choices always, seen scenes except `replay` ('all': every one).
 */
export function applyGameOver(
  data: SaveData,
  chapterLevels: readonly string[],
  firstLevel = chapterLevels[0] ?? data.levelId,
  replay: ReadonlySet<string> | 'all' = new Set(),
): void {
  if (data.mode === 'real') {
    const { brushes, choices, lasting } = data;
    const scenes = replay === 'all' ? [] : data.scenes.filter((id) => !replay.has(id));
    Object.assign(data, newGame('real', firstLevel, brushes, lasting), { scenes, choices });
    return;
  }
  data.lives = startingLives(data.mode);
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
