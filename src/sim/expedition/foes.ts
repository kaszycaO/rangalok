import { FOES, RUN_ELITES } from '../../config/expedition.ts';
import { WAVES } from '../../config/gameplay.ts';
import type { Box } from '../../core/box.ts';
import type { Dice } from '../random.ts';
import { roll } from '../random.ts';
import type { Warden } from './wardens.ts';
import { createVampire, isAwake, type WaveVampire, type WaveVampireType } from '../vampire.ts';

export type FoeType = keyof typeof FOES;
export const FOE_TYPES = Object.keys(FOES) as FoeType[];

/** What an Elitarny is: Pancerny, Szybki, Uparty, Olbrzymi, Krwiopijca, Wybuchowy, Szary. */
export type RunElite = 'armoured' | 'fast' | 'stubborn' | 'giant' | 'bloodthirsty' | 'explosive' | 'grey';
export const RUN_ELITE_IDS: readonly RunElite[] = ['armoured', 'fast', 'stubborn', 'giant', 'bloodthirsty', 'explosive', 'grey'];
export const RUN_ELITE_NAMES: Record<RunElite, string> = {
  armoured: 'Pancerny',
  fast: 'Szybki',
  stubborn: 'Uparty',
  giant: 'Olbrzymi',
  bloodthirsty: 'Krwiopijca',
  explosive: 'Wybuchowy',
  grey: 'Szary',
};

/** A vampire of a Wyprawa: one of Fale, which moves the same, with life in place of hits. */
export interface Foe extends WaveVampire {
  life: number;
  mostLife: number;
  elites: RunElite[];
  /** Its box for blows and bites, as many times its body; the body itself must fit the ways. */
  size: number;
  /** Its speed when nothing slows it. */
  pace: number;
  slowLeft: number;
  /** What the Zarządca paid: its killer's Pędzle follow from it. */
  price: number;
  /** Frame until which the breath of each player, and stakes, do nothing more to it. */
  breathed: number[];
  stomped: number;
  /** Effects: damage a second and how long yet, and who did it. */
  reek: Effect | null;
  bleed: Effect | null;
  /** Podpalenie: its stacks go out together, `left` after the newest. */
  burn: { stacks: number; left: number; by: number } | null;
  /** Hit by Kołki: it does not bite. */
  stunLeft: number;
  /** Far from every player for so long. */
  lostFor: number;
  /** A Strażnik Krainy or Rani Izabela. */
  warden: Warden | null;
  /** Called by a boss: pays nothing and goes with it. */
  called: boolean;
}

export interface Effect {
  perSecond: number;
  left: number;
  by: number;
}

export interface FoeOptions {
  id: number;
  type: WaveVampireType;
  x: number;
  y: number;
  life: number;
  speed: number;
  price: number;
  players: number;
  elites?: readonly RunElite[];
}

export function createFoe(dice: Dice, { id, type, x, y, life, speed, price, players, elites = [] }: FoeOptions): Foe {
  const vampire = createVampire(id, type, x, y, speed, roll(dice) * WAVES.retarget);
  let most = life;
  let size = 1;
  if (elites.length > 0) most *= RUN_ELITES.life;
  for (const elite of elites) {
    if (elite === 'armoured') vampire.armour += RUN_ELITES.armoured.armour;
    if (elite === 'fast') vampire.speed *= RUN_ELITES.fast.speed;
    if (elite === 'giant') {
      most *= RUN_ELITES.giant.life;
      vampire.speed *= RUN_ELITES.giant.speed;
      size = RUN_ELITES.giant.size;
    }
  }
  // Uparty does not run from the breath: scareVampire looks here.
  vampire.elite = elites.includes('stubborn') ? 'stubborn' : null;
  most = Math.ceil(most);
  return {
    ...vampire,
    life: most,
    mostLife: most,
    elites: [...elites],
    size,
    pace: vampire.speed,
    slowLeft: 0,
    price,
    breathed: Array.from({ length: players }, () => 0),
    stomped: 0,
    reek: null,
    bleed: null,
    burn: null,
    stunLeft: 0,
    lostFor: 0,
    warden: null,
    called: false,
  };
}

/** Where it is hit and where it bites. */
export function foeBox({ body, size }: Foe): Box {
  const width = body.width * size;
  return { left: body.x - width / 2, right: body.x + width / 2, top: body.y - body.height * size, bottom: body.y };
}

/** It may be hit, and hurts by touch. */
export const isActive = (foe: Foe): boolean => isAwake(foe) && foe.life > 0;
