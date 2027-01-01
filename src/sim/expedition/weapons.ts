import { CLOUD, FIND_EFFECTS, RUN_BREATH, RUN_STOMP, WEAPONS } from '../../config/expedition.ts';
import { BREATH, HEROINE, MATCH, TILE, WAVES } from '../../config/gameplay.ts';
import { boxAt, overlaps, touchesCircle, type Box } from '../../core/box.ts';
import { bodyBox } from '../body.ts';
import { SWEPT, threatBox } from '../bossAttacks.ts';
import { MAX_LAG } from '../match.ts';
import { isGuarding, type WeaponId } from '../player.ts';
import { hurt, scare, strike, type Blow } from './combat.ts';
import { copiesOf, WEAPON_FINDS } from './finds.ts';
import { foeBox, isActive, type Foe } from './foes.ts';
import { isStanding, type Puddle, type Run, type Shot, type Traveller } from './state.ts';

const SHOT_SIZE = 8;
/** Steps a page holds the vampires back at least. */
const HELD_BACK = Math.round(70 / MATCH.stepMs);
const kindOf = (weapon: WeaponId): Blow['kind'] => (weapon === 'spikes' ? 'stomp' : WEAPON_FINDS[weapon].garlic ? 'garlic' : 'plain');
const middle = ({ body }: Foe): number => body.y - body.height / 2;

/** Damage of her Kołki now: with a HeadCrasher more for every tile she has fallen. */
export const stompDamage = ({ powers, fallFrom, mover: { body } }: Traveller): number => RUN_STOMP.damage * (1 + (powers.plunge * Math.max(0, body.y - fallFrom)) / TILE);

/** Shot down with the Ruchome kołki, and not back yet: a jump onto a vampire does nothing. */
export const areSpikesOut = ({ arms }: Pick<Traveller, 'arms'>): boolean => arms.slots.some((slot, at) => slot === 'spikes' && arms.waits[at]! > 0);

/** Straight down from her feet, through every vampire to the ground. */
function shootSpikes(run: Run, player: Traveller, index: number): void {
  const { speed, gravity, life, width } = WEAPONS.spikes;
  const { x, y } = player.mover.body;
  run.shots.push({ id: run.nextId++, owner: index, kind: 'spikes', damage: stompDamage(player), x, y, velocityX: 0, velocityY: speed, gravity, left: life, width: width * player.powers.feet, pierce: Infinity, hit: [], back: false });
}

/** An attack has begun: the Złoty ząbek counts it, then the Broń does its own. */
export function useWeapon(run: Run, player: Traveller, index: number, weapon: WeaponId): void {
  const { powers, mover } = player;
  if (weapon === 'spikes') {
    run.events.push({ type: 'used', player: index, weapon });
    shootSpikes(run, player, index);
    return;
  }
  player.attacks++;
  const golden = powers.tooth > 0 && player.attacks % powers.tooth === 0;
  const times = golden ? FIND_EFFECTS.tooth.times : 1;
  run.events.push({ type: 'used', player: index, weapon });
  switch (weapon) {
    case 'breath':
    case 'torch':
      player.goldenBreath = golden;
      return;
    case 'sword':
      player.cut = { left: WEAPONS.sword.swing, times: times * (1 + FIND_EFFECTS.series.extra * powers.series), hit: [] };
      return;
    case 'censer':
      player.goldenSmoke = golden;
      player.smokeLeft = WEAPONS.censer.life * powers.longer;
      return;
    case 'paste': {
      const { width, height, life, damage } = WEAPONS.paste;
      const x = mover.body.x + mover.facing * 14;
      const ground = groundUnder(run, x, mover.body.y);
      if (ground === null) return;
      run.puddles.push({ id: run.nextId++, kind: 'paste', owner: index, damage: damage * times, x, y: ground, width: width * powers.reach, height, left: life * powers.longer, tickLeft: 0 });
      return;
    }
    default:
      for (let at = 0; at <= powers.series; at++) {
        // The first straight, the others by turns above and below it.
        const angle = Math.ceil(at / 2) * (at % 2 === 0 ? 1 : -1) * FIND_EFFECTS.series.spread;
        throwShot(run, player, index, weapon, times * (at === 0 ? 1 : FIND_EFFECTS.series.extra), angle);
      }
  }
}

