/** Kromki chleba, Skiny and Emotki of the accounts (docs/Fale-multiplayer.md §20). Kept apart from the state, which the page writes. */
import { randomInt } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { DRAW } from '../src/config/bread.ts';
import { isExtraEmote } from '../src/sim/signals.ts';
import { drawPrize, hasAll, skinOf, type Drawn, type Wallet } from '../src/sim/skins.ts';
import { transaction } from './db.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS skins (
  account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  bread INTEGER NOT NULL DEFAULT 0 CHECK (bread >= 0),
  owned TEXT NOT NULL DEFAULT '[]',
  emotes TEXT NOT NULL DEFAULT '[]'
) STRICT;
`;

/** Refused; the code goes to the page. */
export class SkinError extends Error {
  readonly code: 'no-skin' | 'draw-only' | 'owned' | 'no-bread' | 'all-owned';

  constructor(code: SkinError['code']) {
    super(code);
    this.code = code;
  }
}

const RANGE = 2 ** 32;

export function createSkinStore(db: DatabaseSync, random: () => number = () => randomInt(RANGE) / RANGE) {
  db.exec(SCHEMA);
  // A column added after the table was first made.
  if (!(db.prepare('PRAGMA table_info(skins)').all() as { name: string }[]).some(({ name }) => name === 'emotes')) db.exec("ALTER TABLE skins ADD COLUMN emotes TEXT NOT NULL DEFAULT '[]'");

  const wallet = (account: number): Wallet => {
    const row = db.prepare('SELECT bread, owned, emotes FROM skins WHERE account_id = ?').get(account) as { bread: number; owned: string; emotes: string } | undefined;
    if (!row) return { bread: 0, skins: [], emotes: [] };
    return { bread: row.bread, skins: (JSON.parse(row.owned) as unknown[]).flatMap((id) => skinOf(id)?.id ?? []), emotes: (JSON.parse(row.emotes) as unknown[]).filter(isExtraEmote) };
  };
  const write = (account: number, { bread, skins, emotes }: Wallet): Wallet => {
    db.prepare('INSERT INTO skins (account_id, bread, owned, emotes) VALUES (?, ?, ?, ?) ON CONFLICT (account_id) DO UPDATE SET bread = excluded.bread, owned = excluded.owned, emotes = excluded.emotes').run(account, bread, JSON.stringify(skins), JSON.stringify(emotes));
    return { bread, skins, emotes };
  };

  return {
    wallet,

    /** For a match; called inside the transaction that saves its result. */
    add(account: number, bread: number): void {
      if (bread > 0) db.prepare('INSERT INTO skins (account_id, bread) VALUES (?, ?) ON CONFLICT (account_id) DO UPDATE SET bread = bread + excluded.bread').run(account, bread);
    },

    buy(account: number, id: string): Wallet {
      return transaction(db, () => {
        const skin = skinOf(id);
        const { bread, skins, emotes } = wallet(account);
        if (!skin) throw new SkinError('no-skin');
        if (skins.includes(skin.id)) throw new SkinError('owned');
        if (skin.price === null) throw new SkinError('draw-only');
        if (bread < skin.price) throw new SkinError('no-bread');
        return write(account, { bread: bread - skin.price, skins: [...skins, skin.id], emotes });
      });
    },

    draw(account: number): { wallet: Wallet; drawn: Drawn } {
      return transaction(db, () => {
        const { bread, skins, emotes } = wallet(account);
        if (hasAll({ skins, emotes })) throw new SkinError('all-owned');
        if (bread < DRAW.price) throw new SkinError('no-bread');
        const drawn = drawPrize({ skins, emotes }, random);
        return { wallet: write(account, { bread: bread - DRAW.price + drawn.back, skins: drawn.skin === null ? skins : [...skins, drawn.skin], emotes: drawn.emote === null ? emotes : [...emotes, drawn.emote] }), drawn };
      });
    },
  };
}

export type SkinStore = ReturnType<typeof createSkinStore>;
