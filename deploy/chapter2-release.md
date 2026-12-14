---
name: chapter2-release
description: "Release of chapter 2 part one (Pilot, Galeria, Przenosiny), audit and grilling decisions from 2026-12-11"
metadata:
  node_type: memory
  type: project
  originSessionId: fe273551-0261-4322-b136-87839e1347b5
  modified: 2026-12-11T19:04:36.684Z
---

On 2026-12-11 the user planned to release the first part of chapter 2 (prologue + Galeria + Przenosiny; Wspólnota, Lipnica and Restauracja stay as Poziomy w przygotowaniu).

Decisions:
1. Scope: chapter-2 alone gets merged to main and released. The `multiplayer` branch comes later, as a separate release.
2. Kronika hides everything from Poziomy w przygotowaniu (Books, Scenes, Choices, characters met only there) and counters skip them; an admin sees all. Glossary updated.
3. Vendors: Hulia + Uliczny artysta in Galeria and Przenosiny, Safed in Galeria (or a hidden room). The user places them; Claude does not touch these level files.
4. Graphics: the chapter-II Jaro paintings are the same style as chapter I's, they stay in the pool. guard-vampire, batling, trytytka, trytytka-brush, wisp, hook, wreath are final. npc-sovereign and npc-mayor need fixes, but they appear only in Lipnica/Epilog, so not for this release.
5. Zryw vaults: one per Galeria/Przenosiny with a new Book. Claude drafted book-guestbook (Galeria) and book-protocol (Przenosiny) in chapter-2.json (uncommitted at first); the user places the vault + book object. Kronika also hides books not placed in any released level.
6. Szary blok may block the main path in chapter II. The grey mirror no longer takes away powers the level's chapter assumes (chapter II keeps Zryw, loses Podskok radości). Glossary (Moc, Szare lustro) updated.
7. Release order: (1) Claude: books draft + Kronika + mirror commits; (2) user: manual list; (3) npm run deploy:test, re-create the full-progress tester, user plays Pilot/Galeria/Przenosiny on the phone, incl. a game with the mirror and a regular account after chapter I; (4) on the user's go: merge chapter-2 -> main with a merge commit (no squash), push; the user runs npm run deploy to production.

Status 2026-12-11: step 1 done, committed a567f86, 62f6967, f5066df (not pushed). Waiting for the user's manual work.

## Do zrobienia ręcznie (the user, in the editor)
- Fix the texts.
- Polish the maps of Galeria and Przenosiny: prettier, more Szary blok interaction.
- Place Hulia (cook) and Uliczny artysta (artist) in Galeria and Przenosiny, and Safed (gallerist) in Galeria.
- Build a Zryw vault in Galeria (book-guestbook) and Przenosiny (book-protocol); Szary blok may now also block the main path.
- Draw new Jaro paintings (PNG in public/assets/room/paintings/, a line in src/room/paintings.ts, or hand them to Claude to add).
- Later (part two): fix npc-sovereign and npc-mayor sprites.

**Why:** the user wants the released fragment to be coherent before adding multiplayer.
**How to apply:** don't merge or rebase multiplayer into chapter-2 for this release; don't edit galeria.json / przenosiny.json while the user works on them. When the session ends, remind the user of the „Do zrobienia ręcznie” list. Related: [[chapter2-polish]], [[chapter2-finish]].
