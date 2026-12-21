---
name: nowy-poziom
description: Prowadzi tworzenie nowego Poziomu (planszy) Rangaloku od nazwy do pierwszej grywalnej wersji, którą Oliwier poprawia w edytorze, a także przebudowę istniejącego Poziomu albo szkicu bez utraty poprawek z edytora. Ustala Motyw, projektuje i rysuje nowe Ozdoby i Tekstury pasujące do niego (z podglądem do zatwierdzenia), dopytuje o Poziom, a potem generuje albo zmienia mapę z trudnością dobraną do sąsiednich Poziomów. Użyj, gdy Oliwier chce nowy Poziom, nową planszę albo mapę, mówi „zróbmy poziom X”, „wygeneruj planszę”, „popraw szkic Y”, „przebuduj/rozbuduj/utrudnij poziom Z”, albo prosi o nowe obiekty lub Motyw do Poziomu.
---

# Nowy Poziom

Dwa tryby: **nowy Poziom** (etapy 1–5) i **przebudowa istniejącego** (szkicu, zalążka albo wydanego Poziomu; sekcja „Przebudowa” na końcu, korzysta z etapów 2–3). Gdy plik `public/levels/<id>.json` już istnieje, to zawsze przebudowa.

Nowy Poziom ma pięć etapów; po każdym, który coś pokazuje, czekasz na odpowiedź Oliwiera. Ty robisz pierwszą wersję, on poprawia w edytorze i testuje. Słownictwo jest w `CONTEXT.md`: mów „Poziom”, „Ozdoba”, „Teren”, „Tło”, „Motyw”, nie „level”, „decor”, „tile”.

Narzędzia:

- `tools/level-generator/kit.py`: budowanie Poziomu (README obok). Nowy Poziom: `Level(id, kolumny, wiersze, new=dict(name=..., theme=..., heroineColor=..., tutorials=True))`, nowe Ukryte pomieszczenie: `L.room(id, k, w, name=...)`, para Portali: `L.portal_pair(room, c, r, rc, rr)`. Skrypt nowego Poziomu nie nadpisze istniejącego pliku bez `--force`.
- `Level.edit(id)` w `kit.py`: otwiera obecny plik Poziomu, z poprawkami z edytora, i zmienia go w miejscu: `move` przestawia obiekt, który już jest, `remove(c0, c1, types=…)` i `remove_ids` usuwają, `find(type=…, characterId=…)` szuka, `insert_cols(at, n)` i `delete_cols(c0, c1)` poszerzają i zwężają, razem z obiektami i punktami lądowania wampirów; `open_room(id)` otwiera tak samo Ukryte pomieszczenie. `run()` wypisuje, co się zmieniło, i problemy zasięgu, które były w pliku już wcześniej.
- `tools/level-render.mjs <id> --from c --to c --grid --out <plik>`: rysuje fragment Poziomu tak jak gra (Tło Motywu, Tło z Tekstur, Ozdoby, Teren, obiekty), z kreską co 10 kolumn; `--room <id>` rysuje Ukryte pomieszczenie.
- `tools/level-generator/profile.py`: profil trudności Poziomów z `public/levels/*.json` (też tych poprawionych w edytorze).
- `tools/sprite-preview.mjs`: podgląd grafik na Terenie i Tle Motywu, obok Lomdi, z klatkami powiększonymi pod spodem.
- `tools/generate-placeholders.mjs`: rysowanie grafik prostokątami; zapisuje tylko brakujące pliki. **Nigdy nie uruchamiaj go z `--force`**: przerysowałby grafiki poprawione ręcznie (np. Lomdi z kawałkami żółci).

## 1. Nazwa i miejsce

Oliwier podaje nazwę. Ustal z `public/levels/chapters.json` i `docs/story/Fabula-Rozdzial-*.md`:

- id (małe litery, myślniki), Rozdział i miejsce na jego liście, `heroineColor` (Barwy Lomdi rosną o krok na Poziom, zob. sąsiednie Poziomy),
- co fabuła mówi o tym miejscu: Scenki, postacie, ich kolejność, Arena, noc, Pochód,
- czy plik już istnieje (szkic albo zalążek): wtedy to przebudowa, nie nowy Poziom, i trzeba zapytać, czy wolno go nadpisać.

