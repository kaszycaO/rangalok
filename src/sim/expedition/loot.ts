import { CAPS, CHESTS, CURSE_EFFECTS, DIFFICULTY, EXPEDITION, FIND_EFFECTS, RUN_CLASSES, WEAPONS, type RunClassRules } from '../../config/expedition.ts';
import { BREATH, HEROINE, PLAYER_LIMITS, TILE } from '../../config/gameplay.ts';
import { statsOf } from '../classes.ts';
import { isBreathed, type Arms } from '../player.ts';
import { rollBetween, rollItem, roll, shuffle } from '../random.ts';
import type { Quality } from '../upgrades.ts';
import { spawnFoe } from './director.ts';
import { copiesOf, CURSE_IDS, drawLoot, drawQuality, fading, isHeld, isWeapon, WEAPON_FINDS, type LootChestKind, type CurseId, type FindId, type Finds, type LootId, type Taste } from './finds.ts';
import { besideGates, vote } from './gates.ts';
import { wakeStatue } from './wardens.ts';
import { difficultyOf, isStanding, pay, priceNow, team, type Chest, type Drop, type Run, type Traveller } from './state.ts';
import { groundUnder } from './weapons.ts';

export const rulesOf = (player: Pick<Traveller, 'classId'>): RunClassRules => RUN_CLASSES[player.classId];

/** Her speed with these Lekkie stopy, never over what the Krainy are checked for. */
const speedWith = (player: Pick<Traveller, 'classId'>, feet: number): number =>
  HEROINE.runSpeed * Math.min(PLAYER_LIMITS.runFactor, 1 + statsOf(player.classId).run + FIND_EFFECTS.feet * feet);

/** Znaleziska, and every Broń besides the breath and the one her Klasa starts with. */
export const heldBy = (player: Traveller): number =>
  Object.values(player.finds).reduce<number>((sum, count) => sum + (count ?? 0), 0) + player.arms.slots.filter((slot) => slot !== null && slot !== 'breath' && !rulesOf(player).starts?.includes(slot)).length;

/** Numbers that follow from her Klasa and what she has: at the start and after each change. */
export function refresh(player: Traveller): void {
  const { mover, breath, arms, powers, finds, curses } = player;
  const count = (id: FindId): number => copiesOf(finds, id);
  const stats = statsOf(player.classId);
  const rules = rulesOf(player);
  mover.canDash = true;
  mover.runSpeed = speedWith(player, count('feet'));
  mover.jump.speed = Math.sqrt(HEROINE.jumpSpeed ** 2 * (1 + stats.jump) + 2 * HEROINE.gravity * TILE * Math.min(CAPS.springs, count('spring')));
  mover.jump.airJumps = Math.min(CAPS.airJumps, count('leap'));
  powers.damage = (1 + FIND_EFFECTS.sharp * count('sharp')) * (rules.damage ?? 1);
  powers.garlic = 1;
  powers.plain = rules.plain ?? 1;
  powers.stomp = 1 + FIND_EFFECTS.soles * count('soles');
  powers.reach = (1 + fading(count('far'), FIND_EFFECTS.far)) * (1 + (rules.reach ?? 0));
  powers.breathReach = 1 + (rules.breathReach ?? 0);
  powers.reviveRate = stats.reviveRate + FIND_EFFECTS.hands * count('hands');
  powers.regen = (1 + FIND_EFFECTS.socks * count('socks')) * CURSE_EFFECTS.cold ** (curses.cold ?? 0);
  powers.pay = 1 + FIND_EFFECTS.huntress * count('huntress');
  powers.chili = fading(count('chili'), FIND_EFFECTS.chili);
  powers.garland = fading(count('garland'), FIND_EFFECTS.garland);
  powers.push = fading(count('push'), FIND_EFFECTS.push);
  powers.reek = FIND_EFFECTS.reek.perSecond * count('reek') + (rules.reek ?? 0);
  powers.slayer = 1 + FIND_EFFECTS.slayer * count('slayer');
  powers.mask = count('mask') > 0;
  powers.series = count('series');
  powers.longer = 1 + FIND_EFFECTS.series.longer * count('series');
  powers.tooth = count('tooth') > 0 ? Math.max(FIND_EFFECTS.tooth.fewest, FIND_EFFECTS.tooth.every - count('tooth') + 1) : 0;
  powers.dear = (1 + CURSE_EFFECTS.dear * (curses.dear ?? 0)) * (1 + (rules.chests ?? 0)) * (1 - fading(count('haggle'), FIND_EFFECTS.haggle));
  powers.feet = 1 + FIND_EFFECTS.bigfeet * count('bigfeet');
  powers.oil = count('oil') > 0 ? FIND_EFFECTS.oil.reach + FIND_EFFECTS.oil.more * (count('oil') - 1) : 0;
  const { perTile, push, morePush } = FIND_EFFECTS.crasher;
  powers.plunge = perTile * count('crasher');
  powers.shove = count('crasher') > 0 ? push + morePush * (count('crasher') - 1) : 0;
  arms.disarmed = count('crasher') > 0;
  powers.pull = 1 / (1 + CURSE_EFFECTS.magnet * (curses.magnet ?? 0));
  breath.duration = BREATH.duration * powers.longer;
  // The wait of the breath is counted by its place, like that of any Broń.
  breath.cooldown = 0;
  const slower = (1 + CURSE_EFFECTS.gasp * (curses.gasp ?? 0)) / (1 + FIND_EFFECTS.lungs * count('lungs'));
  arms.cooldowns = arms.slots.map((weapon) => {
    if (weapon === null) return 0;
    if (weapon === 'spikes') return WEAPONS.spikes.cooldown;
    return WEAPONS[weapon].cooldown * slower * (WEAPON_FINDS[weapon].garlic ? (rules.garlicCooldown ?? 1) : 1);
  }) as [number, number];
}

