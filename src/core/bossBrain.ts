import type { MiniAttack } from '../level/types';

/** Who fights: a character with a pattern of its own, or any other, who fights with `attacks`. */
export type BossId = string;

/** What a boss is doing. Everything dangerous comes after a `…Warning`: a gesture to read. */
export type BossMove =
  | 'rest' | 'hurt' | 'burstWarning' | 'burst' | 'escape'
  | 'glide' | 'throwWarning' | 'throw' | 'summonWarning' | 'summon' | 'hover' | 'land'
  | 'dashWarning' | 'dash' | 'flashWarning' | 'flash' | 'flyWarning' | 'fly'
  | 'screamWarning' | 'scream' | 'shieldWarning' | 'shield' | 'batWarning' | 'bat' | 'dive' | 'stunned' | 'hairWarning' | 'hair'
  | 'jokeWarning' | 'joke'
  // Strażnicy Krain and Rani Izabela of a Wyprawa.
  | 'rollWarning' | 'roll' | 'callWarning' | 'call' | 'shawlWarning' | 'shawl' | 'leapWarning' | 'leap' | 'slam'
  | 'sackWarning' | 'sack' | 'stampWarning' | 'stamp' | 'coinsWarning' | 'coins' | 'fanWarning' | 'fan' | 'gather';

export type Beat = readonly [move: BossMove, time: number];

/** Each attack of a mini-boss: its gesture, then the attack. */
const ATTACKS: Record<MiniAttack, readonly Beat[]> = {
  scream: [['screamWarning', 800], ['scream', 600]],
  brushes: [['throwWarning', 750], ['throw', 1100]],
  shield: [['shieldWarning', 500], ['shield', 3000]],
  burst: [['burstWarning', 1500], ['burst', 350]],
  bat: [['batWarning', 600], ['bat', 2200], ['dive', 900]],
  hair: [['hairWarning', 600], ['hair', 350]],
};
const REST = 900;

/** The attacks one after another, a rest before each; `pace` shortens the rests. */
export function patternOf(attacks: readonly MiniAttack[], pace = 1): Beat[] {
  return attacks.flatMap((attack): Beat[] => [['rest', Math.round(REST / pace)], ...ATTACKS[attack]]);
}

/** Always the same order, so that it can be learnt. */
export const BOSS_PATTERNS: Record<'izabela' | 'vladimir' | 'trytytka' | 'ruti' | 'granny' | 'commander' | 'collector', readonly Beat[]> = {
  izabela: [
    ['rest', 900],
    ['throwWarning', 750],
    ['throw', 1500],
    ['rest', 1700],
    ['summonWarning', 1000],
    ['summon', 300],
    ['hover', 5000],
    ['land', 1300],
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
  /** Without her mask, everything she has (Mechaniki §7). */
  trytytka: patternOf(['scream', 'brushes', 'hair', 'shield', 'bat', 'burst'], 1.2),
  /** Jokes thrown like stones: the laugh of the chapter. */
  ruti: [
    ['rest', 1000],
    ['jokeWarning', 700],
    ['joke', 1400],
    ['rest', 1300],
    ['jokeWarning', 600],
    ['joke', 1400],
    ['rest', 900],
    ['screamWarning', 700],
    ['scream', 600],
  ],
  // Of Fale and the Wyprawa only.
  granny: [
    ['rest', 900],
    ['rollWarning', 700],
    ['roll', 1200],
    ['rest', 1300],
    ['callWarning', 800],
    ['call', 300],
    ['rest', 900],
    ['shawlWarning', 450],
    ['shawl', 2400],
    ['rollWarning', 600],
    ['roll', 1200],
    ['rest', 1600],
  ],
  commander: [
    ['rest', 1100],
    ['leapWarning', 750],
    ['leap', 1800],
    ['slam', 450],
    ['rest', 1000],
    ['throwWarning', 700],
    ['throw', 500],
    ['rest', 900],
    ['leapWarning', 650],
    ['leap', 1800],
    ['slam', 450],
    ['rest', 1700],
  ],
  collector: [
    ['rest', 1000],
    ['sackWarning', 900],
    ['sack', 1700],
    ['rest', 1200],
    ['stampWarning', 700],
    ['stamp', 500],
    ['stamp', 500],
    ['stamp', 900],
    ['rest', 1000],
    ['coinsWarning', 700],
    ['coins', 500],
    ['rest', 1500],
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
  /** What a hit is answered with. */
  private readonly hurtBeats: readonly Beat[];
  /** After a hit nothing stops its next attack: it cannot be hit again before that attack begins. */
  private readonly guards: boolean;
  private guarded = false;
  private index = 0;
  private left = 0;
  private time = 0;
  /** What interrupts the pattern. */
  private queue: Beat[] = [];
  move: BossMove = 'rest';

  constructor(id: BossId | readonly Beat[], patience = 1, hurtBeats: readonly Beat[] = HURT, guards = false) {
    this.guards = guards;
    this.hurtBeats = hurtBeats;
    this.pattern = typeof id === 'string' ? ((BOSS_PATTERNS as Record<string, readonly Beat[]>)[id] ?? BOSS_PATTERNS.trytytka) : id;
    this.patience = patience;
    this.begin(this.pattern[0]!);
  }

  /** 0 at the beginning of the move, 1 at its end. */
  get progress(): number {
    return 1 - Math.max(0, this.left) / this.time;
  }

  /** Of the move now, in ms. */
  get remaining(): number {
    return Math.max(0, this.left);
  }

  /** Cannot be hit, and does not hurt by touch: it has just been hit. */
  get shaken(): boolean {
    return this.queue.length > 0 || this.move === 'escape' || this.guarded;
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
    const beat = this.pattern[this.index]!;
    if (!isWarning(beat[0])) this.guarded = false;
    this.begin(beat);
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
    this.queue = [...this.hurtBeats];
    this.guarded = this.guards;
    this.next();
  }

  /** Something else happens at once, e.g. she is knocked down; then the pattern goes on. */
  interrupt(beats: readonly Beat[]): void {
    this.queue = [...beats];
    this.next();
  }

  private begin([move, time]: Beat): void {
    this.move = move;
    this.time = isWarning(move) ? time * this.patience : time;
    this.left = this.time;
  }
}
