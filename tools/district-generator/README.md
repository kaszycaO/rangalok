# Dzielnice of Fale

Each file here draws one Dzielnica (docs/Fale-multiplayer.md §4) with the strokes of `kit.ts`, on top of those of `../land-generator/kit.ts`.

- `node tools/district-generator/build.ts` writes the Dzielnice missing from `public/districts/`. Those already there are left alone, since they may have been changed in the editor.
- `node tools/level-render.mjs <id> --district --picture` draws the picture of a Dzielnica for the Poczekalnia, `public/districts/<id>.png`. Run it again after a change of the map.
- `--force <id>` draws one anew over the file, losing what was changed in the editor.
- `--check` only checks.

A new Dzielnica also goes on the list `DISTRICTS` in `src/fale/screens.ts`.

- Strefy are joined by `door`s, level on both sides. A way between floors is a shaft that belongs to one Strefa, with the door beside it.
- Haweli and Dworzec keep the 12 Punkty wejścia allowed, so every Strefa has at least one.
- Room to jump on a head: at least 5 free rows under every ledge that is not a step (a jump is 4 rows, a player nearly 2). A plain jump takes 3 rows, so the way up is a step 2 wide, 3 rows up, beside the ledge and never under it. The user finds low ledges over the ground tiresome.
- Floor on both sides of every door: a Zryw over a gap breaks only half of it.
