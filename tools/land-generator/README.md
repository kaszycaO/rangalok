# Krainy of the Wyprawa

Each file here draws one Kraina (docs/Wyprawa-multiplayer.md) with the strokes of `kit.ts`.

- `node tools/land-generator/build.ts` writes the Krainy missing from `public/lands/`. Those already there are left alone, since they may have been changed by hand.
- `--force <id>` draws one anew over the file.
- `--ascii <id>` prints it: `s` start and Posąg, `c` Skrzynka, `#` Teren.
- `--check` only checks.

A jump takes 3 rows up and 4 columns across (`WAVE_VAMPIRE_JUMP`), for players and vampires alike: every start, Posąg and Skrzynka must be reached so, and left again. `hard` Skrzynki are the opposite: out of reach without a Podskok.
