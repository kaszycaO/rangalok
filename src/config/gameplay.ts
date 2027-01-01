/** Every number that shapes how the game feels. Distances in logical px, times in ms. */
export const TILE = 16;

/** Longest time simulated in one frame; after a longer stall the game slows instead of skipping ahead. */
export const MAX_FRAME_TIME = 100;

/** Longest physics step; a longer frame takes several, so fast falls cannot pass through terrain. */
export const MAX_PHYSICS_STEP = 17;

export const VIEW = {
  minHeight: 12 * TILE,
  minWidth: 20 * TILE,
} as const;

export const HEROINE = {
  body: { width: 12, height: 26 },
  runSpeed: 130,
  groundAcceleration: 1100,
  airAcceleration: 750,
  deceleration: 1300,
  gravity: 950,
  maxFallSpeed: 420,
  jumpSpeed: 345,
  /** Upward speed kept when the jump button is released early. */
  jumpCutFactor: 0.4,
  coyoteTime: 100,
  jumpBufferTime: 120,
  /** Zryw, the dash of the red: once in the air, again after landing or a stomp. */
  dash: { speed: 260, time: 160, cooldown: 400, ghostEvery: 40 },
} as const;

/** How she walks in the prologue. */
export const WALK = { speed: 80 } as const;

export const CAMERA = { lookAhead: 36, lerp: 0.12 } as const;

/** How near the heroine must be. */
export const STORY = { triggerRange: 12, bubbleRange: 72, talkRange: 22, sightX: 88, sightY: 64, settleTime: 350, whiteTime: 2400, tauntRange: 110, tauntEvery: 9000, callEvery: 6000 } as const;

/** Colour the vampires take from the world and give back. */
export const COLOR = { zone: 64, motherZone: 128, stain: 56, growTime: 400 } as const;

export const STARTING_LIVES = 3;
/** Real mode has one life and onions give none. */
export const startingLives = (mode: 'easy' | 'classic' | 'real'): number => (mode === 'real' ? 1 : STARTING_LIVES);
/** Protection after losing garlic or coming back to life. */
export const INVULNERABLE_TIME = 1500;

/** The bite shown before the heroine returns to her checkpoint. */
export const BITE = {
  lungeTime: 180,
  /** From the lunge to the fade out. */
  duration: 1000,
  /** Distance between the biting vampire and the heroine. */
  distance: 9,
} as const;

export const BREATH = {
  duration: 1000,
  /** Counted from the end of the breath. */
  cooldown: 3000,
  reach: 44,
  height: 28,
  /** Height of the mouth above the feet. */
  mouth: 20,
  /** How far in front of her a vampire sees the breath begin and runs away. */
  scare: { x: 88, y: 64 },
} as const;

export const STOMP = {
  bounceSpeed: 220,
  /** Bounce with the jump button held. */
  highBounceSpeed: 320,
  /** How far below her feet an enemy makes the stakes slide out. */
  stakesRange: 40,
} as const;

export const VAMPLING = {
  speed: 28,
  turnEvery: [1000, 3000],
  /** Running away from the breath, as many times faster. */
  fleeFactor: 2,
} as const;

export const VAMPIRE = {
  walk: { speed: 22, range: 40, turnEvery: [1500, 3500] },
  standTime: [4000, 6000],
  warningTime: 500,
  flightTime: 2000,
  flightArc: 40,
  bat: { width: 24, height: 12 },
} as const;

