import { randomInt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { WebSocketServer, type WebSocket } from 'ws';
import { MATCH } from '../src/config/gameplay.ts';
import type { District } from '../src/district/types.ts';
import { validateDistrict } from '../src/district/validate.ts';
import { createMatch, stepMatch, type Match, type MatchCommand, type MatchEvent } from '../src/sim/match.ts';
import { NO_INPUT, type PlayerInput } from '../src/sim/player.ts';
import { MATCH_PATH, parseClientMessage, PROTOCOL_VERSION, viewOf, type ServerMessage } from '../src/sim/protocol.ts';
import { parseWaves, type WaveDefinition } from '../src/sim/waves.ts';
import { signedIn } from './sessions.ts';

export interface MatchServerOptions {
  /** Holds districts/ and waves/waves.json. */
  publicDir: string;
  /** Steps between two snapshots: 3 is 20 a second. */
  snapshotEvery?: number;
  /** Off in tests, which call `step` themselves. */
  clock?: boolean;
}

interface Account {
  id: number;
  nick: string;
}

interface Seat {
  socket: WebSocket;
  account: Account;
  input: PlayerInput;
  /** The last input frame used. */
  ack: number;
  commands: MatchCommand['type'][];
}

interface Running {
  match: Match;
  seats: Seat[];
  /** Events since the last snapshot. */
  events: MatchEvent[];
}

export interface MatchServer {
  server: Server;
  readonly running: ReadonlySet<Running>;
  /** One step of every match. */
  step(): void;
  close(): void;
}

const DISTRICT_ID = /^[a-z0-9-]{1,40}$/;
/** After a long stall the matches slow down instead of running many steps at once. */
const MAX_STEPS = 5;

const send = (socket: WebSocket, message: ServerMessage): void => {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
};

/** The match process of Fale (ADR 0005): every match in memory, stepped 60 times a second. */
export function createMatchServer(db: DatabaseSync, { publicDir, snapshotEvery = 3, clock = true }: MatchServerOptions): MatchServer {
  const waves: readonly WaveDefinition[] = parseWaves(JSON.parse(readFileSync(`${publicDir}waves/waves.json`, 'utf8')));
  const districts = new Map<string, District>();
  const running = new Set<Running>();

  /** A Dzielnica from the game's files, only when it is valid. */
  const districtOf = (id: string): District | null => {
    if (!DISTRICT_ID.test(id)) return null;
    const cached = districts.get(id);
    if (cached) return cached;
    const path = `${publicDir}districts/${id}.json`;
    if (!existsSync(path)) return null;
    let input: unknown;
    try {
      input = JSON.parse(readFileSync(path, 'utf8'));
    } catch {
      return null;
    }
    const { district, errors } = validateDistrict(input);
    if (!district || errors.length > 0) return null;
    districts.set(id, district);
    return district;
  };

  const end = (game: Running): void => {
    running.delete(game);
  };

  const snapshot = (game: Running): void => {
    const view = viewOf(game.match);
    for (const seat of game.seats) send(seat.socket, { type: 'snapshot', ack: seat.ack, view, events: game.events });
    game.events = [];
  };

  const step = (): void => {
    for (const game of running) {
      const { match, seats } = game;
      const commands = seats.flatMap((seat, player) => seat.commands.splice(0).map((type): MatchCommand => ({ player, type })));
      stepMatch(match, seats.map(({ input }) => input), commands);
      game.events.push(...match.events);
      if (match.phase === 'over') {
        snapshot(game);
        end(game);
      } else if (match.frame % snapshotEvery === 0) {
        snapshot(game);
      }
    }
  };

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  const play = (socket: WebSocket, account: Account): void => {
    let seat: Seat | null = null;
    socket.on('message', (data) => {
      const message = parseClientMessage(String(data));
      if (!message) {
        send(socket, { type: 'error', code: 'bad-message' });
        return;
      }
      if (message.type === 'hello') {
        if (message.version !== PROTOCOL_VERSION) {
          send(socket, { type: 'update' });
          socket.close();
          return;
        }
        if (seat && [...running].some((game) => game.seats.includes(seat!))) {
          send(socket, { type: 'error', code: 'in-match' });
          return;
        }
        const district = districtOf(message.district);
        if (!district) {
          send(socket, { type: 'error', code: 'no-district' });
          return;
        }
        // One match at a time: one begun in another tab ends.
        for (const game of running) if (game.seats.some((other) => other.account.id === account.id)) end(game);
        seat = { socket, account, input: NO_INPUT, ack: 0, commands: [] };
        const match = createMatch({ district, waves, seed: randomInt(2 ** 31), nicks: [account.nick] });
        const game: Running = { match, seats: [seat], events: [] };
        running.add(game);
        send(socket, { type: 'welcome', you: 0, district: district.id, stepMs: MATCH.stepMs });
        snapshot(game);
        return;
      }
      if (!seat) return;
      if (message.type === 'input') {
        // Late or repeated inputs change nothing.
        if (message.frame <= seat.ack) return;
        const { direction, jump, dash, breath } = message;
        seat.input = { direction, jump, dash, breath };
        seat.ack = message.frame;
      } else {
        seat.commands.push(message.type);
      }
    });
    socket.on('close', () => {
      // Alone in the match: it ends with her. Coming back (§11.4) is for later.
      for (const game of running) if (game.seats.some((other) => other.socket === socket)) end(game);
    });
  };

  const server = createServer((request, response) => {
    if (request.url === `${MATCH_PATH}/health`) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ ok: true, matches: running.size }));
      return;
    }
    response.writeHead(404).end();
  });

  server.on('upgrade', (request, socket, head) => {
    const account = request.url === MATCH_PATH ? signedIn(db, request.headers.cookie) : null;
    if (!account) {
      socket.end(`HTTP/1.1 ${request.url === MATCH_PATH ? '401 Unauthorized' : '404 Not Found'}\r\nConnection: close\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => play(ws, account));
  });

  let timer: NodeJS.Timeout | null = null;
  if (clock) {
    let last = performance.now();
    let behind = 0;
    timer = setInterval(() => {
      const now = performance.now();
      behind = Math.min(behind + now - last, MAX_STEPS * MATCH.stepMs);
      last = now;
      while (behind >= MATCH.stepMs) {
        behind -= MATCH.stepMs;
        step();
      }
    }, 4);
  }

  return {
    server,
    running,
    step,
    close: () => {
      if (timer) clearInterval(timer);
      for (const client of wss.clients) client.terminate();
      running.clear();
      server.close();
    },
  };
}
