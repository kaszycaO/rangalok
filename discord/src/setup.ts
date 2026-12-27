/** Brings the server to layout.json. Without --apply it only shows what it would do. Deletes nothing. */
import { ChannelType, OverwriteType, PermissionFlagsBits as P, Routes, type APIOverwrite, type APIRole, type REST } from 'discord.js';
import { BOT_ALLOW, connect, findGuild, permissionsOn, readChannels, readSelf, run, WRITING, type GuildChannel } from './api.ts';
import { readLayout, type Access, type Layout } from './config.ts';

const ARCHIVE = 'Archiwum';
const ACCESS_TEXT: Record<Access, string> = {
  open: '',
  readonly: 'pisać mogą tylko administratorzy i bot',
  private: 'widoczny tylko dla administratorów i bota',
  players: 'widoczny tylko dla graczy, administratorów i bota',
};

export interface Step {
  text: string;
  run: () => Promise<unknown>;
}

const TEXT = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum];
const isText = ({ type }: GuildChannel): boolean => TEXT.includes(type);
const isCategory = ({ type }: GuildChannel): boolean => type === ChannelType.GuildCategory;

/** What @everyone loses and the bot gets; `open` leaves all as it is. */
const denied = (access: Access): bigint => (access === 'private' || access === 'players' ? P.ViewChannel : access === 'readonly' ? WRITING : 0n);

/** The overwrites that are missing, on top of those already there. The bot goes first, so it never locks itself out. */
function missingOverwrites(have: APIOverwrite[], access: Access, everyone: string, bot: string, player: string): APIOverwrite[] {
  if (access === 'open') return [];
  const wanted = [
    { id: bot, type: OverwriteType.Member, allow: BOT_ALLOW, deny: 0n },
    { id: everyone, type: OverwriteType.Role, allow: 0n, deny: denied(access) },
    ...(access === 'players' ? [{ id: player, type: OverwriteType.Role, allow: P.ViewChannel, deny: 0n }] : []),
  ];
  return wanted.flatMap(({ id, type, allow, deny }) => {
    const old = have.find((overwrite) => overwrite.id === id);
    const [oldAllow, oldDeny] = [BigInt(old?.allow ?? 0), BigInt(old?.deny ?? 0)];
    const [newAllow, newDeny] = [(oldAllow | allow) & ~deny, (oldDeny | deny) & ~allow];
    return newAllow === oldAllow && newDeny === oldDeny ? [] : [{ id, type, allow: String(newAllow), deny: String(newDeny) }];
  });
}

