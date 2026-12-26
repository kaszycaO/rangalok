import { describe, expect, it } from 'vitest';
import { HEROINE, MATCH, PLAYER_LIMITS, TILE } from '../src/config/gameplay';
import { classesLeftBehind, classReach, NavGraph, playerReach, VAMPIRE_REACH } from '../src/district/navigation';
import type { District } from '../src/district/types';
import { validateDistrict } from '../src/district/validate';
import { blockGroups, ZoneLayout } from '../src/district/zones';
import { CLASS_IDS, jumpSpeedOf, runSpeedOf, statsOf, type ClassId } from '../src/sim/classes';
import { TileGrid } from '../src/sim/grid';
import { createPlayer, NO_INPUT, stepPlayer } from '../src/sim/player';
import { drawn } from './drawn';

/** Bazar on the left, Kramy on the right, a wall of Szare bloki between them up to the ceiling. */
const BAZAR = [
  '##############################',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#...SS.........G.............#',
  '#...####.......G.............#',
  '#..............G.............#',
  '#ZSSSSEEEDHVKMKGZEEEAKKMO....#',
  '##############################',
];

const withRows = (rows: string[], changes: Record<number, string>): string[] => rows.map((row, index) => changes[index] ?? row);

describe('the navigation graph', () => {
  it('finds the ground to stand on, with room above it', () => {
    const graph = new NavGraph(new TileGrid(['......', '......', '..##..', '......', '######'], { closedTop: true }), VAMPIRE_REACH);
    expect(graph.segments.map(({ row, first, last }) => [row, first, last])).toEqual([
      [2, 2, 3],
      [4, 0, 1],
      [4, 4, 5],
    ]);
  });

  it('lets vampires jump 3 tiles up, but not 4', () => {
    const rows = (height: number): string[] => [...Array.from({ length: 9 - height }, () => '........'), ...Array.from({ length: height }, () => '....####'), '########'];
    const climbs = (height: number): boolean => {
      const graph = new NavGraph(new TileGrid(rows(height), { closedTop: true }), VAMPIRE_REACH);
      const [ledge, floor] = [graph.segmentAt(5, 9 - height)!, graph.segmentAt(0, 9)!];
      return graph.out[floor.index]!.some(({ to, kind }) => to === ledge.index && kind === 'jump');
    };
    expect(climbs(3)).toBe(true);
    expect(climbs(4)).toBe(false);
  });

  it('goes down from any height, but not through a wall', () => {
    const grid = new TileGrid(['.........', '.....#...', '###..#...', '.....#...', '.....#...', '.....#...', '.....#...', '.....#...', '#########'], { closedTop: true });
    const graph = new NavGraph(grid, VAMPIRE_REACH);
    const ledge = graph.segmentAt(0, 2)!;
    const left = graph.segmentAt(0, 8)!;
    const right = graph.segmentAt(8, 8)!;
    const downs = graph.out[ledge.index]!.filter(({ kind }) => kind === 'drop').map(({ to }) => to);
    expect(downs).toContain(left.index);
    expect(downs).not.toContain(right.index);
  });

  it('lets a player with every Ulepszenie climb much higher than a vampire', () => {
    const reach = playerReach();
    expect(reach.rise).toBeGreaterThan(VAMPIRE_REACH.rise * 2);
    expect(reach.distance(0)).toBeGreaterThan(VAMPIRE_REACH.distance(0));
  });
});