function throwShot(run: Run, player: Traveller, index: number, kind: Exclude<Shot['kind'], 'spikes'>, times: number, angle: number): void {
  const { body, facing } = player.mover;
  const { damage, speedX, speedY, gravity, life } = WEAPONS[kind];
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  run.shots.push({
    id: run.nextId++,
    owner: index,
    kind,
    damage: damage * times,
    x: body.x + facing * 6,
    y: body.y - BREATH.mouth,
    velocityX: facing * (speedX * cos + speedY * sin),
    velocityY: speedX * sin - speedY * cos,
    gravity,
    left: kind === 'bomb' ? life : life * player.powers.reach,
    pierce: kind === 'stake' ? WEAPONS.stake.pierce : kind === 'boomerang' ? Infinity : 1,
    hit: [],
    back: false,
  });
}

/** Feet of something let go here: the first ground below, at most a few tiles down. */
export function groundUnder(run: Pick<Run, 'ways'>, x: number, y: number, most = 6): number | null {
  const column = Math.floor(x / TILE);
  const from = Math.floor((y - 1) / TILE);
  if (run.ways.grid.isSolid(column, from)) return null;
  for (let row = from + 1; row <= from + most; row++) if (run.ways.grid.isSolid(column, row)) return row * TILE;
  return null;
}

const shotBox = ({ kind, x, y, width = SHOT_SIZE }: Shot): Box => {
  const height = kind === 'spikes' ? WEAPONS.spikes.height : SHOT_SIZE;
  return boxAt(x, y + height / 2, width, height);
};

export function stepShots(run: Run): void {
  const seconds = MATCH.stepMs / 1000;
  const { grid } = run.ways;
  const solid = (x: number, y: number): boolean => grid.isSolid(Math.floor(x / TILE), Math.floor(y / TILE));
  const kept: Shot[] = [];
  for (const shot of run.shots) {
    shot.left -= MATCH.stepMs;
    if (shot.kind === 'boomerang') {
      if (!steerBack(run, shot, seconds)) continue;
    } else {
      shot.velocityY += shot.gravity * seconds;
      const x = shot.x + shot.velocityX * seconds;
      const y = shot.y + shot.velocityY * seconds;
      if (solid(x, y)) {
        if (shot.kind !== 'bomb') continue;
        // A bomb rolls and lies until it bursts.
        if (solid(x, shot.y)) shot.velocityX *= -0.4;
        else shot.velocityX *= 0.85;
        shot.velocityY *= -0.25;
      } else {
        shot.x = x;
        shot.y = y;
      }
    }
    if (shot.kind === 'bomb') {
      if (shot.left > 0) kept.push(shot);
      else burst(run, shot);
      continue;
    }
    if (hitWith(run, shot) && (shot.left > 0 || shot.kind === 'boomerang') && shot.y < grid.height + TILE) kept.push(shot);
  }
  run.shots = kept;
}

/** Straight out, then after its thrower; false once it is in her hand or she is gone. */
function steerBack(run: Run, shot: Shot, seconds: number): boolean {
  const x = shot.x + shot.velocityX * seconds;
  const wall = run.ways.grid.isSolid(Math.floor(x / TILE), Math.floor(shot.y / TILE));
  if (!shot.back && (shot.left <= 0 || wall)) {
    shot.back = true;
    shot.hit = [];
    shot.left = 4000;
  }
  if (!shot.back) {
    shot.x = x;
    shot.y += shot.velocityY * seconds;
    return true;
  }
  const { body } = run.players[shot.owner]!.mover;
  const [dx, dy] = [body.x - shot.x, body.y - BREATH.mouth - shot.y];
  const distance = Math.hypot(dx, dy);
  if (distance < 10 || shot.left <= 0 || !isStanding(run.players[shot.owner]!)) return false;
  const { speedX } = WEAPONS.boomerang;
  shot.velocityX = (dx / distance) * speedX;
  shot.velocityY = (dy / distance) * speedX;
  shot.x += shot.velocityX * seconds;
  shot.y += shot.velocityY * seconds;
  return true;
}