export function plan(rest: REST, guildId: string, bot: string, channels: GuildChannel[], roles: APIRole[], layout: Layout): { steps: Step[]; warnings: string[]; blocked: string[] } {
  const steps: Step[] = [];
  const warnings: string[] = [];
  /** Channels whose own permissions keep the bot from changing them. */
  const blocked: string[] = [];
  const mayChange = (channel: GuildChannel): void => {
    const needed = P.ViewChannel | P.ManageChannels | P.ManageRoles;
    if ((permissionsOn(channel, roles, guildId, bot) & needed) !== needed && !blocked.includes(channel.name)) blocked.push(channel.name);
  };
  /** Filled in while the steps run, for categories that are not there yet. */
  const categoryIds = new Map<string, string>();
  const used = new Set<string>();

  /** The same for the roles; until a new one is made its name stands for it. */
  const roleIds = new Map<string, string>();
  const own = roles.find(({ tags }) => tags?.bot_id === bot);
  for (const [name, mentionable] of [[layout.roles.player, false], [layout.roles.team, true]] as const) {
    const found = roles.find((role) => role.name === name);
    if (!found) {
      steps.push({
        text: `Nowa rola „${name}”${mentionable ? ', którą można wzmiankować' : ''}`,
        run: async () => {
          const made = (await rest.post(Routes.guildRoles(guildId), { body: { name, mentionable, permissions: '0' } })) as { id: string };
          roleIds.set(name, made.id);
        },
      });
      continue;
    }
    roleIds.set(name, found.id);
    // At the same position the older role is the higher one.
    if (own && (found.position > own.position || (found.position === own.position && BigInt(found.id) < BigInt(own.id)))) warnings.push(`Rola „${name}” stoi nad rolą bota, więc bot nie może jej nadawać. Przesuń ją niżej w ustawieniach serwera.`);
    if (mentionable && !found.mentionable) steps.push({ text: `Rola „${name}”: można ją wzmiankować`, run: () => rest.patch(Routes.guildRole(guildId, found.id), { body: { mentionable } }) });
  }
  const player = (): string => roleIds.get(layout.roles.player) ?? layout.roles.player;
  const missingOn = (have: APIOverwrite[], access: Access): APIOverwrite[] => missingOverwrites(have, access, guildId, bot, player());

  const category = (name: string): GuildChannel | undefined => {
    const found = channels.find((channel) => isCategory(channel) && channel.name.toLowerCase() === name.toLowerCase());
    if (found) categoryIds.set(name, found.id);
    else {
      steps.push({
        text: `Nowa kategoria „${name}”`,
        run: async () => {
          const made = (await rest.post(Routes.guildChannels(guildId), { body: { name, type: ChannelType.GuildCategory } })) as { id: string };
          categoryIds.set(name, made.id);
        },
      });
    }
    return found;
  };

  const permissions = (channel: GuildChannel, access: Access): void => {
    const missing = missingOn(channel.permission_overwrites ?? [], access);
    if (missing.length > 0) {
      mayChange(channel);
      const more = missing.some(({ id }) => id !== bot);
      steps.push({
        text: `#${channel.name}: ${more ? ACCESS_TEXT[access] : 'bot może tu pisać'}`,
        run: async () => {
          for (const { id, ...body } of missingOn(channel.permission_overwrites ?? [], access)) await rest.put(Routes.channelPermission(channel.id, id), { body });
        },
      });
    }
    const past = (channel.permission_overwrites ?? []).filter(({ id, allow }) => id !== guildId && id !== bot && !(access === 'players' && id === player()) && roles.find((role) => role.id === id)?.tags?.bot_id !== bot && (BigInt(allow) & denied(access)) !== 0n);
    if (past.length > 0) {
      const who = past.map(({ id }) => roles.find((role) => role.id === id)?.name ?? `osoba ${id}`).join(', ');
      warnings.push(`#${channel.name}: własne zezwolenie na tym kanale zachowują: ${who}.`);
    }
  };

  for (const { name, channels: wanted } of layout.categories) {
    const parent = category(name);
    for (const { id, name: channelName, access, topic } of wanted) {
      const found = channels.find((channel) => isText(channel) && (id ? channel.id === id : channel.name === channelName) && !used.has(channel.id));
      if (id && !found) throw new Error(`Nie ma kanału o id ${id} („${channelName}” w layout.json).`);
      if (!found) {
        steps.push({
          text: `Nowy kanał #${channelName} w „${name}”${access === 'open' ? '' : `, ${ACCESS_TEXT[access]}`}`,
          run: () =>
            rest.post(Routes.guildChannels(guildId), {
              body: { name: channelName, type: ChannelType.GuildText, topic, parent_id: categoryIds.get(name), permission_overwrites: missingOn([], access) },
            }),
        });
        continue;
      }
      used.add(found.id);
      const changes = [
        ...(found.name === channelName ? [] : [`nowa nazwa #${channelName}`]),
        ...(parent && found.parent_id === parent.id ? [] : [`do kategorii „${name}”`]),
        ...(topic === undefined || ('topic' in found && found.topic === topic) ? [] : ['nowy opis']),
      ];
      if (changes.length > 0) {
        mayChange(found);
        steps.push({
          text: `#${found.name}: ${changes.join(', ')}`,
          run: () => rest.patch(Routes.channel(found.id), { body: { name: channelName, parent_id: categoryIds.get(name), ...(topic === undefined ? {} : { topic }) } }),
        });
      }
      permissions(found, access);
    }
  }

  if (layout.archive.length > 0) {
    const parent = category(ARCHIVE);
    for (const id of layout.archive) {
      const found = channels.find((channel) => channel.id === id);
      if (!found || isCategory(found)) throw new Error(`Do archiwum trafiają tylko kanały, a ${id} nim nie jest.`);
      if (used.has(id)) throw new Error(`#${found.name} jest w layout.json i w kategorii, i w archiwum.`);
      if (found.parent_id !== parent?.id) {
        mayChange(found);
        steps.push({ text: `#${found.name}: do kategorii „${ARCHIVE}”`, run: () => rest.patch(Routes.channel(id), { body: { parent_id: categoryIds.get(ARCHIVE) } }) });
      }
      permissions(found, 'private');
    }
  }
  return { steps, warnings, blocked };
}

