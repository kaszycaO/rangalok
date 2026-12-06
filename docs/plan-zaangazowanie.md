# Plan: podsumowanie Poziomu, nowe wampiry, Zryw i drzewko wyborów

Cel: dać graczowi powód, żeby wracał do przechodzenia Poziomów i do fabuły. Kolejność prac: 1 → 4 → 3 → 2.

| # | Część | Stan |
| --- | --- | --- |
| 1 | Podsumowanie Poziomu i lampki diya | gotowe |
| 2 | Nowe wampiry, po jednym na Motyw | kod gotowy, wstępnie rozstawione; autor poprawia Poziomy w edytorze |
| 3 | Czerwień daje Zryw, Szare bloki | kod gotowy; sekrety stawia autor w edytorze |
| 4 | Drzewko wyborów w Kronice | gotowe |

Decyzje podjęte: ocena to 3 lampki za cele (bez czasu); umiejętność Czerwieni to Zryw; Zryw należy do Zapisu, a sekrety stawia autor; Kronika pokazuje nieodkryte Odpowiedzi jako „???” z licznikiem.

---

## 1. Podsumowanie Poziomu

Dziś ekran końca Poziomu (`onFinish` w `src/app.ts`) pokazuje tylko Pędzle i Życia.

### Co pokazuje

1. **Lampki diya (0–3)**, każda za jeden cel:
   - **Pędzle**: wszystkie Pędzle Poziomu, także z Ukrytych pomieszczeń;
   - **Kolor**: każdy postawiony wampir Poziomu pokonany w tej grze (kolor 100%), tak jak liczy `colorsRestored` w `src/core/colors.ts`;
   - **Bez poprawek**: bez straty życia (`flawless`).

   Cel, w którym nie ma czego liczyć, jest spełniony. W Sali Tronowej lampkę Koloru daje pokonanie Bossów.
2. **Liczby**: Pędzle x z y, Kolor w %, czas, śmierci.
3. **Odkrycia** jako ikonki, zdobyte albo „?”, bez zdradzania miejsca: Ukryte pomieszczenie, Książka, Hulia, Safed, Uliczny artysta. Pokazuje się tylko to, co Poziom ma.
4. Przy rekordzie: „Nowy rekord!” przy lampkach albo czasie.

### Dane

- **Zapis** (`SaveData`, `src/core/save.ts`; stare Zapisy dostają domyślne wartości w `parseSave`):
  - `levelTime`: czas w ms od startu Poziomu; liczy się tylko gra, bez pauzy, Scenek i Rozmów. Zostaje przy Checkpoincie, zeruje się na starcie Poziomu;
  - `levelDeaths`: śmierci w tym Poziomie, z tymi samymi zasadami;
  - `rooms`: odwiedzone Ukryte pomieszczenia jako `poziom/pomieszczenie`, na cały czas gry.
- Książka, Hulia, Safed i artysta są już w Zapisie (`scenes`, `served`, `commissions`).
- **Rekordy** należą do konta, jak Osiągnięcia: nowy klucz `garlic-girl:records` w `cloudStorage.ts` (i na serwerze, jeśli ma listę kluczy). Dla każdego Poziomu: najwięcej lampek (z tym, które cele padły), najlepszy czas, najwyższy Kolor. Testy z edytora nic nie zapisują.

### Gdzie widać

- ekran końca Poziomu (zamiast obecnego);
- wybór Poziomu (`showLevels`): lampki i najlepszy czas przy każdym Poziomie;
- nowe Osiągnięcie (propozycja): „Pełna iluminacja”, czyli 3 lampki w każdym Poziomie Rozdziału.

### Kod i testy

- czysta funkcja `levelSummary(level, save)` w `src/core/` (cele, liczby, odkrycia) i `mergeRecord(old, summary)`: testy w `tests/`;
- ekran w `src/ui/`; e2e w `e2e/flow.spec.ts` (koniec Poziomu pokazuje lampki);
- `tools/full-progress.ts` wypełnia rekordy.

---

## 2. Nowe wampiry

