import { ARMOUR_SAFE, BLEED, BURN, DIFFICULTY, DIRECTOR, EXPEDITION, FIND_EFFECTS, FOES, RUN_ELITES, RUN_STOMP, WARDENS } from '../../config/expedition.ts';
import { HEDGE_VAMPIRE, MATCH, TILE, WAVES, WAVE_VAMPIRES } from '../../config/gameplay.ts';
import { overlaps, touchesCircle, type Box } from '../../core/box.ts';
import { threatBox, type ThreatKind } from '../bossAttacks.ts';
import { roll } from '../random.ts';
import { scareVampire } from '../vampire.ts';
import { foeBox, isActive, type Foe, type FoeType } from './foes.ts';
import { copiesOf } from './finds.ts';
import { rulesOf } from './loot.ts';
import { reignFloor } from './throne.ts';
import { isAway, isGuarded, isShielded, wardenBeaten } from './wardens.ts';
import { difficultyOf, heal, isStanding, pay, type DealtBy, type Run, type RunHitSource, type Traveller } from './state.ts';
import { groundUnder } from './weapons.ts';

/** A blow of a player to a vampire. */
export interface Blow {
  /** Before her powers. */
  damage: number;
  kind: 'garlic' | 'plain' | 'stomp';
  /** For the numbers of the balance. */
  with: DealtBy;
  /** Of a Nóż. */
  bleeds?: boolean;
  /** Fire: one more stack of Podpalenie. */
  burns?: boolean;
  /** Which way it pushes, and how much as a part of her Odrzut. */
  push?: number;
  /** Leapt here along the Łańcuszek: it leaps no further. */
  leapt?: boolean;
}

export type BlowResult = 'none' | 'armour' | 'hurt' | 'defeated';

/** A Szary near it takes a part of every blow. */
function greyed(run: Run, foe: Foe): boolean {
  const { reach } = RUN_ELITES.grey;
  return run.foes.some((other) => other !== foe && other.elites.includes('grey') && isActive(other) && Math.hypot(other.body.x - foe.body.x, other.body.y - foe.body.y) <= reach);
}

/** A friend of hers on her feet, this near. */
const isNear = ({ mover: { body } }: Traveller, { mover: { body: other } }: Traveller, reach: number): boolean => Math.hypot(body.x - other.x, body.y - other.y) <= reach;
export const friendsNear = (run: Run, player: Traveller, reach: number): Traveller[] => run.players.filter((other) => other !== player && isStanding(other) && isNear(player, other, reach));

/** Of her team only she is left on her feet, with somebody fallen or out. */
export const isLast = (run: Run, player: Traveller): boolean =>
  run.players.some(({ left, state }) => left === null && state !== 'standing') && run.players.every((other) => other === player || !isStanding(other));

/** How many times as hard her Broń and Kołki hit this vampire now: what her Klasa and Znaleziska, and those of her friends, make of where she stands. */
export function situation(run: Run, foe: Foe, by: number): number {
  const player = run.players[by]!;
  const { finds, mover: { body } } = player;
  const { courage, amok, opener, inspire, oath, lastScene } = FIND_EFFECTS;
  let times = 1;
  const brave = copiesOf(finds, 'courage');
  if (brave > 0 && touchesCircle(foeBox(foe), body.x, body.y - body.height / 2, courage.reach + Math.floor(brave / courage.every) * courage.more)) times *= 1 + courage.damage * brave;
  times *= 1 + amok * copiesOf(finds, 'amok') * Math.floor(player.maxHearts - player.hearts);
  const whole = foe.life >= foe.mostLife && (!foe.warden || foe.warden.plate >= foe.warden.mostPlate);
  if (whole) times *= 1 + opener * copiesOf(finds, 'opener');
  const inspired = copiesOf(finds, 'inspire');
  if (inspired > 0) times *= 1 + Math.min(inspire.friends, friendsNear(run, player, inspire.reach).length) * ((1 + inspire.damage) ** inspired - 1);
  times *= (1 + oath.damage) ** Math.max(0, ...friendsNear(run, player, oath.reach).map((friend) => copiesOf(friend.finds, 'oath')));
  const last = copiesOf(finds, 'lastScene');
  if (last > 0 && isLast(run, player)) times *= 1 + lastScene.damage * last;
  const { far } = rulesOf(player);
  if (far && !touchesCircle(foeBox(foe), body.x, body.y - body.height / 2, far.from)) times *= far.damage;
  return times;
}