export const BOSS = {
  /** Hits to take in each phase. */
  hits: 5,
  /** A mini-boss of an arena cannot be beaten: with this many hits left she runs away. */
  fleesAt: 1,
  /** How far the arena reaches from the boss's place. */
  arena: { left: 20 * TILE, right: 5 * TILE },
  /** The fight begins this far into the arena. */
  entry: 10,
  margin: 20,
  /** Where she glides, as parts of the arena. */
  spots: [0.8, 0.5, 0.2],
  glideArc: 14,
  /** Where she floats while her helpers fight: part of the arena, and height above the floor. Only a platform reaches her. */
  perch: { at: 0.56, height: 92 },
  folders: 3,
  folderTime: 0.95,
  folderGravity: 520,
  /** How many come at once, and how many there may be. */
  helpers: 3,
  maxHelpers: 6,
  /** Places where they come out, from the boss. */
  helperPlaces: [-40, 40, -80, 80, -120, 120, -160, 160],
  /** Never this close to the heroine. */
  helperGap: 44,
  /** Reach of the burst after a hit, and where its middle is above the floor. */
  burst: { radius: 62, height: 20 },
  dashSpeed: 230,
  flightArc: 56,
  /** A camera flash dazes her when she looks at it. */
  stunTime: 1100,
  /** Garlic taken in the arena comes back. */
  garlicReturn: 10_000,
  /** How much longer the warnings are for someone he likes. */
  patience: 1.5,
  /** How much taller a boss is than the heroine. */
  taller: 16,
  /** Part of the way from the heroine to the boss the camera looks at. */
  look: 0.4,
} as const;

/** Topielec: waits under the water of a hole and leaps straight up out of it. */
export const WATER_VAMPIRE = {
  /** Under water between leaps, when the heroine is not near. */
  rest: [1800, 2800],
  /** Always this long under water after a leap, even when she is near. */
  quiet: 700,
  /** Bubbles before a leap. */
  warningTime: 600,
  /** How high its feet get above the water. */
  leapHeight: 80,
  gravity: 900,
  /** She is near when this close to it sideways; it leaps sooner. */
  sense: 56,
} as const;

/** Oświetleniowiec: a spotlight sweeping the floor; in its light the heroine loses her garlic. */
export const LIGHT_VAMPIRE = {
  /** How far the light gets on each side, while the floor goes on flat. */
  range: 96,
  /** Time of a sweep there and back. */
  period: 4200,
  spot: { width: 28, height: 44 },
  /** Height of the lamp above its feet. */
  lamp: 24,
  /** Radius of the grey moving with the light. */
  zone: 44,
} as const;

/** Niewidek: almost invisible; the breath shows it for a while. */
export const HEDGE_VAMPIRE = { alpha: 0.04, shownTime: 1500 } as const;

/** Urzędnik: throws a folder at the heroine like Izabela. */
export const CLERK_VAMPIRE = {
  /** How far it sees her, sideways and up or down. */
  sight: { x: 150, y: 72 },
  rest: [2200, 3200],
  /** The gesture before a throw. */
  warningTime: 550,
  folderTime: 0.9,
  /** Height of its hand above the feet. */
  hand: 24,
} as const;

export const VAMPIRE_MOTHER = {
  spawnEvery: [1000, 3000],
  maxVamplings: 4,
  /** Distance outside the view at which she still works. */
  activeMargin: 64,
} as const;

/** Safed strolls around her spot and waits when the heroine comes near. */
export const GALLERIST = { walk: { speed: 16, range: 48, turnEvery: [1500, 4000] }, waitRange: 40, leaveTime: 600 } as const;

// ---- Chapter II ----

/** Nietoperek: flies back and forth around its spot, waving up and down. */
export const BATLING = { range: 56, speed: 1.4, wave: 4.2, waveHeight: 10 } as const;

/** Dybuk: comes out of its block where the heroine is not, and flies after her through the terrain within its radius. */
export const DYBUK = {
  /** Tiles, for a new block in the editor. */
  radius: 5,
  /** Its middle comes out at least this far from hers. */
  keepAway: 2 * TILE,
  /** Harmless while it takes shape. */
  appearTime: 1000,
  /** Slower than her run. */
  speed: 48,
  alpha: 0.85,
  /** Inside the terrain it is a shadow and does not hurt. */
  wallAlpha: 0.35,
} as const;

/** Wampirzy strażnik: slower than a vampire; after the armour falls nothing hurts it for a while. */
export const GUARD_VAMPIRE = { walk: { speed: 14, range: 36, turnEvery: [1800, 3800] }, shakenTime: 2000 } as const;

