/**
 * Numbers for balancing Fale (docs/Fale-multiplayer.md §18): the match server counts them during a Mecz, the admin
 * panel reads them. No account, nick or code is in them, only what was played and how it went.
 */
import { CLASS_IDS, type ClassId } from './classes.ts';
import type { HitSource, Match, MatchEvent } from './match.ts';
import type { Owned } from './upgrades.ts';

/** Hits of one source in one Fala: what they took, and how many of them ended in a Powalenie. */
export interface BalanceHit {
  wave: number;
  by: HitSource;
  garlic: number;
  hearts: number;
  downs: number;
}

export interface BalancePlayer {
  classId: ClassId;
  /** The Fala she left the match in for good, null when she stayed. */
  left: number | null;
  hits: BalanceHit[];
  /** Czosnki an Oświetleniowiec's light took: not a hit. */
  drained: number;
  downs: number;
  /** Times she was Wyłączona. */
  outs: number;
  revives: number;
  kills: number;
  /** In a Fala, and of them those that did something to a vampire; Ząbki and the Chmura are not breaths. */
  breaths: number;
  breathHits: number;
  /** Pędzle she got in all. */
  earned: number;
  bought: { garlic: number; onion: number; soup: number };
  /** Draws at the Uliczny artysta. */
  gambles: number;
  /** Posiłki from Pan Stanisław; not in records from before him. */
  meals?: number;
  /** At the end; none when she had left. */
  upgrades: Owned;
}

export interface BalanceMatch {
  district: string;
  /** The last Fala beaten, and the one they were in at the end. */
  wave: number;
  reached: number;
  /** Played time, in whole minutes. */
  minutes: number;
  /** In no order: their seats would tell who the host was. */
  players: BalancePlayer[];
}

/** A saved match with the numbers of the game it was played with, and the Monday of its week. */
export interface BalanceRecord extends BalanceMatch {
  version: string;
  week: string;
}

/** GET admin/balance. */
export interface BalanceData {
  /** Newest first: each change of the game's numbers starts a new one. */
  versions: { id: string; since: number }[];
  matches: BalanceRecord[];
}

type Count = Pick<BalancePlayer, 'hits' | 'drained' | 'outs' | 'bought'>;

/** Counts along a Mecz what its state does not keep. */
export class BalanceTally {
  private readonly counts: Count[];

  constructor(players: number) {
    this.counts = Array.from({ length: players }, () => ({ hits: [], drained: 0, outs: 0, bought: { garlic: 0, onion: 0, soup: 0 } }));
  }

  /** The events of one step, in their order: a Powalenie comes right after the hit that made it. */
  add(wave: number, events: readonly MatchEvent[]): void {
    const last = new Map<number, BalanceHit>();
    for (const event of events) {
      switch (event.type) {
        case 'hurt': {
          const { hits } = this.counts[event.player]!;
          let hit = hits.find((one) => one.wave === wave && one.by === event.by);
          if (!hit) hits.push((hit = { wave, by: event.by, garlic: 0, hearts: 0, downs: 0 }));
          if (event.lost === 'garlic') hit.garlic++;
          else hit.hearts++;
          last.set(event.player, hit);
          break;
        }
        case 'downed': {
          const hit = last.get(event.player);
          if (hit) hit.downs++;
          break;
        }
        case 'drained':
          this.counts[event.player]!.drained++;
          break;
        case 'out':
          this.counts[event.player]!.outs++;
          break;
        case 'bought':
          if (event.item === 'garlic' || event.item === 'onion' || event.item === 'soup') this.counts[event.player]!.bought[event.item]++;
          break;
        default:
      }
    }
  }

  /** The whole match, once it is over; null when no Fala had begun, as there is nothing to learn from it. */
  result(match: Match, wave: number): BalanceMatch | null {
    if (match.wave === 0) return null;
    return {
      district: match.district.id,
      wave,
      reached: match.wave,
      minutes: Math.round(match.time / 60_000),
      players: match.players.map(({ classId, left, downs, revives, kills, earned, gambles, earning, upgrades, aim }, index) => ({
        classId, left, downs, revives, kills, earned, gambles, meals: earning.meals, upgrades: { ...upgrades }, breaths: aim.breaths, breathHits: aim.hits, ...this.counts[index]!,
      })),
    };
  }
}

