/** What audit and setup share: Discord's REST API, without staying connected. */
import { PermissionFlagsBits, PermissionsBitField, REST, Routes, type APIApplication, type APIChannel, type APIGuild, type APIGuildCategoryChannel, type APIRole, type APITextChannel, type APIUser } from 'discord.js';
import { readToken } from './config.ts';

export type GuildChannel = APITextChannel | APIGuildCategoryChannel;

const P = PermissionFlagsBits;
/** What the bot does itself on its channels. */
export const BOT_ALLOW = P.ViewChannel | P.SendMessages | P.EmbedLinks | P.ReadMessageHistory;
/** Every way of writing on a channel only the admins write on. */
export const WRITING = P.SendMessages | P.SendMessagesInThreads | P.CreatePublicThreads | P.CreatePrivateThreads;
/** A bot can take away only what it has, so it needs the writing permissions too. Not Administrator. */
export const BOT_PERMISSIONS = BOT_ALLOW | WRITING | P.ManageChannels | P.ManageRoles;

export const inviteLink = (applicationId: string): string =>
  `https://discord.com/oauth2/authorize?client_id=${applicationId}&scope=bot&permissions=${BOT_PERMISSIONS}`;

export function connect(token = readToken(), api = process.env['DISCORD_API']): REST {
  return new REST({ version: '10', ...(api ? { api } : {}) }).setToken(token);
}

/** GUILD_ID, or the only server the bot is on. */
export async function findGuild(rest: REST, wanted = process.env['GUILD_ID']?.trim()): Promise<APIGuild> {
  const guilds = (await rest.get(Routes.userGuilds())) as { id: string; name: string }[];
  if (guilds.length === 0) {
    const { id } = (await rest.get(Routes.currentApplication())) as APIApplication;
    throw new Error(`Bot nie jest jeszcze na żadnym serwerze. Dodaj go tym linkiem, potem uruchom to polecenie jeszcze raz:\n${inviteLink(id)}`);
  }
  const found = wanted ? guilds.find(({ id }) => id === wanted) : guilds.length === 1 ? guilds[0] : undefined;
  if (!found) throw new Error(`Ustaw GUILD_ID w discord/.env na jeden z serwerów bota:\n${guilds.map(({ id, name }) => `${id}  ${name}`).join('\n')}`);
  return (await rest.get(Routes.guild(found.id))) as APIGuild;
}

export const readChannels = async (rest: REST, guildId: string): Promise<GuildChannel[]> => (await rest.get(Routes.guildChannels(guildId))) as APIChannel[] as GuildChannel[];
export const readSelf = async (rest: REST): Promise<APIUser> => (await rest.get(Routes.user())) as APIUser;

/** What the bot may do on a channel. A denial for @everyone there takes from the bot what its role gives it on the server. */
export function permissionsOn({ permission_overwrites: overwrites = [] }: GuildChannel, roles: APIRole[], guildId: string, bot: string): bigint {
  const own = roles.find(({ tags }) => tags?.bot_id === bot);
  const base = [roles.find(({ id }) => id === guildId), own].reduce((sum, role) => sum | BigInt(role?.permissions ?? 0), 0n);
  if (base & P.Administrator) return PermissionsBitField.All;
  return [guildId, own?.id, bot].reduce((have, target) => {
    const overwrite = overwrites.find(({ id }) => id === target);
    return overwrite ? (have & ~BigInt(overwrite.deny)) | BigInt(overwrite.allow) : have;
  }, base);
}

/** Errors meant for the person at the console, without a stack. */
export function run(work: () => Promise<void>): void {
  work().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
