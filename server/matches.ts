import { randomInt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { WebSocketServer, type WebSocket } from 'ws';
import { DISCONNECT, MATCH } from '../src/config/gameplay.ts';
import type { District } from '../src/district/types.ts';
import { validateDistrict } from '../src/district/validate.ts';
import { InputQueue } from '../src/sim/inputs.ts';
import { MAX_LAG } from '../src/sim/match.ts';
import type { LootId } from '../src/sim/expedition/finds.ts';
import { MATCH_PATH, parseClientMessage, PROTOCOL_VERSION, type ClientMessage, type PublicGame, type ServerMessage } from '../src/sim/protocol.ts';
import { classIn, DEFAULT_CLASS, type ClassId } from '../src/sim/classes.ts';
import { EXPEDITION_PLACE } from '../src/sim/expedition/result.ts';
import { parseWaves, type WaveDefinition } from '../src/sim/waves.ts';
import { Lobbies, type Lobby } from './lobbies.ts';
import { createLobbyRequests } from './lobbyRequests.ts';
import { createBalanceStore, numbersVersion } from './balance.ts';
import type { Contest, SeatCommand } from './contest.ts';
import { ExpeditionContest } from './expeditionContest.ts';
import { createExpeditionStore } from './expedition.ts';
import { createFaleStore } from './fale.ts';
import { waysOf } from '../src/sim/expedition/state.ts';
import { createTallyStore, runNumbersVersion } from './tally.ts';
import { FaleContest } from './faleContest.ts';
import { prepareFriends } from './friends.ts';
import { readLands } from './lands.ts';
import { characterItem, DEFAULT_LOOK, readyOf, type Look } from '../src/sim/looks.ts';
import { signedIn } from './sessions.ts';
import { createCollectionStore } from './collection.ts';
import { createSkinStore } from './skins.ts';
import { isExtraEmote, type ExtraEmoteId } from '../src/sim/signals.ts';
import { processStatus } from './status.ts';
import type { MatchProcessStatus } from '../src/sim/serverStatus.ts';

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
  /** When her phone put the game away (§11.4): the page is frozen and cannot answer. Null while it is on screen. */
  minimisedAt: number | null;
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
  /** Emotki of her account beyond those of everybody (§20). */
  emotes: readonly ExtraEmoteId[];
  /** Round trip, smoothed, in ms. */
  rtt: number;
}