// ── The report of the admin panel ───────────────────────────────────────────

export interface ClassReport {
  classId: ClassId;
  /** Players of this Klasa, one for each match. */
  players: number;
  /** Of them, gone before the end. */
  left: number;
  /** The last Fala beaten, on average, of those who stayed; null when none did. */
  wave: number | null;
  /** For one Fala played. */
  hits: number;
  downs: number;
  kills: number;
  revives: number;
  breaths: number;
  /** The part of her breaths that hit, 0–1; null when there were none. */
  accuracy: number | null;
  earned: number;
}

export interface SourceReport {
  by: HitSource;
  hits: number;
  downs: number;
  /** Hits for one Fala played, by Klasa; only the Klasy that were played. */
  classes: Partial<Record<ClassId, number>>;
}

export interface WaveReport {
  wave: number;
  /** Matches that reached it, and of them those that ended in it. */
  reached: number;
  ended: number;
  /** Hits and Powalenia for one player in it. */
  hits: number;
  downs: number;
}

export interface BalanceReport {
  matches: number;
  players: number;
  classes: ClassReport[];
  sources: SourceReport[];
  waves: WaveReport[];
}

const sum = <T>(items: readonly T[], of: (item: T) => number): number => items.reduce((total, item) => total + of(item), 0);
const hitsOf = (hits: readonly BalanceHit[]): number => sum(hits, ({ garlic, hearts }) => garlic + hearts);

export function balanceReport(matches: readonly BalanceMatch[]): BalanceReport {
  // How many Fale each player was in: more Fale mean more hits, so everything is counted for one Fala.
  const played = matches.flatMap((match) => match.players.map((player) => ({ ...player, beaten: match.wave, waves: player.left ?? match.reached })));
  const byClass = CLASS_IDS.map((classId) => {
    const players = played.filter((player) => player.classId === classId);
    return { classId, players, waves: sum(players, ({ waves }) => waves) };
  }).filter(({ players }) => players.length > 0);
  const each = (total: number, waves: number): number => (waves === 0 ? 0 : total / waves);

  const hits = played.flatMap((player) => player.hits);
  const sources = [...new Set(hits.map(({ by }) => by))].map((by): SourceReport => {
    const own = hits.filter((hit) => hit.by === by);
    const classes = byClass.map(({ classId, players, waves }) => [classId, each(hitsOf(players.flatMap((player) => player.hits.filter((hit) => hit.by === by))), waves)]);
    return { by, hits: hitsOf(own), downs: sum(own, ({ downs }) => downs), classes: Object.fromEntries(classes) as SourceReport['classes'] };
  });

  const most = Math.max(0, ...matches.map(({ reached }) => reached));
  const waves = Array.from({ length: most }, (_, index): WaveReport => {
    const wave = index + 1;
    const own = hits.filter((hit) => hit.wave === wave);
    const players = played.filter((player) => player.waves >= wave).length;
    return {
      wave,
      reached: matches.filter(({ reached }) => reached >= wave).length,
      ended: matches.filter(({ reached }) => reached === wave).length,
      hits: each(hitsOf(own), players),
      downs: each(sum(own, ({ downs }) => downs), players),
    };
  });

  return {
    matches: matches.length,
    players: played.length,
    classes: byClass.map(({ classId, players, waves: inAll }) => {
      const stayed = players.filter(({ left }) => left === null);
      const breaths = sum(players, (player) => player.breaths);
      return {
        classId,
        players: players.length,
        left: players.length - stayed.length,
        wave: stayed.length === 0 ? null : sum(stayed, ({ beaten }) => beaten) / stayed.length,
        hits: each(sum(players, (player) => hitsOf(player.hits)), inAll),
        downs: each(sum(players, ({ downs }) => downs), inAll),
        kills: each(sum(players, ({ kills }) => kills), inAll),
        revives: each(sum(players, ({ revives }) => revives), inAll),
        breaths: each(breaths, inAll),
        accuracy: breaths === 0 ? null : sum(players, ({ breathHits }) => breathHits) / breaths,
        earned: each(sum(players, ({ earned }) => earned), inAll),
      };
    }),
    sources: sources.sort((a, b) => b.hits - a.hits),
    waves,
  };
}
