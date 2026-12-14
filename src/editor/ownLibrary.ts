import { ApiError, type Profile, type Send } from '../account/api';
import { blocksUsed } from '../level/own';
import type { Level, OwnAssets, OwnBlock, OwnTexture } from '../level/types';

export type OwnKind = 'texture' | 'block';

/** How the editor stands with the server's own Tekstury and Klocki. */
export type LibraryState = 'loading' | 'ready' | 'signed-out' | 'offline';

interface Listing {
  textures: (OwnTexture & { id: string })[];
  blocks: (OwnBlock & { id: string })[];
}

const without = <T extends { id: string }>({ id: _, ...rest }: T): Omit<T, 'id'> => rest;

/**
 * Own Tekstury and Klocki: kept on the server, the same in every browser and level (docs/adr/0005). Anyone signed in
 * uses them; only an admin draws, changes or removes them.
 */
export class OwnLibrary {
  textures: Record<string, OwnTexture> = {};
  blocks: Record<string, OwnBlock> = {};
  admin = false;
  state: LibraryState = 'loading';
  /** Called after anything here has changed. */
  onChange: () => void = () => {};
  private readonly send: Send;

  constructor(send: Send) {
    this.send = send;
  }

  async load(): Promise<void> {
    try {
      const me = await this.send<Profile>('GET', 'me');
      const { textures, blocks } = await this.send<Listing>('GET', 'own');
      this.admin = me.admin;
      // What a level brought with it stays unless the server has its own copy.
      this.textures = { ...this.textures, ...Object.fromEntries(textures.map((one) => [one.id, without(one)])) };
      this.blocks = { ...this.blocks, ...Object.fromEntries(blocks.map((one) => [one.id, without(one)])) };
      this.state = 'ready';
    } catch (error) {
      this.state = error instanceof ApiError && error.code === 'signed-out' ? 'signed-out' : 'offline';
    }
    this.onChange();
  }

  /** Throws an ApiError when the server refuses. */
  async save(kind: 'texture', id: string, value: OwnTexture): Promise<void>;
  async save(kind: 'block', id: string, value: OwnBlock): Promise<void>;
  async save(kind: OwnKind, id: string, value: OwnTexture | OwnBlock): Promise<void> {
    await this.send('PUT', `own/${kind}/${id}`, value);
    if (kind === 'texture') this.textures = { ...this.textures, [id]: value as OwnTexture };
    else this.blocks = { ...this.blocks, [id]: value as OwnBlock };
    this.onChange();
  }

  async remove(kind: OwnKind, id: string): Promise<void> {
    await this.send('DELETE', `own/${kind}/${id}`, {});
    if (kind === 'texture') {
      const { [id]: _, ...rest } = this.textures;
      this.textures = rest;
    } else {
      const { [id]: _, ...rest } = this.blocks;
      this.blocks = rest;
    }
    this.onChange();
  }

  /** Keeps what a level opened from a file brought, unless the server has its own copy; returns the level without it. */
  adopt(level: Level): Level {
    const { own, ...rest } = level;
    if (!own) return level;
    this.textures = { ...own.textures, ...this.textures };
    this.blocks = { ...own.blocks, ...this.blocks };
    this.onChange();
    return rest;
  }

  /** The level with the own Tekstury and Klocki it uses, as the game and level:import need it. */
  attach(level: Level): Level {
    const own: OwnAssets = {};
    const textures = (level.textures ?? []).filter((id) => this.textures[id]);
    if (textures.length > 0) own.textures = Object.fromEntries(textures.map((id) => [id, this.textures[id]!]));
    const blocks = [...blocksUsed(level)].filter((id) => this.blocks[id]);
    if (blocks.length > 0) own.blocks = Object.fromEntries(blocks.map((id) => [id, this.blocks[id]!]));
    return Object.keys(own).length > 0 ? { ...level, own } : level;
  }
}