Jeśli fabuła milczy o tym Poziomie, zapytaj, co ma się w nim wydarzyć, zanim pójdziesz dalej.

## 2. Motyw

Motywy są ogólne, nie przypisane do miejsca (decyzja z 11 grudnia 2026). Najpierw sprawdź istniejące (`backgrounds` w `public/assets/manifest.json`, opis w README, sekcja o Motywie): `city`, `interior`, `village` i Motywy Rozdziału I. Zaproponuj jeden istniejący albo nowy, w dwóch–trzech zdaniach: co widać w Tle, jaka paleta, dzień czy noc.

Nowy Motyw to (wzór: commit `8561ad4`, motyw `village`):

- w `generate-placeholders.mjs`: niebo 64×270, dalszy plan ok. 512×170, bliższy 512×150, pomieszczenie 256×270, `terrainSheet('<motyw>', …)`;
- w manifeście: `backgrounds.<motyw>` i `backgrounds.<motyw>-room` (kolor i warstwy z `parallax`, `anchor`) oraz `spritesheets.terrain-<motyw>`;
- opcjonalnie kostiumy wampirów `vampire-<motyw>`, `vampling-<motyw>` (te same animacje, co bez Motywu; sprawdza to walidator), jak w `ogrody` i `rangmahal`;
- muzyka `music.<motyw>`: tę robi Oliwier; do tego czasu zapytaj, który utwór gra.

Zanim pójdziesz dalej, pokaż Tło przez `sprite-preview.mjs --theme <motyw>` (i `--room`, `--night`, jeśli trzeba).

## 3. Nowe obiekty

Zaproponuj **od 4 do 8** nowych rzeczy, które sprawią, że to miejsce będzie rozpoznawalne. Pokaż je w tabeli: id, nazwa po polsku, rozmiar w px, rodzaj, gdzie stoi i po co. Najpierw dopasuj to, co już jest (`DECOR_LABELS` w `src/editor/labels.ts`, Tekstury w manifeście), a dorysuj tylko to, czego brakuje.

Rodzaje, od najtańszego:

1. **Ozdoba** (`decor-<id>`): bez kodu. Stoi dolną krawędzią na Terenie. Rozmiary jak w istniejących: 16, 32, 48 albo 64 px boku. Może mieć animację (`animations.loop` w manifeście), np. migoczący płomień.
2. **Tekstura** do Terenu albo Tła (`texture-<id>`, 16 klatek 16×16, jedna na układ brzegów: góra 1, prawo 2, dół 4, lewo 8): nowy materiał budynków, płotu, wody. Wpis w `textures` z `label` i `group`.
3. **Kostium wampira** w Motywie: zob. etap 2.
4. **Nowa mechanika** (wróg, Przeszkoda, obiekt z zachowaniem): tylko gdy Oliwier wprost o nią prosi. To praca w kodzie (`src/level/objects.ts`, `types.ts`, walidator, `AreaWorld`, testy), osobny commit i osobna rozmowa.

Klocki rysuje Oliwier w edytorze (docs/adr/0005); nie generuj ich.

Rysowanie:

- Ozdoba to linia `decor('<id>', szer, wys, [[kolor, x, y, w, h, …], …])` w sekcji `// ---- Decors` w `generate-placeholders.mjs`; Tekstura to `texture('<id>', …)` obok pozostałych. `save()` sam dodaje cieniowanie (światło z lewej z góry) i obrys `#1b0b1e`. Kilka klatek: `saveSheet`.
- Styl jak w istniejących Ozdobach: duże płaskie plamy, 3–5 kolorów na przedmiot, jeden jasny akcent, detale po 1–2 px. Weź kolory z Tła Motywu, żeby przedmiot do niego pasował, a akcent z palety gry (`#ffc233`, `#e2246f`, `#19a39a`, `#c2203c`).
- Szary świat: jeśli Poziom ma wersję w kolorze (`inColor`) albo przedmiot ma odzyskiwać kolor, potrzebny jest też wariant `-color`, jak `decor-bench-color`.
- Potem: wpis w `spritesheets` manifestu (`file`, `frameWidth`, `frameHeight`, ewentualnie `animations`), etykieta w `DECOR_LABELS`, `npm run assets:placeholders`.

