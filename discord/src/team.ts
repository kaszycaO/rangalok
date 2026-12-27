/** „Szukam ekipy”: a call to those who want to be called, with the codes to join by, and the switch each of them has for it. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, RESTJSONErrorCodes, type ButtonInteraction } from 'discord.js';
import type { Mode, Playing } from './game.ts';
import type { State } from './state.ts';
import { list, lobbyLine, people } from './words.ts';

export const TEAM = 'team:';
const MODES: Record<Mode, string> = { fale: 'Fal', wyprawa: 'Wyprawy' };
const PINGS = `${TEAM}pings`;
/** One call for everyone in this time, so the role never becomes a nuisance. */
export const CALL_EVERY = 10 * 60_000;
/** The codes under a call are kept up to date this long. */
export const CALL_LASTS = 30 * 60_000;

export const teamButtons = (): ActionRowBuilder<ButtonBuilder> =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${TEAM}fale`).setLabel('Szukam ekipy do Fal').setEmoji('🌊').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${TEAM}wyprawa`).setLabel('Szukam ekipy do Wyprawy').setEmoji('🗺️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(PINGS).setLabel('Powiadomienia wł./wył.').setEmoji('🔔').setStyle(ButtonStyle.Secondary),
  );

export const teamText = (role: string): string =>
  `Chcesz zagrać, a nie masz z kim? Kliknij, a bot zawoła wszystkich z rolą <@&${role}> i dopisze kody otwartych publicznych Poczekalni.\n🔔 włącza i wyłącza Ci tę rolę, czyli powiadomienia o szukaniu ekipy.`;

export interface Call {
  /** Of its message. */
  id: string;
  mode: Mode;
  /** The Discord user who calls. */
  by: string;
  at: number;
  /** Codes shown under it: a Mecz of one of them is the team it has gathered. */
  codes: string[];
  /** The last such Mecz, as shown. */
  gathered: string | null;
  /** The message as it is now. */
  text: string;
}

export interface TeamMessage {
  content: string;
  components: ActionRowBuilder<ButtonBuilder>[];
  allowedMentions: { roles: string[] } | { parse: [] };
}

export interface TeamOptions {
  /** The id of the role that is called. */
  role: string;
  gameUrl: string;
  state: State;
  playing: () => Playing;
  /** Sends to the channel of the calls. */
  post: (message: TeamMessage) => Promise<{ id: string }>;
  edit: (id: string, message: TeamMessage) => Promise<unknown>;
  now?: () => number;
}

export class Team {
  private readonly options: TeamOptions;
  private readonly now: () => number;
  private calledAt: number;

  constructor(options: TeamOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.calledAt = Math.max(-Infinity, ...options.state.data.calls.map(({ at }) => at));
  }

  async button(interaction: ButtonInteraction): Promise<void> {
    if (interaction.customId === PINGS) return this.toggle(interaction);
    const mode = interaction.customId.slice(TEAM.length);
    if (mode in MODES) await this.call(interaction, mode as Mode);
  }

  /** Brings the messages of the calls up to date: new codes, a team that plays, and no codes when the call is over. */
  async refresh(): Promise<void> {
    const { state, playing, edit } = this.options;
    if (state.data.calls.length === 0) return;
    const now = playing();
    for (const call of [...state.data.calls]) {
      const over = this.now() - call.at >= CALL_LASTS;
      const { text } = call;
      this.write(call, over ? null : now);
      if (call.text !== text) {
        try {
          await edit(call.id, { content: call.text, components: [teamButtons()], allowedMentions: { parse: [] } });
        } catch (error) {
          if ((error as { code?: unknown }).code !== RESTJSONErrorCodes.UnknownMessage) {
            // Written again the next time.
            call.text = text;
            throw error;
          }
          state.data.calls = state.data.calls.filter((one) => one !== call);
        }
      }
      if (over) state.data.calls = state.data.calls.filter((one) => one !== call);
      if (over || call.text !== text) state.save();
    }
  }

  /** `playing`: null when the call is over. */
  private write(call: Call, playing: Playing | null): void {
    const lobbies = playing?.lobbies.filter(({ mode }) => mode === call.mode) ?? [];
    for (const { code } of lobbies) if (!call.codes.includes(code)) call.codes.push(code);
    const teams = playing?.matches.filter(({ code, players }) => code !== null && call.codes.includes(code) && players > 1) ?? [];
    if (teams.length > 0) call.gathered = list(teams.map(({ place, players }) => `✅ Ekipa już gra: ${place}, ${people(players)}`));
    call.text = [
      `<@&${this.options.role}> <@${call.by}> szuka ekipy do **${MODES[call.mode]}**! 🧄`,
      ...(playing === null ? [] : [`Wejdź na ${this.options.gameUrl}/ i wybierz Multiplayer.`]),
      ...(lobbies.length > 0 ? [`**Otwarte Poczekalnie**\n${list(lobbies.map(lobbyLine))}`] : playing !== null && call.gathered === null ? ['Nie ma jeszcze otwartej Poczekalni. Załóż publiczną, a jej kod pojawi się tutaj.'] : []),
      ...(call.gathered === null ? [] : [call.gathered]),
    ].join('\n');
  }

  private async toggle(interaction: ButtonInteraction): Promise<void> {
    if (!interaction.inCachedGuild()) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { roles } = interaction.member;
    const has = roles.cache.has(this.options.role);
    await (has ? roles.remove(this.options.role) : roles.add(this.options.role));
    await interaction.editReply(has ? '🔕 Wyłączone. Bot nie będzie Cię już wołał.' : '🔔 Włączone. Bot zawoła Cię, gdy ktoś szuka ekipy.');
  }

  private async call(interaction: ButtonInteraction, mode: Mode): Promise<void> {
    const { role, state, playing, post } = this.options;
    const time = this.now();
    const next = this.calledAt + CALL_EVERY;
    if (time < next) {
      await interaction.reply({ content: `Ktoś już przed chwilą wołał ekipę, zajrzyj na kanał. Następny raz można <t:${Math.ceil(next / 1000)}:R>.`, flags: MessageFlags.Ephemeral });
      return;
    }
    // Before anything waits, so two people at once make one call.
    const before = this.calledAt;
    this.calledAt = time;
    const call: Call = { id: '', mode, by: interaction.user.id, at: time, codes: [], gathered: null, text: '' };
    try {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      this.write(call, playing());
      call.id = (await post({ content: call.text, components: [teamButtons()], allowedMentions: { roles: [role] } })).id;
    } catch (error) {
      this.calledAt = before;
      throw error;
    }
    state.data.calls.push(call);
    state.save();
    await interaction.editReply(call.codes.length > 0 ? 'Poszło! Jest już otwarta Poczekalnia, jej kod jest w wiadomości.' : 'Poszło! Załóż w grze publiczną Poczekalnię, a bot dopisze jej kod do wiadomości.');
  }
}