export function strike(run: Run, foe: Foe, by: number, blow: Blow): BlowResult {
  if (!isActive(foe) || foe.shakenLeft > 0 || isAway(foe) || isGuarded(foe)) return 'none';
  const { kind } = blow;
  const { powers } = run.players[by]!;
  const traits = WAVE_VAMPIRES[foe.type];
  if (kind === 'garlic' && traits.breathProof && !powers.mask) return 'none';
  if (kind === 'stomp' && traits.stompProof && powers.plunge === 0) return 'none';
  if (kind === 'stomp') stun(foe);
  foe.shownLeft = HEDGE_VAMPIRE.shownTime;
  if (foe.armour > 0) {
    foe.armour--;
    foe.shakenLeft = ARMOUR_SAFE;
    run.events.push({ type: 'armour', id: foe.id });
    return 'armour';
  }
  let damage = blow.damage * (kind === 'stomp' ? powers.stomp : powers.damage * (kind === 'garlic' ? powers.garlic : powers.plain));
  if (powers.chili > 0 && roll(run.dice) < powers.chili) damage *= 2;
  if (foe.warden !== null || foe.elites.length > 0) damage *= powers.slayer;
  damage *= situation(run, foe, by);
  const at = { x: foe.body.x, y: foe.body.y - foe.body.height / 2 };
  const result = wound(run, foe, by, damage, blow.with);
  if (result === 'hurt') leaveEffects(run, foe, by, blow);
  if (kind !== 'stomp' && !blow.leapt && powers.garland > 0 && roll(run.dice) < powers.garland) leapOn(run, foe, by, { ...blow, damage: blow.damage * FIND_EFFECTS.garland.damage }, at);
  return result;
}

/** Still and harmless; by her Kołki long enough to get off its head. A Strażnik only does not hurt by touch. */
function stun(foe: Foe, time: number = RUN_STOMP.stun): void {
  if (foe.warden !== null) {
    foe.stunLeft = Math.max(foe.stunLeft, RUN_STOMP.wardenStun);
    return;
  }
  foe.stunLeft = Math.max(foe.stunLeft, time);
  foe.restLeft = Math.max(foe.restLeft, time);
  foe.warningLeft = 0;
  foe.gather = null;
}

/** One more stack of Podpalenie; all of them burn as long as the newest. */
export function ignite(foe: Foe, by: number): void {
  foe.burn = { stacks: Math.min(BURN.most, (foe.burn?.stacks ?? 0) + 1), left: BURN.time, by };
}

function leaveEffects(run: Run, foe: Foe, by: number, { kind, bleeds, burns, push = 0 }: Blow): void {
  const { powers } = run.players[by]!;
  if (kind === 'garlic' && powers.reek > 0) {
    const { time } = FIND_EFFECTS.reek;
    foe.reek = { perSecond: Math.max(powers.reek * powers.damage, foe.reek?.perSecond ?? 0), left: time, by };
  }
  if (bleeds) {
    const before = foe.bleed && foe.bleed.left > 0 ? foe.bleed.perSecond : 0;
    foe.bleed = { perSecond: Math.min(BLEED.most, before + BLEED.perSecond), left: BLEED.time, by };
  }
  if (burns) ignite(foe, by);
  if (push !== 0 && powers.push > 0 && foe.warden === null) pushFoe(run, foe, push * powers.push);
}

/** Moved aside bit by bit, as far as no wall stands there and no Dziura opens under one on its feet. */
function pushFoe(run: Run, foe: Foe, distance: number): void {
  const { body } = foe;
  // One on its way up a ledge still keeps the edge it takes, even in the step it leaves the ground.
  const walks = body.blocked.down && foe.leap === null;
  const side = Math.sign(distance);
  for (let left = Math.abs(distance); left > 0; left -= TILE / 2) {
    const x = body.x + side * Math.min(left, TILE / 2);
    const column = Math.floor((x + (side * body.width) / 2) / TILE);
    for (let row = Math.floor((body.y - body.height) / TILE); row <= Math.floor((body.y - 1) / TILE); row++) if (run.ways.grid.isSolid(column, row)) return;
    if (walks && groundUnder(run, x, body.y, 12) === null) return;
    body.x = x;
    // It is no longer where it was going to jump from.
    if (walks) Object.assign(foe, { gather: null, edge: null });
  }
}