/** What she may still find; `alone` in a Wyprawa with nobody else. */
export function tasteOf(player: Traveller, alone = false): Taste {
  const limit = HEROINE.runSpeed * PLAYER_LIMITS.runFactor;
  return { alone, finds: player.finds, weapons: player.arms.slots, onions: player.onions, fastest: player.mover.runSpeed >= limit - 1e-6 };
}

export const chestPrice = ({ price }: Pick<Chest, 'price'>, dear: number): number => Math.round(price * dear);

/** Skrzynki of a Kraina just entered, in some of its places; the hard ones only for a few big ones. */
export function placeChests(run: Run, near: readonly { x: number; y: number }[]): void {
  const { dice, land } = run;
  const players = team(run);
  const difficulty = difficultyOf(run);
  const spots = land.objects.flatMap((object) => (object.type === 'chest' ? [object] : []));
  const free = shuffle(dice, spots.filter((spot) => !spot.hard && !near.some((other) => Math.hypot(other.x - spot.x, other.y - spot.y) < CHESTS.gap)));
  const hard = shuffle(dice, spots.filter((spot) => spot.hard));
  run.chests = [];
  const put = (kind: LootChestKind, spot: { x: number; y: number } | undefined): void => {
    if (!spot) return;
    const price = kind === 'cursed' ? 0 : priceNow(CHESTS[kind].price, difficulty);
    run.chests.push({ id: run.nextId++, kind, x: spot.x, y: spot.y, price, opened: false });
  };
  const count = ({ count: base, perPlayer }: { count: number; perPlayer: number }): number => base + perPlayer * (players - 1);
  const large = count(CHESTS.large);
  const high = Math.min(CHESTS.hard, hard.length, large - 1);
  for (let at = 0; at < large; at++) put('large', at < high ? hard[at] : free.pop());
  for (let at = 0; at < count(CHESTS.small); at++) put('small', free.pop());
  if (roll(dice) < CHESTS.cursed) put('cursed', free.pop());
  placeDeposits(run, near);
}

/** Depozyty stand anywhere on the ground a vampire walks, away from everything else. */
function placeDeposits(run: Run, near: readonly { x: number; y: number }[]): void {
  const { deposit } = CHESTS;
  let left = deposit.count + deposit.perPlayer * (team(run) - 1);
  const taken = [...near, ...run.chests];
  for (const { x, y } of shuffle(run.dice, [...run.ways.ground])) {
    if (left === 0) return;
    if (taken.some((other) => Math.hypot(other.x - x, other.y - y) < deposit.gap)) continue;
    const one: Chest = { id: run.nextId++, kind: 'deposit', x, y, price: 0, opened: false };
    run.chests.push(one);
    taken.push(one);
    left--;
  }
}

