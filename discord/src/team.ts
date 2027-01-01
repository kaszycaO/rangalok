/** „Szukam ekipy”: a call to those who want to be called, with the codes to join by, and the switch each of them has for it. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, RESTJSONErrorCodes, type ButtonInteraction } from 'discord.js';
import type { Mode, Playing } from './game.ts';
import type { State } from './state.ts';
import { LOBBY_PARAM, LOBBY_SIZE } from '../../src/sim/protocol.ts';
import { list, lobbyLine, people } from './words.ts';

export const TEAM = 'team:';
const MODES: Record<Mode, string> = { fale: 'Fal', wyprawa: 'Wyprawy' };
const PINGS = `${TEAM}pings`;
/** One call for everyone in this time, so the role never becomes a nuisance. */
export const CALL_EVERY = 10 * 60_000;
/** The codes under a call are kept up to date this long. */
export const CALL_LASTS = 30 * 60_000;
/** The state of the match server may be this old when it is read. */
const STATUS_LATE = 10_000;

export const teamButtons = (): ActionRowBuilder<ButtonBuilder> =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${TEAM}fale`).setLabel('Szukam ekipy do Fal').setEmoji('🌊').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${TEAM}wyprawa`).setLabel('Szukam ekipy do Wyprawy').setEmoji('🗺️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(PINGS).setLabel('Powiadomienia wł./wył.').setEmoji('🔔').setStyle(ButtonStyle.Secondary),
  );

export const teamText = (role: string): string =>
  `Chcesz zagrać, a nie masz z kim? Kliknij, a bot zawoła wszystkich z rolą <@&${role}> otworzy publiczną Poczekalnię i poda link do niej. Pusta Poczekalnia zamyka się po 5 minutach.\n🔔 włącza i wyłącza Ci tę rolę, czyli powiadomienia o szukaniu ekipy.`;

export interface Call {
  /** Of its message. */
  id: string;
  mode: Mode;
  /** The Discord user who calls. */
  by: string;
  at: number;
  /** Codes shown under it: a Mecz of one of them is the team it has gathered. */
  codes: string[];
  /** The Poczekalnia opened for it; shown from here until the match server has told of it. */
  opened?: { code: string; place: string };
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
  openLobby: (mode: Mode) => Promise<{ code: string; place: string } | null>;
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

  /** Opens the game and goes into the Poczekalnia, or into its game that goes on. */
  private linkTo(code: string): string {
    return `${this.options.gameUrl}/?${LOBBY_PARAM}=${code}`;
  }

  /** `playing`: null when the call is over. */
  private write(call: Call, playing: Playing | null): void {
    const lobbies = playing?.lobbies.filter(({ mode }) => mode === call.mode) ?? [];
    const { opened } = call;
    const isKnown = opened !== undefined && [...lobbies, ...(playing?.matches ?? [])].some(({ code }) => code === opened.code);
    if (playing !== null && opened && !isKnown && this.now() - call.at < STATUS_LATE) lobbies.unshift({ ...opened, mode: call.mode, members: 0 });
    for (const { code } of lobbies) if (!call.codes.includes(code)) call.codes.push(code);
    const games = playing?.matches.flatMap(({ code, ...game }) => (code !== null && call.codes.includes(code) ? [{ code, ...game }] : [])) ?? [];
    const teams = games.filter(({ players }) => players > 1);
    const gathered = ({ place, players }: (typeof games)[number]): string => `✅ Ekipa już gra: ${place}, ${people(players)}`;
    if (teams.length > 0) call.gathered = list(teams.map(gathered));
    // The way in only while the game goes on.
    const live = games.map((game) => `${game.players > 1 ? gathered(game) : `▶️ Gra już trwa: ${game.place}, ${people(game.players)}`}${game.players < LOBBY_SIZE ? `, [dołącz](${this.linkTo(game.code)})` : ''}`);
    const now = teams.length > 0 || call.gathered === null ? live : [...live, call.gathered];
    call.text = [
      `<@&${this.options.role}> <@${call.by}> szuka ekipy do **${MODES[call.mode]}**! 🧄`,
      ...(playing === null ? [] : [`Wejdź na ${this.options.gameUrl}/ i wybierz Multiplayer.`]),
      ...(lobbies.length > 0 ? [`**Otwarte Poczekalnie**\n${list(lobbies.map((lobby) => `${lobbyLine(lobby)}, [dołącz](${this.linkTo(lobby.code)})`))}`] : playing !== null && now.length === 0 ? ['Nie ma jeszcze otwartej Poczekalni. Załóż publiczną, a jej kod pojawi się tutaj.'] : []),
      ...(now.length === 0 ? [] : [list(now)]),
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
    const { role, state, playing, openLobby, post } = this.options;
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
      const opened = await openLobby(mode).catch((error: unknown) => {
        // The call goes out all the same, as one who has to open a Poczekalnia by hand.
        console.error('Poczekalnia:', error);
        return null;
      });
      if (opened) Object.assign(call, { opened, codes: [opened.code] });
      this.write(call, playing());
      call.id = (await post({ content: call.text, components: [teamButtons()], allowedMentions: { roles: [role] } })).id;
    } catch (error) {
      this.calledAt = before;
      throw error;
    }
    state.data.calls.push(call);
    state.save();
    await interaction.editReply(call.opened ? `Poszło! Poczekalnia już czeka: [wejdź](${this.linkTo(call.opened.code)}) albo wpisz kod **${call.opened.code}**. Gdy nikogo w niej nie ma, zamyka się po 5 minutach.` : call.codes.length > 0 ? 'Poszło! Jest już otwarta Poczekalnia, jej kod jest w wiadomości.' : 'Poszło! Załóż w grze publiczną Poczekalnię, a bot dopisze jej kod do wiadomości.');
  }
}