/** False when it has gone through all it could. */
function hitWith(run: Run, shot: Shot): boolean {
  const box = shotBox(shot);
  for (const foe of [...run.foes]) {
    if (!isActive(foe) || shot.hit.includes(foe.id) || !overlaps(foeBox(foe), box)) continue;
    shot.hit.push(foe.id);
    strike(run, foe, shot.owner, { damage: shot.damage, kind: kindOf(shot.kind), with: shot.ghost ? 'ghost' : shot.kind, bleeds: shot.kind === 'knife', push: Math.sign(shot.velocityX) * 0.6 });
    if (--shot.pierce <= 0) return false;
  }
  return true;
}

/** Cebulowa bomba: everything near is hit, and a cloud stays. */
function burst(run: Run, shot: Shot): void {
  const reach = WEAPONS.bomb.radius * run.players[shot.owner]!.powers.reach;
  run.events.push({ type: 'burst', x: Math.round(shot.x), y: Math.round(shot.y), radius: Math.round(reach) });
  for (const foe of [...run.foes]) {
    if (!isActive(foe) || !touchesCircle(foeBox(foe), shot.x, shot.y, reach)) continue;
    strike(run, foe, shot.owner, { damage: shot.damage, kind: 'plain', with: 'bomb', push: Math.sign(foe.body.x - shot.x) });
  }
  run.puddles.push({ id: run.nextId++, kind: 'cloud', owner: shot.owner, damage: CLOUD.damage, x: shot.x, y: shot.y + reach * 0.6, width: reach * 2, height: reach * 1.4, left: WEAPONS.bomb.cloud, tickLeft: 0 });
}

const puddleBox = ({ x, y, width, height }: Puddle): Box => boxAt(x, y, width, height);

export function stepPuddles(run: Run): void {
  for (const puddle of run.puddles) {
    puddle.left -= MATCH.stepMs;
    puddle.tickLeft -= MATCH.stepMs;
    const box = puddleBox(puddle);
    if (puddle.owner === null) {
      if (puddle.left > 0) continue;
      run.events.push({ type: 'burst', x: Math.round(puddle.x), y: Math.round(puddle.y), radius: puddle.width / 2 });
      run.players.forEach((player, index) => {
        if (isStanding(player) && overlaps(bodyBox(player.mover.body), box)) hurt(run, player, index, null, 'stain');
      });
      continue;
    }
    const inside = run.foes.filter((foe) => isActive(foe) && overlaps(foeBox(foe), box));
    if (puddle.kind === 'cloud') for (const foe of inside) foe.slowLeft = 250;
    if (puddle.tickLeft > 0) continue;
    puddle.tickLeft = puddle.kind === 'cloud' ? CLOUD.every : WEAPONS.paste.every;
    for (const foe of inside) strike(run, foe, puddle.owner, { damage: puddle.damage, kind: puddle.kind === 'cloud' ? 'plain' : 'garlic', with: puddle.kind === 'cloud' ? 'bomb' : 'paste' });
  }
  run.puddles = run.puddles.filter(({ left }) => left > 0);
}

/** She breathes fire, or would: the Broń is not changed while she breathes. */
export const holdsTorch = ({ arms }: Pick<Traveller, 'arms'>): boolean => arms.slots[arms.active] === 'torch';

export const holdsSword = ({ arms }: Pick<Traveller, 'arms'>): boolean => arms.slots[arms.active] === 'sword';

/** How many times as far as plain the breath and the Miecz reach; her Klasa changes the garlic breath only. */
export const exhaleReach = (player: Pick<Traveller, 'powers' | 'arms'>): number => player.powers.reach * (holdsTorch(player) || holdsSword(player) ? 1 : player.powers.breathReach);

