# Własne Tekstury i Klocki: zapis na serwerze, do gry przez eksport

Tekstury i Klocki narysowane w edytorze zapisuje się na serwerze (może to zrobić tylko konto admina), więc są wspólne dla każdej przeglądarki i każdej planszy. Gra ich z serwera nie pobiera: „Eksportuj” dołącza do pliku planszy te, których plansza używa, a `npm run level:import` zapisuje je do `public/assets` i manifestu. Plansze są w repo, a gra, testy i lokalny `npm run dev` działają z plików, więc grafika potrzebna planszy też ma tam być i mieć historię w gicie.

## Considered Options

- **Tylko przeglądarka (`localStorage`)**, jak Moje obiekty: nie są wspólne między urządzeniami.
- **Zapis do repo przez `npm run dev`**: nie działa w edytorze wdrożonym na `/garlic/editor/`.
- **Gra pobiera je z API przy starcie**: nowa Tekstura działałaby u graczy od razu, ale plansza z repo zależałaby od bazy produkcyjnej, a lokalna baza i testy by jej nie miały.

## Consequences

- Edytor lokalny (`npm run dev`, API na 8090) i wdrożony widzą różne zbiory, bo mają różne bazy.
- Nie zmienia się id Tekstury ani Klocka użytych w planszach, tak jak przy wbudowanych teksturach.