/** Służby specjalne: come at the heroine when they see her. */
export const SPECIAL_VAMPIRE = { speed: 46, sight: { x: 220, y: 56 }, puffEvery: 350 } as const;

/** Łowca: throws garlic at vampires. */
export const HUNTER = {
  /** How often one appears where the designer placed it. */
  chance: 0.5,
  walk: { speed: 20, range: 48, turnEvery: [1500, 4000] },
  sight: { x: 140, y: 64 },
  throwEvery: 3000,
  garlicTime: 0.7,
  /** Bigger vampires are only dazed by it. */
  stunTime: 1000,
} as const;

/** A candle of the community. */
export const CANDLE = { radius: 64, lightRange: 18 } as const;

/** Kosma and Roma, who walk after the heroine in a level with cats, see CatBrain. (balans) */
export const CATS = { kosma: { gap: 26, wild: true }, roma: { gap: 46, wild: false } } as const;
export type CatId = keyof typeof CATS;
export const CAT = {
  body: { width: 14, height: 10 },
  /** On her way: at this speed near her, faster the further behind, never faster than `most`. */
  speed: { walk: 110, hurry: 1.6, most: 420 },
  /** This far behind it is brought nearer at once. */
  lost: 900,
  /** Mury Areny are closing: this near to its place at the edge it runs, from further it jumps. The two sit `edge` and `edge` + `apart` from the wall. */
  waitRun: 160,
  edge: 14,
  apart: 20,
  sight: { x: 104, y: 56 },
  /** Between two jumps at vampires. */
  rest: [2600, 4200],
  leap: { speed: 280, shortest: 220, longest: 650, arc: 16 },
  /** Bigger vampires are only dazed. */
  stunTime: 1600,
  fury: { every: [18_000, 32_000], time: 5000, speed: 210, range: 120, room: 24, reach: { x: 14, y: 20 } },
} as const;
/**
 * Kocimiętka: in half of its places in every visit. Cats that see it run there, roll in it and forget about vampires.
 * A big one is always there, and they stay with it all the time it works; `share`: how long the other cat may still come. (balans)
 */
export const CATNIP = { chance: 0.5, smell: { x: 150, y: 72 }, roll: 2600, dull: 10_000, share: 3000, beside: 12 } as const;

/** A night level: what is seen around the heroine; eyes in the dark glow a little and blink every few seconds (ms). */
export const NIGHT = { radius: 56, edge: 26, darkness: 0.88, eyeGlow: 0.35, blinkEvery: 3600, blinkTime: 140 } as const;

/** Podskok radości: a second jump in the air, a little lower. */
export const DOUBLE_JUMP = { speedFactor: 0.85 } as const;

/** A soul going home from a defeated vampire. */
export const WISP = { time: 1000, rise: 70 } as const;

/** Fale: the server simulates every match in fixed steps of this length, and clients predict with the same. */
export const MATCH = { stepMs: 1000 / 60 } as const;
/**
 * Fale have music only in a Przerwa: full at first, quieter over its last `fade` ms, silent as the Fala begins.
 * `in`/`out`: seconds to come up when the Przerwa begins and to go quiet when it ends early.
 */
export const FALE_MUSIC = { fade: 15_000, in: 1.5, out: 0.8 } as const;

/** Fale: how far a vampire jumps between ledges, in tiles; a Dzielnica must let them follow a player everywhere. (balans) */
export const WAVE_VAMPIRE_JUMP = { rise: 3, distance: 4 } as const;

/**
 * Fale: the most Ulepszenia give a player, which a Dzielnica must allow for: Żółć III (two jumps in the air),
 * Sprężyna (+1 tile), three times Lekkie stopy (+10% each) on top of the fastest Klasa (the Medyk, +25%) and
 * Czerwień II (a longer Zryw, `dashFactor` is balans).
 */
export const PLAYER_LIMITS = { airJumps: 2, springTiles: 1, runFactor: 1.55, dashFactor: 1.5 } as const;

