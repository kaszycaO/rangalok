import { EmbedBuilder } from 'discord.js';
import type { Playing } from './game.ts';
import { people } from './words.ts';

export interface ServerStatus {
  site: boolean;
  accounts: boolean;
  multiplayer: boolean;
  /** When the published version was built, in ms. */
  builtAt: number | null;
}

type Service = 'site' | 'accounts' | 'multiplayer';
const TIMEOUT = 8000;
/** One failure may be a deploy restarting the servers. */
const FAILURES = 2;

/** "a9f8e38-my64tfta", from vite.config.ts: the commit and the time in base 36. */
export function buildTime(build: unknown): number | null {
  const time = typeof build === 'string' && build.includes('-') ? parseInt(build.slice(build.lastIndexOf('-') + 1), 36) : NaN;
  return Number.isNaN(time) ? null : time;
}

export class Monitor {
  private readonly url: string;
  private readonly fetch: typeof fetch;
  // The first failure after a start counts at once: there is nothing better to show.
  private readonly failures: Record<Service, number> = { site: FAILURES - 1, accounts: FAILURES - 1, multiplayer: FAILURES - 1 };
  private builtAt: number | null = null;

  constructor(url: string, get: typeof fetch = fetch) {
    this.url = url;
    this.fetch = get;
  }

  private async ask(service: Service, path: string): Promise<Record<string, unknown> | null> {
    try {
      const response = await this.fetch(`${this.url}/${path}`, { signal: AbortSignal.timeout(TIMEOUT), cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as Record<string, unknown>;
      this.failures[service] = 0;
      return body;
    } catch {
      this.failures[service]++;
      return null;
    }
  }

  async check(): Promise<ServerStatus> {
    const [version] = await Promise.all([this.ask('site', 'version.json'), this.ask('accounts', 'api/health'), this.ask('multiplayer', 'api/match/health')]);
    if (version) this.builtAt = buildTime(version['build']);
    const works = (service: Service): boolean => this.failures[service] < FAILURES;
    return { site: works('site'), accounts: works('accounts'), multiplayer: works('multiplayer'), builtAt: this.builtAt };
  }
}

const LINES = 8;
/** At most a few lines: a field of an embed holds 1024 characters. */
const list = (lines: string[]): string => [...lines.slice(0, LINES), ...(lines.length > LINES ? [`…i ${lines.length - LINES} więcej`] : [])].join('\n');

/** Null when the database could not be read. */
export function statusEmbed({ site, accounts, multiplayer, builtAt }: ServerStatus, playing: Playing | null, url: string, now = Date.now()): EmbedBuilder {
  const all = site && accounts && multiplayer;
  const line = (works: boolean): string => (works ? '🟢 działa' : '🔴 nie działa');
  const seconds = (time: number): number => Math.floor(time / 1000);
  return new EmbedBuilder()
    .setTitle(all ? '🟢 Rangalok działa' : site ? '🟡 Rangalok działa częściowo' : '🔴 Rangalok nie działa')
    .setURL(`${url}/`)
    .setColor(all ? 0x3ba55d : site ? 0xfdb51e : 0xff4f6d)
    .addFields(
      { name: 'Gra', value: line(site), inline: true },
      { name: 'Konta i zapisy', value: line(accounts), inline: true },
      { name: 'Multiplayer', value: line(multiplayer), inline: true },
      ...(playing === null ? [] : [{ name: 'Teraz w grze', value: playing.online === 0 ? 'nikogo' : people(playing.online) }]),
      ...(playing?.lobbies.length ? [{ name: 'Otwarte Poczekalnie', value: list(playing.lobbies.map(({ code, place, members }) => `${place}: ${people(members)}, kod **${code}**`)) }] : []),
      ...(playing?.matches.length ? [{ name: 'Trwające Mecze', value: list(playing.matches.map(({ place, players, at }) => `${place}: ${people(players)}, ${at}`)) }] : []),
      ...(builtAt === null ? [] : [{ name: 'Ostatnia aktualizacja gry', value: `<t:${seconds(builtAt)}:f>` }]),
      { name: 'Sprawdzono', value: `<t:${seconds(now)}:R>` },
    );
}
