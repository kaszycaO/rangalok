/** Kromki chleba and skiny of the accounts (docs/Fale-multiplayer.md §20). Kept apart from the state, which the page writes. */
import { randomInt } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { DRAW } from '../src/config/bread.ts';
import { drawSkin, SKINS, skinOf, type DrawnSkin, type Wallet } from '../src/sim/skins.ts';
import { transaction } from './db.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS skins (
  account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  bread INTEGER NOT NULL DEFAULT 0 CHECK (bread >= 0),
  owned TEXT NOT NULL DEFAULT '[]'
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

  const wallet = (account: number): Wallet => {
    const row = db.prepare('SELECT bread, owned FROM skins WHERE account_id = ?').get(account) as { bread: number; owned: string } | undefined;
    if (!row) return { bread: 0, skins: [] };
    return { bread: row.bread, skins: (JSON.parse(row.owned) as unknown[]).flatMap((id) => skinOf(id)?.id ?? []) };
  };
  const write = (account: number, { bread, skins }: Wallet): Wallet => {
    db.prepare('INSERT INTO skins (account_id, bread, owned) VALUES (?, ?, ?) ON CONFLICT (account_id) DO UPDATE SET bread = excluded.bread, owned = excluded.owned').run(account, bread, JSON.stringify(skins));
    return { bread, skins };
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
        const { bread, skins } = wallet(account);
        if (!skin) throw new SkinError('no-skin');
        if (skins.includes(skin.id)) throw new SkinError('owned');
        if (skin.price === null) throw new SkinError('draw-only');
        if (bread < skin.price) throw new SkinError('no-bread');
        return write(account, { bread: bread - skin.price, skins: [...skins, skin.id] });
      });
    },

    draw(account: number): { wallet: Wallet; drawn: DrawnSkin } {
      return transaction(db, () => {
        const { bread, skins } = wallet(account);
        if (SKINS.every(({ id }) => skins.includes(id))) throw new SkinError('all-owned');
        if (bread < DRAW.price) throw new SkinError('no-bread');
        const drawn = drawSkin(skins, random);
        return { wallet: write(account, { bread: bread - DRAW.price + drawn.back, skins: drawn.skin === null ? skins : [...skins, drawn.skin] }), drawn };
      });
    },
  };
}

export type SkinStore = ReturnType<typeof createSkinStore>;
