import type { Land, LandObject } from '../src/land/types';

/** A Kraina from rows: S start, P Posąg, C chest, H hard chest, G gate, T throne; d h s a the stalls. */
export function drawnLand(rows: string[], over: Partial<Land> = {}): Land {
  const objects: LandObject[] = [];
  const npcs = { d: 'dadi', h: 'hulia', s: 'sovereign', a: 'artist' } as const;
  rows.forEach((row, r) =>
    [...row].forEach((letter, c) => {
      const at = { id: `${letter}-${c}-${r}`, x: c * 16 + 8, y: (r + 1) * 16 };
      if (letter === 'S') objects.push({ ...at, type: 'start' });
      if (letter === 'P') objects.push({ ...at, type: 'statue' });
      if (letter === 'G') objects.push({ ...at, type: 'gate' });
      if (letter === 'T') objects.push({ ...at, type: 'throne' });
      if (letter === 'C') objects.push({ ...at, type: 'chest' });
      if (letter === 'H') objects.push({ ...at, type: 'chest', hard: true });
      if (letter in npcs) objects.push({ ...at, type: 'stall', npc: npcs[letter as keyof typeof npcs] });
    }),
  );
  return { formatVersion: 1, kind: 'land', id: 'trial', name: 'Próbna', stage: 1, terrain: rows.map((row) => row.replace(/[^#]/g, '.')), natives: [], objects, ...over };
}

/** Flat, long enough for vampires to come out of sight, with a Dziura near the right end. */
export const FLAT = [
  ...Array.from({ length: 14 }, () => '.'.repeat(120)),
  `${'.'.repeat(10)}C${'.'.repeat(19)}S${'.'.repeat(29)}P${'.'.repeat(19)}C${'.'.repeat(39)}`,
  `${'#'.repeat(100)}....${'#'.repeat(16)}`,
];
