import { archiwum } from './archiwum.ts';
import { dachy } from './dachy.ts';
import { galeria } from './galeria.ts';
import { ghaty } from './ghaty.ts';
import type { Canvas } from './kit.ts';
import { miasto } from './miasto.ts';
import { ogrody } from './ogrody.ts';
import { palac } from './palac.ts';
import { targ, tron } from './specials.ts';
import { studio } from './studio.ts';

export const LANDS: Record<string, () => Canvas> = {
  dachy,
  'stare-miasto': miasto,
  ghaty,
  ogrody,
  studio,
  'galeria-sztuki': galeria,
  archiwum,
  palac,
  'nocny-targ': targ,
  'sala-tronowa': tron,
};