/** Categories of the layout first, then the others as they were, the archive last; channels as in the layout. */
export function order(channels: GuildChannel[], layout: Layout): { id: string; position: number }[] {
  const names = layout.categories.map(({ name }) => name.toLowerCase());
  const rank = (name: string): number => {
    const at = names.indexOf(name.toLowerCase());
    return at >= 0 ? at : name === ARCHIVE ? Infinity : names.length;
  };
  const byPosition = channels.toSorted((a, b) => a.position - b.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  const compare = (a: number, b: number): number => (a === b ? 0 : a < b ? -1 : 1);
  const wantedNames = layout.categories.flatMap(({ channels: wanted }) => wanted.map(({ name }) => name));
  const place = ({ name }: GuildChannel): number => (wantedNames.includes(name) ? wantedNames.indexOf(name) : wantedNames.length);
  const categories = byPosition.filter(isCategory);
  const lists = [
    { now: categories, wanted: categories.toSorted((a, b) => compare(rank(a.name), rank(b.name))) },
    ...categories.map(({ id }) => {
      const now = byPosition.filter((channel) => isText(channel) && channel.parent_id === id);
      return { now, wanted: now.toSorted((a, b) => compare(place(a), place(b))) };
    }),
  ];
  return lists.filter(({ now, wanted }) => now.some(({ id }, index) => id !== wanted[index]!.id)).flatMap(({ wanted }) => wanted.map(({ id }, position) => ({ id, position })));
}

export async function setup(rest: REST, apply: boolean, layout = readLayout(), log: (line: string) => void = console.log): Promise<void> {
  const guild = await findGuild(rest);
  const [channels, self] = [await readChannels(rest, guild.id), await readSelf(rest)];
  const { steps, warnings, blocked } = plan(rest, guild.id, self.id, channels, guild.roles, layout);
  log(`Serwer: ${guild.name}`);
  // Before the first change, so it never stops halfway.
  if (blocked.length > 0) {
    const text = `Bot nie może zmienić: ${blocked.map((name) => `#${name}`).join(', ')}. W ustawieniach kanału > Uprawnienia dodaj bota i zezwól mu na: Wyświetlanie kanału, Zarządzanie kanałem, Zarządzanie uprawnieniami, Wysyłanie wiadomości, Zamieszczanie linków, Czytanie historii czatu.`;
    if (apply) throw new Error(text);
    log(`! ${text}`);
  }
  for (const { text, run: work } of steps) {
    log(`- ${text}`);
    if (apply) await work();
  }
  const moves = order(apply ? await readChannels(rest, guild.id) : channels, layout);
  if (moves.length > 0 || (!apply && steps.length > 0)) log('- Kolejność kanałów jak w layout.json');
  if (apply && moves.length > 0) await rest.patch(Routes.guildChannels(guild.id), { body: moves });
  for (const warning of warnings) log(`! ${warning}`);
  if (steps.length === 0 && moves.length === 0) log('Wszystko jest już tak, jak w layout.json.');
  else log(apply ? 'Gotowe.' : 'To tylko plan, nic nie zostało zmienione. Wykonanie: npm run apply');
}

if (import.meta.main ?? process.argv[1]?.endsWith('setup.ts')) run(() => setup(connect(), process.argv.includes('--apply')));
