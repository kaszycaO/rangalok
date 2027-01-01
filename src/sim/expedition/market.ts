/** Nocny targ: no vampires, time stands still, and Pędzle buy what the Skrzynki did not give. */
import { EXPEDITION, MARKET } from '../../config/expedition.ts';
import { TILE } from '../../config/gameplay.ts';
import type { MarketNpc } from '../../land/types.ts';
import { rollItem, rollWeighted, shuffle } from '../random.ts';
import { QUALITIES, type Quality } from '../upgrades.ts';
import { CURSE_IDS, drawLoot, isHeld, isWeapon, LOOT_IDS, lootOf, WEAPON_IDS, type LootId } from './finds.ts';
import { openGates } from './gates.ts';
import { canGive, giveLoot, refresh, rulesOf, takeLoot, tasteOf } from './loot.ts';
import { difficultyOf, isStanding, priceNow, team, type Coupons, type Deal, type GateKind, type Offer, type Run, type Trade, type Traveller } from './state.ts';

export const isMarket = (run: Pick<Run, 'land'>): boolean => run.land.stage === 'market';

/** Who sells what. */
export const SELLERS: Record<Deal, MarketNpc> = { card: 'sovereign', reroll: 'sovereign', weapon: 'dadi', soup: 'hulia', onion: 'hulia', cure: 'hulia', gamble: 'artist', coupon: 'sovereign', swap: 'safed' };

/** The Kupon that pays for a thing of this quality: the worst she has that is good enough; null without one. Shared with the page. */
export const couponFor = (coupons: Coupons, quality: Quality): Quality | null =>
  QUALITIES.slice(QUALITIES.indexOf(quality)).find((one) => coupons[one] > 0) ?? null;

const offer = (run: Run, player: Traveller, loot: LootId): Offer => ({
  loot,
  price: Math.round(priceNow(MARKET.prices[lootOf(loot).quality], difficultyOf(run)) * (isWeapon(loot) ? 1 : 1 + (rulesOf(player).cards ?? 0))),
});

function dealCards(run: Run, player: Traveller): void {
  const taken: LootId[] = [];
  for (let tries = 0; taken.length < MARKET.cards && tries < 60; tries++) {
    const loot = drawLoot(run.dice, rollWeighted<Quality>(run.dice, MARKET.odds) ?? 'common', tasteOf(player, team(run) === 1));
    // Every Broń is Dadi's, a Cebula is Hulia's.
    if (!isWeapon(loot) && loot !== 'onion' && !taken.includes(loot)) taken.push(loot);
  }
  player.stock.cards = taken.map((loot) => offer(run, player, loot));
}

/** What the stalls have for her. */
export function openStalls(run: Run, player: Traveller): void {
  player.stock = { cards: [], weapons: [], rerolls: 0, gambles: 0 };
  dealCards(run, player);
  const weapons = shuffle(run.dice, WEAPON_IDS.filter((id) => !player.arms.slots.includes(id)));
  player.stock.weapons = weapons.slice(0, MARKET.weapons).map((loot) => offer(run, player, loot));
}

/** The stalls of everybody, each with offers of her own, and the Bramy onward. */
export function openMarket(run: Run): void {
  for (const player of run.players) openStalls(run, player);
  const kinds: GateKind[] = run.completed > 0 && run.completed % EXPEDITION.stages === 0 ? ['onward', 'throne'] : ['onward'];
  const places = run.land.objects.filter(({ type }) => type === 'gate');
  openGates(run, kinds, (_, at) => ({ x: places[at % places.length]!.x, y: places[at % places.length]!.y }));
}

export const rerollCost = (run: Run, { stock }: Traveller): number => priceNow(MARKET.reroll * (stock.rerolls + 1), difficultyOf(run));
export const gambleCost = (run: Run, player: Traveller): number =>
  Math.round(priceNow(MARKET.gamble + MARKET.gambleStep * player.stock.gambles, difficultyOf(run)) * (1 + (rulesOf(player).draw ?? 0)));