/** So far before her at the height of her mouth, as far as no wall stands there. */
function ahead(run: Pick<Run, 'ways'>, { mover: { body, facing } }: Pick<Traveller, 'mover'>, longest: number, height: number): Box {
  const mouthX = body.x + facing * 6;
  const mouthY = body.y - BREATH.mouth;
  const row = Math.floor(mouthY / TILE);
  let reach = longest;
  for (let distance = 0; distance < longest; distance += 2) {
    if (!run.ways.grid.isSolid(Math.floor((mouthX + facing * distance) / TILE), row)) continue;
    reach = Math.max(1, distance);
    break;
  }
  return { left: facing > 0 ? mouthX : mouthX - reach, right: facing > 0 ? mouthX + reach : mouthX, top: mouthY - height / 2, bottom: mouthY + height / 2 };
}

/** Where the breath of a player reaches now; walls stop it. */
export const runBreathArea = (run: Pick<Run, 'ways'>, player: Pick<Traveller, 'breath' | 'mover' | 'powers' | 'arms'>): Box | null =>
  player.breath.active ? ahead(run, player, BREATH.reach * exhaleReach(player), BREATH.height) : null;

/** A step of a cut: everything from her own body to the point of the Miecz, each vampire once while the blade goes down. */
function stepCut(run: Run, player: Traveller, index: number): void {
  const { cut, arms, powers, mover: { body, facing } } = player;
  if (!cut) return;
  const { damage, reach, height } = WEAPONS.sword;
  if (cut.left <= 0 || !holdsSword(player) || arms.blockedLeft > 0 || arms.disarmed || isGuarding(arms)) {
    player.cut = null;
    return;
  }
  cut.left -= MATCH.stepMs;
  const area = ahead(run, player, reach * powers.reach, height);
  // One right on her stands partly behind the blade.
  if (facing > 0) area.left = body.x - HEROINE.body.width / 2;
  else area.right = body.x + HEROINE.body.width / 2;
  for (const foe of [...run.foes]) {
    if (cut.hit.includes(foe.id) || !isActive(foe) || !shownBoxes(run, foe, player.lag).some((box) => overlaps(box, area))) continue;
    if (strike(run, foe, index, { damage: damage * cut.times, kind: 'plain', with: 'sword', push: facing }) !== 'none') cut.hit.push(foe.id);
  }
}

/**
 * Where her page may show this vampire as she cuts: from now back to the whole way there and back, and the time
 * it holds the vampires back to draw them evenly (ServerClock). A blade is down too briefly for seenBox alone.
 */
function shownBoxes(run: Run, foe: Foe, lag: number): Box[] {
  const boxes = [foeBox(foe)];
  if (lag > 0) for (const past of run.history.slice(-1 - Math.min(MAX_LAG, lag * 2 + HELD_BACK))) boxes.push(...past.filter(({ id }) => id === foe.id).map(({ box }) => box));
  return boxes;
}

/** Where a player `lag` steps behind saw this vampire. */
function seenBox(run: Run, foe: Foe, lag: number): Box {
  if (lag <= 0) return foeBox(foe);
  const past = run.history[run.history.length - 1 - Math.min(lag, MAX_LAG)];
  return past?.find(({ id }) => id === foe.id)?.box ?? foeBox(foe);
}

export function breathe(run: Run, player: Traveller, index: number): void {
  const area = runBreathArea(run, player);
  if (!area) return;
  run.threats = run.threats.filter((threat) => !SWEPT.has(threat.kind) || !overlaps(threatBox(threat), area));
  const near = { ...area, left: area.left - TILE, right: area.right + TILE };
  const fire = holdsTorch(player);
  const damage = (fire ? WEAPONS.torch.damage : RUN_BREATH.damage) * (player.goldenBreath ? FIND_EFFECTS.tooth.times : 1);
  for (const foe of [...run.foes]) {
    const seen = seenBox(run, foe, player.lag);
    if (foe.breathed[index]! <= run.frame && overlaps(seen, area) && strike(run, foe, index, { damage, kind: fire ? 'plain' : 'garlic', with: fire ? 'torch' : 'breath', burns: fire, push: player.mover.facing }) !== 'none') {
      foe.breathed[index] = run.frame + RUN_BREATH.every / MATCH.stepMs;
    }
    if (foe.life > 0 && overlaps(seen, near)) scare(foe, player.mover.body.x);
  }
}

