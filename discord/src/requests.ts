/** A player asks for access with a form; an admin answers with a button and the player gets a code. */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type MessageCreateOptions,
  type ModalSubmitInteraction,
  type User,
} from 'discord.js';
import type { Invitations } from './invitations.ts';
import type { State } from './state.ts';

export const ASK = 'ask';
const FORM = 'form';
const APPROVE = 'approve:';
const REJECT = 'reject:';

export const askButton = (): ActionRowBuilder<ButtonBuilder> =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(ASK).setLabel('Poproś o dostęp').setEmoji('🧄').setStyle(ButtonStyle.Success));

const form = (): ModalBuilder =>
  new ModalBuilder()
    .setCustomId(FORM)
    .setTitle('Dostęp do Rangaloka')
    .addLabelComponents(
      new LabelBuilder()
        .setLabel('Kim jesteś i skąd wiesz o grze?')
        .setTextInputComponent(new TextInputBuilder().setCustomId('who').setStyle(TextInputStyle.Paragraph).setMaxLength(500).setRequired(true)),
      new LabelBuilder()
        .setLabel('Coś jeszcze?')
        .setTextInputComponent(new TextInputBuilder().setCustomId('more').setStyle(TextInputStyle.Paragraph).setMaxLength(500).setRequired(false)),
    );

export interface RequestsOptions {
  state: State;
  invitations: Invitations;
  gameUrl: string;
  /** Who is mentioned at a new request. */
  notify: string;
  /** Gives the role of players. */
  giveRole: (userId: string) => Promise<unknown>;
  /** Sends to the admins' channel. */
  post: (message: MessageCreateOptions) => Promise<unknown>;
}

export class Requests {
  private readonly options: RequestsOptions;

  constructor(options: RequestsOptions) {
    this.options = options;
  }

  private codeText(code: string): string {
    return `Twój kod do Rangaloka: **${code}**\nWejdź na ${this.options.gameUrl}/, wybierz nowe konto i wpisz kod. Daje dostęp do Multiplayera (Fale i Wyprawa). Działa raz, więc nikomu go nie podawaj.`;
  }

  /** What stands in the way of a new request, if anything. */
  private answerFor(userId: string): string | null {
    const { state, invitations } = this.options;
    const request = state.data.requests[userId];
    if (request === undefined) return null;
    if (request.state === 'waiting') return 'Twoja prośba już czeka na admina. Damy Ci znać!';
    if (request.state === 'rejected') return 'Tym razem admin nie przyjął prośby. W razie pytań napisz do niego.';
    const code = invitations.look(request.code);
    if (code === 'open') return this.codeText(request.code);
    if (code === 'used') return `Twój kod został już użyty do założenia konta. Zaloguj się na ${this.options.gameUrl}/.`;
    return null;
  }

  async button(interaction: ButtonInteraction): Promise<void> {
    const { customId, user } = interaction;
    if (customId === ASK) {
      const answer = this.answerFor(user.id);
      if (answer === null) await interaction.showModal(form());
      else await interaction.reply({ content: answer, flags: MessageFlags.Ephemeral });
    } else if (customId.startsWith(APPROVE)) await this.decide(interaction, customId.slice(APPROVE.length), true);
    else if (customId.startsWith(REJECT)) await this.decide(interaction, customId.slice(REJECT.length), false);
  }