interface Running {
  lobby: Lobby<Client>;
  contest: Contest;
  seats: Seat[];
  /** By seat, for the Kolekcja. */
  accounts: number[];
  startedAt: number;
  /** With the inputs it replays the match: logged when it fails. */
  seed: number;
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
const MATCH_COMMANDS = new Set<string>(['ready', 'signal', 'buy', 'reroll', 'gamble', 'meal', 'pause', 'resume', 'trade']);
/**
 * More than this still waiting to go out to a player, in bytes, and she gets no new snapshot: on a line that cannot
 * keep up they would only queue and make everything later. The next one says all that has changed since.
 */
const MOST_WAITING = 16_384;
/** Steps between two pings, for the ping of every player (§11.1). */
const PING_EVERY = 60;
/** Steps between two checks of the sessions of open sockets: a minute. */
const SESSIONS_EVERY = 60 * 60;
/** Steps between two pings to those in no Poczekalnia: nginx cuts a line that is silent for a minute. */
const IDLE_PING_EVERY = 60 * 20;
/** Games in the list at most. */
const MOST_GAMES = 50;

const send = (socket: WebSocket, message: ServerMessage): void => {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
};

/** The match process of Fale (ADR 0006): Poczekalnie and every Mecz in memory, stepped 60 times a second. */
export function createMatchServer(db: DatabaseSync, { publicDir, snapshotEvery = 3, clock = true, now = Date.now }: MatchServerOptions): MatchServer {
  const waves: readonly WaveDefinition[] = parseWaves(JSON.parse(readFileSync(`${publicDir}waves/waves.json`, 'utf8')));
  const junkPath = `${publicDir}waves/junk.json`;
  const junk = existsSync(junkPath) ? (JSON.parse(readFileSync(junkPath, 'utf8')) as { items: { name: string }[] }).items.map(({ name }) => name) : undefined;
  const districts = new Map<string, District>();
  const { lands, errors } = readLands(publicDir);
  if (errors.length > 0) console.error('Wyprawa: Krainy with errors', errors);
  // Worked out now, not while somebody plays.
  for (const land of lands.values()) waysOf(land);
  const running = new Map<Lobby<Client>, Running>();
  const lobbies = new Lobbies<Client>({ random: (below) => randomInt(below), now });
  const fale = createFaleStore(db);
  const balance = createBalanceStore(db);
  const numbers = numbersVersion(waves);
  balance.begin(numbers, now());
  const store = createExpeditionStore(db);
  const skins = createSkinStore(db);
  const collection = createCollectionStore(db);
  const tallies = createTallyStore(db);
  const requests = createLobbyRequests(db, now);
  const runNumbers = runNumbersVersion();
  tallies.begin(runNumbers, now());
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

  const isPlace = (id: string): boolean => (id === EXPEDITION_PLACE ? lands.size > 0 : districtOf(id) !== null);

  const isMinimised = (client: Client): boolean => client.minimisedAt !== null;
  const isOpen = (client: Client): boolean => client.socket.readyState === client.socket.OPEN;
  const rttOf = (client: Client): number | null => (client.rtt > 0 ? Math.round(client.rtt) : null);
  const tell = (lobby: Lobby<Client>): void => {
    for (const member of lobby.members) {
      member.connection.toldRtt = member.connection.rtt;
    }
    for (const member of lobby.members) send(member.connection.socket, { type: 'lobby', lobby: lobbies.view(lobby, member.id, rttOf, isMinimised) });
  };

  const welcome = ({ contest, seats }: Running, you: number): void => {
    const { client } = seats[you]!;
    if (client) send(client.socket, { type: 'welcome', you, ...contest.welcome(you), stepMs: MATCH.stepMs, nicks: [...contest.nicks], looks: seats.map(({ look }) => look) });
  };

  /** What the players of this Wyprawa pick up goes to their Kolekcja at once, so nothing that ends it early takes it away. */
  const collector = (accounts: readonly number[]): ((seat: number, loot: LootId) => void) => {
    return (seat, loot) => {
      try {
        collection.add(accounts[seat]!, loot);
      } catch (error) {
        console.error('Wyprawa: a find was not added to the Kolekcja', error);
      }
    };
  };

  const begin = (lobby: Lobby<Client>): void => {
    const seed = randomInt(2 ** 31);
    const accounts = lobby.members.map(({ id }) => id);
    const options = { seed, nicks: lobby.members.map(({ nick }) => nick), classes: lobby.members.map(({ classId }) => classIn(classId, lobby.district === EXPEDITION_PLACE)), ...(junk ? { junk } : {}) };
    const contest =
      lobby.district === EXPEDITION_PLACE
        ? new ExpeditionContest({ ...options, lands: [...lands.values()], store, tallies, numbers: runNumbers, now, collect: collector(accounts) })
        : new FaleContest({ ...options, district: districtOf(lobby.district)!, waves, fale, balance, numbers, now });
    const seats = lobby.members.map(({ connection, look }): Seat => ({
      // A phone that has put the game away starts absent, and may have no line at all.
      client: isMinimised(connection) && !isOpen(connection) ? null : connection,
      account: connection.account,
      look,
      inputs: new InputQueue(),
      emotes: skins.wallet(connection.account.id).emotes,
      commands: isMinimised(connection) ? [{ type: 'away', keep: DISCONNECT.minimised }] : [],
      rtt: 0,
    }));
    const game: Running = { lobby, contest, seats, accounts, startedAt: now(), seed };
    for (const { client } of seats) if (client) client.heardAt = now();
    running.set(lobby, game);
    tell(lobby);
    seats.forEach((_, you) => welcome(game, you));
    snapshot(game);
  };

  /**
   * Into a game that goes on (§12.3): a seat of her own, or the one she had left for good. She comes onto the map
   * when the game lets her, with the next Przerwa of Fale or at once in a Wyprawa.
   */
  const enter = (game: Running, client: Client): void => {
    const { lobby, contest, seats, accounts } = game;
    const { account } = client;
    const away: SeatCommand[] = isMinimised(client) ? [{ type: 'away', keep: DISCONNECT.minimised }] : [];
    let index = accounts.indexOf(account.id);
    client.heardAt = now();
    if (index < 0) {
      index = seats.length;
      contest.admit(account.nick, classIn(client.classId, lobby.district === EXPEDITION_PLACE));
      accounts.push(account.id);
      seats.push({ client, account, look: client.look, inputs: new InputQueue(), commands: away, emotes: skins.wallet(account.id).emotes, rtt: 0 });
      const looks = seats.map(({ look }) => look);
      for (const seat of seats) if (seat.client && seat.client !== client) send(seat.client.socket, { type: 'team', nicks: [...contest.nicks], looks });
    } else {
      const seat = seats[index]!;
      // Gone only now, the game has not heard of it yet: then she has simply not left.
      const left = contest.hasLeft(index);
      if (left) contest.readmit(index);
      Object.assign(seat, { client, inputs: new InputQueue(), commands: [...(left ? [] : [{ type: 'back' }]), ...away], rtt: 0 });
    }
    welcome(game, index);
    snapshot(game);
  };

  const finish = ({ contest, seats }: Running): void => {
    const message = contest.finish(seats.map(({ account }) => account), tagOf);
    if (message) for (const { client } of seats) if (client) send(client.socket, message);
  };

  const end = (game: Running): void => {
    running.delete(game.lobby);
    // No match to come back to: the disconnected lose their place.
    for (const seat of game.seats) if (!seat.client) leaveLobby(game.lobby, seat.account.id);
    lobbies.finish(game.lobby);
    tell(game.lobby);
  };

  const snapshot = ({ contest, seats }: Running): void => {
    seats.forEach((seat, index) => {
      const socket = seat.client?.socket;
      // A frozen page would only find them all waiting when it wakes; what happened meanwhile is in the next one.
      if (seat.client && isMinimised(seat.client) && !contest.over) return;
      if (!socket || socket.readyState !== socket.OPEN || (socket.bufferedAmount > MOST_WAITING && !contest.over)) return;
      socket.send(contest.snapshot(index, seat.inputs.ack));
    });
  };

  /**
   * A fault in one Mecz must not take the others down: it alone stops, without a result (its state may be wrong),
   * and its players are back in the Poczekalnia. The seed and the step let a test play it again; the numbers for the
   * balance are kept, marked as of one that was stopped.
   */
  const abort = (lobby: Lobby<Client>, error: unknown): void => {
    const game = running.get(lobby);
    console.error(`Fale: the Mecz ${lobby.code} stopped by an error`, game ? { seed: game.seed, frame: game.contest.frame, district: lobby.district } : { starting: true }, error);
    game?.contest.stop('error');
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
    const { contest, seats } = game;
    const commands = seats.flatMap((seat, player) => seat.commands.splice(0).map((command) => ({ ...command, player })));
    const gone = contest.step(seats.map(({ inputs }) => inputs.next()), commands);
    // Not back within the minute: her place in the Poczekalnia goes too.
    for (const index of gone) {
      const seat = seats[index]!;
      // A phone still asleep, with its line open: it will hear on waking that there is nothing to come back to.
      if (seat.client && isMinimised(seat.client)) {
        const { socket } = seat.client;
        seat.client = null;
        socket.terminate();
      }
      if (!seat.client) leaveLobby(game.lobby, seat.account.id);
    }
    if (contest.over) {
      snapshot(game);
      finish(game);
      end(game);
      return;
    }
    if (contest.frame % snapshotEvery === 0) snapshot(game);
    if (contest.frame % PING_EVERY === 0) {
      for (const seat of seats) {
        if (!seat.client || isMinimised(seat.client)) continue;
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

  /** Phones away too long lose their place in a Poczekalnia; in a Mecz the match itself counts. */
  const clearMinimised = (): void => {
    for (const lobby of [...lobbies.all]) {
      if (lobby.playing) continue;
      for (const { id, connection } of [...lobby.members]) {
        if (connection.minimisedAt === null || now() - connection.minimisedAt < DISCONNECT.minimised) continue;
        connection.socket.terminate();
        leaveLobby(lobby, id);
      }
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
    if (lobbyFrame % IDLE_PING_EVERY === 0) for (const client of clients) if (client.greeted && !lobbies.of(client.account.id)) send(client.socket, { type: 'ping', time: now() });
    if (lobbyFrame % PING_EVERY === 0) {
      clearMinimised();
      lobbies.closeEmpty();
      serveRequests();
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

  /** A ready character bought or given for a Fala or a Wyprawa must be in her account (§2.2); the story's are not checked. */
  const mayWear = (account: number, look: Look): boolean => {
    if (look.kind !== 'ready') return true;
    const { unlock } = readyOf(look.id);
    if (unlock.kind === 'story') return true;
    // A Kamień milowy is proven by her own statistics too (§15.1).
    if (unlock.kind === 'milestone' && Math.max(0, ...Object.values(fale.stats(account).best)) >= unlock.wave) return true;
    // The page cannot say she has it: the state is hers to write.
    if (unlock.kind === 'bread') return skins.wallet(account).skins.includes(look.id);
    if (unlock.kind === 'wyprawa' && store.featsOf(account).includes(unlock.feat)) return true;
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
    if (!place || place.game.contest.hasLeft(place.index)) {
      // Put away while she sends the code to friends: her place in the Poczekalnia waits (clearMinimised).
      if (!place && isMinimised(client)) return;
      leave(client);
      return;
    }
    place.seat.client = null;
    place.seat.commands = [{ type: 'away', keep: isMinimised(client) ? DISCONNECT.minimised : DISCONNECT.back }];
  };

  /**
   * Back within the minute: her seat, the whole state, and a moment of safety (§11.4). A seat still held by another
   * socket of hers is taken over: after a change of network the old one may not have been seen to close yet.
   */
  const rejoin = (client: Client): boolean => {
    for (const game of running.values()) {
      const index = game.seats.findIndex((seat) => seat.account.id === client.account.id);
      const seat = game.seats[index];
      if (!seat || seat.client === client || game.contest.hasLeft(index)) continue;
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
      welcome(game, index);
      snapshot(game);
      return true;
    }
    return false;
  };

  /** Back in the Poczekalnia she put away, whose line is gone or asleep. */
  const rejoinLobby = (client: Client): void => {
    const old = lobbies.of(client.account.id)?.members.find(({ id }) => id === client.account.id)?.connection;
    const lobby = lobbies.back(client.account.id, client, (one) => !isMinimised(one));
    if (!lobby || !old) return;
    client.look = old.look;
    client.classId = old.classId;
    old.socket.terminate();
    tell(lobby);
  };

  /** A phone has put the game away, or it is back on screen with its line still open (§11.4). */
  const minimise = (client: Client, on: boolean): void => {
    if (on === isMinimised(client)) return;
    client.minimisedAt = on ? now() : null;
    client.heardAt = now();
    const place = seatOf(client);
    if (place && !place.game.contest.hasLeft(place.index)) {
      place.seat.commands.push(on ? { type: 'away', keep: DISCONNECT.minimised } : { type: 'back' });
      // Awake, she gets the whole state, as after a lost line: what she missed would come all at once.
      if (!on) {
        place.seat.inputs = new InputQueue();
        welcome(place.game, place.index);
        snapshot(place.game);
      }
      return;
    }
    const lobby = lobbies.of(client.account.id);
    if (lobby?.members.some(({ connection }) => connection === client)) tell(lobby);
  };

  /** One account in one Poczekalnia at a time: one in another tab is left. */
  const takeOver = (client: Client): void => {
    const lobby = lobbies.of(client.account.id);
    const old = lobby?.members.find(({ id }) => id === client.account.id)?.connection;
    if (!old || old === client) return;
    send(old.socket, { type: 'left', reason: 'elsewhere' });
    leave(old);
  };

  /** For the list (§12.3): first those still waiting, the fullest first. */
  const publicGames = (): PublicGame[] =>
    [...lobbies.all]
      .filter((lobby) => lobby.public && !(lobby.playing && lobby.members.length === 0))
      .sort((a, b) => Number(a.playing) - Number(b.playing) || b.members.length - a.members.length)
      .slice(0, MOST_GAMES)
      .map((lobby) => ({
        code: lobby.code,
        district: lobby.district,
        nicks: lobby.members.map(({ nick }) => nick),
        playing: lobby.playing,
        wave: running.get(lobby)?.contest.status().wave ?? 0,
        closesIn: lobby.closesAt === null ? null : Math.max(0, lobby.closesAt - now()),
      }));

  /** Poczekalnie the bot has asked for since the last time. */
  const serveRequests = (): void => {
    try {
      requests.serve((district) => (isPlace(district) ? lobbies.openFor(district).code : null));
    } catch (error) {
      console.error('Fale: the requests for a Poczekalnia were not read', error);
    }
  };

  const lobbyMessage = (client: Client, message: Exclude<ClientMessage, { type: 'hello' | 'input' | 'pong' | 'minimised' | SeatCommand['type'] }>): void => {
    const { account } = client;
    const member = { id: account.id, nick: account.nick, tag: tagOf(account.id), look: client.look, classId: client.classId, connection: client };
    const error = (code: Extract<ServerMessage, { type: 'error' }>['code']): void => send(client.socket, { type: 'error', code });
    switch (message.type) {
      case 'create':
      case 'quick': {
        if (!isPlace(message.district)) return error('no-district');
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
        // Out of another game for good, when she came straight from it.
        const place = seatOf(client);
        if (place && place.game.lobby !== result.lobby) {
          place.seat.client = null;
          place.seat.commands = [{ type: 'quit' }];
        }
        tell(result.lobby);
        const game = result.entered ? running.get(result.lobby) : undefined;
        if (game) enter(game, client);
        return;
      }
      case 'games':
        send(client.socket, { type: 'games', games: publicGames() });
        return;
      case 'lobbyReady': {
        const lobby = lobbies.setReady(account.id, message.ready);
        if (lobby) tell(lobby);
        return;
      }
      case 'settings': {
        if (message.district !== undefined && !isPlace(message.district)) return error('no-district');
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
    const client: Client = { socket, account, greeted: false, look: DEFAULT_LOOK, classId: DEFAULT_CLASS, rtt: 0, toldRtt: 0, heardAt: now(), minimisedAt: null, cookie };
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
        if (!rejoin(client)) rejoinLobby(client);
        return;
      }
      if (!client.greeted) return;
      if (message.type === 'minimised') {
        minimise(client, message.on);
        return;
      }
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
          const { direction, jump, dash, breath, interact, vanish, swap, block } = message;
          seat.inputs.push(message.frame, { direction, jump, dash, breath, interact, vanish: vanish ?? false, swap: swap ?? false, block: block ?? false });
        } else if (message.type === 'signal' && isExtraEmote(message.id) && !seat.emotes.includes(message.id)) {
          // Not hers: nobody sees it.
          return;
        } else if (message.type !== 'pong') {
          seat.commands.push(message as SeatCommand);
        } else {
          const rtt = Math.max(0, now() - message.time);
          seat.rtt = seat.rtt === 0 ? rtt : seat.rtt * 0.7 + rtt * 0.3;
          game.contest.setLag(index, Math.min(MAX_LAG, Math.round(seat.rtt / 2 / MATCH.stepMs)));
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
        closesAt: lobby.closesAt,
      })),
    matches: [...running.values()].map(({ lobby, contest, seats, startedAt }) => {
      const { players, ...rest } = contest.status();
      return {
        code: lobby.code,
        public: lobby.public,
        district: lobby.district,
        startedAt,
        ...rest,
        players: players.map((player, index) => ({ ...player, connected: seats[index]!.client !== null, ping: Math.round(seats[index]!.rtt) })),
      };
    }),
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
      for (const { contest } of running.values()) contest.stop('restart');
      for (const client of wss.clients) client.terminate();
      running.clear();
      server.close();
    },
  };
}
