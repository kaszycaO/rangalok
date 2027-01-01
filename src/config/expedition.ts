/** Numbers of the Wyprawa (docs/Wyprawa-multiplayer.md). All of them are (balans). Speeds in px/s, times in ms. */
import type { WeaponId } from '../sim/player.ts';
import { BOSS_ATTACKS, TILE } from './gameplay.ts';

/** The run itself. */
export const EXPEDITION = {
  countdown: 3000,
  hearts: 3,
  /** Hearts a hit takes: of a vampire and whatever it throws or leaves, or of a Strażnik Krainy and Rani Izabela. */
  hit: { vampire: 0.5, warden: 1 },
  /** Krainy of one Pętla. */
  stages: 4,
  /** Bottomless holes: a fall takes a heart, and she is safe for a while where she last stood well. */
  fallSafe: 1500,
  /** A heart comes back after this long without a hit. */
  regen: 20_000,
  /** What every other standing player gets of the Pędzle for a vampire. */
  shared: 0.5,
  revivePay: 10,
  /** The Posąg is farther than this from where they start, when the Kraina has such a place. */
  statueGap: 45 * TILE,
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
  perDifficulty: 0.05,
  perPlayer: 0.45,
  /** On entering a Kraina. */
  opening: 10,
  /** A look around before he buys the first one. */
  quiet: 8000,
  /** While a Strażnik Krainy is about. */
  bossIncome: 0.25,
  /** Between two of one purchase, and between purchases. */
  gap: 350,
  think: [1500, 5000] as [number, number],
  /** The strong ones wait till she has found something: difficulty they come from. */
  from: { vampire: 1.12, guardVampire: 1.1, mother: 1.4 } as Record<string, number>,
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
  pay: 0.32,
} as const;

/** Wampirza Mama: calmer than in Fale, where the limit of the vampires is another one. */
export const RUN_MOTHER = { spawnEvery: [5000, 9000] as [number, number], most: 2 } as const;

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
/**
 * Kołki. `stun`: a vampire that lives through them stands still and does not bite for this long; a Strażnik Krainy goes
 * on with his attacks, only his touch is harmless for `wardenStun`.
 */
export const RUN_STOMP = { damage: 14, every: 250, stun: 900, wardenStun: 500 } as const;

/** Skrzynki: how many a Kraina draws, for one player and for each more; prices at difficulty 1. */
export const CHESTS = {
  small: { count: 7, perPlayer: 2, price: 25 },
  large: { count: 2, perPlayer: 1, price: 65 },
  /** Of the large ones, at most this many where only a Podskok gets. */
  hard: 2,
  /** Depozyty: free, with this many Pędzle at difficulty 1 for who opens it; `gap` from anything else. */
  deposit: { count: 6, perPlayer: 2, holds: [5, 10] as [number, number], gap: 6 * TILE },
  /** How often a Kraina has a Przeklęta one. */
  cursed: 0.4,
  /** Not this near to where they start, or to the Posąg, in px. */
  gap: 4 * TILE,
  odds: {
    small: { common: 78, rare: 18, epic: 3.5, legendary: 0.5 },
    large: { common: 0, rare: 75, epic: 21, legendary: 4 },
    cursed: { common: 0, rare: 0, epic: 84, legendary: 16 },
  },
  /** A Broń is drawn this much as often as a Znalezisko of its quality. */
  weapons: 0.55,
  /** Interakcja reaches this far, in px. */
  reach: { x: 22, y: 24 },
} as const;

/** Every Broń, and the Ruchome kołki. `damage` a blow, before anything she has. */
export const WEAPONS = {
  breath: { damage: RUN_BREATH.damage, cooldown: RUN_BREATH.cooldown },
  cloves: { damage: 10, cooldown: 650, speedX: 210, speedY: 85, gravity: 480, life: 1500 },
  knife: { damage: 6, cooldown: 520, speedX: 330, speedY: 10, gravity: 60, life: 520 },
  stake: { damage: 24, cooldown: 1050, speedX: 380, speedY: 0, gravity: 0, life: 560, pierce: 3 },
  boomerang: { damage: 13, cooldown: 1300, speedX: 260, speedY: 0, gravity: 0, life: 480 },
  bomb: { damage: 42, cooldown: 3600, speedX: 150, speedY: 150, gravity: 520, life: 950, radius: 42, cloud: 3000 },
  paste: { damage: 7, cooldown: 3200, width: 40, height: 12, life: 6000, every: 450 },
  censer: { damage: 6, cooldown: 4500, radius: 44, life: 5000, every: 500 },
  /** Breathed like garlic, but it is fire: every blow adds a stack of Podpalenie. */
  torch: { damage: 4, cooldown: 2200 },
  /** Miecz dwuręczny: one cut of everything in front of her, from her body to `reach` ahead. */
  /** `swing`: how long the blade goes down, and hurts whoever it meets, each once in a cut. */
  sword: { damage: 8, cooldown: 600, reach: 2 * TILE, height: 40, swing: 130 },
  /** Ruchome kołki: her Kołki shot down; until they are back she has none. Nothing changes this wait. */
  spikes: { damage: RUN_STOMP.damage, cooldown: 3000, speed: 420, gravity: 300, life: 1200, width: 12, height: 14 },
} as const;

