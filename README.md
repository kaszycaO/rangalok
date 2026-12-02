# The Garlic Girl

Platformówka 2D na przeglądarkę, projektowana najpierw na telefon w poziomie. Słownik pojęć: [CONTEXT.md](CONTEXT.md), decyzje: [docs/adr](docs/adr).

## Komendy

| Komenda | Działanie |
| --- | --- |
| `npm run dev` | serwer deweloperski |
| `npm run build` | sprawdzenie typów i build do `dist/` |
| `npm test` | testy logiki |
| `npm run e2e -- --project=android` | testy w Chromium (wymaga builda) |
| `tools/e2e-webkit.sh` | testy iPhone i iPad w WebKit, w kontenerze (wymaga builda) |
| `npm run deploy` | testy, build i kopia do `/var/www/garlic` |
| `npm run level:import -- plik.json` | sprawdza planszę i dodaje ją do gry; `--replace` podmienia istniejącą, `--chapter id` wybiera rozdział |
| `npm run validate` | sprawdza wszystkie plansze i assety (także przy buildzie) |
| `npm run assets:placeholders` | rysuje brakujące grafiki zastępcze; `-- --force` nadpisuje wszystkie |

## Podmiana grafik

Podmień plik PNG w `public/assets/sprites/`. Jeśli zmienia się rozmiar lub liczba klatek, popraw wpis w `public/assets/manifest.json`. Postacie mają klatki 32×32, Teren i drobne obiekty 16×16.

## Plansze

Pliki są w `public/levels/`, a kolejność w `chapters.json`. Adres `/garlic/?level=id` uruchamia wybraną planszę. Format opisują typy w `src/level/types.ts`, a reguły obiektów `src/level/objects.ts`. Przykład: `public/levels/poligon.json`.

## Strojenie ruchu

Wszystkie wartości są w `src/config/gameplay.ts`.

## Sterowanie na klawiaturze

Strzałki lub A/D: ruch. Spacja, W lub strzałka w górę: skok. X: oddech. E: interakcja.
