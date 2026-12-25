/**
 * How much a Mecz sends, for the chapter „Sieć” of docs/Wyprawa-multiplayer.md: bots play it, every snapshot is
 * deflated as the socket of server/matches.ts does it (level 3, one window for the whole connection, from 256 B).
 *
 *   node tools/network-measure.ts [--mode wyprawa|fale] [--players 4] [--minutes 5] [--from 0] [--seed 1]
 *
 * `--from` starts a Wyprawa that many Krainy later, with the time and Znaleziska of one so far. The bots of a Wyprawa
 * cannot die here; in Fale nobody plays, so there the vampires come and stay, which is the most Fale send.
 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { constants, createDeflateRaw, type DeflateRaw } from 'node:zlib';
import { createBalanceStore } from '../server/balance.ts';
import type { Contest } from '../server/contest.ts';
import { openDatabase } from '../server/db.ts';
import { createExpeditionStore } from '../server/expedition.ts';
import { ExpeditionContest } from '../server/expeditionContest.ts';
import { createFaleStore } from '../server/fale.ts';
import { FaleContest } from '../server/faleContest.ts';
import { readLands } from '../server/lands.ts';
import { createTallyStore } from '../server/tally.ts';
import { validateDistrict } from '../src/district/validate.ts';
import { FIND_IDS } from '../src/sim/expedition/finds.ts';
import { giveLoot } from '../src/sim/expedition/loot.ts';
import { travel } from '../src/sim/expedition/run.ts';
import { waysOf } from '../src/sim/expedition/state.ts';
import { NO_INPUT, type PlayerInput } from '../src/sim/player.ts';
import { parseWaves } from '../src/sim/waves.ts';
import { Bot } from './expedition-bot.ts';
import { PUBLIC_DIR } from './lib.ts';

const args = process.argv.slice(2);
const text = (name: string, fallback: string): string => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1]! : fallback);
const [players, minutes, from, seed] = [Number(text('players', '4')), Number(text('minutes', '5')), Number(text('from', '0')), Number(text('seed', '1'))];
const mode = text('mode', 'wyprawa');
/** A frame of WebSocket, TCP and IP around every message, about. */
const ENVELOPE = 4 + 52;

const nicks = Array.from({ length: players }, (_, at) => `Gracz ${at + 1}`);
const db: DatabaseSync = openDatabase(':memory:');
const common = { seed, nicks, classes: nicks.map(() => 'basic' as const), numbers: 'pomiar', now: Date.now };

function fale(): { contest: Contest; inputs: () => PlayerInput[] } {
  const { district } = validateDistrict(JSON.parse(readFileSync(`${PUBLIC_DIR}districts/bazar.json`, 'utf8')));
  const contest = new FaleContest({ ...common, district: district!, waves: parseWaves(JSON.parse(readFileSync(`${PUBLIC_DIR}waves/waves.json`, 'utf8'))), fale: createFaleStore(db), balance: createBalanceStore(db) });
  return {
    contest,
    inputs: () => {
      for (const player of contest.match.players) player.hearts = 3;
      return nicks.map((_, at) => ({ ...NO_INPUT, direction: Math.floor(contest.frame / 90 + at) % 2 ? 1 : -1 }));
    },
  };
}

function wyprawa(): { contest: Contest; inputs: () => PlayerInput[] } {
  const contest = new ExpeditionContest({ ...common, lands: [...readLands(PUBLIC_DIR).lands.values()], store: createExpeditionStore(db), tallies: createTallyStore(db) });
  const { run } = contest;
  // As the match server does at its start.
  for (const land of run.lands) waysOf(land);
  for (let at = 0; at < from; at++) {
    run.time += 5.5 * 60_000;
    travel(run);
    nicks.forEach((_, player) => {
      for (let count = 0; count < 5; count++) giveLoot(run, player, FIND_IDS[(at * 5 + count + player * 3) % FIND_IDS.length]!);
    });
  }
  const bots = nicks.map((_, at) => new Bot(at));
  return {
    contest,
    inputs: () => {
      for (const player of run.players) player.hearts = player.maxHearts;
      return bots.map((bot) => bot.input(run));
    },
  };
}

const { contest, inputs } = mode === 'fale' ? fale() : wyprawa();
/** The sizes of what this seat's socket sends, message by message. */
const deflaters: DeflateRaw[] = nicks.map(() => createDeflateRaw({ level: 3 }));
const deflated = (deflater: DeflateRaw, message: string): Promise<number> =>
  new Promise((done) => {
    let size = 0;
    const count = (chunk: Buffer): void => void (size += chunk.length);
    deflater.on('data', count);
    deflater.write(message);
    deflater.flush(constants.Z_SYNC_FLUSH, () => {
      deflater.off('data', count);
      // The socket leaves out the last 4 bytes of every flush.
      done(size - 4);
    });
  });

const steps = minutes * 60 * 60;
const raw: number[] = [];
const packed: number[] = [];
const seconds: number[] = [];
const times: number[] = [];
let writing = 0;
for (let at = 0; at < steps && !contest.over; at++) {
  const given = inputs();
  const began = performance.now();
  contest.step(given, []);
  times.push(performance.now() - began);
  if (at % 3 !== 0) continue;
  const before = performance.now();
  const messages = nicks.map((_, seat) => contest.snapshot(seat, at));
  writing += performance.now() - before;
  const sizes = await Promise.all(messages.map((message, seat) => (Buffer.byteLength(message) < 256 ? Buffer.byteLength(message) : deflated(deflaters[seat]!, message))));
  raw.push(...messages.map((message) => Buffer.byteLength(message)));
  packed.push(...sizes);
  const second = Math.floor(at / 60);
  sizes.forEach((size, seat) => (seconds[second * players + seat] = (seconds[second * players + seat] ?? 0) + size + ENVELOPE));
}

const mean = (list: number[]): number => list.reduce((sum, one) => sum + one, 0) / list.length;
const part = (list: number[], of: number): number => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * of))]!;
const kb = (bytes: number): string => (bytes / 1024).toFixed(1);
console.log(
  `${mode}, graczy ${players}${from > 0 ? `, od Krainy ${from + 1}` : ''}: ` +
    `do gracza śr. ${kb(mean(seconds))} KB/s, 95% sekund ≤ ${kb(part(seconds, 0.95))}, najwięcej ${kb(Math.max(...seconds))} KB/s · ` +
    `paczka śr. ${Math.round(mean(packed))} B, 99% ≤ ${Math.round(part(packed, 0.99))}, największa ${kb(Math.max(...packed))} KB (przed kompresją śr. ${Math.round(mean(raw))} B, ${kb(Math.max(...raw))} KB) · ` +
    `krok śr. ${mean(times).toFixed(2)} ms, 99% ≤ ${part(times, 0.99).toFixed(2)}, najdłuższy ${Math.max(...times).toFixed(1)} ms · snapshoty ${((writing / steps) * 3).toFixed(2)} ms`,
);
for (const deflater of deflaters) deflater.close();
