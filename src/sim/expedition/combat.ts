import { ARMOUR_SAFE, DIFFICULTY, DIRECTOR, EXPEDITION, FOES, RUN_ELITES } from '../../config/expedition.ts';
import { HEDGE_VAMPIRE, WAVES, WAVE_VAMPIRES } from '../../config/gameplay.ts';
import { scareVampire } from '../vampire.ts';
import { isActive, type Foe, type FoeType } from './foes.ts';
import { difficultyOf, isStanding, pay, type Run, type RunHitSource, type Traveller } from './state.ts';

/** A blow of a player to a vampire. */
export interface Blow {
  /** Before her powers. */
  damage: number;
  kind: 'garlic' | 'plain' | 'stomp';
}

export type BlowResult = 'none' | 'armour' | 'hurt' | 'defeated';

/** A Szary near it takes a part of every blow. */
function greyed(run: Run, foe: Foe): boolean {
  const { reach } = RUN_ELITES.grey;
  return run.foes.some((other) => other !== foe && other.elites.includes('grey') && isActive(other) && Math.hypot(other.body.x - foe.body.x, other.body.y - foe.body.y) <= reach);
}

export function strike(run: Run, foe: Foe, by: number, { damage, kind }: Blow): BlowResult {
  if (!isActive(foe) || foe.shakenLeft > 0) return 'none';
  const { powers } = run.players[by]!;
  const traits = WAVE_VAMPIRES[foe.type];
  if (kind === 'garlic' && traits.breathProof) return 'none';
  if (kind === 'stomp' && traits.stompProof) return 'none';
  foe.shownLeft = HEDGE_VAMPIRE.shownTime;
  if (foe.armour > 0) {
    foe.armour--;
    foe.shakenLeft = ARMOUR_SAFE;
    run.events.push({ type: 'armour', id: foe.id });
    return 'armour';
  }
  const dealt = damage * (kind === 'stomp' ? powers.stomp : powers.damage * (kind === 'garlic' ? powers.garlic : powers.plain));
  return wound(run, foe, by, dealt);
}

/** Damage as it is, after everything that changes it but a Szary near. */
export function wound(run: Run, foe: Foe, by: number, damage: number): 'hurt' | 'defeated' {
  foe.life -= damage * (greyed(run, foe) ? RUN_ELITES.grey.taken : 1);
  if (foe.life > 1e-6) return 'hurt';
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
  if (foe.parent !== null || foe.called) return 0;
  return Math.max(1, Math.round(foe.price * DIRECTOR.pay * difficultyOf(run) ** DIFFICULTY.pay));
}

export function defeat(run: Run, foe: Foe, by: number | null): void {
  const brushes = worth(run, foe);
  removeFoe(run, foe);
  run.beaten++;
  if (by !== null) run.players[by]!.kills++;
  run.players.forEach((player, index) => {
    if (brushes === 0 || !isStanding(player)) return;
    const part = index === by ? 1 : EXPEDITION.shared;
    pay(player, Math.max(1, Math.round(brushes * part * player.powers.pay)));
  });
  run.events.push({ type: 'defeated', id: foe.id, by, brushes });
}

/** One heart, always one, whoever hits her; `by` throws her back. */
export function hurt(run: Run, player: Traveller, index: number, by: Foe | null, source: RunHitSource): boolean {
  if (player.state !== 'standing' || player.invulnerableLeft > 0) return false;
  player.invulnerableLeft = WAVES.invulnerable;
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
  takeHeart(run, player, index, source);
  return true;
}

export function takeHeart(run: Run, player: Traveller, index: number, source: RunHitSource): void {
  player.regenLeft = EXPEDITION.regen;
  player.hearts--;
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
