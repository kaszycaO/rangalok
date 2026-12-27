/** Reports of bugs: a form for the players, the answers for the admins. */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type MessageCreateOptions,
  type ModalSubmitInteraction,
} from 'discord.js';

export const BUG = 'bug';

export const bugText = 'Coś w Rangaloku nie działa albo wygląda dziwnie? Kliknij i opisz to krótko. Zgłoszenie zobaczą tylko administratorzy.';
export const bugButton = (): ActionRowBuilder<ButtonBuilder> =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(BUG).setLabel('Zgłoś błąd').setEmoji('🐛').setStyle(ButtonStyle.Primary));

const form = (): ModalBuilder =>
  new ModalBuilder()
    .setCustomId(BUG)
    .setTitle('Zgłoś błąd')
    .addLabelComponents(
      new LabelBuilder()
        .setLabel('Co się stało?')
        .setDescription('Gdzie w grze i co robisz, żeby to się powtórzyło')
        .setTextInputComponent(new TextInputBuilder().setCustomId('what').setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true)),
      new LabelBuilder()
        .setLabel('Telefon czy komputer? Jaka przeglądarka?')
        .setTextInputComponent(new TextInputBuilder().setCustomId('device').setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(true)),
    );

export interface BugsOptions {
  /** The published version of the game, null when not known. */
  build: () => string | null;
  /** Sends to the admins' channel. */
  post: (message: MessageCreateOptions) => Promise<unknown>;
}

export class Bugs {
  private readonly options: BugsOptions;

  constructor(options: BugsOptions) {
    this.options = options;
  }

  async button(interaction: ButtonInteraction): Promise<void> {
    await interaction.showModal(form());
  }

  async submit(interaction: ModalSubmitInteraction): Promise<void> {
    const { user, fields } = interaction;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const embed = new EmbedBuilder()
      .setTitle('🐛 Zgłoszenie błędu')
      .setColor(0xff4f6d)
      .setDescription(fields.getTextInputValue('what').trim() || '–')
      .addFields(
        { name: 'Sprzęt', value: fields.getTextInputValue('device').trim() || '–' },
        { name: 'Wersja gry', value: this.options.build() ?? 'nieznana' },
        { name: 'Kto', value: `<@${user.id}> (${user.username})` },
      )
      .setTimestamp();
    try {
      await this.options.post({ embeds: [embed], allowedMentions: { parse: [] } });
    } catch (error) {
      await interaction.editReply('Nie udało się wysłać zgłoszenia. Spróbuj za chwilę jeszcze raz.');
      throw error;
    }
    await interaction.editReply('Dzięki! Zgłoszenie poszło do administratorów. 🧄');
  }
}