describe('Klasy and the Dzielnica (§17.1)', () => {
  /** Whether she lands `columns` further on a ledge `rise` higher, taking off as her middle passes the edge. */
  function lands(id: ClassId, columns: number, rise: number): boolean {
    const top = 12;
    const rows = Array.from({ length: 24 }, (_, row) =>
      Array.from({ length: 40 }, (_unused, column) => ((row === top && column <= 9) || (row === top - rise && column >= 9 + columns) || row === 23 ? '#' : '.')).join(''),
    );
    const grid = new TileGrid(rows, { closedTop: true });
    const player = createPlayer(3 * TILE, top * TILE);
    player.runSpeed = runSpeedOf(id, {});
    player.jump.speed = jumpSpeedOf(id, {});
    let jump = false;
    for (let step = 0; step < 400; step++) {
      jump ||= player.body.x >= 10 * TILE - 3;
      stepPlayer(player, { ...NO_INPUT, direction: 1, jump }, grid, MATCH.stepMs);
      if (jump && player.body.blocked.down && player.body.y === (top - rise) * TILE && player.body.x > (9 + columns) * TILE - HEROINE.body.width) return true;
      if (player.body.y > (top + 4) * TILE) return false;
    }
    return false;
  }

  it('counts on no jump that a Klasa cannot really make', () => {
    for (const id of CLASS_IDS) {
      const reach = classReach(id);
      expect(reach.rise).toBe(3);
      // From 2 columns: right beside the edge she would hit her head on the ledge above.
      for (const rise of [1, 2, 3]) for (let columns = 2; columns <= reach.distance(rise); columns++) expect([id, rise, columns, lands(id, columns, rise)]).toEqual([id, rise, columns, true]);
    }
  });

  it('lets every Klasa jump wherever a vampire does, so she gets everywhere in a Dzielnica that keeps the rules', () => {
    expect(classesLeftBehind()).toEqual([]);
  });

  it('allows in playerReach for the fastest Klasa with every Lekkie stopy, and for no higher jump', () => {
    const fastest = Math.max(...CLASS_IDS.map((id) => runSpeedOf(id, { lightFeet: 3 })));
    expect(HEROINE.runSpeed * PLAYER_LIMITS.runFactor).toBeCloseTo(fastest);
    expect(Math.max(...CLASS_IDS.map((id) => statsOf(id).jump))).toBe(0);
  });
});

describe('Strefy', () => {
  it('are the parts of the Dzielnica behind Szare bloki, named by their markers', () => {
    const layout = new ZoneLayout(drawn(BAZAR));
    expect(layout.zones.map(({ id, start }) => [id, start])).toEqual([
      ['bazar', true],
      ['kramy', false],
    ]);
    const district = drawn(BAZAR);
    const entry = district.objects.find(({ id }) => id === 'e-17-10')!;
    expect(layout.zoneOf(entry)).toBe('kramy');
  });

  it('open when the wall between them is broken', () => {
    const district = drawn(BAZAR);
    const layout = new ZoneLayout(district);
    const [wall] = blockGroups(district);
    expect(wall).toHaveLength(10);
    expect(layout.between(wall!)).toEqual(['bazar', 'kramy']);
    expect([...layout.openZones(new Set())]).toEqual(['bazar']);
    expect([...layout.openZones(new Set(wall))].sort()).toEqual(['bazar', 'kramy']);
    // A hole of one tile is too low for anyone to pass.
    expect([...layout.openZones(new Set(['g-15-10']))]).toEqual(['bazar']);
  });
});

