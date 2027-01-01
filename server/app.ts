import { createBalanceStore } from './balance.ts';
import { createExpeditionStore } from './expedition.ts';
import { createFaleStore } from './fale.ts';
import { createTallyStore } from './tally.ts';
import { RUN_TABLES } from '../src/sim/expedition/result.ts';
import type { RunRankingView } from '../src/sim/expedition/records.ts';
import { createFriendStore, FriendError } from './friends.ts';
import type { RankingView } from '../src/sim/ranking.ts';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { transaction } from './db.ts';
import { createInvite } from './invites.ts';
import { Limiter } from './limiter.ts';
import { OWN_ID, ownSpecOf, type OwnKind } from './ownAssets.ts';
import { checkPassword, hashPassword, hashToken, newToken, randomCode } from './secrets.ts';
import { COOKIE, cookieOf } from './sessions.ts';
import { createCollectionStore } from './collection.ts';
import { createSkinStore, SkinError } from './skins.ts';
import { prepareStatus, processStatus, readMatchStatus } from './status.ts';
import { ONLINE_TIME } from '../src/sim/friends.ts';
import { LOBBY_SIZE } from '../src/sim/protocol.ts';
import type { OnlineAccount, ServerView } from '../src/sim/serverStatus.ts';

export interface AppOptions {
  cookiePath: string;
  /** Only over HTTPS. */
  secure: boolean;
}

const DAY = 24 * 60 * 60 * 1000;
const SESSION_TIME = 90 * DAY;
const MAX_BODY = 512 * 1024;
const MINUTE = 60 * 1000;
const NICK = /^[\p{L}\p{N}_-]{3,20}$/u;
const STATE_KEY = /^[a-z]{1,20}$/;
const MAX_STATE_KEYS = 16;

interface Account {
  id: number;
  nick: string;
  password: string;
  admin: number;
  blocked: number;
  /** Only Multiplayer: the page shows no Fabuła. */
  story_locked: number;
  revision: number;
  /** Chosen by the client: how it knows its own write when the answer was lost. */
  last_write: string | null;
  state: string;
}

type Body = Record<string, unknown>;

class HttpError extends Error {
  readonly status: number;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}

const isRecord = (value: unknown): value is Body => typeof value === 'object' && value !== null && !Array.isArray(value);
const nickKey = (nick: string): string => nick.normalize('NFKC').toLowerCase();

function text(body: Body, key: string, max = 200): string {
  const value = body[key];
  if (typeof value !== 'string' || value.length > max) throw new HttpError(400, 'bad-request');
  return value;
}

function passwordIn(body: Body, key: string): string {
  const value = text(body, key);
  if (value.length < 8) throw new HttpError(400, 'bad-password');
  return value;
}

function stateIn(body: Body): string {
  const { state } = body;
  if (!isRecord(state)) throw new HttpError(400, 'bad-request');
  const keys = Object.keys(state);
  if (keys.length > MAX_STATE_KEYS || !keys.every((key) => STATE_KEY.test(key))) throw new HttpError(400, 'bad-request');
  return JSON.stringify(state);
}

async function readBody(request: IncomingMessage): Promise<Body> {
  // Another site cannot send JSON without asking first.
  if (!(request.headers['content-type'] ?? '').startsWith('application/json')) throw new HttpError(415, 'bad-request');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'too-large');
    chunks.push(chunk);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (isRecord(body)) return body;
  } catch {
    // Reported below.
  }
  throw new HttpError(400, 'bad-request');
}