/** Łańcuszek lampek: on to the nearest vampires, one after another, one more with every two copies. */
function leapOn(run: Run, first: Foe, by: number, blow: Blow, from: { x: number; y: number }): void {
  const count = 1 + Math.ceil(copiesOf(run.players[by]!.finds, 'garland') / 2);
  const points: [number, number][] = [[from.x, from.y]];
  const hit = new Set([first.id]);
  for (let at = 0; at < count; at++) {
    const [x, y] = points.at(-1)!;
    let next: Foe | null = null;
    let nearest: number = FIND_EFFECTS.garland.reach;
    for (const foe of run.foes) {
      if (hit.has(foe.id) || !isActive(foe)) continue;
      const distance = Math.hypot(foe.body.x - x, foe.body.y - foe.body.height / 2 - y);
      if (distance >= nearest) continue;
      next = foe;
      nearest = distance;
    }
    if (!next) break;
    hit.add(next.id);
    points.push([next.body.x, next.body.y - next.body.height / 2]);
    strike(run, next, by, { ...blow, leapt: true, push: 0 });
  }
  if (points.length > 1) run.events.push({ type: 'chain', points: points.map(([x, y]) => [Math.round(x), Math.round(y)]) });
}

/** Zaczadzenie, Krwawienie and Podpalenie, twice a second. */
export function stepEffects(run: Run): void {
  const every = Math.round(500 / MATCH.stepMs);
  for (const foe of [...run.foes]) {
    for (const [effect, what] of [[foe.reek, 'reek'], [foe.bleed, 'bleed']] as const) {
      if (!effect) continue;
      effect.left -= MATCH.stepMs;
      if ((run.frame + foe.id) % every === 0 && isActive(foe)) wound(run, foe, effect.by, (effect.perSecond * (what === 'bleed' ? run.players[effect.by]!.powers.damage : 1)) / 2, what);
    }
    const { burn } = foe;
    if (burn) {
      burn.left -= MATCH.stepMs;
      if ((run.frame + foe.id) % every === 0 && isActive(foe)) wound(run, foe, burn.by, (burn.stacks * BURN.perStack * run.players[burn.by]!.powers.damage) / 2, 'burn');
      if (burn.left <= 0) foe.burn = null;
    }
    if (foe.reek && foe.reek.left <= 0) foe.reek = null;
    if (foe.bleed && foe.bleed.left <= 0) foe.bleed = null;
  }
}

function count(run: Run, by: number, what: DealtBy, life: number): void {
  const { dealt } = run.players[by]!;
  if (life > 0) dealt[what] = (dealt[what] ?? 0) + life;
}

/** Damage as it is, after everything that changes it but a Szary near. */
export function wound(run: Run, foe: Foe, by: number, damage: number, what: DealtBy): 'hurt' | 'defeated' {
  // Also what was already burning or bleeding.
  if (isShielded(foe)) return 'hurt';
  let left = damage * (greyed(run, foe) ? RUN_ELITES.grey.taken : 1);
  const { warden } = foe;
  if (warden && warden.plate > 0) {
    // The armour of the Komendant first; what goes through it is lost.
    count(run, by, what, Math.min(left, warden.plate));
    warden.plate = Math.max(0, warden.plate - left);
    left = 0;
    if (warden.plate === 0) run.events.push({ type: 'armour', id: foe.id });
  }
  // Rani Izabela does not skip a phase.
  const before = foe.life;
  foe.life = Math.max(warden?.id === 'izabela' ? reignFloor(foe) : -Infinity, foe.life - left);
  // What a blow has over the life left is lost.
  count(run, by, what, before - Math.max(0, foe.life));
  if (foe.life > 1e-6) return 'hurt';
  if (what === 'stomp' || what === 'spikes') run.players[by]!.spiked++;
  defeat(run, foe, by);
  return 'defeated';
}

/** Out of the run, with what it threw and whom it made. */
export function removeFoe(run: Run, foe: Foe): void {
  foe.life = 0;
  const children = run.foes.filter(({ parent }) => parent === foe.id);
  run.foes = run.foes.filter((other) => other !== foe && other.parent !== foe.id);
  run.threats = run.threats.filter(({ owner }) => owner !== foe.id);
  if (children.length > 0) run.events.push({ type: 'crumbled', ids: children.map(({ id }) => id) });
}