/** What a deal costs her now; null when there is no such thing. */
export function costOf(run: Run, player: Traveller, { deal, at }: Trade): number | null {
  const difficulty = difficultyOf(run);
  switch (deal) {
    case 'card':
      return player.stock.cards[at]?.price ?? null;
    case 'weapon':
      return player.stock.weapons[at]?.price ?? null;
    case 'reroll':
      return rerollCost(run, player);
    case 'soup':
      return priceNow(MARKET.soup, difficulty);
    case 'onion':
      return priceNow(MARKET.onion, difficulty);
    case 'cure':
      return CURSE_IDS[at] && player.curses[CURSE_IDS[at]] ? priceNow(MARKET.cure, difficulty) : null;
    case 'gamble':
      return gambleCost(run, player);
    case 'coupon': {
      const card = player.stock.cards[at];
      return card && couponFor(player.coupons, lootOf(card.loot).quality) ? 0 : null;
    }
    case 'swap': {
      const loot = LOOT_IDS[at];
      return loot && canGive({ finds: player.finds, slots: player.arms.slots, onions: player.onions }, loot) ? 0 : null;
    }
  }
}

export function atStall(run: Pick<Run, 'land'>, { x, y }: { x: number; y: number }, npc: MarketNpc): boolean {
  return run.land.objects.some((object) => object.type === 'stall' && object.npc === npc && Math.abs(object.x - x) <= MARKET.reach && Math.abs(object.y - y) <= TILE);
}

export function trade(run: Run, index: number, given: Trade): void {
  const player = run.players[index]!;
  if (!isMarket(run) || !isStanding(player)) return;
  const refuse = (reason: 'brushes' | 'full' | 'far'): void => void run.events.push({ type: 'refused', player: index, reason });
  if (!atStall(run, player.mover.body, SELLERS[given.deal])) return refuse('far');
  const price = costOf(run, player, given);
  if (price === null) return refuse('full');
  if (given.deal === 'soup' && player.hearts >= player.maxHearts) return refuse('full');
  if (given.deal === 'onion' && player.onions > 0) return refuse('full');
  if (player.brushes < price) return refuse('brushes');
  player.brushes -= price;
  const { stock } = player;
  switch (given.deal) {
    case 'card':
      giveLoot(run, index, stock.cards[given.at]!.loot);
      stock.cards[given.at] = null;
      break;
    case 'coupon': {
      const { loot } = stock.cards[given.at]!;
      player.coupons[couponFor(player.coupons, lootOf(loot).quality)!]--;
      giveLoot(run, index, loot);
      stock.cards[given.at] = null;
      break;
    }
    case 'swap': {
      const loot = LOOT_IDS[given.at]!;
      takeLoot(player, loot);
      player.coupons[lootOf(loot).quality]++;
      break;
    }
    case 'weapon':
      giveLoot(run, index, stock.weapons[given.at]!.loot);
      stock.weapons[given.at] = null;
      break;
    case 'reroll':
      stock.rerolls++;
      dealCards(run, player);
      break;
    case 'soup':
      player.hearts = player.maxHearts;
      break;
    case 'onion':
      player.onions++;
      break;
    case 'cure':
      cure(player, given.at);
      break;
    case 'gamble':
      gamble(run, index, price);
      return;
  }
  run.events.push({ type: 'bought', player: index, deal: given.deal, price });
}

/** One Klątwa off; Krucha gives its heart back. */
function cure(player: Traveller, at: number): void {
  const curse = CURSE_IDS[at]!;
  player.curses[curse] = player.curses[curse]! - 1;
  if (player.curses[curse] === 0) delete player.curses[curse];
  if (curse === 'fragile') player.maxHearts++;
  refresh(player);
}

function gamble(run: Run, index: number, price: number): void {
  const player = run.players[index]!;
  player.stock.gambles++;
  const outcome = rollWeighted(run.dice, MARKET.gambleOdds) ?? 'blank';
  let loot: LootId | null = null;
  let name: string | null = null;
  if (outcome === 'junk') name = rollItem(run.dice, run.junk) ?? null;
  else if (outcome !== 'blank') {
    // Never a Broń, which would throw the one in her hand away.
    for (let tries = 0; tries < 20 && (loot === null || isHeld(loot)); tries++) loot = drawLoot(run.dice, outcome, tasteOf(player, team(run) === 1));
    if (loot === null || isHeld(loot) || !giveLoot(run, index, loot)) loot = null;
  }
  run.events.push({ type: 'gambled', player: index, price, loot, name });
}
