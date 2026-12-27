/** Posts about records of Fale and victories over Rani Izabela. */
import { EmbedBuilder, escapeMarkdown, type MessageCreateOptions } from 'discord.js';
import { formatTime } from '../../src/sim/ranking.ts';
import type { FaleRecord, Game, Victory } from './game.ts';
import type { State } from './state.ts';
import { people } from './words.ts';

const team = (nicks: string[]): string => nicks.map((nick) => `**${escapeMarkdown(nick)}**`).join(', ');

export const recordEmbed = ({ place, players, nicks, wave, time, before }: FaleRecord): EmbedBuilder =>
  new EmbedBuilder()
    .setColor(0xfdb51e)
    .setTitle(`🏆 Nowy rekord Fal: ${place}, ${people(players)}`)
    .setDescription(`${team(nicks)}\nFala ${wave} w ${formatTime(time)}. Poprzedni rekord: Fala ${before.wave} w ${formatTime(before.time)}.`);

export const victoryEmbed = ({ players, nicks, time, first, fastest }: Victory): EmbedBuilder =>
  new EmbedBuilder()
    .setColor(0xff4f6d)
    .setTitle(first ? '👑 Rani Izabela pokonana po raz pierwszy!' : '👑 Rani Izabela pokonana!')
    .setDescription(`${team(nicks)}\nWyprawa: ${people(players)}, czas ${formatTime(time)}.${fastest && !first ? ` Najszybciej z drużyn tej wielkości!` : ''}`);

/** Posts what is new, each once. At the first start only remembers where the results end, so old ones are not announced. */
export async function announce(game: Game, state: State, post: (message: MessageCreateOptions) => Promise<unknown>): Promise<void> {
  if (!state.data.seen) {
    state.data.seen = game.last();
    state.save();
    return;
  }
  const { seen } = state.data;
  for (const record of game.records(seen.fale)) {
    await post({ embeds: [recordEmbed(record)], allowedMentions: { parse: [] } });
    seen.fale = record.id;
    state.save();
  }
  for (const victory of game.victories(seen.runs)) {
    await post({ embeds: [victoryEmbed(victory)], allowedMentions: { parse: [] } });
    seen.runs = victory.id;
    state.save();
  }
}
