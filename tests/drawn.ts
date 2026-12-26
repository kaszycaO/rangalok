import { TILE } from '../src/config/gameplay';
import { DISTRICT_FORMAT_VERSION, type District, type DistrictObject, type StationNpc } from '../src/district/types';

const STATIONS: Record<string, StationNpc> = { D: 'dadi', H: 'hulia', V: 'sovereign', A: 'artist', O: 'stanislaw' };
const SIMPLE: Record<string, DistrictObject['type']> = { S: 'start', E: 'entry', M: 'motherSpot', K: 'hook', L: 'landing' };

/**
 * A Dzielnica drawn in letters: '#' Teren, 'G' a Szary blok, and objects standing on the tile below them:
 * S start, E entry, D H V A O stations, M motherSpot, K hook, L landing, Z a zone marker named from `zones` in reading order.
 */
export function drawn(rows: string[], zones: string[] = ['Bazar', 'Kramy']): District {
  const objects: DistrictObject[] = [];
  const names = [...zones];
  const terrain = rows.map((row, r) =>
    [...row]
      .map((character, c) => {
        const x = c * TILE + TILE / 2;
        const y = (r + 1) * TILE;
        const id = `${character.toLowerCase()}-${c}-${r}`;
        if (character === 'G') objects.push({ id, type: 'greyBlock', x, y });
        else if (character in STATIONS) objects.push({ id, type: 'station', npc: STATIONS[character]!, x, y });
        else if (character in SIMPLE) objects.push({ id, type: SIMPLE[character] as 'start', x, y });
        else if (character === 'Z') {
          const name = names.shift()!;
          objects.push({ id: name.toLowerCase(), type: 'zone', name, x, y });
        }
        return character === '#' ? '#' : '.';
      })
      .join(''),
  );
  return { formatVersion: DISTRICT_FORMAT_VERSION, kind: 'district', id: 'test', name: 'Test', terrain, objects };
}

