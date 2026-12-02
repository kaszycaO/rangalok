export type BossId = 'izabela' | 'vladimir';

/** What a boss is doing. Everything dangerous comes after a `…Warning`: a gesture to read. */
export type BossMove =
  | 'rest' | 'hurt' | 'burstWarning' | 'burst' | 'escape'
  | 'glide' | 'throwWarning' | 'throw' | 'summonWarning' | 'summon'
  | 'dashWarning' | 'dash' | 'flashWarning' | 'flash' | 'flyWarning' | 'fly';

type Beat = readonly [move: BossMove, time: number];

/** Always the same order, so that it can be learnt. */
export const BOSS_PATTERNS: Record<BossId, readonly Beat[]> = {
  izabela: [
    ['rest', 900],
    ['throwWarning', 750],
    ['throw', 1500],
    ['rest', 1700],
    ['glide', 1300],
    ['summonWarning', 800],
    ['summon', 300],
    ['rest', 1700],
    ['glide', 1300],
  ],
  vladimir: [
    ['rest', 900],
    ['dashWarning', 700],
    ['dash', 2600],
    ['rest', 1500],
    ['flashWarning', 900],
    ['flash', 250],
    ['dashWarning', 700],
    ['dash', 2600],
    ['rest', 1500],
    ['flyWarning', 500],
    ['fly', 2000],
    ['rest', 1200],
  ],
};
/** Answers a hit with a burst of short range, so that she must step back. */
const HURT: readonly Beat[] = [['hurt', 400], ['burstWarning', 850], ['burst', 350], ['escape', 1300]];

export const isWarning = (move: BossMove): boolean => move.endsWith('Warning');

/** Goes through a boss's pattern. */
export class BossBrain {
  readonly pattern: readonly Beat[];
  /** Makes every warning longer. */
  private readonly patience: number;
  private index = 0;
  private left = 0;
  private time = 0;
  /** What interrupts the pattern. */
  private queue: Beat[] = [];
  move: BossMove = 'rest';

  constructor(id: BossId, patience = 1) {
    this.pattern = BOSS_PATTERNS[id];
    this.patience = patience;
    this.begin(this.pattern[0]!);
  }

  /** 0 at the beginning of the move, 1 at its end. */
  get progress(): number {
    return 1 - Math.max(0, this.left) / this.time;
  }

  /** Cannot be hit: it has just been. */
  get shaken(): boolean {
    return this.queue.length > 0 || this.move === 'escape';
  }

  /** True when another move has just begun. */
  update(deltaMs: number): boolean {
    this.left -= deltaMs;
    if (this.left > 0) return false;
    this.next();
    return true;
  }

  /** Ends the move at once. */
  next(): void {
    const interruption = this.queue.shift();
    if (interruption) {
      this.begin(interruption);
      return;
    }
    this.index = (this.index + 1) % this.pattern.length;
    this.begin(this.pattern[this.index]!);
  }

  /** After a hit it strikes back nearby, moves away, then goes on with its next attack: being hit must not repeat the same one. */
  hurt(): void {
    const count = this.pattern.length;
    for (let step = 1; step <= count; step++) {
      const index = (this.index + step) % count;
      if (!isWarning(this.pattern[index]![0])) continue;
      this.index = (index + count - 1) % count;
      break;
    }
    this.queue = [...HURT];
    this.next();
  }

  private begin([move, time]: Beat): void {
    this.move = move;
    this.time = isWarning(move) ? time * this.patience : time;
    this.left = this.time;
  }
}
