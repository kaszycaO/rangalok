import { classIn, type ClassId } from '../src/sim/classes.ts';
import { EXPEDITION_PLACE } from '../src/sim/expedition/result.ts';
import type { Look } from '../src/sim/looks.ts';
import { LOBBY_SIZE, readCode, type LobbyError, type LobbyView } from '../src/sim/protocol.ts';

/** No 0/O, 1/I/L: a code is read aloud and typed on a phone (§12.1). */
export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
/** Szybka gra: a public Poczekalnia of two or more, all ready, starts by itself after this long (§12.2). */
export const QUICK_START = 10_000;

export interface Member<C> {
  id: number;
  nick: string;
  /** nick#1234, when the account has one. */
  tag: string | null;
  ready: boolean;
  /** Postać gracza she plays (§2). */
  look: Look;
  /** Her Klasa (§17). */
  classId: ClassId;
  connection: C;
}

export interface Lobby<C> {
  code: string;
  public: boolean;
  district: string;
  /** In the order they came: the first is the host, and the next one when the host goes. */
  members: Member<C>[];
  playing: boolean;
  /** When a public one starts by itself, by `now`. */
  startsAt: number | null;
}

export type Result<C> = { lobby: Lobby<C> } | { error: LobbyError };

/**
 * Poczekalnie of the match process (§12): codes, members, the host, readiness and Szybka gra. Nothing here knows
 * about sockets; `C` is whatever the server keeps per connection.
 */
export class Lobbies<C> {
  private readonly byCode = new Map<string, Lobby<C>>();
  private readonly byAccount = new Map<number, Lobby<C>>();
  private readonly random: (below: number) => number;
  private readonly now: () => number;

  constructor({ random, now }: { random: (below: number) => number; now: () => number }) {
    this.random = random;
    this.now = now;
  }

  get all(): IterableIterator<Lobby<C>> {
    return this.byCode.values();
  }

  of(account: number): Lobby<C> | null {
    return this.byAccount.get(account) ?? null;
  }