Podgląd do zatwierdzenia:

```
node tools/sprite-preview.mjs --theme <motyw> [--night] --out <scratchpad>/nowe-obiekty.png decor-<id> … 
```

Obejrzyj go sam (Read na PNG) i popraw, co odstaje: skala wobec Lomdi (ma 32 px wysokości), czytelność na Tle, kolor zlewający się z Terenem. Dopiero potem pokaż Oliwierowi pełną ścieżkę pliku i tabelę. Poprawiaj, aż zatwierdzi; odrzucone usuń z kodu, manifestu, etykiet i `public/assets`. Zatwierdzone: commit (`feat: …`), zanim zaczniesz mapę.

## 4. Wywiad i mapa

### Wywiad

Najpierw uruchom `python3 tools/level-generator/profile.py --chapter <n>` i przeczytaj skrypty sąsiednich Poziomów. Potem zapytaj (AskUserQuestion, po kilka pytań naraz, z propozycją oznaczoną „(Recommended)”) tylko o to, czego nie wiesz z fabuły:

- **trudność**: domyślnie między poprzednim a następnym Poziomem Rozdziału, a gdy to ostatni przed bossem, o 10–20% nad poprzednim (`wt/100`, `peak`, `gap`, Arena: trafienia i `pace`);
- **miejsca**: 5–8 odcinków, które Poziom pokazuje po kolei (np. łąka, most, kościół, rynek); zaproponuj je sam z fabuły i Motywu;
- **szerokość**: Poziomy Rozdziału II mają 480–540 kolumn, Rozdziału I 600–710; boss i Epilog są małe;
- **sekrety**: Wspinaczka do Portalu i Ukryte pomieszczenie (co w nim), skrytka za Szarymi blokami (z czym: Pędzle, Czosnek, Książka);
- **postacie poza fabułą**: Hulia, Uliczny artysta, Safed, Ruti, Dadi, Łowcy;
- czy noc, Pochód, Arena.

### Plan odcinków

Zanim napiszesz skrypt, pokaż plan w tabeli: kolumny od–do, miejsce, wyzwanie (co tu jest trudne), nagroda, nowe Ozdoby, Scenki i postacie. Pod tabelą przewidywany profil (wt/100, peak, gap, br/100) obok profilu sąsiadów. Czekaj na zgodę.

Co robi Poziom ciekawym:

- **Każdy odcinek ma jeden pomysł**: wprowadza go bezpiecznie, potem sprawdza trudniej, potem daje odpocząć. Nowy wróg pojawia się najpierw sam, na płaskim.
- **Rytm**: po Zasadzce (najcięższy odcinek, `peak`) przychodzi spokojny odcinek z postacią, Ozdobami albo Sztalugami. Nie dwie Zasadzki pod rząd.
- **Pędzle pokazują drogę** (łuk nad skokiem, rząd na platformie) i nagradzają ryzyko: więcej na trudniejszej, wyższej ścieżce.
- **Czosnek przed Zasadzką**, Checkpoint przed i po niej. Walidator nie przepuści więcej niż 150 kolumn bez Checkpointu (`CHECKPOINT_GAP`).
- **Różne wysokości**: Teren w górę i w dół (`hill`, `block`, schody z `plat`), nie płaska podłoga z dziurami.
- **Miejsce widać w Terenie, nie tylko w Ozdobach**: budynek, po którym się chodzi (`block`), most z desek nad wodą, dach jako droga górą. Tło (`house`, `backdrop`) za każdym odcinkiem, Ozdoby ok. 7–14 na 100 kolumn, nowe Ozdoby w miejscach, które znaczą coś w fabule.
- **Fabuła ma miejsce**: Scenka na płaskim, bez wroga w zasięgu, postać przed wyzwaniem, o którym mówi.

### Skrypt

Napisz `tools/level-generator/<id>.py` na wzór `lipnica.py`: pomocnicze funkcje Motywu na górze (np. `linden`, `meadow`), potem odcinki z komentarzem `# --- n. miejsce: co tu się dzieje ---`, na końcu `L.run([cele])` z Portalami i ważnymi obiektami jako celami. Uruchom:

