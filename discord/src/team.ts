/** „Szukam ekipy”: a call to those who want to be called, and the switch each of them has for it. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, type ButtonInteraction, type MessageCreateOptions } from 'discord.js';

export const TEAM = 'team:';
const MODES = { fale: 'Fal', wyprawa: 'Wyprawy' } as const;
type Mode = keyof typeof MODES;
const PINGS = `${TEAM}pings`;
/** One call for everyone in this time, so the role never becomes a nuisance. */
export const CALL_EVERY = 10 * 60_000;

export const teamButtons = (): ActionRowBuilder<ButtonBuilder> =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${TEAM}fale`).setLabel('Szukam ekipy do Fal').setEmoji('🌊').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${TEAM}wyprawa`).setLabel('Szukam ekipy do Wyprawy').setEmoji('🗺️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(PINGS).setLabel('Powiadomienia wł./wył.').setEmoji('🔔').setStyle(ButtonStyle.Secondary),
  );

export const teamText = (role: string): string =>
  `Chcesz zagrać, a nie masz z kim? Kliknij, a bot zawoła wszystkich z rolą <@&${role}>.\n🔔 włącza i wyłącza Ci tę rolę, czyli powiadomienia o szukaniu ekipy.`;

export interface TeamOptions {
  /** The id of the role that is called. */
  role: string;
  gameUrl: string;
  /** Sends to the channel of the calls. */
  post: (message: MessageCreateOptions) => Promise<unknown>;
  now?: () => number;
}

export class Team {
  private readonly options: TeamOptions;
  private readonly now: () => number;
  private calledAt = -Infinity;

  constructor(options: TeamOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  async button(interaction: ButtonInteraction): Promise<void> {
    if (interaction.customId === PINGS) return this.toggle(interaction);
    const mode = interaction.customId.slice(TEAM.length);
    if (mode in MODES) await this.call(interaction, mode as Mode);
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
    const { role, gameUrl, post } = this.options;
    const time = this.now();
    const next = this.calledAt + CALL_EVERY;
    if (time < next) {
      await interaction.reply({ content: `Ktoś już przed chwilą wołał ekipę, zajrzyj na kanał. Następny raz można <t:${Math.ceil(next / 1000)}:R>.`, flags: MessageFlags.Ephemeral });
      return;
    }
    // Before anything waits, so two people at once make one call.
    const before = this.calledAt;
    this.calledAt = time;
    try {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await post({
        content: `<@&${role}> <@${interaction.user.id}> szuka ekipy do **${MODES[mode]}**! 🧄\nWejdź na ${gameUrl}/ i wybierz Multiplayer.`,
        components: [teamButtons()],
        allowedMentions: { roles: [role] },
      });
    } catch (error) {
      this.calledAt = before;
      throw error;
    }
    await interaction.editReply('Poszło! Załóż publiczną Poczekalnię, wtedy widać ją też w statusie gry.');
  }
}