export function createApp(db: DatabaseSync, { cookiePath, secure }: AppOptions): Server {
  const byAddress = new Limiter(30, 15 * MINUTE);
  const byNick = new Limiter(8, 15 * MINUTE);
  // An unknown nick takes as long as a wrong password.
  const decoy = hashPassword(newToken());

  const one = <T>(sql: string, ...values: SQLInputValue[]): T | undefined => db.prepare(sql).get(...values) as T | undefined;
  const many = (sql: string, ...values: SQLInputValue[]): unknown[] => db.prepare(sql).all(...values);
  const run = (sql: string, ...values: SQLInputValue[]): number => Number(db.prepare(sql).run(...values).changes);

  const setCookie = (response: ServerResponse, token: string, age: number): void => {
    response.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=${cookiePath}; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(age / 1000)}${secure ? '; Secure' : ''}`);
  };

  const startSession = (response: ServerResponse, accountId: number): void => {
    const token = newToken();
    const now = Date.now();
    run('DELETE FROM sessions WHERE expires_at < ?', now);
    run('INSERT INTO sessions (token, account_id, expires_at) VALUES (?, ?, ?)', hashToken(token), accountId, now + SESSION_TIME);
    run('INSERT INTO logins (account_id, at) VALUES (?, ?)', accountId, now);
    run('UPDATE accounts SET seen_at = ? WHERE id = ?', now, accountId);
    setCookie(response, token, SESSION_TIME);
  };

  const accountOf = (request: IncomingMessage): Account => {
    const token = cookieOf(request.headers.cookie);
    const account = token === null ? undefined : one<Account>(
      'SELECT accounts.* FROM sessions JOIN accounts ON accounts.id = account_id WHERE token = ? AND expires_at > ? AND blocked = 0',
      hashToken(token), Date.now(),
    );
    if (!account) throw new HttpError(401, 'signed-out');
    return account;
  };

  const fale = createFaleStore(db);
  const balance = createBalanceStore(db);
  const expedition = createExpeditionStore(db);
  const tallies = createTallyStore(db);
  const friends = createFriendStore(db);
  const skins = createSkinStore(db);
  const collection = createCollectionStore(db);
  prepareStatus(db);

  const idIn = (body: Body, key = 'id'): number => {
    const value = body[key];
    if (!Number.isSafeInteger(value)) throw new HttpError(400, 'bad-request');
    return value as number;
  };

  /** Znajomi (§13): refusals come back as 400 with their own words. */
  const friendship = async (request: IncomingMessage, action: (me: number, body: Body) => unknown): Promise<unknown> => {
    const { id } = accountOf(request);
    const body = request.method === 'GET' ? {} : await readBody(request);
    try {
      return (await action(id, body)) ?? {};
    } catch (error) {
      if (error instanceof FriendError) throw new HttpError(400, error.code);
      throw error;
    }
  };

  /** The Sklep Multiplayer (§20): refusals come back as 400 with their own words. */
  const skinDeal = async (request: IncomingMessage, deal: (me: number, body: Body) => unknown): Promise<unknown> => {
    const { id } = accountOf(request);
    const body = await readBody(request);
    try {
      return deal(id, body);
    } catch (error) {
      if (error instanceof SkinError) throw new HttpError(400, error.code);
      throw error;
    }
  };

  /** The Ranking is for everyone signed in; her own best comes with it (§14.1). */
  const ranking = (request: IncomingMessage): RankingView => {
    const me = accountOf(request);
    const query = new URL(request.url ?? '/', 'http://localhost').searchParams;
    const district = query.get('district') ?? '';
    const players = Number(query.get('players'));
    const table = query.get('table');
    if (!/^[a-z0-9-]{1,40}$/.test(district) || !Number.isInteger(players) || players < 1 || players > LOBBY_SIZE || (table !== 'wave' && table !== 'points')) {
      throw new HttpError(400, 'bad-request');
    }
    return fale.ranking(district, players, table, me.id);
  };

  const runRanking = (request: IncomingMessage): RunRankingView => {
    const me = accountOf(request);
    const query = new URL(request.url ?? '/', 'http://localhost').searchParams;
    const players = Number(query.get('players'));
    const table = RUN_TABLES.find((id) => id === query.get('table'));
    if (!Number.isInteger(players) || players < 1 || players > LOBBY_SIZE || !table) throw new HttpError(400, 'bad-request');
    return expedition.ranking(players, table, me.id);
  };

  const profile = ({ id, nick, admin, story_locked, revision, last_write, state }: Account): Body => ({ id, nick, tag: friends.tag(id), admin: admin === 1, storyLocked: story_locked === 1, revision, lastWrite: last_write, state: JSON.parse(state) });
  const accountById = (id: number): Account => {
    const account = one<Account>('SELECT * FROM accounts WHERE id = ?', id);
    if (!account) throw new HttpError(404, 'not-found');
    return account;
  };
  const replaceState = (id: number, state: string): void => {
    run('UPDATE accounts SET state = ?, revision = revision + 1, last_write = NULL WHERE id = ?', state, id);
  };

  const addressOf = (request: IncomingMessage): string => String(request.headers['x-real-ip'] ?? request.socket.remoteAddress ?? '');
  const guardAttempts = (request: IncomingMessage, nick: string): (() => void) => {
    const now = Date.now();
    const address = addressOf(request);
    const pair = `${address} ${nick}`;
    if (byAddress.blocks(address, now) || byNick.blocks(pair, now)) throw new HttpError(429, 'too-many');
    return () => {
      byAddress.fail(address, now);
      byNick.fail(pair, now);
    };
  };

  async function register(request: IncomingMessage, response: ServerResponse): Promise<unknown> {
    const body = await readBody(request);
    const nick = text(body, 'nick').normalize('NFKC').trim();
    const code = text(body, 'code').trim().toUpperCase();
    if (!NICK.test(nick)) throw new HttpError(400, 'bad-nick');
    const password = passwordIn(body, 'password');
    const failed = guardAttempts(request, 'register');
    const isOpen = (): { admin: number; story_locked: number } | undefined => one('SELECT admin, story_locked FROM invites WHERE code = ? AND used_by IS NULL AND used_at IS NULL', code);
    if (!isOpen()) {
      failed();
      throw new HttpError(403, 'bad-invite');
    }
    const hash = await hashPassword(password);
    const id = transaction(db, () => {
      // It may have been used while the password was being hashed.
      const invite = isOpen();
      if (!invite) throw new HttpError(403, 'bad-invite');
      if (one('SELECT 1 FROM accounts WHERE nick_key = ?', nickKey(nick))) throw new HttpError(409, 'nick-taken');
      const now = Date.now();
      const { lastInsertRowid } = db.prepare('INSERT INTO accounts (nick, nick_key, password, admin, story_locked, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(nick, nickKey(nick), hash, invite.admin, invite.story_locked, now);
      run('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ?', Number(lastInsertRowid), now, code);
      return Number(lastInsertRowid);
    });
    startSession(response, id);
    return profile(accountById(id));
  }

  async function login(request: IncomingMessage, response: ServerResponse): Promise<unknown> {
    const body = await readBody(request);
    const key = nickKey(text(body, 'nick').trim());
    const password = text(body, 'password');
    const failed = guardAttempts(request, key);
    const account = one<Account>('SELECT * FROM accounts WHERE nick_key = ?', key);
    if (!(await checkPassword(password, account?.password ?? (await decoy))) || !account) {
      failed();
      throw new HttpError(403, 'bad-login');
    }
    if (account.blocked) throw new HttpError(403, 'blocked');
    startSession(response, account.id);
    return profile(accountById(account.id));
  }

  async function changePassword(request: IncomingMessage, response: ServerResponse): Promise<unknown> {
    const account = accountOf(request);
    const body = await readBody(request);
    const next = passwordIn(body, 'next');
    const failed = guardAttempts(request, nickKey(account.nick));
    if (!(await checkPassword(text(body, 'current'), account.password))) {
      failed();
      throw new HttpError(403, 'bad-login');
    }
    run('UPDATE accounts SET password = ? WHERE id = ?', await hashPassword(next), account.id);
    run('DELETE FROM sessions WHERE account_id = ?', account.id);
    startSession(response, account.id);
    return {};
  }

  async function putState(request: IncomingMessage): Promise<unknown> {
    const { id } = accountOf(request);
    const body = await readBody(request);
    const state = stateIn(body);
    const { revision } = body;
    const write = text(body, 'write', 64);
    if (!Number.isSafeInteger(revision)) throw new HttpError(400, 'bad-request');
    const now = Date.now();
    if (run('UPDATE accounts SET state = ?, revision = revision + 1, last_write = ?, seen_at = ? WHERE id = ? AND revision = ?', state, write, now, id, revision as number) === 0) {
      throw new HttpError(409, 'conflict');
    }
    return { revision: (revision as number) + 1 };
  }

  async function handleAdmin(request: IncomingMessage, method: string, path: string): Promise<unknown> {
    const me = accountOf(request);
    if (!me.admin) throw new HttpError(403, 'not-admin');
    const [kind = '', rawId = '', action = ''] = path.split('/');
    const route = `${method} ${kind}${rawId === '' ? '' : '/:id'}${action === '' ? '' : `/${action}`}`;
    const id = Number(rawId);
    const body = method === 'POST' || method === 'PUT' ? await readBody(request) : {};
    switch (route) {
      case 'GET overview':
        return {
          accounts: many(
            'SELECT id, nick, admin, blocked, story_locked AS storyLocked, created_at AS createdAt, seen_at AS seenAt, revision, CASE WHEN presence_at >= ? THEN presence END AS presence FROM accounts ORDER BY nick_key',
            Date.now() - ONLINE_TIME,
          ),
          invites: many('SELECT code, note, invites.admin, invites.story_locked AS storyLocked, invites.created_at AS createdAt, used_at AS usedAt, nick FROM invites LEFT JOIN accounts ON accounts.id = used_by ORDER BY invites.created_at DESC'),
          logins: many('SELECT nick, at FROM logins JOIN accounts ON accounts.id = account_id ORDER BY at DESC LIMIT 50'),
          scenarios: many('SELECT id, name, updated_at AS updatedAt FROM scenarios ORDER BY name'),
        };
      case 'GET server': {
        const now = Date.now();
        const online = many(
          `SELECT id, nick, presence, presence_at AS at, json_extract(state, '$.save.levelId') AS levelId, json_extract(state, '$.save.mode') AS mode
           FROM accounts WHERE presence_at >= ? AND blocked = 0 ORDER BY presence = 'game' DESC, nick_key`,
          now - ONLINE_TIME,
        ) as OnlineAccount[];
        const view: ServerView = { now, api: processStatus(), match: readMatchStatus(db), online };
        return view;
      }
      case 'GET balance':
        return balance.read();
      case 'GET wyprawy':
        return tallies.read();
      case 'POST invites':
        return { code: createInvite(db, text(body, 'note', 100), body['admin'] === true, body['storyLocked'] === true) };
      case 'DELETE invites/:id':
        if (run('DELETE FROM invites WHERE code = ? AND used_at IS NULL', rawId) === 0) throw new HttpError(404, 'not-found');
        return {};
      case 'POST accounts/:id/blocked':
        accountById(id);
        if (id === me.id) throw new HttpError(400, 'own-account');
        run('UPDATE accounts SET blocked = ? WHERE id = ?', body['blocked'] === true ? 1 : 0, id);
        if (body['blocked'] === true) run('DELETE FROM sessions WHERE account_id = ?', id);
        return {};
      case 'POST accounts/:id/story':
        accountById(id);
        if (typeof body['locked'] !== 'boolean') throw new HttpError(400, 'bad-request');
        run('UPDATE accounts SET story_locked = ? WHERE id = ?', body['locked'] ? 1 : 0, id);
        return {};
      case 'POST accounts/:id/password': {
        accountById(id);
        const password = randomCode(12);
        run('UPDATE accounts SET password = ? WHERE id = ?', await hashPassword(password), id);
        run('DELETE FROM sessions WHERE account_id = ?', id);
        return { password };
      }
      case 'GET accounts/:id/state':
        return { state: JSON.parse(accountById(id).state) };
      case 'PUT accounts/:id/state':
        accountById(id);
        replaceState(id, stateIn(body));
        return {};
      case 'GET scenarios/:id': {
        const found = one<{ name: string; state: string }>('SELECT name, state FROM scenarios WHERE id = ?', id);
        if (!found) throw new HttpError(404, 'not-found');
        return { name: found.name, state: JSON.parse(found.state) };
      }
      case 'POST scenarios': {
        const name = text(body, 'name', 100).trim();
        if (name === '') throw new HttpError(400, 'bad-request');
        run(
          'INSERT INTO scenarios (name, state, updated_at) VALUES (?, ?, ?) ON CONFLICT (name) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at',
          name, stateIn(body), Date.now(),
        );
        return {};
      }
      case 'DELETE scenarios/:id':
        if (run('DELETE FROM scenarios WHERE id = ?', id) === 0) throw new HttpError(404, 'not-found');
        return {};
      default:
        throw new HttpError(404, 'not-found');
    }
  }

  /** Own Tekstury and Klocki of the editor: everyone signed in reads them, an admin changes them. */
  async function handleOwn(request: IncomingMessage, method: string, path: string): Promise<unknown> {
    const me = accountOf(request);
    if (method === 'GET' && path === '') {
      const rows = many('SELECT kind, id, spec, image, updated_at AS updatedAt FROM own_assets ORDER BY kind, id') as { kind: OwnKind; id: string; spec: string; image: string; updatedAt: number }[];
      const of = (kind: OwnKind) => rows.filter((row) => row.kind === kind).map(({ id, spec, image, updatedAt }) => ({ id, ...JSON.parse(spec), image, updatedAt }));
      return { textures: of('texture'), blocks: of('block') };
    }
    if (!me.admin) throw new HttpError(403, 'not-admin');
    const [kind = '', id = '', rest] = path.split('/');
    if ((kind !== 'texture' && kind !== 'block') || !OWN_ID.test(id) || rest !== undefined) throw new HttpError(404, 'not-found');
    if (method === 'PUT') {
      const own = ownSpecOf(kind, await readBody(request));
      if (!own) throw new HttpError(400, 'bad-request');
      run(
        'INSERT INTO own_assets (kind, id, spec, image, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (kind, id) DO UPDATE SET spec = excluded.spec, image = excluded.image, updated_at = excluded.updated_at',
        kind, id, JSON.stringify(own.spec), own.image, Date.now(),
      );
      return {};
    }
    if (method === 'DELETE') {
      if (run('DELETE FROM own_assets WHERE kind = ? AND id = ?', kind, id) === 0) throw new HttpError(404, 'not-found');
      return {};
    }
    throw new HttpError(404, 'not-found');
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<unknown> {
    const method = request.method ?? 'GET';
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (method === 'DELETE' && request.headers['content-type'] !== 'application/json') throw new HttpError(415, 'bad-request');
    if (path.startsWith('/api/admin/')) return handleAdmin(request, method, path.slice('/api/admin/'.length));
    if (path === '/api/own' || path.startsWith('/api/own/')) return handleOwn(request, method, path.slice('/api/own/'.length));
    switch (`${method} ${path}`) {
      case 'GET /api/health':
        return { ok: true };
      case 'GET /api/me': {
        const account = accountOf(request);
        const token = cookieOf(request.headers.cookie)!;
        const now = Date.now();
        run('UPDATE sessions SET expires_at = ? WHERE token = ?', now + SESSION_TIME, hashToken(token));
        run('UPDATE accounts SET seen_at = ? WHERE id = ?', now, account.id);
        setCookie(response, token, SESSION_TIME);
        return profile(account);
      }
      case 'POST /api/register':
        return register(request, response);
      case 'POST /api/login':
        return login(request, response);
      case 'POST /api/logout': {
        await readBody(request);
        const token = cookieOf(request.headers.cookie);
        if (token !== null) run('DELETE FROM sessions WHERE token = ?', hashToken(token));
        setCookie(response, '', 0);
        return {};
      }
      case 'POST /api/password':
        return changePassword(request, response);
      case 'PUT /api/state':
        return putState(request);
      case 'GET /api/fale/ranking':
        return ranking(request);
      case 'GET /api/fale/stats':
        return fale.stats(accountOf(request).id);
      case 'GET /api/wyprawa/ranking':
        return runRanking(request);
      case 'GET /api/wyprawa/stats':
        return expedition.stats(accountOf(request).id);
      case 'GET /api/wyprawa/collection':
        return { found: collection.of(accountOf(request).id) };
      case 'GET /api/skins':
        return skins.wallet(accountOf(request).id);
      case 'POST /api/skins/buy':
        return skinDeal(request, (me, body) => skins.buy(me, text(body, 'id', 40)));
      case 'POST /api/skins/draw':
        return skinDeal(request, (me) => skins.draw(me));
      case 'GET /api/friends':
        return friendship(request, (me) => friends.list(me));
      case 'POST /api/friends':
        return friendship(request, (me, body) => ({ result: friends.request(me, text(body, 'tag', 40)) }));
      case 'POST /api/friends/answer':
        return friendship(request, (me, body) => friends.answer(me, idIn(body), body['accept'] === true));
      case 'POST /api/friends/remove':
        return friendship(request, (me, body) => friends.remove(me, idIn(body)));
      case 'POST /api/friends/block':
        return friendship(request, (me, body) => friends.block(me, idIn(body)));
      case 'POST /api/friends/visible':
        return friendship(request, (me, body) => friends.setVisible(me, body['visible'] === true));
      case 'POST /api/friends/invite':
        return friendship(request, (me, body) => {
          const code = text(body, 'code', 12);
          if (!/^[A-Z0-9]{6}$/.test(code)) throw new HttpError(400, 'bad-request');
          friends.invite(me, idIn(body), code);
        });
      case 'POST /api/friends/dismiss':
        return friendship(request, (me, body) => friends.dismiss(me, idIn(body)));
      case 'POST /api/presence':
        return friendship(request, (me, body) => {
          const status = body['status'];
          if (status !== 'menu' && status !== 'game') throw new HttpError(400, 'bad-request');
          return { ...friends.presence(me, status), storyLocked: accountById(me).story_locked === 1 };
        });
      default:
        throw new HttpError(404, 'not-found');
    }
  }

  return createServer((request, response) => {
    const send = (status: number, body: unknown): void => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(body));
    };
    handle(request, response).then(
      (body) => send(200, body),
      (error: unknown) => {
        if (error instanceof HttpError) {
          if (error.status === 413) response.setHeader('Connection', 'close');
          send(error.status, { error: error.message });
          return;
        }
        console.error(error);
        send(500, { error: 'server' });
      },
    );
  });
}
