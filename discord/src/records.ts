/** Posts about records of Fale and of the Wyprawa, and victories over Rani Izabela. */
import { EmbedBuilder, escapeMarkdown, type MessageCreateOptions } from 'discord.js';
import { formatTime } from '../../src/sim/ranking.ts';
import type { FaleRecord, Game, RunRecord, Victory } from './game.ts';
import type { State } from './state.ts';
import { krainy, people } from './words.ts';

const team = (nicks: string[]): string => nicks.map((nick) => `**${escapeMarkdown(nick)}**`).join(', ');

export const recordEmbed = ({ place, players, nicks, wave, time, before }: FaleRecord): EmbedBuilder =>
  new EmbedBuilder()
    .setColor(0xfdb51e)
    .setTitle(`🏆 Nowy rekord Fal: ${place}, ${people(players)}`)
    .setDescription(`${team(nicks)}\nFala ${wave} w ${formatTime(time)}.${before ? ` Poprzedni rekord: Fala ${before.wave} w ${formatTime(before.time)}.` : ' To pierwszy rekord w tej Dzielnicy przy tylu graczach.'}`);

export const runRecordEmbed = ({ players, nicks, completed, reached, before }: RunRecord): EmbedBuilder =>
  new EmbedBuilder()
    .setColor(0xfdb51e)
    .setTitle(`🧭 Nowy rekord Wyprawy: ${people(players)}`)
    .setDescription(`${team(nicks)}\nUkończone: ${krainy(completed)} w ${formatTime(reached)}.${before ? ` Poprzedni rekord: ${krainy(before.completed)} w ${formatTime(before.reached)}.` : ' To pierwszy rekord przy tylu graczach.'}`);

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
  // One after another by their ids: both are of the same results.
  const runs = [
    ...game.runRecords(seen.runs).map((record) => ({ id: record.id, embed: runRecordEmbed(record) })),
    ...game.victories(seen.runs).map((victory) => ({ id: victory.id, embed: victoryEmbed(victory) })),
  ].toSorted((a, b) => a.id - b.id);
  for (const { id, embed } of runs) {
    await post({ embeds: [embed], allowedMentions: { parse: [] } });
    seen.runs = id;
    state.save();
  }
}
