/** Numbers of the Wyprawa (docs/Wyprawa-multiplayer.md). All of them are (balans). Speeds in px/s, times in ms. */
import { TILE } from './gameplay.ts';

/** The run itself. */
export const EXPEDITION = {
  countdown: 3000,
  hearts: 3,
  /** Krainy of one Pętla. */
  stages: 4,
  /** Bottomless holes: a fall takes a heart, and she is safe for a while where she last stood well. */
  fallSafe: 1500,
  /** A heart comes back after this long without a hit. */
  regen: 30_000,
  /** What every other standing player gets of the Pędzle for a vampire. */
  shared: 0.5,
  revivePay: 10,
  /** In the light of an Oświetleniowiec and this long after it no Broń works. */
  lightBlock: 1000,
} as const;

/** Trudność: 1 at the start, up with time, with every Kraina, faster with more players. */
export const DIFFICULTY = {
  perMinute: 0.1,
  /** Added to `perMinute` for every player after the first, as a part of it. */
  perPlayer: 0.12,
  perLand: 1.12,
  /** Life of vampires, prices of Skrzynki: how much of the difficulty over 1 they take. */
  life: 0.8,
  price: 1.15,
  pay: 0.95,
  /** Vampires get this much faster for each 1 of difficulty, at most `mostSpeed`. */
  speed: 0.025,
  mostSpeed: 1.35,
} as const;

/** Progi trudności and the difficulty each begins at. */
export const THRESHOLDS = [
  { name: 'Spokojnie', from: 1 },
  { name: 'Szaro', from: 2 },
  { name: 'Bardzo szaro', from: 3.2 },
  { name: 'Rani patrzy', from: 5.2 },
] as const;

/** Life at the start and what the Zarządca pays for each. A Wampirek falls at one hit then. */
export const FOES = {
  vampling: { life: 10, price: 8 },
  batling: { life: 8, price: 10 },
  vampire: { life: 24, price: 18 },
  guardVampire: { life: 22, price: 24 },
  clerkVampire: { life: 24, price: 22 },
  waterVampire: { life: 26, price: 22 },
  hedgeVampire: { life: 22, price: 24 },
  lightVampire: { life: 32, price: 30 },
  specialVampire: { life: 60, price: 45 },
  mother: { life: 95, price: 60 },
} as const;

/** Zarządca: buys vampires with points he gets all the time. */
export const DIRECTOR = {
  /** Points a second at difficulty 1 for one player, then more with both. */
  income: 1.7,
  perDifficulty: 0.55,
  perPlayer: 0.6,
  /** On entering a Kraina. */
  opening: 30,
  /** While a Strażnik Krainy is about. */
  bossIncome: 0.45,
  /** Between two of one purchase, and between purchases. */
  gap: 350,
  think: [1500, 5000] as [number, number],
  /** How often he buys the weakest at once instead of saving for something. */
  impulse: 0.45,
  group: [2, 5] as [number, number],
  /** He never saves longer than this for one vampire. */
  patience: 40_000,
  alive: 13,
  alivePerPlayer: 5,
  alivePerDifficulty: 1.5,
  mostAlive: 40,
  /** Out of everyone's sight, but not a long way off. */
  sight: { x: 250, y: 150 },
  farthest: 34 * TILE,
  /** Farther than this from every player for this long, a vampire goes back for its price. */
  lost: { distance: 62 * TILE, after: 8000 },
  /** Pędzle for its killer, a part of its price. */
  pay: 0.25,
} as const;

/** Elitarne: what each modifier changes. */
export const RUN_ELITES = {
  /** Bought from this difficulty (Szaro), more often as it grows; dearer this many times; two modifiers from the second Pętla. */
  from: 2,
  chance: 0.12,
  perDifficulty: 0.07,
  mostChance: 0.6,
  price: 3,
  double: 0.35,
  life: 1.8,
  armoured: { armour: 2 },
  fast: { speed: 1.4 },
  giant: { life: 2.2, speed: 0.75, size: 1.5 },
  explosive: { wait: 900, radius: 44 },
  grey: { reach: 5 * TILE, taken: 0.5 },
} as const;

/** A blow to an armour takes the armour only; then it is safe for a moment. */
export const ARMOUR_SAFE = 350;

/** The breath hurts a vampire in it again and again. */
export const RUN_BREATH = { damage: 10, every: 340, cooldown: 2600 } as const;
/** Kołki. */
export const RUN_STOMP = { damage: 14, every: 250 } as const;
