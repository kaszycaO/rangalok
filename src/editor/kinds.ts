import type { WaveDefinition } from '../sim/waves';
import { DISTRICT_OBJECTS, type DistrictObjectType } from '../district/types';
import { OBJECTS } from '../level/objects';
import type { Level, ObjectType } from '../level/types';
import { BEHAVIOUR, LABELS } from './labels';

/**
 * The editor edits two kinds of documents with the same tools: a Poziom of the story and a Dzielnica of Fale.
 * A Dzielnica is held as a level with one area and `district: true`; see district.ts for how it becomes a file.
 */
/** A Dzielnica keeps its own Fale through the editor, though the editor does not change them (§5.5). */
export type EditorDoc = Level & { district?: true; districtWaves?: WaveDefinition[] };

export type DocKind = 'level' | 'district';

export const kindOf = (doc: EditorDoc): DocKind => (doc.district ? 'district' : 'level');

/** What the editor needs to know about a type of object. */
export interface ObjectRules {
  /** Spritesheet key, or null for a labelled box. */
  sprite: string | null;
  width: number;
  height: number;
  /** Stands on the Teren: snapped to the rows of tiles. */
  grounded: boolean;
  /** Sits in a tile of the grid, like a Szary blok of a Dzielnica. */
  onGrid: boolean;
  /** Allowed only in the main map. */
  mainOnly: boolean;
  /** Exactly one: placing another moves it. */
  single: boolean;
  label: string;
  /** What it does in the game, for the inspector. */
  behaviour?: string;
}

const DISTRICT_LABELS: Record<DistrictObjectType, string> = {
  start: 'Punkt startu',
  entry: 'Punkt wejścia',
  greyBlock: 'Szary blok',
  landing: 'Punkt lądowania',
  station: 'Stanowisko NPC',
  motherSpot: 'Miejsce Mamy',
  hook: 'Haczyk',
  bossArena: 'Arena bossa',
  zone: 'Strefa',
  turpentine: 'Terpentyna',
  decor: 'Ozdoba',
};

const DISTRICT_BEHAVIOUR: Partial<Record<DistrictObjectType, string>> = {
  start: 'Tu pojawia się gracz na początku Meczu. Dokładnie 6, wszystkie w Strefie startowej.',
  entry:
    'Stąd wychodzą wampiry Fali, gdy jego Strefa jest otwarta, a żaden gracz nie stoi bliżej niż 6 kratek. 6–12 na Dzielnicę, co najmniej 3 w Strefie startowej. Może wypuszczać tylko wybrane typy; ten tylko dla Nietoperków może wisieć w powietrzu.',
  greyBlock: 'Stoi jak Teren, aż ktoś rozbije go Zrywem; potem nie wraca do końca Meczu. Ściana z bloków od podłogi do sufitu oddziela Strefy.',
  landing: 'Tu ląduje Wampir, który przelatuje jako Nietoperz bliżej celu. Działa, gdy jego Strefa jest otwarta.',
  station: 'W Przerwie stoi tu sprzedawca. Dadi, Hulia i Sovereign muszą stać w Strefie startowej, Uliczny artysta i Pan Stanisław mogą dalej.',
  motherSpot: 'Tu Fala może postawić Wampirzą Mamę. 2–4 na Dzielnicę.',
  hook: 'Tu gracz stawia Pomocnika: Wianek czosnku albo Lampkę diya. 4–8 na Dzielnicę. Nie stawiaj go w jedynym przejściu.',
  bossArena: 'Boss Fali bossa wchodzi do tego prostokąta; ściany się nie zamykają. Najwyżej jedna.',
  zone:
    'Nazywa Strefę: wszystko, dokąd wampiry dojdą stąd przy całych Szarych blokach. Jeden znacznik w każdej części; nazwa pojawia się w grze po otwarciu Strefy. Ta z Punktami startu jest Strefą startową.',
  turpentine: 'Rani jak dotyk wampira.',
};

/** Sprites of the objects that have their own; the others are drawn as labelled boxes. */
const DISTRICT_SPRITES: Partial<Record<DistrictObjectType, string>> = {
  start: 'heroine',
  greyBlock: 'grey-block',
  motherSpot: 'vampireMother',
  hook: 'hook',
  turpentine: 'turpentine',
  decor: 'decor',
};

function levelRules(type: ObjectType): ObjectRules {
  const { sprite, width, height, grounded, mainOnly, single } = OBJECTS[type];
  return { sprite, width, height, grounded, onGrid: false, mainOnly, single, label: LABELS[type], behaviour: BEHAVIOUR[type] };
}

function districtRules(type: DistrictObjectType): ObjectRules {
  const { width, height, grounded } = DISTRICT_OBJECTS[type];
  return {
    sprite: DISTRICT_SPRITES[type] ?? null,
    width,
    height,
    grounded,
    onGrid: type === 'greyBlock',
    mainOnly: false,
    single: false,
    label: DISTRICT_LABELS[type],
    behaviour: DISTRICT_BEHAVIOUR[type],
  };
}

/** For a type that does not belong to the kind, e.g. after a broken file. */
const UNKNOWN: ObjectRules = { sprite: null, width: 16, height: 16, grounded: false, onGrid: false, mainOnly: false, single: false, label: '?' };

/** The types of objects a kind of document has, in catalog order. */
export const objectTypes = (kind: DocKind): string[] => Object.keys(kind === 'district' ? DISTRICT_OBJECTS : OBJECTS);

export function rulesOf(kind: DocKind, type: string): ObjectRules {
  if (kind === 'district') return Object.hasOwn(DISTRICT_OBJECTS, type) ? districtRules(type as DistrictObjectType) : UNKNOWN;
  return Object.hasOwn(OBJECTS, type) ? levelRules(type as ObjectType) : UNKNOWN;
}

export type Rules = (type: string) => ObjectRules;

export const rulesFor = (kind: DocKind): Rules => (type) => rulesOf(kind, type);