/** Fale: the rhythm of a Mecz (docs/Fale-multiplayer.md §1, §3). */
export const WAVES = {
  countdown: 3000,
  /** Przerwa 0, before the first Fala. */
  firstBreak: 10_000,
  break: 30_000,
  hearts: 3,
  garlic: 1,
  /** After a hit; longer after standing up. */
  invulnerable: 1000,
  /** A hit throws her back from the vampire, which stands still for a while, so one touch is not three. (balans) */
  knockback: { x: 170, y: 220, time: 250 },
  biteRest: 700,
  /** Powalenie: the time left for a Wskrzeszenie, and how fast the fallen crawl. */
  downed: 30_000,
  crawlFactor: 0.2,
  /** Wskrzeszenie: held this long by one player (balans); she must stand this near, sideways and up or down, in px. */
  revive: 3000,
  reviveReach: { x: 24, y: 16 },
  /** Standing up: 1 heart, and a while nothing hurts her. */
  upInvulnerable: 2000,
  /** Cebula: down this long, then up with these hearts. */
  onionDown: 3000,
  onionHearts: 2,
  /** Pingi i emotki: at most this many in this time, per player (§9). */
  signals: { most: 3, within: 5000 },
  /** A Punkt wejścia no player is nearer than this, in tiles. (balans) */
  entryGap: 6,
  /** Coming out of a Punkt wejścia: harmless and still. */
  emerge: 500,
  /** A vampire getting no nearer in this time goes back to the queue. */
  stuck: 10_000,
  /** How often a vampire thinks again of whom to follow, and how much nearer another player must be. */
  retarget: 500,
  hysteresis: 0.2,
  /** Running from the breath. (balans) */
  flee: 1500,
  /** After Fala 20: faster by this much every Fala, at most `maxSpeedUp`; this many more vampires every Fala. */
  speedUp: 0.015,
  maxSpeedUp: 0.3,
  growth: 1.1,
} as const;

/** Fale §5.6: how a Fala grows with the players at its start, by their number. (balans) */
export const WAVE_SCALING: Record<number, { count: number; extraAlive: number; bossHits: number }> = {
  1: { count: 1, extraAlive: 0, bossHits: 1 },
  2: { count: 1.6, extraAlive: 4, bossHits: 1.75 },
  3: { count: 2.2, extraAlive: 8, bossHits: 2.5 },
  4: { count: 2.8, extraAlive: 12, bossHits: 3.25 },
  5: { count: 3.4, extraAlive: 16, bossHits: 4 },
  6: { count: 4, extraAlive: 20, bossHits: 4.75 },
};

/** Fale: how each vampire moves and what it takes. Speeds in px/s. (balans) */
export const WAVE_VAMPIRES = {
  /** Sideways in a jump between ledges. */
  airSpeed: 110,
  /** Still before a jump onto another ledge, its landing shown, so a player knows how long she has. (balans) */
  jumpGather: 1000,
  vampling: { speed: 40, hits: 1, armour: 0, flees: true, breathProof: false, stompProof: false },
  batling: { speed: 50, hits: 1, armour: 0, flees: true, breathProof: false, stompProof: false },
  vampire: { speed: 46, hits: 1, armour: 0, flees: true, breathProof: false, stompProof: false },
  guardVampire: { speed: 30, hits: 1, armour: 1, flees: true, breathProof: false, stompProof: false },
  clerkVampire: { speed: 40, hits: 1, armour: 0, flees: true, breathProof: false, stompProof: false },
  /** Topielec: the stakes do not work on it, as in Rozdział I. */
  waterVampire: { speed: 40, hits: 1, armour: 0, flees: true, breathProof: false, stompProof: true },
  hedgeVampire: { speed: 40, hits: 1, armour: 0, flees: true, breathProof: false, stompProof: false },
  lightVampire: { speed: 36, hits: 1, armour: 0, flees: true, breathProof: false, stompProof: false },
  specialVampire: { speed: 56, hits: 1, armour: 0, flees: false, breathProof: true, stompProof: false },
  /** Wampirza Mama: stands where she came out and makes Wampirki (§5.4). */
  mother: { speed: 0, hits: 3, armour: 0, flees: false, breathProof: false, stompProof: false },
  /** A boss of a Fala bossa; its hits come from WAVE_BOSS (§6). */
  boss: { speed: 34, hits: BOSS.hits, armour: 0, flees: false, breathProof: false, stompProof: false },
} as const;