```
python3 tools/level-generator/<id>.py -v      # mapa w ASCII i PROBLEMy zasięgu
python3 tools/level-generator/profile.py <poprzedni> <id> <następny>
npm run validate && npm test
```

Popraw każdy `PROBLEM` (cel poza zasięgiem, miejsca bez wyjścia, platformy, do których nikt nie dojdzie, `decor:`) i wyrównaj profil do planu. Potem obejrzyj Poziom, zob. „Ozdoby i Tło”. Scenki i postacie z fabuły: weź ich `sceneId` i `characterId` z `public/story/chapter-<n>.json`; nie wymyślaj nowych Scenek ani tekstów, tylko zapisz w podsumowaniu, czego brakuje.

Nowy Poziom wpisz w `chapters.json` (`levels`, `about`) i w `upcoming`, dopóki Oliwier go nie wyda.

### Ozdoby i Tło

Gra stawia Ozdobę środkiem na `x` i dolną krawędzią na `y`. W nowym Poziomie i w trybie edycji `L.deco(nazwa, c, r)` przyjmuje `c` jako **pierwszą kolumnę, którą Ozdoba zakrywa**: Ozdoba szeroka na 48 px na `c` zajmuje kolumny `c`, `c+1` i `c+2`. Stare skrypty (Poziomy z `base/`) liczą jeszcze po staremu, od środka kolumny.

Zasady:

- **Stoi całą szerokością na jednej powierzchni**: nie wystaje za krawędź tarasu, platformy ani dachu. Na wąskiej powierzchni postaw węższą Ozdobę.
- **Nie wchodzi w Teren**, także w Teren dodany później: nowa platforma nie może przeciąć posągu, który już tam stoi.
- **Nie zasłania okien ani drzwi** namalowanych w Tle. Ozdoba wisząca na ścianie (wieniec) wisi między oknami, a ławka, studnia i krzyż stoją między drzwiami.
- **Tło nie wchodzi na Tło**: nowy fragment (okno, komin, słup) nie zachodzi na okna i drzwi budynku, który już jest.

Narzędzia: `L.fits(nazwa, c, r)` mówi, czy Ozdoba pasuje w tym miejscu; `check()` (wywoływane przez `run()`) wypisuje każdą złamaną zasadę jako `decor: … overhangs`, `sinks into terrain` albo `covers a window or door`. `L.nudge_decors()` na końcu skryptu przesuwa takie Ozdoby w bok, na najbliższe pasujące miejsce w tym samym rzędzie (Ozdób fabuły i tych z `after`/`until` nie rusza), i zwraca id tych, których nie umiało poprawić; je popraw ręcznie.

**Obejrzyj Poziom**, zanim go oddasz: `node tools/level-render.mjs <id> --from <c> --to <c+130> --grid --out <scratchpad>/<id>-<c>.png` dla każdego zmienionego fragmentu (przy nowym Poziomie dla całego, po 130 kolumn), i przeczytaj PNG. Szukaj: Ozdób na oknach i drzwiach, Ozdób wystających za krawędź albo wiszących w powietrzu bez powodu, obiektów w Terenie, nowego Tła na starym, platform przecinających budynki tak, że to nie wygląda na balkon ani galerię. Poprawiaj, aż będzie czysto, i pokaż Oliwierowi ścieżki do rysunków.

## 5. Przekazanie

Commit (`feat: <Poziom>: …`, opis odcinków w treści), bez pusha. Napisz Oliwierowi krótko:

- jakie pliki powstały i że od teraz Poziom należy do niego: skryptu nie uruchamiasz ponownie, bo nadpisałby jego poprawki z edytora;
- profil obok sąsiadów i gdzie są: Zasadzka, Wspinaczka, skrytka, Arena;
- ścieżki do rysunków z `level-render.mjs`;
- co jest do sprawdzenia w grze (najtrudniejszy skok, Zasadzka, czy Pędzle prowadzą) i czego brakuje (teksty, muzyka, grafiki do przerysowania).

Zapisz w pamięci projektu notkę o Poziomie: id, decyzje Oliwiera z etapów 2–4, że czeka na jego poprawki.

## Przebudowa istniejącego Poziomu

