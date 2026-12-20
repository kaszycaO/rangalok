import { randomInt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { WebSocketServer, type WebSocket } from 'ws';
import { DISCONNECT, MATCH } from '../src/config/gameplay.ts';
import type { District } from '../src/district/types.ts';
import { validateDistrict } from '../src/district/validate.ts';
import { InputQueue } from '../src/sim/inputs.ts';
import { createMatch, earnedClasses, featsOf, MAX_LAG, stepMatch, type Match, type MatchCommand, type MatchEvent } from '../src/sim/match.ts';
import { characterData } from '../src/sim/player.ts';
import { MATCH_PATH, parseClientMessage, PROTOCOL_VERSION, shopOf, viewOf, type ClientMessage, type ServerMessage } from '../src/sim/protocol.ts';
import { DEFAULT_CLASS, type ClassId, type EarnedClass } from '../src/sim/classes.ts';
import { BalanceTally } from '../src/sim/balance.ts';
import { parseWaves, type WaveDefinition } from '../src/sim/waves.ts';
import { Lobbies, type Lobby } from './lobbies.ts';
import { createBalanceStore, numbersVersion } from './balance.ts';
import { createFaleStore, type TeamResult } from './fale.ts';
import { prepareFriends } from './friends.ts';
import { bestUpgrade, type MatchSummary } from '../src/sim/ranking.ts';
import { characterItem, DEFAULT_LOOK, readyOf, type Look } from '../src/sim/looks.ts';
import { signedIn } from './sessions.ts';
import { processStatus } from './status.ts';
import type { MatchProcessStatus } from '../src/sim/serverStatus.ts';
import type { Signal } from '../src/sim/signals.ts';

export interface MatchServerOptions {
  /** Holds districts/ and waves/waves.json. */
  publicDir: string;
  /** Steps between two snapshots: 3 is 20 a second. */
  snapshotEvery?: number;
  /** Off in tests, which call `step` themselves. */
  clock?: boolean;
  /** For tests: the time of Szybka gra. */
  now?: () => number;
}

interface Account {
  id: number;
  nick: string;
}

/** One open socket of a signed-in account. */
interface Client {
  socket: WebSocket;
  account: Account;
  greeted: boolean;
  /** Her Postać (§2), as she last chose it. */
  look: Look;
  /** Her Klasa (§17), as she last chose it. */
  classId: ClassId;
  /** Round trip, smoothed, in ms; 0 before the first pong. */
  rtt: number;
  /** What the Poczekalnia was last told of it, so a small change does not redraw everyone's screen. */
  toldRtt: number;
  /** When it last said anything: in a Mecz it answers a ping every second. */
  heardAt: number;
  /** As it came with the socket: checked again now and then, for a session that has ended meanwhile. */
  cookie: string | undefined;
}

/** A player's place in a running Mecz; the client is gone while she is disconnected. */
interface Seat {
  client: Client | null;
  account: Account;
  look: Look;
  inputs: InputQueue;
  commands: SeatCommand[];
  /** Round trip, smoothed, in ms. */
  rtt: number;
}

type SeatCommand =
  | { type: 'ready' | 'reroll' | 'gamble' | 'pause' | 'resume' }
  /** From the server itself, never from a client (§11.4). */
  | { type: 'away' | 'back' | 'quit' }
  | ({ type: 'signal' } & Signal)
  | { type: 'buy'; item: 'garlic' | 'onion' | 'soup' | 'red' }
  | { type: 'buy'; item: 'card'; card: number };

interface Running {
  lobby: Lobby<Client>;
  match: Match;
  seats: Seat[];
  /** Events since the last snapshot. */
  events: MatchEvent[];
  startedAt: number;
  /** With the inputs it replays the match: logged when it fails. */
  seed: number;
  /** For balancing the game, without a word of who played (§18). */
  tally: BalanceTally;
}

export interface MatchServer {
  server: Server;
  readonly running: ReadonlyMap<Lobby<Client>, Running>;
  readonly lobbies: Lobbies<Client>;
  /** One step of every match. */
  step(): void;
  /** What the admin panel shows of this process. */
  status(): MatchProcessStatus;
  close(): void;
}

const DISTRICT_ID = /^[a-z0-9-]{1,40}$/;
/** After a long stall the matches slow down instead of running many steps at once. */
const MAX_STEPS = 5;
/** Messages that go to the Mecz as commands of her seat. */
const MATCH_COMMANDS = new Set<string>(['ready', 'signal', 'buy', 'reroll', 'gamble', 'pause', 'resume']);
/** Steps between two pings, for the ping of every player (§11.1). */
const PING_EVERY = 60;
/** Steps between two checks of the sessions of open sockets: a minute. */
const SESSIONS_EVERY = 60 * 60;

const send = (socket: WebSocket, message: ServerMessage): void => {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
};

/** The match process of Fale (ADR 0006): Poczekalnie and every Mecz in memory, stepped 60 times a second. */
export function createMatchServer(db: DatabaseSync, { publicDir, snapshotEvery = 3, clock = true, now = Date.now }: MatchServerOptions): MatchServer {
  const waves: readonly WaveDefinition[] = parseWaves(JSON.parse(readFileSync(`${publicDir}waves/waves.json`, 'utf8')));
  const junkPath = `${publicDir}waves/junk.json`;
  const junk = existsSync(junkPath) ? (JSON.parse(readFileSync(junkPath, 'utf8')) as { items: { name: string }[] }).items.map(({ name }) => name) : undefined;
  const districts = new Map<string, District>();
  const running = new Map<Lobby<Client>, Running>();
  const lobbies = new Lobbies<Client>({ random: (below) => randomInt(below), now });
  const fale = createFaleStore(db);
  const balance = createBalanceStore(db);
  const numbers = numbersVersion(waves);
  balance.begin(numbers, now());
  prepareFriends(db);
  const tagOf = (account: number): string | null => {
    const row = db.prepare('SELECT nick, tag FROM accounts WHERE id = ?').get(account) as { nick: string; tag: number | null } | undefined;
    return row?.tag ? `${row.nick}#${row.tag}` : null;
  };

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

  const rttOf = (client: Client): number | null => (client.rtt > 0 ? Math.round(client.rtt) : null);
  const tell = (lobby: Lobby<Client>): void => {
    for (const member of lobby.members) {
      member.connection.toldRtt = member.connection.rtt;
    }
    for (const member of lobby.members) send(member.connection.socket, { type: 'lobby', lobby: lobbies.view(lobby, member.id, rttOf) });
  };

  const begin = (lobby: Lobby<Client>): void => {
    const district = districtOf(lobby.district)!;
    const nicks = lobby.members.map(({ nick }) => nick);
    const seed = randomInt(2 ** 31);
    const match = createMatch({ district, waves, seed, nicks, classes: lobby.members.map(({ classId }) => classId), ...(junk ? { junk } : {}) });
    const seats = lobby.members.map(({ connection, look }): Seat => ({ client: connection, account: connection.account, look, inputs: new InputQueue(), commands: [], rtt: 0 }));
    const looks = seats.map(({ look }) => look);
    const game: Running = { lobby, match, seats, events: [], startedAt: now(), seed, tally: new BalanceTally(seats.length) };
    for (const seat of seats) seat.client!.heardAt = now();
    running.set(lobby, game);
    tell(lobby);
    seats.forEach((seat, you) => send(seat.client!.socket, { type: 'welcome', you, district: district.id, stepMs: MATCH.stepMs, nicks, looks }));
    snapshot(game);
  };

  /** The Ranking and statistics take the result only from here (§14.1), then everyone sees the summary. */
  const finish = (game: Running, over: Extract<MatchEvent, { type: 'over' }>): void => {
    const { match, seats, lobby } = game;
    const earned = match.players.map(earnedClasses);
    const result: TeamResult = {
      district: lobby.district,
      players: seats.length,
      wave: over.wave,
      time: over.time,
      points: over.points,
      at: now(),
      members: seats.map(({ account }, index) => {
        const { kills, revives, downs, upgrades } = match.players[index]!;
        return { id: account.id, nick: account.nick, kills, revives, downs, upgrades, feats: featsOf(match, index, over.wave), classes: earned[index]! };
      }),
    };
    let standings: MatchSummary['standings'] = null;
    let fresh: EarnedClass[][] = seats.map(() => []);
    try {
      const had = seats.map(({ account }) => fale.classesOf(account.id));
      standings = fale.save(result);
      fresh = earned.map((classes, index) => classes.filter((id) => !had[index]!.includes(id)));
    } catch (error) {
      console.error('Fale: the result was not saved', error);
    }
    try {
      const numbersOf = game.tally.result(match, over.wave);
      if (numbersOf) balance.save(numbers, numbersOf, now());
    } catch (error) {
      console.error('Fale: the numbers for balance were not saved', error);
    }
    const summary: MatchSummary = {
      wave: over.wave,
      time: over.time,
      points: over.points,
      standings,
      players: match.players.map(({ nick, kills, revives, downs, earned, upgrades, left }, index) => ({ nick, kills, revives, downs, earned, best: bestUpgrade(upgrades), left, tag: tagOf(seats[index]!.account.id), feats: featsOf(match, index, over.wave), classes: fresh[index]! })),
    };
    for (const seat of seats) if (seat.client) send(seat.client.socket, { type: 'result', summary });
  };

  const end = (game: Running): void => {
    running.delete(game.lobby);
    // No match to come back to: the disconnected lose their place.
    for (const seat of game.seats) if (!seat.client) leaveLobby(game.lobby, seat.account.id);
    lobbies.finish(game.lobby);
    tell(game.lobby);
  };

  const snapshot = (game: Running): void => {
    // The same for the whole team: written once, not once a player.
    const shared = `"view":${JSON.stringify(viewOf(game.match))},"events":${JSON.stringify(game.events)}`;
    game.seats.forEach((seat, index) => {
      const socket = seat.client?.socket;
      if (!socket || socket.readyState !== socket.OPEN) return;
      const player = game.match.players[index]!;
      const me = player.state === 'out' ? null : characterData(player);
      // In a Fala for Dadi's price, who sells then too (§7.1).
      const shop = game.match.phase === 'break' || game.match.phase === 'wave' ? shopOf(game.match, player) : null;
      // As send() would write { type: 'snapshot', ack, view, events, me, shop }.
      socket.send(`{"type":"snapshot","ack":${JSON.stringify(seat.inputs.ack)},${shared},"me":${JSON.stringify(me)},"shop":${JSON.stringify(shop)}}`);
    });
    game.events = [];
  };

  /**
   * A fault in one Mecz must not take the others down: it alone stops, without a result (its state may be wrong),
   * and its players are back in the Poczekalnia. The seed and the step let a test play it again.
   */
  const abort = (lobby: Lobby<Client>, error: unknown): void => {
    const game = running.get(lobby);
    console.error(`Fale: the Mecz ${lobby.code} stopped by an error`, game ? { seed: game.seed, frame: game.match.frame, district: lobby.district } : { starting: true }, error);
    try {
      const told = new Set([...lobby.members.map(({ connection }) => connection), ...(game?.seats ?? []).map(({ client }) => client)]);
      for (const client of told) if (client) send(client.socket, { type: 'aborted' });
      if (game) end(game);
      else {
        lobbies.finish(lobby);
        tell(lobby);
      }
    } catch (again) {
      // Whatever is left of it must not stay to fail at every step.
      running.delete(lobby);
      console.error(`Fale: the Mecz ${lobby.code} could not be ended cleanly`, again);
    }
  };

  const stepGame = (game: Running): void => {
    const { match, seats } = game;
    const commands = seats.flatMap((seat, player) => seat.commands.splice(0).map((command) => ({ ...command, player }) as MatchCommand));
    stepMatch(match, seats.map(({ inputs }) => inputs.next()), commands);
    game.events.push(...match.events);
    game.tally.add(match.wave, match.events);
    // Not back within the minute: her place in the Poczekalnia goes too.
    for (const event of match.events) if (event.type === 'gone' && !seats[event.player]!.client) leaveLobby(game.lobby, seats[event.player]!.account.id);
    if (match.phase === 'over') {
      snapshot(game);
      const over = match.events.find((event) => event.type === 'over');
      if (over) finish(game, over);
      end(game);
      return;
    }
    if (match.frame % snapshotEvery === 0) snapshot(game);
    if (match.frame % PING_EVERY === 0) {
      for (const seat of seats) {
        if (!seat.client) continue;
        // Silent too long: a dead line (a phone that changed networks). Closed, she is away and may come back (§11.4).
        if (now() - seat.client.heardAt > DISCONNECT.silent) seat.client.socket.terminate();
        else send(seat.client.socket, { type: 'ping', time: now() });
      }
    }
  };

  /** Every greeted or not, with its socket open. */
  const clients = new Set<Client>();

  /** A blocked account, or one signed out meanwhile, plays no longer: its socket closes, and it cannot come back. */
  const checkSessions = (): void => {
    try {
      for (const client of clients) if (!signedIn(db, client.cookie)) client.socket.close();
    } catch (error) {
      console.error('Fale: the sessions were not checked', error);
    }
  };

  let lobbyFrame = 0;
  const step = (): void => {
    for (const lobby of lobbies.due()) {
      try {
        begin(lobby);
      } catch (error) {
        abort(lobby, error);
      }
    }
    // The Poczekalnia shows everyone's ping (canvas: Poczekalnia).
    lobbyFrame++;
    if (lobbyFrame % PING_EVERY === 0) {
      for (const lobby of lobbies.all) if (!lobby.playing) for (const { connection } of lobby.members) send(connection.socket, { type: 'ping', time: now() });
    }
    if (lobbyFrame % SESSIONS_EVERY === 0) checkSessions();
    for (const game of [...running.values()]) {
      try {
        stepGame(game);
      } catch (error) {
        abort(game.lobby, error);
      }
    }
  };

  /** Where a client sits in a running Mecz. */
  const seatOf = (client: Client): { game: Running; seat: Seat; index: number } | null => {
    for (const game of running.values()) {
      const index = game.seats.findIndex((seat) => seat.client === client);
      if (index >= 0) return { game, seat: game.seats[index]!, index };
    }
    return null;
  };

  /** A ready character bought or given for a Fala must be in her account (§2.2); the story's are not checked. */
  const mayWear = (account: number, look: Look): boolean => {
    if (look.kind !== 'ready') return true;
    const { unlock } = readyOf(look.id);
    if (unlock.kind === 'story') return true;
    // A Kamień milowy is proven by her own statistics too (§15.1).
    if (unlock.kind === 'milestone' && Math.max(0, ...Object.values(fale.stats(account).best)) >= unlock.wave) return true;
    const row = db.prepare('SELECT state FROM accounts WHERE id = ?').get(account) as { state: string } | undefined;
    try {
      const owned = (JSON.parse(row?.state ?? '{}') as { room?: { owned?: unknown } }).room?.owned;
      return Array.isArray(owned) && owned.includes(characterItem(look.id));
    } catch {
      return false;
    }
  };

  /** The Podstawowa is everyone's, the others must be earned (§17.4). */
  const mayPlay = (account: number, classId: ClassId): boolean => classId === DEFAULT_CLASS || (fale.classesOf(account) as ClassId[]).includes(classId);

  const leaveLobby = (lobby: Lobby<Client>, account: number): void => {
    if (lobbies.of(account) !== lobby) return;
    lobbies.leave(account);
    tell(lobby);
  };

  /** Out of the Poczekalnia, and out of its Mecz for good: the place stays empty (§11.4). */
  const leave = (client: Client): void => {
    const place = seatOf(client);
    if (place) {
      place.seat.client = null;
      place.seat.commands = [{ type: 'quit' }];
    }
    const lobby = lobbies.of(client.account.id);
    if (!lobby || !lobby.members.some(({ connection }) => connection === client)) return;
    leaveLobby(lobby, client.account.id);
  };

  /** The line is gone: in a Mecz she has a minute to come back, anywhere else she leaves (§11.4). */
  const drop = (client: Client): void => {
    const place = seatOf(client);
    if (!place || place.game.match.players[place.index]!.left !== null) {
      leave(client);
      return;
    }
    place.seat.client = null;
    place.seat.commands = [{ type: 'away' }];
  };

  /**
   * Back within the minute: her seat, the whole state, and a moment of safety (§11.4). A seat still held by another
   * socket of hers is taken over: after a change of network the old one may not have been seen to close yet.
   */
  const rejoin = (client: Client): boolean => {
    for (const game of running.values()) {
      const index = game.seats.findIndex((seat) => seat.account.id === client.account.id);
      const seat = game.seats[index];
      if (!seat || seat.client === client || game.match.players[index]!.left !== null) continue;
      const old = seat.client;
      if (old) {
        seat.client = null;
        send(old.socket, { type: 'left', reason: 'elsewhere' });
        // Not terminate(): the message is still being compressed. A dead line is cut by ws itself after 30 s.
        old.socket.close();
      }
      client.heardAt = now();
      seat.client = client;
      seat.inputs = new InputQueue();
      seat.commands = [{ type: 'back' }];
      seat.rtt = 0;
      const member = game.lobby.members.find(({ id }) => id === client.account.id);
      if (member) member.connection = client;
      const nicks = game.match.players.map(({ nick }) => nick);
      send(client.socket, { type: 'welcome', you: index, district: game.lobby.district, stepMs: MATCH.stepMs, nicks, looks: game.seats.map(({ look }) => look) });
      snapshot(game);
      return true;
    }
    return false;
  };

  /** One account in one Poczekalnia at a time: one in another tab is left. */
  const takeOver = (client: Client): void => {
    const lobby = lobbies.of(client.account.id);
    const old = lobby?.members.find(({ id }) => id === client.account.id)?.connection;
    if (!old || old === client) return;
    send(old.socket, { type: 'left', reason: 'elsewhere' });
    leave(old);
  };

  const lobbyMessage = (client: Client, message: Exclude<ClientMessage, { type: 'hello' | 'input' | 'pong' | SeatCommand['type'] }>): void => {
    const { account } = client;
    const member = { id: account.id, nick: account.nick, tag: tagOf(account.id), look: client.look, classId: client.classId, connection: client };
    const error = (code: Extract<ServerMessage, { type: 'error' }>['code']): void => send(client.socket, { type: 'error', code });
    switch (message.type) {
      case 'create':
      case 'quick': {
        if (!districtOf(message.district)) return error('no-district');
        takeOver(client);
        leave(client);
        const lobby = message.type === 'create' ? lobbies.create(member, message.district, message.public) : lobbies.quick(member, message.district);
        tell(lobby);
        return;
      }
      case 'join': {
        takeOver(client);
        const before = lobbies.of(account.id);
        const result = lobbies.join(member, message.code);
        if ('error' in result) return error(result.error);
        if (before && before !== result.lobby) tell(before);
        tell(result.lobby);
        return;
      }
      case 'lobbyReady': {
        const lobby = lobbies.setReady(account.id, message.ready);
        if (lobby) tell(lobby);
        return;
      }
      case 'settings': {
        if (message.district !== undefined && !districtOf(message.district)) return error('no-district');
        const result = lobbies.settings(account.id, message);
        if ('error' in result) return error(result.error);
        tell(result.lobby);
        return;
      }
      case 'kick': {
        const result = lobbies.kick(account.id, message.player);
        if ('error' in result) return error(result.error);
        if (result.kicked) send(result.kicked.connection.socket, { type: 'left', reason: 'kicked' });
        tell(result.lobby);
        return;
      }
      case 'start': {
        const result = lobbies.start(account.id);
        if ('error' in result) return error(result.error);
        try {
          begin(result.lobby);
        } catch (fault) {
          abort(result.lobby, fault);
        }
        return;
      }
      case 'leave':
        leave(client);
        send(client.socket, { type: 'left', reason: 'left' });
        return;
      case 'look': {
        if (!mayWear(account.id, message.look)) return error('no-look');
        client.look = message.look;
        const lobby = lobbies.setLook(account.id, message.look);
        if (lobby) tell(lobby);
        return;
      }
      case 'class': {
        if (!mayPlay(account.id, message.classId)) return error('no-class');
        client.classId = message.classId;
        const lobby = lobbies.setClass(account.id, message.classId);
        if (lobby) tell(lobby);
        return;
      }
    }
  };

  // Snapshots are JSON much like the one before: compressed, with the dictionary kept between them, a phone
  // downloads several times less (about 54 KB/s a player without it). Short messages are not worth it.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: { threshold: 256, zlibDeflateOptions: { level: 3 } } });

  const play = (socket: WebSocket, account: Account, cookie: string | undefined): void => {
    const client: Client = { socket, account, greeted: false, look: DEFAULT_LOOK, classId: DEFAULT_CLASS, rtt: 0, toldRtt: 0, heardAt: now(), cookie };
    clients.add(client);
    const receive = (message: ClientMessage): void => {
      if (message.type === 'hello') {
        if (message.version !== PROTOCOL_VERSION) {
          send(socket, { type: 'update' });
          socket.close();
          return;
        }
        client.greeted = true;
        send(socket, { type: 'hi' });
        rejoin(client);
        return;
      }
      if (!client.greeted) return;
      if (message.type === 'pong') {
        const rtt = Math.max(0, now() - message.time);
        client.rtt = client.rtt === 0 ? rtt : client.rtt * 0.7 + rtt * 0.3;
        const lobby = lobbies.of(client.account.id);
        if (lobby && !lobby.playing && (client.toldRtt === 0 || Math.abs(client.rtt - client.toldRtt) >= 15)) tell(lobby);
      }
      if (message.type === 'input' || message.type === 'pong' || MATCH_COMMANDS.has(message.type)) {
        const place = seatOf(client);
        if (!place) return;
        const { seat, game, index } = place;
        if (message.type === 'input') {
          const { direction, jump, dash, breath, interact, vanish, swap } = message;
          seat.inputs.push(message.frame, { direction, jump, dash, breath, interact, vanish: vanish ?? false, swap: swap ?? false });
        } else if (message.type !== 'pong') {
          seat.commands.push(message as SeatCommand);
        } else {
          const rtt = Math.max(0, now() - message.time);
          seat.rtt = seat.rtt === 0 ? rtt : seat.rtt * 0.7 + rtt * 0.3;
          game.match.players[index]!.lag = Math.min(MAX_LAG, Math.round(seat.rtt / 2 / MATCH.stepMs));
        }
        return;
      }
      lobbyMessage(client, message as Parameters<typeof lobbyMessage>[1]);
    };
    socket.on('message', (data) => {
      client.heardAt = now();
      const message = parseClientMessage(String(data));
      if (!message) {
        send(socket, { type: 'error', code: 'bad-message' });
        return;
      }
      // A fault here is hers alone: the process and everyone else's Mecz go on.
      try {
        receive(message);
      } catch (error) {
        console.error(`Fale: the message ${message.type} of account ${account.id} failed`, error);
        send(socket, { type: 'error', code: 'server-error' });
      }
    });
    // A frame ws refuses (too large, not UTF-8, a wrong close code) comes as an error; unheard, it would end the process.
    // The socket closes after it, and a player in a Mecz has her minute to come back.
    socket.on('error', (error) => console.warn(`Fale: socket of account ${account.id}: ${error.message}`));
    socket.on('close', () => {
      clients.delete(client);
      try {
        drop(client);
      } catch (error) {
        console.error(`Fale: the leaving of account ${account.id} failed`, error);
      }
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
    let account: Account | null = null;
    try {
      account = request.url === MATCH_PATH ? signedIn(db, request.headers.cookie) : null;
    } catch (error) {
      console.error('Fale: the session was not checked', error);
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      return;
    }
    if (!account) {
      socket.end(`HTTP/1.1 ${request.url === MATCH_PATH ? '401 Unauthorized' : '404 Not Found'}\r\nConnection: close\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => play(ws, account, request.headers.cookie));
  });

  const status = (): MatchProcessStatus => ({
    ...processStatus(),
    connections: wss.clients.size,
    lobbies: [...lobbies.all]
      .filter(({ playing }) => !playing)
      .map((lobby) => ({
        code: lobby.code,
        public: lobby.public,
        district: lobby.district,
        members: lobby.members.map(({ nick, ready }) => ({ nick, ready })),
        startsIn: lobby.startsAt === null ? null : Math.max(0, lobby.startsAt - now()),
      })),
    matches: [...running.values()].map(({ lobby, match, seats, startedAt }) => ({
      code: lobby.code,
      public: lobby.public,
      district: lobby.district,
      phase: match.phase,
      wave: match.wave,
      points: match.points,
      time: match.time,
      startedAt,
      players: match.players.map(({ nick, state, hearts, maxHearts, brushes, kills, downs, left }, index) => ({
        nick,
        state,
        hearts,
        maxHearts,
        brushes,
        kills,
        downs,
        left,
        connected: seats[index]!.client !== null,
        ping: Math.round(seats[index]!.rtt),
      })),
    })),
  });

  let timer: NodeJS.Timeout | null = null;
  if (clock) {
    let last = performance.now();
    let behind = 0;
    timer = setInterval(() => {
      const time = performance.now();
      behind = Math.min(behind + time - last, MAX_STEPS * MATCH.stepMs);
      last = time;
      while (behind >= MATCH.stepMs) {
        behind -= MATCH.stepMs;
        step();
      }
    }, 4);
  }

  return {
    server,
    running,
    lobbies,
    step,
    status,
    close: () => {
      if (timer) clearInterval(timer);
      for (const client of wss.clients) client.terminate();
      running.clear();
      server.close();
    },
  };
}