/** Fale §5.1, §5.3: what the types of Rozdział I keep of their ways while they follow a player. (balans) */
export const WAVE_TRAITS = {
  /** A Wampir flies as a bat to the Punkt lądowania nearest its player when the walk is longer than this, in px. */
  batShortcut: 24 * TILE,
  /** The bat must land at least this much nearer to its player than it stands. */
  batGain: 8 * TILE,
  batSpeed: 140,
  /** Shortest flight, and the rest on the ground before it flies again. */
  batMinTime: 600,
  batRest: 4000,
  /** Topielec: bubbles, then leaps straight up when a player is this near sideways. */
  leap: { sense: 56, warningTime: 600, height: 80, rest: [1800, 2800] as [number, number] },
  /** Oświetleniowiec: the light sweeps from in front of it this far; a player in it loses Czosnek, then not again for a while. */
  light: { near: 12, far: 96, drainRest: 1500 },
} as const;

/** Fale §8: Pędzle for whoever defeats it, Punkty for the team. */
export const WAVE_REWARDS = {
  vampling: [1, 10],
  batling: [1, 10],
  vampire: [2, 20],
  clerkVampire: [2, 20],
  waterVampire: [2, 20],
  hedgeVampire: [2, 20],
  lightVampire: [2, 20],
  guardVampire: [3, 30],
  specialVampire: [3, 30],
  mother: [5, 50],
  boss: [20, 500],
  /** Every player who held Interakcja till the end; Punkty once. */
  revive: [3, 50],
} as const;

/** Fale §7–§8: the shop of a Przerwa, in Pędzle. (balans) */
export const SHOP = {
  garlic: 8,
  onion: 20,
  soup: 12,
  /** Czerwień I, always offered outside the three: without the Zryw no Strefa opens (§4.3). */
  red: 40,
  prices: { common: 20, rare: 40, epic: 80, legendary: 150 },
  /** Chances of each quality in the three, before and from Fala 10. */
  odds: { common: 60, rare: 25, epic: 11, legendary: 4 },
  lateOdds: { common: 50, rare: 30, epic: 14, legendary: 6 },
  lateFrom: 10,
  /** How often a card of the three is a Klątwa. */
  curseChance: 0.12,
  reroll: 5,
  /** Hazard: the first draw, and how much more each next one in the match costs. */
  gamble: 12,
  gambleStep: 4,
  /** Hazard: what a draw gives, in percent. */
  gambleOdds: { blank: 30, junk: 20, plain: 38, epic: 9, legendary: 3 },
  /** How near a Stanowisko she must stand to buy, in px. */
  reach: 28,
  /** Pośpiech: −30% at Sovereign. */
  hurryDiscount: 0.7,
} as const;

/** Fale §19: Pan Stanisław. The price never grows; `waves` a Posiłek of each quality works for, `effects` as parts. (balans) */
export const MEALS = {
  price: 10,
  odds: { common: 60, rare: 25, epic: 11, legendary: 4 },
  waves: { common: 1, rare: 2, epic: 3, legendary: 5 },
  /** Rosół: run. Kulki: chance to dodge. Kotlet: hearts. Pierogi: Wskrzeszanie. Gulasz: reach of the breath. Kurczak: height of a jump. */
  effects: { broth: 0.25, fishBalls: 0.2, cutlet: 1, dumplings: 1, goulash: 0.4, chicken: 0.5 },
} as const;

/** Fale §10: the pause of a Przerwa. */
export const BREAK_PAUSE = { othersAfter: 15_000, longest: 120_000 } as const;