  async submit(interaction: ModalSubmitInteraction): Promise<void> {
    if (interaction.customId !== FORM) return;
    const { state, notify, post } = this.options;
    const { user, fields } = interaction;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    // Asked twice, e.g. with the form open on two devices.
    const answer = this.answerFor(user.id);
    if (answer !== null) return void (await interaction.editReply(answer));
    state.data.requests[user.id] = { state: 'waiting' };
    state.save();
    const more = fields.getTextInputValue('more').trim();
    const embed = new EmbedBuilder()
      .setTitle('Prośba o dostęp')
      .setColor(0xfdb51e)
      .setThumbnail(user.displayAvatarURL())
      .addFields(
        { name: 'Kto', value: `<@${user.id}> (${user.username})` },
        { name: 'Kim jesteś i skąd wiesz o grze?', value: fields.getTextInputValue('who').trim() || '–' },
        ...(more === '' ? [] : [{ name: 'Coś jeszcze?', value: more }]),
      )
      .setTimestamp();
    const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`${APPROVE}${user.id}`).setLabel('Daj dostęp').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`${REJECT}${user.id}`).setLabel('Odrzuć').setStyle(ButtonStyle.Danger),
    );
    try {
      await post({ content: `<@${notify}>, ktoś prosi o dostęp.`, embeds: [embed], components: [buttons], allowedMentions: { users: [notify] } });
    } catch (error) {
      // Nobody has seen it, so she may ask again.
      delete state.data.requests[user.id];
      state.save();
      await interaction.editReply('Nie udało się wysłać prośby. Spróbuj za chwilę jeszcze raz.');
      throw error;
    }
    await interaction.editReply('Dzięki! Prośba poszła do admina. Gdy ją przyjmie, dostaniesz kod w wiadomości prywatnej.');
  }

  private async decide(interaction: ButtonInteraction, userId: string, approved: boolean): Promise<void> {
    const { state, invitations } = this.options;
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      await interaction.reply({ content: 'Dostęp dają tylko osoby z uprawnieniem „Zarządzanie serwerem”.', flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.deferUpdate();
    // From here to save() nothing waits, so two admins clicking at once make one code.
    if (state.data.requests[userId]?.state !== 'waiting') {
      await interaction.followUp({ content: 'Ta prośba jest już rozpatrzona.', flags: MessageFlags.Ephemeral });
      return;
    }
    let result = 'Odrzucona';
    let code: string | null = null;
    // From the request itself: fetching the player would mean waiting.
    const name = /\((.+)\)$/.exec(interaction.message.embeds[0]?.fields[0]?.value ?? '')?.[1] ?? userId;
    if (approved) {
      code = invitations.create(`Discord: ${name}`);
      state.data.requests[userId] = { state: 'approved', code };
    } else state.data.requests[userId] = { state: 'rejected' };
    state.save();
    if (code !== null) {
      const sent = await this.sendCode(interaction.client.users.fetch(userId), code);
      result = sent ? 'Przyjęta, kod wysłany w wiadomości prywatnej' : 'Przyjęta, ale gracz ma zamknięte wiadomości prywatne. Kod zobaczy po ponownym kliknięciu „Poproś o dostęp”';
      if (!(await this.giveRole(userId))) result += '. Nie udało się nadać roli gracza';
    }
    const old = interaction.message.embeds[0];
    const embed = (old ? EmbedBuilder.from(old) : new EmbedBuilder()).setColor(approved ? 0x3ba55d : 0x747f8d).addFields({ name: 'Decyzja', value: `${result} (<@${interaction.user.id}>)` });
    await interaction.editReply({ content: '', embeds: [embed], components: [], allowedMentions: { parse: [] } });
  }

  /** Those accepted without the role, e.g. before the bot gave it. */
  async giveMissingRoles(): Promise<void> {
    for (const [userId, request] of Object.entries(this.options.state.data.requests)) if (request.state === 'approved' && !request.role) await this.giveRole(userId);
  }

  private async giveRole(userId: string): Promise<boolean> {
    const { state, giveRole } = this.options;
    try {
      await giveRole(userId);
    } catch (error) {
      console.error('Rola gracza:', error instanceof Error ? error.message : error);
      return false;
    }
    const request = state.data.requests[userId];
    if (request?.state === 'approved') request.role = true;
    state.save();
    return true;
  }

  private async sendCode(player: Promise<User>, code: string): Promise<boolean> {
    try {
      await (await player).send(`Cześć! Masz dostęp do gry. 🧄\n${this.codeText(code)}`);
      return true;
    } catch {
      return false;
    }
  }
}
