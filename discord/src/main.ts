/** The bot of the game's Discord: the welcome with the access form, the state of the servers and the patch notes. */
import { ChannelType, Client, EmbedBuilder, Events, GatewayIntentBits, RESTJSONErrorCodes, type Guild, type MessageCreateOptions, type TextChannel } from 'discord.js';
import { connect, findGuild, readChannels } from './api.ts';
import { GAME_URL, PATCHNOTES_URL, readLayout, readToken, readWelcome } from './config.ts';
import { openInvitations } from './invitations.ts';
import { fetchPatchNotes, patchNoteEmbed, unpublished } from './patchnotes.ts';
import { askButton, Requests } from './requests.ts';
import { State } from './state.ts';
import { Monitor, statusEmbed } from './status.ts';

const STATUS_EVERY = 60_000;
/** With no change the message is still refreshed this often, so an old „Sprawdzono” means the bot itself is down. */
const STATUS_REFRESH = 5 * 60_000;
const PATCHNOTES_EVERY = 5 * 60_000;
/** How often it looks whether its channels are there already. */
const CHANNELS_EVERY = 60_000;
/** Docker starts a bot that ends at once again, and Discord takes the token away after 1000 connections in a day. */
const REST_AFTER_FAULT = 5 * 60_000;

const state = new State(process.env['STATE_PATH'] ?? 'state.json');
const invitations = openInvitations(process.env['DB_PATH'] ?? '../garlic.db');
const names = readLayout().bot;

/** Runs now and then again and again, never twice at once. */
function repeat(name: string, every: number, work: () => Promise<void>): void {
  const turn = async (): Promise<void> => {
    try {
      await work();
    } catch (error) {
      console.error(`${name}:`, error);
    }
    setTimeout(turn, every);
  };
  void turn();
}

/** Edits the message kept under this key; sends it when there is none or somebody deleted it. */
async function keepMessage(key: string, channel: TextChannel, message: Pick<MessageCreateOptions, 'content' | 'embeds' | 'components'>): Promise<void> {
  const id = state.data.messages[key];
  if (id !== undefined) {
    try {
      await channel.messages.edit(id, { ...message, allowedMentions: { parse: [] } });
      return;
    } catch (error) {
      if ((error as { code?: unknown }).code !== RESTJSONErrorCodes.UnknownMessage) throw error;
    }
  }
  const sent = await channel.send({ ...message, allowedMentions: { parse: [] } });
  state.data.messages[key] = sent.id;
  state.save();
}

async function start(guild: Guild, client: Client): Promise<void> {
  const channels = await guild.channels.fetch();
  const channel = (name: string): TextChannel => {
    const found = channels.find((one) => (one?.type === ChannelType.GuildText || one?.type === ChannelType.GuildAnnouncement) && one.name === name);
    if (!found) throw new Error(`Nie ma kanału #${name}. Uruchom w discord/: npm run plan, potem npm run apply.`);
    return found as TextChannel;
  };
  const [welcome, status, patchnotes, asked] = [channel(names.welcome), channel(names.status), channel(names.patchnotes), channel(names.requests)];

  const requests = new Requests({ state, invitations, gameUrl: GAME_URL, notify: process.env['NOTIFY_ID']?.trim() || guild.ownerId, post: (message) => asked.send(message) });
  client.on(Events.InteractionCreate, (interaction) => {
    if (interaction.guildId !== guild.id) return;
    const work = interaction.isButton() ? requests.button(interaction) : interaction.isModalSubmit() ? requests.submit(interaction) : null;
    work?.catch((error: unknown) => console.error('Prośba o dostęp:', error));
  });

  await keepMessage('welcome', welcome, { embeds: [new EmbedBuilder().setColor(0xff4f6d).setDescription(readWelcome())], components: [askButton()] });

  const monitor = new Monitor(GAME_URL);
  let shown = '';
  let shownAt = 0;
  repeat('Status', STATUS_EVERY, async () => {
    const now = await monitor.check();
    const key = JSON.stringify(now);
    if (key === shown && Date.now() - shownAt < STATUS_REFRESH) return;
    await keepMessage('status', status, { embeds: [statusEmbed(now, GAME_URL)] });
    shown = key;
    shownAt = Date.now();
  });

  repeat('Patchnotesy', PATCHNOTES_EVERY, async () => {
    for (const note of unpublished((await fetchPatchNotes(PATCHNOTES_URL)) ?? [], state.data.published)) {
      await patchnotes.send({ embeds: [patchNoteEmbed(note, GAME_URL)], allowedMentions: { parse: [] } });
      state.data.published.push(note.id);
      state.save();
    }
  });
  console.log(`Bot działa na serwerze ${guild.name}.`);
}

const rest = connect();
const { id: guildId } = await findGuild(rest);
// Without a connection to Discord until the channels are made, e.g. by `npm run apply` on another computer.
for (let told = false; ; told = true) {
  const have = new Set((await readChannels(rest, guildId)).map(({ name }) => name));
  const missing = Object.values(names).filter((name) => !have.has(name));
  if (missing.length === 0) break;
  if (!told) console.log(`Czekam na kanały: ${missing.map((name) => `#${name}`).join(', ')}. Tworzy je npm run apply w folderze discord/.`);
  await new Promise((resolve) => setTimeout(resolve, CHANNELS_EVERY));
}
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once(Events.ClientReady, (ready) => {
  ready.guilds
    .fetch(guildId)
    .then((guild) => start(guild, ready))
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      setTimeout(() => process.exit(1), REST_AFTER_FAULT);
    });
});
client.on(Events.Error, (error) => console.error('Discord:', error));
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => void client.destroy().finally(() => process.exit(0)));
await client.login(readToken());
