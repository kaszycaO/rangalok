import type { Furnishing } from './catalog.ts';

export type Quality = 'common' | 'rare' | 'epic' | 'legendary';

export const QUALITIES: Record<Quality, { label: string; chance: number; price: number }> = {
  common: { label: 'Pospolity', chance: 60, price: 25 },
  rare: { label: 'Rzadki', chance: 25, price: 50 },
  epic: { label: 'Epicki', chance: 11, price: 100 },
  legendary: { label: 'Legendarny', chance: 4, price: 200 },
};

/** Sold only by the street artist, never in the shop. */
export interface Painting extends Furnishing {
  quality: Quality;
  /** The work it makes fun of. */
  original: string;
}

const painting = (id: string, title: string, quality: Quality, original: string, width = 24, height = 30): Painting => ({
  kind: 'furnishing',
  id: `painting-${id}`,
  title,
  price: QUALITIES[quality].price,
  placement: 'wall',
  image: `room/paintings/${id}.png`,
  width,
  height,
  scale: 2,
  quality,
  original,
});

/** Ids are stored: do not change them. */
export const PAINTINGS: readonly Painting[] = [
  painting('vase', 'Czosnki w wazonie', 'common', '„Słoneczniki”, Vincent van Gogh'),
  painting('eaters', 'Jedzący czosnek', 'common', '„Jedzący kartofle”, Vincent van Gogh', 32, 24),
  painting('son', 'Syn wampirzy', 'common', '„Syn człowieczy”, René Magritte'),
  painting('gothic', 'Wampirzy gotyk', 'common', '„Amerykański gotyk”, Grant Wood'),
  painting('square', 'Czarny kwadrat o północy', 'common', '„Czarny kwadrat na białym tle”, Kazimierz Malewicz', 24, 24),
  painting('sunrise', 'Impresja, ucieczka przed świtem', 'common', '„Impresja, wschód słońca”, Claude Monet', 32, 24),
  painting('wanderer', 'Wędrowiec nad morzem oddechu', 'common', '„Wędrowiec nad morzem mgły”, Caspar David Friedrich'),
  painting('composition', 'Kompozycja z czosnkiem', 'common', '„Kompozycja z czerwonym, żółtym i niebieskim”, Piet Mondrian', 24, 24),
  painting('nighthawks', 'Nocne wampiry', 'common', '„Nocne marki”, Edward Hopper', 32, 20),
  painting('memory', 'Trwałość czosnku', 'common', '„Trwałość pamięci”, Salvador Dalí', 32, 24),
  painting('starry', 'Gwiaździsta noc z nietoperzami', 'rare', '„Gwiaździsta noc”, Vincent van Gogh', 32, 24),
  painting('scream', 'Krzyk na widok czosnku', 'rare', '„Krzyk”, Edvard Munch'),
  painting('pearl', 'Dziewczyna z ząbkiem czosnku', 'rare', '„Dziewczyna z perłą”, Johannes Vermeer'),
  painting('kiss', 'Ukąszenie', 'rare', '„Pocałunek”, Gustav Klimt', 24, 24),
  painting('wave', 'Wielka fala czosnku', 'rare', '„Wielka fala w Kanagawie”, Katsushika Hokusai', 32, 24),
  painting('supper', 'Ostatnia wieczerza z czosnkiem', 'epic', '„Ostatnia Wieczerza”, Leonardo da Vinci', 40, 20),
  painting('creation', 'Stworzenie wampira', 'epic', '„Stworzenie Adama”, Michał Anioł', 40, 20),
  painting('grunwald', 'Bitwa pod Czosnkowem', 'epic', '„Bitwa pod Grunwaldem”, Jan Matejko', 40, 24),
  painting('mona', 'Mona Wampira', 'legendary', '„Mona Lisa”, Leonardo da Vinci'),
  painting('lady', 'Dama z nietoperzem', 'legendary', '„Dama z gronostajem”, Leonardo da Vinci'),
  // Chapter II: one pool with the first, so the room is one collection.
  painting('boznanska', 'Dziewczynka z czosnkiem', 'common', '„Dziewczynka z chryzantemami”, Olga Boznańska'),
  painting('gossamer', 'Babie lato z nietoperzem', 'common', '„Babie lato”, Józef Chełmoński', 32, 24),
  painting('hunters', 'Łowcy na śniegu', 'common', '„Myśliwi na śniegu”, Pieter Bruegel starszy', 32, 24),
  painting('planty', 'Planty o północy', 'common', '„Planty o świcie”, Stanisław Wyspiański'),
  painting('picnic', 'Śniadanie na trawie z czosnkiem', 'common', '„Śniadanie na trawie”, Édouard Manet', 32, 24),
  painting('afternoon', 'Niedzielne popołudnie bez wampirów', 'rare', '„Niedzielne popołudnie na wyspie Grande Jatte”, Georges Seurat', 32, 24),
  painting('ball', 'Bal w Moulin de l’Ail', 'rare', '„Bal w Moulin de la Galette”, Pierre-Auguste Renoir', 32, 24),
  painting('stanczyk', 'Stańczyk na wieść o braku czosnku', 'rare', '„Stańczyk”, Jan Matejko'),
  painting('liberty', 'Czosnek wiodący lud', 'epic', '„Wolność wiodąca lud na barykady”, Eugène Delacroix', 40, 20),
  painting('overcity', 'Nad miastem z czosnkiem', 'legendary', '„Nad miastem”, Marc Chagall'),
];

/** Oblężenie: given for Fala 15 reached in Fale (docs/Fale-multiplayer.md §15.1), never sold. Ids are stored. */
export const SIEGE_PAINTINGS: readonly Painting[] = [
  painting('siege-gate', 'Brama Bazaru o zmroku', 'epic', 'Fale, Fala 15', 32, 24),
  painting('siege-wall', 'Mur w wieńcach', 'epic', 'Fale, Fala 15'),
  painting('siege-night', 'Tysiąc czerwonych oczu', 'epic', 'Fale, Fala 15', 32, 24),
  painting('siege-dawn', 'Świt nad Dzielnicą', 'epic', 'Fale, Fala 15', 32, 24),
  painting('siege-team', 'Cała czwórka', 'epic', 'Fale, Fala 15', 32, 24),
];
