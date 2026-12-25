/** How the vampires of a Mecz and of a Wyprawa are drawn: their sheets and the animation for what they do. */
import { isWarning, type BossMove } from '../core/bossBrain';
import { OBJECTS } from '../level/objects';
import type { WaveVampireType } from '../sim/vampire';

export function vampireSheet(type: WaveVampireType): string {
  if (type === 'mother') return 'vampireMother';
  // Topielec has no water to hide in: a Wampir tinted like the deep.
  if (type === 'boss' || type === 'waterVampire') return 'vampire';
  return OBJECTS[type].sprite ?? 'vampling';
}

/** Names of animations to look for, the best first. */
export function vampireAnimations(vampire: { type: WaveVampireType; bat: boolean; warning: boolean; bare: boolean }): string[] {
  const { type, bat, warning, bare } = vampire;
  const name = type === 'batling' ? 'fly' : bat ? 'bat' : warning ? (type === 'clerkVampire' ? 'throw' : 'warning') : type === 'guardVampire' && bare ? 'bare' : 'walk';
  return [name, 'walk', 'idle'];
}

/** Animations of the story's boss sheets for moves that have none of their own name. */
const BOSS_LOOKS: Partial<Record<BossMove, string[]>> = {
  rest: ['run', 'idle'],
  glide: ['run', 'idle'],
  escape: ['jump', 'run'],
  dashWarning: ['crouch'],
  dash: ['run'],
  flashWarning: ['camera'],
  flash: ['camera'],
  flyWarning: ['bat'],
  fly: ['bat'],
  batWarning: ['bat'],
  dive: ['jump', 'bat'],
  summonWarning: ['summon'],
  hover: ['summon'],
  land: ['jump'],
  shieldWarning: ['shield'],
  fanWarning: ['throw'],
  fan: ['throw'],
  gather: ['summon'],
  leapWarning: ['crouch', 'summon'],
  leap: ['jump'],
  slam: ['crouch', 'idle'],
  coins: ['throw'],
};

export const bossAnimations = (move: BossMove): string[] => [move, ...(BOSS_LOOKS[move] ?? []), isWarning(move) ? move.replace('Warning', '') : 'idle', 'idle'];
