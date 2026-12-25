import { dachy } from './dachy.ts';
import type { Canvas } from './kit.ts';

export const LANDS: Record<string, () => Canvas> = { dachy };
