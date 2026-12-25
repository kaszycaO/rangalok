import { dachy } from './dachy.ts';
import type { Canvas } from './kit.ts';
import { targ, tron } from './specials.ts';

export const LANDS: Record<string, () => Canvas> = { dachy, 'nocny-targ': targ, 'sala-tronowa': tron };
