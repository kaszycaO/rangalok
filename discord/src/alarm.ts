/** Tells the admin when a part of the game goes down and when it is back. */
import type { MessageCreateOptions } from 'discord.js';
import type { State } from './state.ts';
import type { ServerStatus } from './status.ts';

const SERVICES = { site: 'strona gry', accounts: 'konta i zapisy', multiplayer: 'Multiplayer' } as const;
type Service = keyof typeof SERVICES;

export interface AlarmOptions {
  state: State;
  /** Who is mentioned. */
  notify: string;
  post: (message: MessageCreateOptions) => Promise<unknown>;
  now?: () => number;
}

export class Alarm {
  private readonly options: AlarmOptions;
  private readonly now: () => number;
  private first = true;

  constructor(options: AlarmOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  async check(status: ServerStatus): Promise<void> {
    const { state, notify, post } = this.options;
    const { first } = this;
    this.first = false;
    const was = state.data.down;
    const all = Object.keys(SERVICES) as Service[];
    // Right after a start one failure is enough for the Monitor, and it may be only a deploy: the next check tells.
    const broken = first ? [] : all.filter((service) => !status[service] && was[service] === undefined);
    const back = all.filter((service) => status[service] && was[service] !== undefined);
    if (broken.length === 0 && back.length === 0) return;
    const time = this.now();
    const lines = [
      ...(broken.length > 0 ? [`🔴 Nie działa: ${broken.map((service) => SERVICES[service]).join(', ')}.`] : []),
      ...back.map((service) => `🟢 Znów działa: ${SERVICES[service]} (przerwa ok. ${Math.max(1, Math.round((time - was[service]!) / 60_000))} min).`),
    ];
    // Remembered only when sent, so an alarm that did not go out is tried again.
    await post({ content: `<@${notify}>\n${lines.join('\n')}`, allowedMentions: { users: [notify] } });
    for (const service of broken) was[service] = time;
    for (const service of back) delete was[service];
    state.save();
  }
}
