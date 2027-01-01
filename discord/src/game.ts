/** What the bot reads from the database of the game: who plays now, and the new results. */
import { readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../server/db.ts';
import { createExpeditionStore } from '../../server/expedition.ts';
import { createFaleStore } from '../../server/fale.ts';
import { prepareFriends } from '../../server/friends.ts';
import { createLobbyRequests } from '../../server/lobbyRequests.ts';
import { prepareStatus, readMatchStatus } from '../../server/status.ts';
import { EXPEDITION } from '../../src/config/expedition.ts';
import { EXPEDITION_PLACE } from '../../src/sim/expedition/result.ts';
import { ONLINE_TIME } from '../../src/sim/friends.ts';
import { LOBBY_SIZE } from '../../src/sim/protocol.ts';
import { STATUS_STALE } from '../../src/sim/serverStatus.ts';

export type Mode = 'fale' | 'wyprawa';

export interface Playing {
  /** Accounts with the game open. */
  online: number;
  /** Public Poczekalnie with a free place. */
  lobbies: { code: string; mode: Mode; place: string; members: number; closesAt?: number }[];
  /** `code`: null when the Poczekalnia is private. */
  matches: { code: string | null; mode: Mode; place: string; players: number; at: string }[];
}

export interface FaleRecord {
  id: number;
  place: string;
  players: number;
  nicks: string[];
  wave: number;
  time: number;
  /** The best one until then; null for the first result there. */
  before: { wave: number; time: number } | null;
}

/** The most Krainy of a Wyprawa, as the Ranking has it: of two with as many, the one that got there sooner. */
export interface RunRecord {
  id: number;
  players: number;
  nicks: string[];
  completed: number;
  /** When the last of these Krainy was done. */
  reached: number;
  before: { completed: number; reached: number } | null;
}

export interface Victory {
  id: number;
  players: number;
  nicks: string[];
  time: number;
  /** Nobody has ever beaten Izabela before. */
  first: boolean;
  /** The fastest of the teams of this size. */
  fastest: boolean;
}

/** After which results to look. */
export interface Seen {
  fale: number;
  runs: number;
}

export interface Game {
  playing: () => Playing;
  /** Asks the match server for a public Poczekalnia to wait in; null when it does not answer in time. */
  openLobby: (mode: Mode) => Promise<{ code: string; place: string } | null>;
  last: () => Seen;
  /**
   * Results better than every earlier one of the same Dzielnica and number of players; the first one there from Fala
   * FIRST_RECORD. Of several since `after` only the last, the best.
   */
  records: (after: number) => FaleRecord[];
  /** The same for the Krainy of a Wyprawa; one that was won is among the victories. */
  runRecords: (after: number) => RunRecord[];
  victories: (after: number) => Victory[];
}

/** Of a Poczekalnia opened for Fale; its host may choose another. */
const FIRST_DISTRICT = 'bazar';
/** The match server looks for requests every second. */
const ANSWER = { every: 250, tries: 16 } as const;

/** A first result in a Dzielnica below this Fala is no record. */
const FIRST_RECORD = 5;

/** Only the last of each group, in their order. */
function lastOfEach<T>(items: T[], group: (item: T) => string): T[] {
  const last = new Map(items.map((item) => [group(item), item]));
  return items.filter((item) => last.get(group(item)) === item);
}

const names = new Map<string, string>();
/** The name of a Dzielnica from its file; its id when there is none. */
function districtName(id: string): string {
  let name = names.get(id);
  if (name === undefined) {
    try {
      name = (JSON.parse(readFileSync(new URL(`../../public/districts/${id}.json`, import.meta.url), 'utf8')) as { name: string }).name;
    } catch {
      name = id;
    }
    names.set(id, name);
  }
  return name;
}
const modeOf = (district: string): Mode => (district === EXPEDITION_PLACE ? 'wyprawa' : 'fale');
const placeOf = (district: string): string => (district === EXPEDITION_PLACE ? 'Wyprawa' : `Fale · ${districtName(district)}`);

export function openGame(path: string, now: () => number = Date.now): Game {
  const db: DatabaseSync = openDatabase(path);
  // The tables are made by the servers; here only so that the bot may start before them.
  prepareStatus(db);
  prepareFriends(db);
  createFaleStore(db);
  createExpeditionStore(db);
  const requests = createLobbyRequests(db, now);
  const lastOf = (table: 'fale_results' | 'run_results'): number => (db.prepare(`SELECT coalesce(max(id), 0) AS id FROM ${table}`).get() as { id: number }).id;

  return {
    playing: () => {
      const { online } = db.prepare('SELECT count(*) AS online FROM accounts WHERE presence_at >= ? AND blocked = 0').get(now() - ONLINE_TIME) as { online: number };
      const match = readMatchStatus(db);
      if (!match || now() - match.at > STATUS_STALE) return { online, lobbies: [], matches: [] };
      return {
        online,
        lobbies: match.status.lobbies
          .filter((lobby) => lobby.public && lobby.members.length < LOBBY_SIZE)
          .map(({ code, district, members, closesAt }) => ({ code, mode: modeOf(district), place: placeOf(district), members: members.length, ...(closesAt ? { closesAt } : {}) })),
        matches: match.status.matches
          .filter(({ phase }) => phase !== 'over')
          .map(({ code, public: open, district, wave, land, players }) => ({
            code: open ? code : null,
            mode: modeOf(district),
            place: placeOf(district),
            players: players.filter(({ left }) => left === null).length,
            at: district === EXPEDITION_PLACE ? `Kraina ${wave}${land ? ` (${land})` : ''}` : `Fala ${wave}`,
          })),
      };
    },
    openLobby: async (mode) => {
      const district = mode === 'wyprawa' ? EXPEDITION_PLACE : FIRST_DISTRICT;
      const id = requests.ask(district);
      for (let tries = 0; tries < ANSWER.tries; tries++) {
        await new Promise((resolve) => setTimeout(resolve, ANSWER.every));
        const code = requests.answerTo(id);
        // An open one it chose may be in another Dzielnica: the next look at the server says so.
        if (code !== null) return { code, place: placeOf(district) };
      }
      return null;
    },
    last: () => ({ fale: lastOf('fale_results'), runs: lastOf('run_results') }),
    records: (after) => {
      const rows = db.prepare('SELECT id, district, players, wave, time, nicks, balance FROM fale_results WHERE id > ? ORDER BY id').all(after) as { id: number; district: string; players: number; wave: number; time: number; nicks: string; balance: number }[];
      const found = rows.flatMap(({ id, district, players, wave, time, nicks, balance }): FaleRecord[] => {
        const before = db.prepare('SELECT wave, time FROM fale_results WHERE district = ? AND players = ? AND balance = ? AND id < ? ORDER BY wave DESC, time LIMIT 1').get(district, players, balance, id) as { wave: number; time: number } | undefined;
        if (before ? wave < before.wave || (wave === before.wave && time >= before.time) || wave === 0 : wave < FIRST_RECORD) return [];
        return [{ id, place: districtName(district), players, nicks: JSON.parse(nicks) as string[], wave, time, before: before ? { ...before } : null }];
      });
      return lastOfEach(found, ({ place, players }) => `${place} ${players}`);
    },
    runRecords: (after) => {
      const rows = db.prepare('SELECT id, players, completed, reached, won, nicks, season FROM run_results WHERE completed > 0 AND id > ? ORDER BY id').all(after) as { id: number; players: number; completed: number; reached: number; won: number; nicks: string; season: number }[];
      const found = rows.flatMap(({ id, players, completed, reached, won, nicks, season }) => {
        const before = db.prepare('SELECT completed, reached FROM run_results WHERE completed > 0 AND players = ? AND season = ? AND id < ? ORDER BY completed DESC, reached LIMIT 1').get(players, season, id) as { completed: number; reached: number } | undefined;
        if (before && (completed < before.completed || (completed === before.completed && reached >= before.reached))) return [];
        return [{ won, record: { id, players, nicks: JSON.parse(nicks) as string[], completed, reached, before: before ? { ...before } : null } }];
      });
      return lastOfEach(found, ({ record }) => String(record.players)).filter(({ won }) => won === 0).map(({ record }) => record);
    },
    victories: (after) => {
      const rows = db.prepare('SELECT id, players, time, nicks, season, completed FROM run_results WHERE won = 1 AND id > ? ORDER BY id').all(after) as { id: number; players: number; time: number; nicks: string; season: number; completed: number }[];
      const count = (sql: string, ...values: number[]): number => (db.prepare(`SELECT count(*) AS n FROM run_results WHERE won = 1 AND ${sql}`).get(...values) as { n: number }).n;
      return rows.map(({ id, players, time, nicks, season, completed }) => ({
        id,
        players,
        time,
        nicks: JSON.parse(nicks) as string[],
        first: count('id < ?', id) === 0,
        // As in the Ranking: only in the first Pętla.
        fastest: completed === EXPEDITION.stages && count('id < ? AND players = ? AND season = ? AND completed = ? AND time <= ?', id, players, season, EXPEDITION.stages, time) === 0,
      }));
    },
  };
}