/** Fale §11.4: how long a disconnected player may come back, and how long she is safe once back. (balans) */
/**
 * `back`: a lost line keeps her place this long. `safe`: a moment of safety when she is back. `silent`: a socket that
 * has said nothing in a Mecz this long is taken for dead (a phone that changed networks leaves one behind).
 * `quiet`: the page takes the line for lost when the server says nothing this long in a Mecz.
 * `minimised`: a phone that has put the game away freezes the page; her place, in a Mecz or a Poczekalnia, is kept this
 * long. `wake`: back on screen, the page gives the old line this long to speak before it opens a new one.
 */
/**
 * Coming into a public game that goes on (Fale §12.3): `share` of what the others have on average, and at least this much
 * of the Przerwa for the shops, in ms. (balans)
 */
export const LATE = { share: 0.5, breakLeast: 15_000 } as const;
export const DISCONNECT = { back: 60_000, safe: 1000, silent: 10_000, quiet: 4000, minimised: 180_000, wake: 1500 } as const;

/** Fale §7.3–7.8: what each level of an Ulepszenie does. (balans) */
export const UPGRADE_EFFECTS = {
  red: { dashTime: 220, dashCooldown: 250, trailTime: 1000 },
  /** Żółć II: landing after a Podskok pushes vampires this near away. */
  yellow: { landingPush: 48 },
  blue: { time: [2000, 2000, 3000], cooldown: [8000, 6000, 6000], confused: 1000 },
  far: 0.25,
  wide: 0.35,
  long: 0.3,
  dragon: 0.2,
  /** Odrzut: px/s a vampire in the breath is pushed. */
  push: [50, 80, 110],
  cloud: { time: [2000, 3000, 3000], grow: [1, 1, 1.5] },
  /** Ząbki: a throw over an arc, about twice the reach of the breath. */
  clove: { speedX: 200, speedY: 80, gravity: 500, cooldown: 700, fan: 0.25, splash: 22, mineTime: 5000, size: 6 },
  warmSoup: { reach: 6 * TILE },
  dadiShout: { reach: 3 * TILE, every: 500 },
  helper: { reach: 3 * TILE, hook: 20, diyaEvery: 10_000 },
  lightFeet: 0.1,
  /** Sprężyna: one more tile of jump. */
  spring: TILE,
  huntress: 0.2,
  fragile: 0.5,
  /** Wampirzy magnes: she seems this much nearer to vampires. */
  magnet: 0.3,
} as const;

/** Fale §17: what each Klasa changes against the Podstawowa; what it leaves out is as hers. Parts: 0.25 is +25%. (balans) */
export const CLASS_STATS = {
  basic: { run: 0, jump: 0, reach: 0, reviveRate: 1, cooldown: BREATH.cooldown, hearts: WAVES.hearts, garlic: 1, drawPrice: 0, cardPrice: 0, meals: 1, hulia: true },
  medic: { run: 0.25, reach: -0.5, reviveRate: 2, cooldown: 5000 },
  tank: { run: -0.3, hearts: 5 },
  gambler: { drawPrice: -0.5, cardPrice: 0.25 },
  garlicFan: { jump: -0.15, reach: -0.25, cooldown: 2000, garlic: 2 },
  foodie: { meals: 5, cardPrice: 0.5, hulia: false },
  /** Only in a Wyprawa. */
  fencer: { hearts: 4 },
} as const;

/** Fale §17.4: how many in one Mecz give each Klasa for good: Wskrzeszenia, hits taken, draws of nothing useful, Czosnki bought, Posiłki eaten. In one Wyprawa: vampires beaten with the Kołki. */
export const CLASS_UNLOCKS = { medic: 2, tank: 10, gambler: 3, garlicFan: 5, foodie: 3, fencer: 30 } as const;

/** Fale §5.4: Wampirza Mama makes a Wampirek every 2–5 s while fewer than three of hers are about. */
export const WAVE_MOTHER = { spawnEvery: [2000, 5000], most: 3 } as const;

