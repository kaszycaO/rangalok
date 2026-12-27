/** Writes how the server looks now to audit.json: channels, roles and permissions, no messages. Changes nothing. */
import { writeFileSync } from 'node:fs';
import { ChannelType, PermissionsBitField, SnowflakeUtil } from 'discord.js';
import { connect, findGuild, readChannels, readSelf, run } from './api.ts';

const names = (bits: string): string[] => new PermissionsBitField(BigInt(bits)).toArray();

run(async () => {
  const rest = connect();
  const guild = await findGuild(rest);
  const [channels, self] = [await readChannels(rest, guild.id), await readSelf(rest)];
  const roleName = new Map(guild.roles.map(({ id, name }) => [id, name]));
  const view = {
    server: { id: guild.id, name: guild.name, features: guild.features, bot: self.id },
    roles: guild.roles
      .toSorted((a, b) => b.position - a.position)
      .map(({ id, name, position, managed, permissions }) => ({ id, name, position, managed, permissions: names(permissions) })),
    channels: channels
      .toSorted((a, b) => a.position - b.position)
      .map((channel) => ({
        id: channel.id,
        name: channel.name,
        type: ChannelType[channel.type],
        category: channels.find(({ id }) => id === channel.parent_id)?.name ?? null,
        position: channel.position,
        topic: 'topic' in channel ? (channel.topic ?? null) : null,
        lastMessage: 'last_message_id' in channel && channel.last_message_id ? new Date(SnowflakeUtil.timestampFrom(channel.last_message_id)).toISOString().slice(0, 10) : null,
        overwrites: (channel.permission_overwrites ?? []).map(({ id, allow, deny }) => ({ id, for: roleName.get(id) ?? 'osoba lub bot', allow: names(allow), deny: names(deny) })),
      })),
  };
  const path = new URL('../audit.json', import.meta.url);
  writeFileSync(path, `${JSON.stringify(view, null, 2)}\n`);
  console.log(`${guild.name}: ${view.channels.length} kanałów i kategorii, ${view.roles.length} ról. Zapisano w discord/audit.json.`);
});