/** What is in a Depozyt goes to whoever opens it, a part to everyone else standing, as for a vampire. */
function openDeposit(run: Run, index: number, chest: Chest): void {
  const holds = rollBetween(run.dice, CHESTS.deposit.holds) * difficultyOf(run) ** DIFFICULTY.pay;
  chest.opened = true;
  run.players.forEach((player, at) => {
    if (!isStanding(player)) return;
    const brushes = Math.round(holds * (at === index ? 1 : EXPEDITION.shared));
    pay(player, brushes);
    if (at === index) run.events.push({ type: 'opened', player: at, chest: chest.id, brushes });
  });
}

/** On the ground near a point; over a Dziura where nothing would hold it, at the feet of whoever let it go. */
export function dropLoot(run: Run, loot: LootId, x: number, y: number, curse: CurseId | null = null): Drop {
  let place = { x, y };
  for (const dx of [0, -TILE, TILE]) {
    const ground = groundUnder(run, x + dx, y, 12);
    if (ground === null) continue;
    place = { x: x + dx, y: ground };
    break;
  }
  const drop = { id: run.nextId++, loot, curse, x: besideGates(run, place.x, place.y), y: place.y };
  run.drops.push(drop);
  return drop;
}

export function openChest(run: Run, index: number, chest: Chest): void {
  if (chest.kind === 'deposit') return openDeposit(run, index, chest);
  const player = run.players[index]!;
  const price = chestPrice(chest, player.powers.dear);
  if (player.brushes < price) {
    run.events.push({ type: 'refused', player: index, reason: 'brushes' });
    return;
  }
  player.brushes -= price;
  chest.opened = true;
  run.events.push({ type: 'opened', player: index, chest: chest.id, brushes: 0 });
  const quality: Quality = drawQuality(run.dice, chest.kind, rulesOf(player).luck);
  const curse = chest.kind === 'cursed' ? rollItem(run.dice, CURSE_IDS)! : null;
  const side = chest.x < player.mover.body.x ? -1 : 1;
  dropLoot(run, drawLoot(run.dice, quality, tasteOf(player, team(run) === 1)), chest.x + side * TILE * 1.25, chest.y, curse);
  for (let at = 0; at < (player.curses.debt ?? 0); at++) spawnFoe(run, 'vampire', { x: chest.x, y: chest.y }, [], 0).called = true;
}

/** Where a new Broń goes: an empty place, else the one in her hand; the Ruchome kołki never leave theirs. */
export function slotFor({ slots, active }: Pick<Arms, 'slots' | 'active'>): 0 | 1 {
  const empty = slots.indexOf(null);
  if (empty >= 0) return empty as 0 | 1;
  return slots[active] === 'spikes' ? (active === 0 ? 1 : 0) : active;
}

/** Whether Safed takes it from her: not the Ruchome kołki, which stay for good, nor the last Broń she can use. */
export function canGive({ finds, slots, onions }: { finds: Finds; slots: Arms['slots']; onions: number }, loot: LootId): boolean {
  if (loot === 'onion') return onions > 0;
  if (!isHeld(loot)) return (finds[loot] ?? 0) > 0;
  return isWeapon(loot) && slots.includes(loot) && (Boolean(finds.crasher) || slots.some((slot) => slot !== null && slot !== loot && isWeapon(slot)));
}

/** One of it no longer hers; ask canGive first. */
export function takeLoot(player: Traveller, loot: LootId): void {
  const { arms, finds } = player;
  if (isHeld(loot)) {
    const slot = arms.slots.indexOf(loot) as 0 | 1;
    if (slot === arms.active) player.breath.reset();
    arms.slots[slot] = null;
    arms.waits[slot] = 0;
    if (arms.slots[arms.active] === null) arms.active = arms.active === 0 ? 1 : 0;
  } else if (loot === 'onion') {
    player.onions--;
  } else {
    const working = copiesOf(finds, loot);
    finds[loot] = finds[loot]! - 1;
    if (finds[loot] === 0) delete finds[loot];
    if (loot === 'heart' && copiesOf(finds, loot) < working) {
      player.maxHearts = Math.max(1, player.maxHearts - 1);
      player.hearts = Math.min(player.hearts, player.maxHearts);
    }
  }
  refresh(player);
}

