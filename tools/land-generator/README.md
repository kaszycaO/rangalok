# Krainy of the Wyprawa

Each file here draws one Kraina (docs/Wyprawa-multiplayer.md) with the strokes of `kit.ts`.

- `node tools/land-generator/build.ts` writes the Krainy missing from `public/lands/`. Those already there are left alone, since they may have been changed by hand.
- `--force <id>` draws one anew over the file.
- `--ascii <id>` prints it: `s` start and Posąg, `c` Skrzynka, `#` Teren.
- `--check` only checks.

A jump takes 3 rows up and 4 columns across (`WAVE_VAMPIRE_JUMP`), for players and vampires alike: every start, Posąg and Skrzynka must be reached so, and left again. `hard` Skrzynki are the opposite: out of reach without a Podskok.

Learned from bots walking them (`tests/lands-walk.test.ts`, `tools/expedition-sim.ts`):

- A jump of 3 rows needs 5 free rows over where it begins. Nothing goes over the edge of a gap or a stair lower than that, and stairs of two floors never stand one right over the other.
- A Posąg stands on a flat ledge of at least 30 tiles (`LEDGE`), as its Strażnik never leaves it; `spread('statue')` looks for such, `place` puts it where drawn. Each on another ledge is best, with free air over it.
- A Kraina has no Dziury: the bottom row is solid all along.
- `shaft` is 4 wide: over 5 a jump lands by a hair.
- Ozdoby: `strew` stands them on blocks, `dangle` hangs them right under one, `hang` puts them on a painted wall away from windows, `string` ties lanterns across a street. None covers another; they come after everything else, so more of them moves no Skrzynka.
- `spread` and `strew` come last, after all the Teren: they look for ground that is reached and left again.