describe('the Dzielnica validator', () => {
  const errorsOf = (district: District): string[] => validateDistrict(district).errors;

  it('accepts a Dzielnica that keeps the rules', () => {
    expect(errorsOf(drawn(BAZAR))).toEqual([]);
  });

  it('checks the structure of the file', () => {
    expect(validateDistrict({ ...drawn(BAZAR), kind: 'level' }).errors).toEqual(['kind: oczekiwano "district".']);
    const district = drawn(BAZAR);
    const count = district.objects.length;
    const broken = { ...district, objects: [...district.objects, { id: 'x', type: 'portal', x: 8, y: 16 }, { id: 'y', type: 'station', npc: 'chotu', x: 8, y: 16 }] };
    expect(validateDistrict(broken).errors).toEqual([
      `objects[${count}].type: nieznany typ obiektu w Dzielnicy.`,
      `objects[${count + 1}].npc: wymagane jedno z: dadi, hulia, sovereign, artist, stanislaw.`,
    ]);
  });

  it('counts what a Dzielnica needs', () => {
    const errors = errorsOf(drawn(withRows(BAZAR, { 10: '#ZSSS.EEEDH.KMKGZEEEAKKMO....#' })));
    expect(errors).toContain('Dzielnica wymaga 6 obiektów typu start, jest 5.');
    expect(errors).toContain('Dzielnica wymaga jednego Stanowiska NPC sovereign, jest 0.');
  });

  it('needs the shops in the Strefa startowa', () => {
    const errors = errorsOf(drawn(withRows(BAZAR, { 10: '#ZSSSSEEEDHAKMKGZEEEVKKMO....#' })));
    expect(errors).toEqual(['v-20-10 (station): Stanowisko sovereign musi stać w Strefie startowej „Bazar”.']);
  });

  it('forbids holes', () => {
    expect(errorsOf(drawn(withRows(BAZAR, { 11: '#############..###############' })))).toContain('Dzielnica nie może mieć Dziur: dolny wiersz Terenu musi być pełny.');
  });

  it('finds a ledge players reach and vampires do not', () => {
    const district = drawn(withRows(BAZAR, { 6: '#...........##.G.............#' }));
    const { errors, marked } = validateDistrict(district);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^Strefa „Bazar”: gracz z pełnym zasięgiem .* na odcinek w kolumnach 12–13, wiersz 6, dokąd wampiry z tej Strefy nie dojdą/);
    expect(marked.map(({ first, row }) => [first, row])).toEqual([[12, 6]]);
  });

  it('finds a wall of Szare bloki a player can jump over', () => {
    const errors = errorsOf(drawn(withRows(BAZAR, { 1: '#............................#', 2: '#............................#' })));
    expect(errors.some((error) => error.startsWith('Strefa „Bazar”: gracz') && error.includes('na odcinek w kolumnie 15, wiersz 3'))).toBe(true);
  });

  it('finds a pit vampires cannot leave', () => {
    const rows = withRows(BAZAR, {
      6: '#..............GZEEEAMKKO....#',
      7: '#..............G########..####',
      8: '#...####.......G########..####',
      9: '#..............G########..####',
      10: '#ZSSSSEEEDHVKMKG########..####',
    });
    const errors = errorsOf(drawn(rows, ['Kramy', 'Bazar']));
    expect(errors).toContain('Strefa „Kramy”: wampir nie wróci z odcinka w kolumnach 24–25, wiersz 11. Daj mu drogę w górę albo spłyć dół.');
  });

  it('finds a broken wall vampires pass only one way', () => {
    const rows = withRows(BAZAR, {
      6: '#..............GZEEEAMKKO....#',
      7: '#...SS.........G##############',
      8: '#...####.......G##############',
      9: '#..............G##############',
      10: '#ZSSSSEEEDHVKMKG##############',
    });
    expect(errorsOf(drawn(rows, ['Kramy', 'Bazar']))).toEqual([
      'Po rozbiciu 10 bloków (g-15-1 i sąsiednie) wampiry przejdą ze Strefy „Kramy” do „Bazar”, ale nie z powrotem. Daj im drogę w obie strony.',
    ]);
  });

  it('takes two markers vampires walk between for one Strefa', () => {
    const rows = BAZAR.map((row, index) => (index >= 4 && index <= 9 ? `${row.slice(0, 15)}.${row.slice(16)}` : row));
    expect(errorsOf(drawn(rows))).toContain('kramy (zone): tu jest już Strefa „Bazar”; bez Szarych bloków między znacznikami to jedna Strefa.');
  });

  it('finds Strefy that vampires pass between one way, with every block whole', () => {
    const rows = withRows(BAZAR, {
      6: '#...............ZEEEAMKKO....#',
      7: '#...............##############',
      8: '#...####........##############',
      9: '#...............##############',
      10: '#ZSSSSEEEDHVKMK.##############',
    }).map((row) => row.replace('G', '.'));
    const errors = errorsOf(drawn(rows, ['Kramy', 'Bazar']));
    expect(errors).toContain('Strefy „Kramy” i „Bazar” nie są oddzielone: wampiry ze Strefy „Kramy” dochodzą na odcinek w kolumnach 1–15, wiersz 11 bez rozbijania Szarych bloków.');
  });

  it('finds objects where no vampire comes', () => {
    const rows = withRows(BAZAR, { 3: '#.........E....G.............#', 4: '#.........###..G.............#' });
    const errors = errorsOf(drawn(rows));
    expect(errors).toContain('e-10-3 (entry): stoi poza Strefami: wampiry tu nie dojdą albo tej części brakuje znacznika Strefy.');
  });

  it('finds a Haczyk on the only way up, where a Wianek would shut vampires out', () => {
    // A ledge 3 tiles up is the only way onto a roof 3 tiles higher.
    const rows = withRows(BAZAR, {
      4: '#..........K...G.............#',
      5: '#........#####.G.............#',
      7: '#....K.........G.............#',
    });
    const hooks = errorsOf(drawn(rows)).filter((error) => error.includes('wąskim gardle'));
    expect(hooks).toEqual(['k-5-7 (hook): Haczyk stoi w wąskim gardle Strefy „Bazar”: Wianek odciąłby wampirom część Strefy. Przesuń go z jedynej drogi.']);
  });
});