/** Blok of the Miecz: how long it stops touch and projectiles, and how long it waits from its end. Nothing changes this wait. */
export const BLOCK = { time: 400, cooldown: 4000 } as const;

/** The cloud of a bomb: vampires in it are this slow, and it hurts a little. */
export const CLOUD = { slow: 0.45, damage: 3, every: 500 } as const;

/** Znaleziska: what each copy does. `part`/`half`: grows ever slower towards `most`; see fading(). */
export const FIND_EFFECTS = {
  sharp: 0.12,
  far: { most: 1.6, half: 8 },
  lungs: 0.12,
  feet: 0.08,
  soles: 0.6,
  socks: 0.4,
  huntress: 0.15,
  chili: { most: 1, half: 9 },
  /** Damage a second and how long. */
  reek: { perSecond: 4, time: 3000 },
  /** Kills for a heart, fewer with every copy. */
  thermos: { kills: 24, less: 0.5 },
  /** px a blow pushes. */
  push: { most: 40, half: 3 },
  hands: 0.8,
  slayer: 0.25,
  vanish: { time: 2000, cooldown: 10_000, less: 0.3 },
  shield: { cooldown: 25_000, less: 0.35 },
  series: { extra: 0.6, spread: 0.16, longer: 0.55 },
  garland: { most: 1, half: 3, reach: 6 * TILE, damage: 0.5 },
  tooth: { every: 5, times: 3, fewest: 2 },
  ghost: { every: 2400, reach: 11 * TILE, damage: 9 },
  /** Rozgrzany olej: how far the fire of a beaten vampire gets, and how much farther with every next copy. */
  oil: { reach: 3 * TILE, more: 0.5 * TILE },
  /** Hits of a Kraina the Czosnkowy pancerz takes. */
  plate: 1,
  /** Duże stopy: Kołki this much wider, as a part of the plain ones. */
  bigfeet: 1,
  /** Odwaga: to vampires this near, a tile farther with every 4th copy. */
  courage: { damage: 0.2, reach: 3 * TILE, every: 4, more: TILE },
  /** Amok: for every whole heart she lacks. */
  amok: 0.15,
  /** Masz mój miecz: for friends this near; each copy multiplies. Of several players the strongest works. */
  oath: { damage: 0.1, reach: 10 * TILE },
  /** Inspiracja: for each friend this near, at most `friends` of them; each copy multiplies. */
  inspire: { damage: 0.15, reach: 10 * TILE, friends: 3 },
  /** Targowanie: Skrzynki cheaper. */
  haggle: { most: 0.3, half: 4 },
  /** Pierwsze wrażenie: to a vampire with its whole life. */
  opener: 0.3,
  /** Ognisty ślad: stacks of Podpalenie for a Zryw through a vampire. */
  trail: 2,
  /** Wspólny koc: hearts of friends this near come back faster. Of several players the strongest works. */
  blanket: { regen: 0.25, reach: 10 * TILE },
  /** Anioł stróż: ms nothing hurts either of them after a Wskrzeszenie. */
  guardian: { time: 3000, more: 1000 },
  /** Bollywoodzki finał: every n-th beaten vampire, by the copies, stuns those around it. */
  finale: { every: [5, 3, 2], stun: 2000, reach: 10 * TILE },
  /** Ostatnia scena: while only she stands. */
  lastScene: { damage: 0.5, revive: 0.5 },
  /** HeadCrasher: damage of the Kołki for every tile fallen; how far a kill pushes those within `reach`. */
  crasher: { perTile: 0.3, push: 2 * TILE, morePush: TILE, reach: 5 * TILE },
} as const;

/** Nóż: every blow adds this, up to `most` a second; more or less as her damage goes. */
export const BLEED = { perSecond: 4, most: 20, time: 3500 } as const;

/** Podpalenie: damage a second of one stack, the most stacks, and how long all of them last after the newest. */
export const BURN = { perStack: 2, most: 10, time: 3000 } as const;

/** The most that decides where a player gets; the Krainy are checked for it. */
export const CAPS = { airJumps: 2, springs: 1 } as const;

export const CURSE_EFFECTS = {
  magnet: 0.6,
  gasp: 0.25,
  cold: 0.5,
  dear: 0.4,
} as const;

export interface RunClassRules {
  /** What she has in her two places at the start; `random` is drawn, see STARTING_WEAPON. Without it the breath alone. */
  starts?: readonly [WeaponId, WeaponId | 'random' | null];
  damage?: number;
  luck?: number;
  chests?: number;
  cards?: number;
  draw?: number;
  garlicCooldown?: number;
  /** Of every Broń. */
  reach?: number;
  breathReach?: number;
  plain?: number;
  reek?: number;
  /** To vampires this far from her or farther, in px, her blows take this part. */
  far?: { from: number; damage: number };
}