Plik w `public/levels/` jest prawdą: mogą w nim być poprawki Oliwiera z edytora, których nie ma w żadnym skrypcie. **Nigdy nie uruchamiaj ponownie skryptu generatora Poziomu, który już istnieje** (np. `lipnica.py`): nadpisałby cały plik. Zmieniaj go przez `Level.edit`. Skrypt odpalasz od nowa tylko wtedy, gdy Oliwier wprost każe zbudować Poziom od zera.

### 1. Ten sam plik u obu

Zapytaj, czy w edytorze ma niewyeksportowane zmiany tego Poziomu (szkic edytora żyje w przeglądarce, nie w repo). Jeśli tak, niech zrobi „Eksportuj” i `npm run level:import -- <plik>.json --replace`, a dopiero potem zaczynasz. Sprawdź też `git status` i `git log -3 -- public/levels/<id>.json`: niezacommitowane zmiany w pliku to najpewniej jego praca, więc nie ruszaj ich bez pytania.

### 2. Diagnoza

- Co ma się zmienić? Weź to od Oliwiera, z `ignore/TODO`, z artefaktu rozdziału i z fabuły (brakujące Scenki, postacie, sprzedawcy, skrytki).
- Profil: `profile.py <poprzedni> <id> <następny>`, czyli gdzie Poziom odstaje od sąsiadów.
- Mapa: krótki skrypt z `Level.edit('<id>')` i samym `L.run()` z `-v` pokazuje Poziom w ASCII i problemy, które już w nim są. Odczytaj z niego odcinki (kolumny, co tam jest).

Pokaż plan w tabeli: kolumny (obecne), co się zmienia, dlaczego. Rozróżnij drobne zmiany (dołożyć postać, Sztalugi, Ozdoby, przestawić wroga) od przebudowy odcinka (`clear` i budowa od nowa w tych kolumnach) i od nowego odcinka (`insert_cols`). Jeśli potrzebne są nowe Ozdoby albo Motyw, przejdź etapy 2–3 jak przy nowym Poziomie. Czekaj na zgodę.

### 3. Zmiana

Skrypt zmian piszesz w scratchpadzie, nie w repo: jest jednorazowy, a drugie uruchomienie wstawiłoby kolumny drugi raz. Historią jest diff pliku Poziomu i treść commita.

```python
import sys; sys.dont_write_bytecode = True
sys.path.insert(0, '/home/ubuntu/Repos/the-garlic-girl/tools/level-generator')
from kit import Level
L = Level.edit('<id>')
G = L.G   # rząd ziemi, odczytany z pliku; sprawdź go na mapie ASCII
...
L.run(['<cele>'])
```

- Pracuj od prawej do lewej, gdy wstawiasz albo usuwasz kolumny w kilku miejscach: numery kolumn na lewo od zmiany się nie przesuwają.
- Nie zmieniaj id obiektów, które już są (Zapis pamięta zebrane Pędzle po id), i nie usuwaj obiektów fabuły (Scenki, postacie z `sceneId`, Książki, Arena), chyba że plan tak mówi.
- Ozdoby i Tło: zasady z „Ozdoby i Tło” niżej obowiązują też przy zmianie. Gdy budynek ma dostać inne okna (np. witraże), podmień literę Tekstury w jego istniejących oknach, zamiast malować nowe prostokąty na elewacji.
- Po uruchomieniu przeczytaj raport: czy zmieniło się tylko to, co w planie (dodane, usunięte, przesunięte, kolumny Terenu). Nowe `PROBLEM`y popraw; te z „already in the file” były już wcześniej, więc tylko o nich wspomnij. Zasięg w `kit.py` nie zna Podskoku radości ani Zrywu, więc wysoka półka na Cebulę i skrytki wyglądają na nieosiągalne.
- `npm run validate`, `npm test`, profil po zmianie obok profilu sprzed.
- Obejrzyj każdy zmieniony fragment w `level-render.mjs` (jak w „Ozdoby i Tło”) i popraw, co odstaje.

### 4. Przekazanie

Commit (`feat: <Poziom>: …`, zmiany po odcinkach w treści), bez pusha. Napisz Oliwierowi, co się zmieniło, w których kolumnach, pokaż rysunki zmienionych fragmentów i że ma otworzyć Poziom w edytorze z listy Poziomów z gry, nie ze starego szkicu w przeglądarce, bo ten nie ma tych zmian.