/** Hers now. False when she cannot have it: a second Cebula, a Broń she holds. */
export function giveLoot(run: Run, index: number, loot: LootId, curse: CurseId | null = null): boolean {
  const player = run.players[index]!;
  const { arms } = player;
  if (isHeld(loot)) {
    if (arms.slots.includes(loot)) return false;
    const slot = slotFor(arms);
    const old = arms.slots[slot];
    if (old !== null) dropLoot(run, old, player.mover.body.x, player.mover.body.y);
    if (isBreathed(old)) player.breath.reset();
    arms.slots[slot] = loot;
    arms.waits[slot] = 0;
  } else if (loot === 'onion') {
    if (player.onions > 0) return false;
    player.onions++;
  } else {
    const working = copiesOf(player.finds, loot);
    player.finds[loot] = (player.finds[loot] ?? 0) + 1;
    if (loot === 'heart' && copiesOf(player.finds, loot) > working) {
      player.maxHearts++;
      player.hearts++;
    }
    if (loot === 'crasher') {
      player.breath.reset();
      player.smokeLeft = 0;
    }
  }
  // With a HeadCrasher only the Ruchome kołki are of any use in her hand.
  if (player.finds.crasher && arms.slots.includes('spikes')) arms.active = arms.slots.indexOf('spikes') as 0 | 1;
  if (curse) addCurse(player, curse);
  refresh(player);
  run.events.push({ type: 'taken', player: index, loot, curse });
  return true;
}

function addCurse(player: Traveller, curse: CurseId): void {
  player.curses[curse] = (player.curses[curse] ?? 0) + 1;
  if (curse !== 'fragile') return;
  player.maxHearts = Math.max(1, player.maxHearts - 1);
  player.hearts = Math.min(player.hearts, player.maxHearts);
}

const within = (from: { x: number; y: number }, to: { x: number; y: number }): boolean =>
  Math.abs(from.x - to.x) <= CHESTS.reach.x && Math.abs(from.y - to.y) <= CHESTS.reach.y;

/** What Interakcja would do here: the nearest of what she can reach. Shared with the page, which shows it. */
export function nearest<T extends { x: number; y: number }>(feet: { x: number; y: number }, things: readonly T[]): T | null {
  let best: T | null = null;
  for (const thing of things) {
    if (within(feet, thing) && (!best || Math.abs(thing.x - feet.x) < Math.abs(best.x - feet.x))) best = thing;
  }
  return best;
}

/** The thing on the ground Interakcja would take: none when a Brama is as near, so that nothing can stand in its way. Shared with the page. */
export function dropAt<T extends { x: number; y: number }>(feet: { x: number; y: number }, drops: readonly T[], gates: readonly { x: number; y: number }[]): T | null {
  const drop = nearest(feet, drops);
  const gate = drop && nearest(feet, gates);
  return gate && Math.abs(gate.x - feet.x) <= Math.abs(drop.x - feet.x) ? null : drop;
}

/** Interakcja pressed, with nobody to revive: a thing on the ground first, then a Skrzynka. True when it did something. */
export function interact(run: Run, index: number): boolean {
  const player = run.players[index]!;
  const { body } = player.mover;
  const drop = dropAt(body, run.drops, run.gates);
  if (drop) {
    // Off the ground first: a Broń it replaces lands in the same place.
    run.drops = run.drops.filter((one) => one !== drop);
    if (!giveLoot(run, index, drop.loot, drop.curse)) {
      run.drops.push(drop);
      run.events.push({ type: 'refused', player: index, reason: 'full' });
    }
    return true;
  }
  const chest = nearest(body, run.chests.filter(({ opened }) => !opened));
  if (chest) {
    openChest(run, index, chest);
    return true;
  }
  const gate = nearest(body, run.gates);
  if (gate) {
    vote(run, index, gate);
    return true;
  }
  if (run.statue?.state !== 'idle' || !nearest(body, [run.statue])) return false;
  wakeStatue(run, index);
  return true;
}