Po jednym na Motyw; opis zasad w README („Wampiry Motywów”), słowa w CONTEXT.md.

| Motyw | Wróg | Co zmienia | Wstępnie postawione |
| --- | --- | --- | --- |
| Ghaty | Topielec (`waterVampire`) | czeka w wodzie Dziury, wyskakuje w górę; Kołki nie działają, trzeba oddechu | 4, w Dziurach rzeki |
| Rang Mahal | Oświetleniowiec (`lightVampire`) | Szara strefa jedzie ze światłem; w świetle Lomdi traci Czosnek | 3, na równych podłogach |
| Ogrody | Niewidek (`hedgeVampire`) | prawie niewidoczny; zdradza go Szara strefa, oddech go odsłania | 3 |
| przed Bossem | Urzędnik (`clerkVampire`) | rzuca Teczki jak Izabela: uczy jej ataku | 2, pod koniec Ogrodów |

Rozstawienie jest propozycją do poprawienia w edytorze. Teksty Dadi (`dadi-waterVampire`, `dadi-lightVampire`, `dadi-hedgeVampire`, `dadi-clerkVampire`) pisze Claude, autor poprawia. Grafiki i dźwięki (`splash`, `light`) są zastępcze.

--- | --- | --- |
| Ghaty | wampir z wody | atakuje od dołu, Kołki nie działają, trzeba oddechu |
| Rang Mahal | oświetleniowiec z reflektorem | Szara strefa jedzie ze światłem; w świetle Lomdi traci Czosnek |
| Ogrody | wampir w żywopłocie | niewidoczny; zdradza go tylko Szara strefa |
| wszędzie przed Bossem | wampir-urzędnik | rzuca Teczki jak Izabela: uczy jej ataku |

Każdy: plik w `src/entities/`, wpis w `src/level/objects.ts`, w edytorze i walidatorze, Samouczek Dadi, wpis w CONTEXT.md. Wampiry z postawionym id liczą się do Koloru i do „Wszystkich kolorów”.

---

## 3. Czerwień: Zryw

Lomdi odzyskuje czerwień po Bossie Rozdziału I. Od tej chwili ma **Zryw**.

### Zasady

- **Kiedy**: Zryw należy do Zapisu (pole `dash`, ustawiane po ukończeniu Rozdziału I). Osobne pole, bo Game over w Trybie Klasycznym zdejmuje Poziomy Rozdziału z `completed`, a Zrywu zabierać nie powinien. W teście z edytora Zryw jest zawsze. Nowa gra zaczyna bez niego, zgodnie z fabułą: czerwień wraca dopiero na końcu Rozdziału. Do starych Poziomów wraca się z wyboru Poziomu po ukończeniu Rozdziału.
- **Ruch**: krótki poziomy doskok w stronę, w którą patrzy Lomdi, na ziemi i w powietrzu. W powietrzu raz na skok; odnawia się po dotknięciu ziemi i po odbiciu Kołkami. W trakcie nie działa grawitacja. Liczby w `HEROINE.dash` w `src/config/gameplay.ts` (na start ok. 0,16 s, 260 px/s, przerwa 0,4 s), dostrojenie w grze.
- **Walka**: Zryw nie chroni przed trafieniem i nie zabija (żeby nie zastąpił Kołków i oddechu).
- **Sterowanie**: klawisz C albo Shift; na telefonie nowy przycisk, widoczny dopiero po zdobyciu Zrywu.
- **Tryb Rzeczywisty**: bieg zaczyna się od pierwszego Poziomu, więc Zryw w praktyce działa dopiero po Bossie. To zgodne z fabułą.

### Szary blok (nowy obiekt)

- Przeszkoda 16×16, stała jak Teren, w kolorze Szarej strefy. Zryw w nią rozbija ją w Pigment (dźwięk i rozbryzg, jak przy pokonanym wampirze).
- Wraca przy każdym wejściu do Poziomu (to zagadka, nie postęp); to, co za nim zebrane, i tak jest w Zapisie.
- Widać go od pierwszej gry, więc obiecuje coś na później. Dadi tłumaczy go raz (`tutorials.greyBlock`), a po Bossie raz tłumaczy Zryw (`tutorials.dash`); teksty pisze autor.
- W edytorze: osobna pozycja katalogu, walidator, grafika zastępcza (`npm run assets:placeholders`).