/** Klasy in a Wyprawa, on top of the run, jump, hearts and Wskrzeszanie they have in Fale. */
export const RUN_CLASSES = {
  basic: {},
  medic: { starts: ['knife', null], damage: 0.75, reach: -0.25 },
  tank: {},
  gambler: { starts: ['breath', 'random'], luck: 0.15, chests: 0.15, cards: 0.25, draw: -0.5 },
  garlicFan: { starts: ['breath', 'cloves'], garlicCooldown: 2 / 3, breathReach: -0.25, plain: 0.75, reek: 1.5 },
  /** Only in Fale (`FALE_ONLY`): nobody cooks here. */
  foodie: {},
  /** Only here (`EXPEDITION_ONLY`). */
  fencer: { starts: ['sword', null], far: { from: 4 * TILE, damage: 0.5 } },
} as const satisfies Record<string, RunClassRules>;

/** The random Broń of the Hazardzista: how often of each quality. */
export const STARTING_WEAPON = { rare: 75, epic: 25 } as const;

/** Strażnicy Krain: life at difficulty 1 for one player, `size` as many times a Wampir. */
export const WARDENS = {
  vladimir: { life: 420, speed: 40, size: 1.15 },
  masked: { life: 420, speed: 38, size: 1.1 },
  granny: { life: 460, speed: 18, size: 1.4 },
  commander: { life: 380, speed: 34, size: 1.7, plate: 0.35 },
  collector: { life: 460, speed: 36, size: 1.4 },
  izabela: { life: 1350, speed: 60, size: 1.1 },
} as const;

export const WARDEN_RULES = {
  /** Less life in the first Krainy, by how many are completed, as a part: she has found little yet. Not for Rani Izabela. */
  ease: [0.4, 0.7] as readonly number[],
  /** More life for every player after the first. */
  perPlayer: 0.3,
  /** Two at once, from the second Pętla: how often, and how much life each has then. */
  pair: 0.35,
  pairLife: 0.7,
  emerge: 1300,
  /** Pędzle for everybody standing, at difficulty 1. */
  pay: 40,
  /** Dymki: now and then at an attack. */
  lineChance: 0.22,
  scream: 5 * TILE,
  burst: 2.75 * TILE,
  flash: 8 * TILE,
  dive: 1.5 * TILE,
  /** Vladimir as a bat: the ground he dives on is marked this long before, in ms; how high and fast he flies (dive.ts). */
  fly: { mark: 1200, above: 3 * TILE, speed: 260 },
  /**
   * It never leaves the ledge of its Posąg. When for `alone` ms nobody stands on it, or on anything up to `above` px over
   * it, nothing hurts it until somebody comes back.
   */
  ledge: { alone: 3000, above: 5 * TILE },
  /** A Strażnik back onto its ledge: as a bat, landing this far from every player, the flight at least this long. */
  back: { clear: 4 * TILE, least: 1500 },
  dash: 4,
  /** How far away a player may be to be aimed at. */
  sight: 40 * TILE,
  ...BOSS_ATTACKS,
} as const;

/** Bramy. */
export const GATES = {
  market: 0.35,
  /** At least once in this many Krainy. */
  marketEvery: 4,
  countdown: 30_000,
  /** From the Posąg, in px. */
  offsets: { onward: 40, market: -40, throne: 74 },
  /** No thing lies nearer to a Brama than this, or it would take the Interakcja from it. */
  clear: 16,
} as const;

/** Nocny targ: prices at difficulty 1, in Pędzle. */
export const MARKET = {
  prices: { common: 30, rare: 75, epic: 160, legendary: 340 },
  odds: { common: 40, rare: 42, epic: 14, legendary: 4 },
  cards: 3,
  weapons: 2,
  soup: 25,
  onion: 80,
  /** Hulia takes a Klątwa off. */
  cure: 130,
  reroll: 12,
  gamble: 22,
  gambleStep: 9,
  gambleOdds: { blank: 30, junk: 20, common: 24, rare: 16, epic: 8, legendary: 2 },
  /** How near a stall she must stand, in px. */
  reach: 28,
} as const;

/** Rani Izabela in the Sala Tronowa. */
export const THRONE = {
  /** Her life where the 2nd and the 3rd phase begin, as a part. */
  phases: [2 / 3, 1 / 3],
  pause: 3200,
  fan: { count: 5, spread: 46 },
  leap: { time: 0.72, most: 420 },
  /** Up over the middle, with helpers below; down when they are beaten, or after `longest`. */
  hover: { height: 7 * TILE, stampEvery: 2600, helpers: 2, longest: 45_000 },
  /** Szarość from the sides, as parts of the arena: more on one side, then on the other. */
  grey: { most: 0.4, least: 0.12, turn: 13_000, speed: 34, bite: 2600 },
  from: 2600,
} as const;