/** What its killer gets: a part of its price, more as everything gets dearer. */
export function worth(run: Run, foe: Foe): number {
  if (foe.parent !== null || foe.called || foe.price === 0) return 0;
  return Math.max(1, Math.round(foe.price * DIRECTOR.pay * difficultyOf(run) ** DIFFICULTY.pay));
}

export function defeat(run: Run, foe: Foe, by: number | null): void {
  const brushes = foe.warden ? 0 : worth(run, foe);
  removeFoe(run, foe);
  run.beaten++;
  if (by !== null) countKill(run, by);
  if (foe.elites.includes('explosive')) {
    const { wait, radius } = RUN_ELITES.explosive;
    run.puddles.push({ id: run.nextId++, kind: 'stain', owner: null, damage: 0, x: foe.body.x, y: foe.body.y, width: radius * 2, height: radius, left: wait, tickLeft: 0 });
  }
  run.players.forEach((player, index) => {
    if (brushes === 0 || !isStanding(player)) return;
    const part = index === by ? 1 : EXPEDITION.shared;
    pay(player, Math.max(1, Math.round(brushes * part * player.powers.pay)));
  });
  run.events.push({ type: 'defeated', id: foe.id, by, brushes });
  if (by !== null) afterKill(run, foe, run.players[by]!, by);
  if (foe.warden) wardenBeaten(run, foe, by);
}

/** What her Znaleziska do to those near a vampire she has just beaten. */
function afterKill(run: Run, { body, size }: Foe, player: Traveller, by: number): void {
  const { powers } = player;
  const [x, y] = [body.x, body.y - (body.height * size) / 2];
  const near = (reach: number): Foe[] => run.foes.filter((foe) => isActive(foe) && Math.hypot(foe.body.x - x, foe.body.y - foe.body.height / 2 - y) <= reach);
  if (powers.oil > 0) {
    for (const foe of near(powers.oil)) if (!isAway(foe) && !isGuarded(foe)) ignite(foe, by);
    run.events.push({ type: 'fire', x: Math.round(x), y: Math.round(y), radius: Math.round(powers.oil) });
  }
  const encore = copiesOf(player.finds, 'finale');
  if (encore > 0 && ++player.encore >= FIND_EFFECTS.finale.every[encore - 1]!) {
    player.encore = 0;
    for (const foe of near(FIND_EFFECTS.finale.reach)) if (!isAway(foe)) stun(foe, FIND_EFFECTS.finale.stun);
    run.events.push({ type: 'finale', x: Math.round(x), y: Math.round(y), radius: FIND_EFFECTS.finale.reach });
  }
  if (powers.shove === 0) return;
  const { reach } = FIND_EFFECTS.crasher;
  for (const foe of near(reach)) if (foe.warden === null) pushFoe(run, foe, (Math.sign(foe.body.x - x) || 1) * powers.shove);
  run.events.push({ type: 'shoved', x: Math.round(x), y: Math.round(y), radius: reach });
}

function countKill(run: Run, index: number): void {
  const player = run.players[index]!;
  player.kills++;
  const copies = copiesOf(player.finds, 'thermos');
  if (copies === 0 || !isStanding(player) || player.hearts >= player.maxHearts) return;
  const { kills, less } = FIND_EFFECTS.thermos;
  if (++player.warmth < Math.ceil(kills / (1 + less * (copies - 1)))) return;
  player.warmth = 0;
  heal(run, index, 1);
}

/** On her way down, whether from a jump or off a ledge. */
const isFalling = ({ mover: { body } }: Traveller): boolean => body.velocityY > 0 && !body.blocked.down;

/** What flies or rolls at her. Not the stamp marked on the ground, nor the wave that runs along it: those she jumps over. */
const PROJECTILES: ReadonlySet<ThreatKind> = new Set<ThreatKind>(['folder', 'brush', 'coin', 'yarn']);