/** Fale §5.7: from Fala 20, every 5 Fal more, a part of the vampires is elite: ×2 Pędzli and Punktów. (balans) */
export const ELITE = {
  from: 20,
  every: 5,
  share: 0.1,
  shareStep: 0.05,
  most: 0.4,
  fast: 1.5,
  /** Inteligentny. */
  smart: {
    /** Its jump aside: how long in ms, and how fast in px/s. */
    dodge: { time: 280, speed: 200 },
    /** It sees a player falling on its head from this far, to the sides and up, in px. */
    sees: { x: 1.6 * TILE, y: 3.5 * TILE },
    /** After a jump aside: out of breath, slower, and every blow gets it, in ms. */
    tired: 3000,
    slow: 0.5,
    /** How far past the reach of a ready breath it waits, in px, and how long before it goes in anyway, in ms. */
    gap: 1.5 * TILE,
    patience: 4000,
  },
} as const;

/** Attacks of bosses in Fale and of Strażnicy Krain alike (src/sim/bossAttacks.ts). (balans) */
export const BOSS_ATTACKS = {
  throwTime: 0.9,
  gravity: 520,
  yarn: { speed: 120, life: 5000, size: 14, every: 380 },
  wave: { speed: 185, life: 1000, width: 12, height: 14 },
  leap: { time: 0.95, most: 260 },
  /** The Poborca Barw takes a `part` of her Pędzle in place of a heart, at least `least`. */
  sack: { reach: 10 * TILE, pull: 62, part: 0.2, least: 5 },
  stamp: { wait: 950, width: 34, height: 44 },
  coins: { count: 7, spread: 210, up: 230 },
  called: 3,
} as const;

/** Fale §6: the bosses of the Fale bossa, as in the story, without Scenki. (balans) */
export const WAVE_BOSS = {
  /** Hits before the multipliers of §5.6, whoever it is: fewer until Fala `from`. */
  hits: { early: 8, full: 10, from: 20 },
  /** A part of the Komendant's hits is his armour, which falls first. */
  plate: 0.25,
  /** As many times the size of a Wampir, and the walk of the other bosses; 1 when missing. */
  size: { granny: 1.4, commander: 1.7, collector: 1.4 } as Readonly<Record<string, number>>,
  pace: { granny: 0.55 } as Readonly<Record<string, number>>,
  /** The most Nietoperki of the Prababcia at once. */
  mostCalled: 6,
  /** How far their attacks reach, in px. */
  scream: 5 * TILE,
  burst: 2.5 * TILE,
  hair: 3 * TILE,
  flash: 8 * TILE,
  dive: 1.5 * TILE,
  /** Up as a bat before the dive: the ground is marked this long before, in ms; how high and fast it flies (dive.ts). */
  fly: { mark: 1200, above: 3 * TILE, speed: 260 },
  /** Zryw of Vladimir, as many times its walk. */
  dash: 4,
  summon: 2,
  /** Dymki, at the start and now and then when hit. */
  lines: {
    trytytkaMasked: ['Pod maską nie widać, kto się śmieje.', 'Te kolory i tak będą moje!', 'Moje pędzle są szybsze!'],
    trytytka: ['Znowu wy? Tym razem was dogonię!', 'Wasze kolory pachną czosnkiem. Fuj.', 'Pędzle w dół, dzieci.'],
    izabela: ['Siostry, do mnie!', 'Ten bazar będzie szary jak ja.', 'Czosnek? Jak prowincjonalnie.'],
    vladimir: ['Uśmiech do kamery!', 'Raz, dwa, trzy — błysk!', 'Nie odwracajcie wzroku. Albo właśnie tak.'],
    granny: ['Kto mi depcze po wełnie?', 'Za moich czasów czosnek był grzeczniejszy.', 'Chodź, zrobię ci na drutach coś szarego.'],
    commander: ['Dokumenty do kontroli!', 'Proszę się cofnąć. Bardzo.', 'Ten pancerz ma pieczątkę!'],
    collector: ['Podatek od koloru!', 'Kwitka nie wydaję.', 'Pędzle? Dziękuję, zaksięgowane.'],
  },
  lineChance: 0.35,
} as const;
