/** Sala Tronowa: Rani Izabela in three phases. */
import { THRONE } from '../../config/expedition.ts';
import { MATCH } from '../../config/gameplay.ts';
import { BossBrain, type Beat } from '../../core/bossBrain.ts';
import { hurt, removeFoe } from './combat.ts';
import type { Foe } from './foes.ts';
import { heal, isStanding, type Run } from './state.ts';
import { createWarden, stampAll } from './wardens.ts';

export const REIGN_NAMES = ['Drobna sprawa', 'Termin minął', 'Wszystko szare'] as const;

const PHASES: readonly (readonly Beat[])[] = [
  [
    ['rest', 800],
    ['fanWarning', 700],
    ['fan', 500],
    ['rest', 1000],
    ['leapWarning', 600],
    ['leap', 1500],
    ['slam', 300],
    ['leapWarning', 450],
    ['leap', 1500],
    ['slam', 500],
    ['rest', 1700],
  ],
  [
    ['rest', 400],
    ['gather', THRONE.hover.longest],
    ['slam', 500],
    ['rest', 2800],
    ['fanWarning', 700],
    ['fan', 500],
    ['rest', 2200],
    ['leapWarning', 600],
    ['leap', 1500],
    ['slam', 450],
    ['rest', 1500],
  ],
  [
    ['rest', 600],
    ['fanWarning', 550],
    ['fan', 400],
    ['stampWarning', 450],
    ['stamp', 700],
    ['leapWarning', 450],
    ['leap', 1500],
    ['slam', 250],
    ['leapWarning', 400],
    ['leap', 1500],
    ['slam', 350],
    ['rest', 1500],
    ['stampWarning', 500],
    ['stamp', 600],
    ['stamp', 900],
    ['rest', 900],
  ],
];

export function beginThrone(run: Run): void {
  const throne = run.land.objects.find(({ type }) => type === 'throne')!;
  const foe = createWarden(run, 'izabela', throne.x, throne.y, PHASES[0]!);
  foe.emergeLeft = THRONE.from;
  foe.facing = -1;
  run.events.push({ type: 'reign', phase: 0 });
}

/** Her life does not fall below this before the next phase begins. */
export const reignFloor = (foe: Foe): number => foe.mostLife * (THRONE.phases[foe.warden!.phase] ?? -1);

/** Up over the middle until her helpers are beaten, stamps falling meanwhile. True when she comes down. */
export function hover(run: Run, foe: Foe): boolean {
  const { warden, body } = foe;
  const { height, stampEvery } = THRONE.hover;
  const throne = run.land.objects.find(({ type }) => type === 'throne') ?? body;
  const x = run.ways.grid.width / 2;
  body.x += (x - body.x) * 0.05;
  body.y += (throne.y - height - body.y) * 0.05;
  Object.assign(body, { velocityX: 0, velocityY: 0 });
  body.blocked.down = false;
  warden!.beatLeft -= MATCH.stepMs;
  if (warden!.beatLeft <= 0) {
    stampAll(run, foe);
    warden!.beatLeft = stampEvery;
  }
  return !run.foes.some(({ called }) => called);
}

function nextReign(run: Run, foe: Foe): void {
  const warden = foe.warden!;
  warden.phase++;
  warden.beatLeft = 0;
  warden.brain = new BossBrain(PHASES[warden.phase]!);
  // A moment for everyone to breathe.
  foe.emergeLeft = THRONE.pause;
  foe.body.allowGravity = true;
  for (const helper of run.foes.filter(({ called }) => called)) removeFoe(run, helper);
  run.threats = [];
  run.players.forEach((player, index) => {
    if (isStanding(player)) heal(run, index, 1);
  });
  if (warden.phase === 2) run.grey = { left: 0, right: 0, turnLeft: THRONE.grey.turn, side: 0 };
  run.events.push({ type: 'reign', phase: warden.phase });
}

export function stepThrone(run: Run): void {
  const foe = run.foes.find(({ warden }) => warden?.id === 'izabela');
  if (!foe) {
    run.won = true;
    return;
  }
  const { phase } = foe.warden!;
  if (phase < THRONE.phases.length && foe.life <= reignFloor(foe) + 1e-6) nextReign(run, foe);
  if (run.grey) stepGrey(run, foe, run.grey);
}

/** Szarość: more from one side, then from the other; whoever stands in it loses a heart every few seconds. */
function stepGrey(run: Run, foe: Foe, grey: NonNullable<Run['grey']>): void {
  const { most, least, turn, speed, bite } = THRONE.grey;
  const width = run.ways.grid.width;
  grey.turnLeft -= MATCH.stepMs;
  if (grey.turnLeft <= 0) {
    grey.turnLeft = turn;
    grey.side = grey.side === 0 ? 1 : 0;
  }
  const step = (speed * MATCH.stepMs) / 1000;
  const towards = (from: number, to: number): number => (from < to ? Math.min(to, from + step) : Math.max(to, from - step));
  grey.left = towards(grey.left, width * (grey.side === 0 ? most : least));
  grey.right = towards(grey.right, width * (grey.side === 1 ? most : least));
  run.players.forEach((player, index) => {
    const { x } = player.mover.body;
    if (!isStanding(player) || (x > grey.left && x < width - grey.right)) {
      player.greyLeft = bite;
      return;
    }
    player.greyLeft -= MATCH.stepMs;
    if (player.greyLeft > 0) return;
    player.greyLeft = bite;
    hurt(run, player, index, null, foe.warden!.id);
  });
}