export const smokeReach = ({ powers }: Pick<Traveller, 'powers'>): number => WEAPONS.censer.radius * powers.reach;

/** Kadzidło and Duch Dadi: what goes on around her by itself. */
export function stepAround(run: Run, player: Traveller, index: number): void {
  stepCut(run, player, index);
  const { x, y } = player.mover.body;
  if (player.smokeLeft > 0) {
    const { every, damage } = WEAPONS.censer;
    const before = Math.ceil(player.smokeLeft / every);
    player.smokeLeft = Math.max(0, player.smokeLeft - MATCH.stepMs);
    if (Math.ceil(player.smokeLeft / every) !== before) {
      const hit = damage * (player.goldenSmoke ? FIND_EFFECTS.tooth.times : 1);
      for (const foe of [...run.foes]) if (isActive(foe) && touchesCircle(foeBox(foe), x, y - 13, smokeReach(player))) strike(run, foe, index, { damage: hit, kind: 'plain', with: 'censer' });
    }
  }
  const ghosts = copiesOf(player.finds, 'ghost');
  if (ghosts === 0) return;
  player.ghostLeft -= MATCH.stepMs;
  if (player.ghostLeft > 0) return;
  const { every, reach, damage } = FIND_EFFECTS.ghost;
  const from = { x: x - player.mover.facing * 14, y: y - 34 };
  const target = run.foes.filter((foe) => isActive(foe) && Math.hypot(foe.body.x - from.x, middle(foe) - from.y) <= reach).sort((a, b) => Math.abs(a.body.x - x) - Math.abs(b.body.x - x))[0];
  if (!target) return;
  player.ghostLeft = every / ghosts;
  // Straight at it, through ledges as a ghost would.
  const distance = Math.hypot(target.body.x - from.x, middle(target) - from.y) || 1;
  const speed = 260;
  run.shots.push({ id: run.nextId++, owner: index, kind: 'cloves', ghost: true, damage, ...from, velocityX: ((target.body.x - from.x) / distance) * speed, velocityY: ((middle(target) - from.y) / distance) * speed, gravity: 0, left: 900, pierce: 1, hit: [], back: false });
}

export function appear(run: Run, player: Traveller, index: number): void {
  if (!player.hidden) return;
  player.hidden = false;
  run.events.push({ type: 'appeared', player: index });
}

/** Zniknięcie: untouchable for its time, unseen until she attacks. */
export function stepVanish(run: Run, player: Traveller, index: number, pressed: boolean): void {
  const { time, cooldown, less } = FIND_EFFECTS.vanish;
  const copies = copiesOf(player.finds, 'vanish');
  if (player.vanishLeft > 0) {
    player.vanishLeft = Math.max(0, player.vanishLeft - MATCH.stepMs);
    if (player.vanishLeft > 0) return;
    player.vanishCooldown = cooldown / (1 + less * Math.max(0, copies - 1));
    appear(run, player, index);
    return;
  }
  player.vanishCooldown = Math.max(0, player.vanishCooldown - MATCH.stepMs);
  if (!pressed || copies === 0 || !isStanding(player) || player.vanishCooldown > 0) return;
  player.vanishLeft = time;
  player.hidden = true;
  player.invulnerableLeft = Math.max(player.invulnerableLeft, time);
  for (const foe of run.foes) {
    if (foe.target !== index) continue;
    foe.target = null;
    foe.targetCost = Infinity;
    foe.restLeft = Math.max(foe.restLeft, WAVES.biteRest);
  }
  run.events.push({ type: 'vanished', player: index });
}