  private newCode(): string {
    for (;;) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[this.random(CODE_LETTERS.length)]).join('');
      if (!this.byCode.has(code)) return code;
    }
  }

  create(member: Omit<Member<C>, 'ready'>, district: string, open: boolean): Lobby<C> {
    this.leave(member.id);
    const lobby: Lobby<C> = { code: this.newCode(), public: open, district, members: [], playing: false, startsAt: null };
    this.byCode.set(lobby.code, lobby);
    this.add(lobby, member);
    return lobby;
  }

  join(member: Omit<Member<C>, 'ready'>, typed: string): Result<C> {
    const lobby = this.byCode.get(readCode(typed));
    if (!lobby) return { error: 'no-lobby' };
    if (lobby.members.some(({ id }) => id === member.id)) {
      // The same account again, e.g. from another tab: it takes the place over.
      Object.assign(lobby.members.find(({ id }) => id === member.id)!, { connection: member.connection, look: member.look, classId: member.classId });
      return { lobby };
    }
    if (lobby.playing) return { error: 'started' };
    if (lobby.members.length >= LOBBY_SIZE) return { error: 'full' };
    this.leave(member.id);
    this.add(lobby, member);
    return { lobby };
  }

  /**
   * The fullest public Poczekalnia of Fale (or of a Wyprawa) not started yet with a free place, in the same Dzielnica
   * if there is one; else a new public one. The Dzielnica itself is for the host to choose in the Poczekalnia.
   */
  quick(member: Omit<Member<C>, 'ready'>, district: string): Lobby<C> {
    this.leave(member.id);
    const open = [...this.byCode.values()]
      .filter((lobby) => lobby.public && !lobby.playing && (lobby.district === EXPEDITION_PLACE) === (district === EXPEDITION_PLACE) && lobby.members.length < LOBBY_SIZE)
      .sort((a, b) => Number(b.district === district) - Number(a.district === district) || b.members.length - a.members.length)[0];
    if (!open) return this.create(member, district, true);
    this.add(open, member);
    return open;
  }

  private add(lobby: Lobby<C>, member: Omit<Member<C>, 'ready'>): void {
    lobby.members.push({ ...member, ready: false });
    this.byAccount.set(member.id, lobby);
    this.schedule(lobby);
  }

  /** Back in her place from a new connection; null when she has none, or its old one still `holds` it. */
  back(account: number, connection: C, holds: (old: C) => boolean): Lobby<C> | null {
    const lobby = this.byAccount.get(account);
    const member = lobby?.members.find(({ id }) => id === account);
    if (!lobby || !member || holds(member.connection)) return null;
    member.connection = connection;
    return lobby;
  }

  /** Out of its Poczekalnia; the next one in becomes the host, and an empty one is gone. */
  leave(account: number): Lobby<C> | null {
    const lobby = this.byAccount.get(account);
    if (!lobby) return null;
    this.byAccount.delete(account);
    lobby.members = lobby.members.filter(({ id }) => id !== account);
    if (lobby.members.length === 0) this.byCode.delete(lobby.code);
    else this.schedule(lobby);
    return lobby;
  }

  kick(host: number, player: number): Result<C> & { kicked?: Member<C> } {
    const lobby = this.byAccount.get(host);
    if (!lobby) return { error: 'no-lobby' };
    if (lobby.members[0]?.id !== host) return { error: 'not-host' };
    if (lobby.playing) return { error: 'started' };
    const kicked = lobby.members[player];
    if (!kicked || kicked.id === host) return { lobby };
    this.leave(kicked.id);
    return { lobby, kicked };
  }

  /** Her Postać, before the match starts. */
  setLook(account: number, look: Look): Lobby<C> | null {
    const lobby = this.byAccount.get(account);
    const member = lobby?.members.find(({ id }) => id === account);
    if (!lobby || !member || lobby.playing) return null;
    member.look = look;
    return lobby;
  }

  /** Her Klasa, before the match starts (§17.5). */
  setClass(account: number, classId: ClassId): Lobby<C> | null {
    const lobby = this.byAccount.get(account);
    const member = lobby?.members.find(({ id }) => id === account);
    if (!lobby || !member || lobby.playing) return null;
    member.classId = classId;
    return lobby;
  }

  setReady(account: number, ready: boolean): Lobby<C> | null {
    const lobby = this.byAccount.get(account);
    const member = lobby?.members.find(({ id }) => id === account);
    if (!lobby || !member || lobby.playing) return null;
    member.ready = ready;
    this.schedule(lobby);
    return lobby;
  }

  settings(host: number, { district, public: open }: { district?: string; public?: boolean }): Result<C> {
    const lobby = this.byAccount.get(host);
    if (!lobby) return { error: 'no-lobby' };
    if (lobby.members[0]?.id !== host) return { error: 'not-host' };
    if (lobby.playing) return { error: 'started' };
    if (district !== undefined && district !== lobby.district) {
      lobby.district = district;
      // A new Dzielnica asks everyone again.
      for (const member of lobby.members) member.ready = false;
    }
    if (open !== undefined) lobby.public = open;
    this.schedule(lobby);
    return { lobby };
  }

  /** The host may start when everyone else is ready, or alone. */
  canStart(lobby: Lobby<C>): boolean {
    return !lobby.playing && lobby.members.every((member, index) => index === 0 || member.ready);
  }

  start(host: number): Result<C> {
    const lobby = this.byAccount.get(host);
    if (!lobby) return { error: 'no-lobby' };
    if (lobby.members[0]?.id !== host) return { error: 'not-host' };
    if (!this.canStart(lobby)) return { error: lobby.playing ? 'started' : 'not-ready' };
    lobby.playing = true;
    lobby.startsAt = null;
    return { lobby };
  }

  /** Public Poczekalnie whose time has come: they start without the host, so nobody holds them up (§12.2). */
  due(): Lobby<C>[] {
    const now = this.now();
    const due = [...this.byCode.values()].filter((lobby) => lobby.startsAt !== null && lobby.startsAt <= now && !lobby.playing);
    for (const lobby of due) {
      lobby.playing = true;
      lobby.startsAt = null;
    }
    return due;
  }

  /** After the Mecz: back in the Poczekalnia, nobody ready (§12.1, "Zagraj ponownie"). */
  finish(lobby: Lobby<C>): void {
    lobby.playing = false;
    for (const member of lobby.members) member.ready = false;
    this.schedule(lobby);
  }

  /** The time a public Poczekalnia starts by itself: two or more, all ready. */
  private schedule(lobby: Lobby<C>): void {
    const due = lobby.public && !lobby.playing && lobby.members.length >= 2 && lobby.members.every(({ ready }) => ready);
    if (!due) lobby.startsAt = null;
    else lobby.startsAt ??= this.now() + QUICK_START;
  }

  /** `ms` gives the round trip of a member's connection, when known. A Klasa only for Fale stays hers, but in a Wyprawa shows as the Podstawowa. */
  view(lobby: Lobby<C>, account: number, ms: (connection: C) => number | null = () => null, minimised: (connection: C) => boolean = () => false): LobbyView {
    return {
      code: lobby.code,
      district: lobby.district,
      public: lobby.public,
      host: 0,
      you: lobby.members.findIndex(({ id }) => id === account),
      members: lobby.members.map(({ nick, tag, ready, look, classId, connection }) => ({ nick, tag, ready, look, classId: classIn(classId, lobby.district === EXPEDITION_PLACE), ms: ms(connection), minimised: minimised(connection) })),
      playing: lobby.playing,
      startsIn: lobby.startsAt === null ? null : Math.max(0, lobby.startsAt - this.now()),
    };
  }
}
