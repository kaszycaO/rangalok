/** What is left of a Wyprawa when it is over: for the summary, the Ranking and her account. */
import { CLASS_UNLOCKS } from '../../config/gameplay.ts';
import type { ClassId, EarnedClass } from '../classes.ts';
import type { WeaponId } from '../player.ts';
import type { Standing } from '../ranking.ts';
import { breadForRun } from '../skins.ts';
import { playedOf } from '../stays.ts';
import type { Curses, Finds } from './finds.ts';
import { runFeats, wonWith, type RunFeat } from './records.ts';
import type { Run, Traveller } from './state.ts';
import type { WardenId } from './wardens.ts';

/** The place of a Wyprawa in a Poczekalnia, where Fale have their Dzielnica: so codes, invitations and Szybka gra work alike. */
export const EXPEDITION_PLACE = 'wyprawa';

/** Najszybciej do Izabeli: the shortest victory in the first Pętla; Najdalsza podróż: the most Krainy, the shorter time first. */
export type RunTable = 'fastest' | 'farthest';
export const RUN_TABLES: readonly RunTable[] = ['fastest', 'farthest'];

export interface TravellerSummary {
  nick: string;
  classId: ClassId;
  kills: number;
  revives: number;
  downs: number;
  earned: number;
  weapons: WeaponId[];
  finds: Finds;
  curses: Curses;
  /** Krainy completed when she left for good, null when she stayed. */
  left: number | null;
  /** `Nick#1234`, to add her as a friend. */
  tag: string | null;
  /** She only waited to come in, and it ended: nothing of it is hers. */
  waited?: true;
  /** What this Wyprawa proves for her, also what an earlier one has. */
  feats: RunFeat[];
  /** Klasy it gives her for good; the server leaves those she had. */
  classes: EarnedClass[];
  /** Kromki chleba for this Wyprawa; 0 when it was not saved. */
  bread: number;
}

export interface RunSummary {
  won: boolean;
  completed: number;
  time: number;
  /** Beaten vampires of the team. */
  beaten: number;
  /** Where it ended, by its id, and the Strażnicy beaten on the way. */
  land: string;
  met: WardenId[];
  /** Null in a table it does not belong to, or when it was not saved. */
  standings: Record<RunTable, Standing | null> | null;
  /** The most players at once. */
  crew: number;
  players: TravellerSummary[];
}

/** Klasy this Wyprawa has earned her, also for one who left. */
export const classesEarned = ({ spiked }: Pick<Traveller, 'spiked'>): EarnedClass[] => (spiked >= CLASS_UNLOCKS.fencer ? ['fencer'] : []);

/** Everything but what the server adds: where it stands and the tags. */
export function resultOf(run: Run): RunSummary {
  return {
    won: run.won,
    completed: run.completed,
    time: Math.round(run.time),
    beaten: run.beaten,
    land: run.land.id,
    met: [...new Set(run.met)],
    standings: null,
    crew: run.crew,
    players: run.players.map((player, index): TravellerSummary => {
      const { nick, classId, kills, revives, downs, earned, arms, finds, curses, left, spiked, entered, beatenBefore } = player;
      return {
      nick,
      classId,
      kills,
      revives,
      downs,
      earned,
      weapons: arms.slots.filter((weapon) => weapon !== null),
      finds: { ...finds },
      curses: { ...curses },
      left,
      tag: null,
      feats: runFeats(run, index),
      classes: classesEarned({ spiked }),
      bread: entered ? breadForRun({ completed: run.completed, beaten: run.beaten - beatenBefore, won: wonWith(run, player) }, left, playedOf(player, run.completed).length) : 0,
      ...(entered ? {} : { waited: true as const }),
      };
    }),
  };
}