/** Blok: what touches her or flies at her does nothing, and whoever it came from is stunned as by Kołki. Attacks around a Strażnik, and the ground, still hurt. */
export function parry(run: Run, index: number, box: Box): void {
  const touching = run.foes.filter((foe) => isActive(foe) && foe.stunLeft === 0 && !isAway(foe) && overlaps(foeBox(foe), box));
  const flying = run.threats.filter((threat) => threat.wait === 0 && PROJECTILES.has(threat.kind) && overlaps(threatBox(threat), box));
  if (touching.length === 0 && flying.length === 0) return;
  run.threats = run.threats.filter((threat) => !flying.includes(threat));
  for (const foe of run.foes) if (isActive(foe) && (touching.includes(foe) || flying.some(({ owner }) => owner === foe.id))) stun(foe);
  run.events.push({ type: 'parried', player: index });
}

/** Takes half a heart, or a whole one when a Strażnik Krainy hits her; `by` throws her back. */
export function hurt(run: Run, player: Traveller, index: number, by: Foe | null, source: RunHitSource): boolean {
  if (player.state !== 'standing' || player.invulnerableLeft > 0) return false;
  if (player.powers.plunge > 0 && isFalling(player)) return false;
  player.invulnerableLeft = WAVES.invulnerable;
  const shields = copiesOf(player.finds, 'shield');
  if (shields > 0 && player.shieldLeft === 0) {
    player.shieldLeft = FIND_EFFECTS.shield.cooldown / (1 + FIND_EFFECTS.shield.less * (shields - 1));
    run.events.push({ type: 'blocked', player: index });
    if (by) by.restLeft = WAVES.biteRest;
    return false;
  }
  if (plateLeft(player) > 0) {
    player.plateUsed++;
    run.events.push({ type: 'plated', player: index });
    if (by) by.restLeft = WAVES.biteRest;
    return false;
  }
  if (player.reviving !== null) {
    player.reviving = null;
    player.reviveBlocked = true;
  }
  if (by) {
    const { body } = player.mover;
    const away = Math.sign(body.x - by.body.x) || -player.mover.facing;
    player.mover.dash.stop();
    body.allowGravity = true;
    body.velocityX = away * WAVES.knockback.x;
    body.velocityY = -WAVES.knockback.y;
    player.thrownLeft = WAVES.knockback.time;
    by.restLeft = WAVES.biteRest;
    if (by.elites.includes('bloodthirsty')) by.life = by.mostLife;
  }
  loseHearts(run, player, index, source);
  return true;
}

/** Hits her Czosnkowy pancerz takes yet in this Kraina. */
export const plateLeft = ({ finds, plateUsed }: Pick<Traveller, 'finds' | 'plateUsed'>): number => Math.max(0, copiesOf(finds, 'plate') * FIND_EFFECTS.plate - plateUsed);

/** Hearts a hit takes; a fall as much as a Strażnik. */
export const heartsOf = (source: RunHitSource): number => (source === 'fall' || Object.hasOwn(WARDENS, source) ? EXPEDITION.hit.warden : EXPEDITION.hit.vampire);

export function loseHearts(run: Run, player: Traveller, index: number, source: RunHitSource): void {
  player.regenLeft = EXPEDITION.regen;
  player.hearts -= heartsOf(source);
  run.events.push({ type: 'hurt', player: index, by: source });
  if (player.hearts > 0) return;
  player.hearts = 0;
  player.state = 'downed';
  player.downedLeft = WAVES.downed;
  player.revive = 0;
  player.downs++;
  player.breath.reset();
  run.events.push({ type: 'downed', player: index });
  if (player.onions === 0) return;
  player.onions--;
  player.onionLeft = WAVES.onionDown;
  run.events.push({ type: 'onion', player: index });
}

/** Up again: these hearts, and a while nothing hurts her. */
export function standUp(player: Traveller, hearts: number): void {
  player.state = 'standing';
  player.hearts = Math.min(player.maxHearts, hearts);
  player.invulnerableLeft = WAVES.upInvulnerable;
  player.regenLeft = EXPEDITION.regen;
  player.revive = 0;
  player.onionLeft = 0;
  player.downedLeft = 0;
  player.reviving = null;
}

/** Runs from the garlic, for less time than in Fale: here a breath is many blows. */
export function scare(foe: Foe, fromX: number): void {
  if (foe.warden !== null) return;
  scareVampire(foe, fromX);
  foe.fleeLeft = Math.min(foe.fleeLeft, 600);
}

export const isBasic = (type: string): type is FoeType => Object.hasOwn(FOES, type);