### Sekrety w Poziomach

Wstępnie postawił je Claude, autor poprawia w edytorze. Każdy sekret to skrytka z Szarych bloków (ściany po dwa bloki, dach) na platformie poza główną drogą, a w niej nowa Książka:

| Poziom | Kolumna | Książka |
| --- | --- | --- |
| Bazar | 107 (skrytka 3×3, przy postaci na platformie) | `book-dadi` „Zeszyt przemytniczki” |
| Ghaty | 264 (przy Portalu) | `book-river` „Co niesie rzeka” |
| Ghaty | 403 (szczyt wieży) | `book-bottle` „List w butelce” |
| Rang Mahal | 224 | `book-script` „Scenariusz: Holi w deszczu” |
| Rang Mahal | 398 (przy Hulii) | `book-lighting` „Instrukcja dla oświetleniowca” |
| Ogrody | 191 | `book-gardener` „Zielnik ogrodnika” |
| Ogrody | 548 (pilnuje Urzędnik) | `book-north` „Notes z Północy” |

W środku nie ma Pędzli, więc lampka Pędzli nie wymaga Zrywu. Książki liczą się w odkryciach Poziomu („Książki 1 z 3”).

### Testy

- logika Zrywu (odnowienie, raz w powietrzu, bez Zrywu przed Bossem): `tests/`;
- e2e: Zryw rozbija Szary blok; przycisk na telefonie pojawia się dopiero ze Zrywem.

---

## 4. Drzewko wyborów w Kronice

Dziś Kronika (`src/core/chronicle.ts`) pamięta dla Scenki tylko ostatnie Odpowiedzi. W Rozdziale I jest 16 wyborów i 45 Odpowiedzi.

### Dane

- Kronika zaczyna pamiętać **każdą Odpowiedź wybraną kiedykolwiek**: `answers: Record<idWyboru, idOdpowiedzi[]>` w tym samym kluczu `garlic-girl:chronicle`.
- Stara Kronika: `answers` składa się z ostatnich Odpowiedzi zapisanych przy Scenkach, więc nic nie ginie.
- Odpowiedź trafia do `answers` w chwili wyboru (jak dziś `addScene`); testy z edytora jej nie zapisują.

### Widok

- Nowa zakładka **„Wybory”** w Kronice, z licznikiem „Odpowiedzi: 28 z 45”.
- Lista po lewej: wybory w kolejności fabuły (działy z `chapters` w `chapter-1.json`), każdy z licznikiem, np. „Turysta z Północy · 2 z 3”. Wybór ze Scenki, której gracz nie widział, to „???”.
- Strona po prawej: postać, której Relację zmienia wybór, i jego Odpowiedzi. Poznane mają tekst, znak Sentymentu i dopisek „w tej grze” przy Odpowiedzi z bieżącego Zapisu. Nieznane to „???” bez treści i bez Sentymentu.
- Ukryta Odpowiedź (z `requirement`), dopóki nieznana, liczy się i wygląda jak inne „???”.
- Propozycja Osiągnięcia: „Wszystkie drogi”, czyli każda Odpowiedź Rozdziału poznana (ukryte, `secret`).

### Kod i testy

- `Chronicle`: `answers`, `addAnswer`, migracja; testy w `tests/`;
- zakładka w `src/ui/menu/chronicle.ts` (typ `ChronicleTab`), dane z `story.scenes`;
- `tools/full-progress.ts` wypełnia wszystkie Odpowiedzi; e2e: wybór w Scence pojawia się w zakładce.

---

## Ustalone

- Sala Tronowa: lampkę Koloru daje pokonanie Bossów.
- Osiągnięcia „Pełna iluminacja” i „Wszystkie drogi” zostają.
- Teksty Dadi o Szarym bloku i Zrywie pisze Claude, autor poprawia.
