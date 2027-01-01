# Menu – projekt ekranów (UI)

Makiety: https://claude.ai/artifact/6zPAvMdVho26SviNLqnZ2K (kanwa „Rangalok – menu główne i Rozdziały”).
Wybrany kierunek menu głównego: **wariant B** (drzwi = Kontynuuj, zwijany pasek na dole). Wariant A zostaje na kanwie tylko jako porównanie.
Liczby w makietach (245 Pędzli, postęp 3/5, ceny, Osiągnięcia) są przykładowe.

## Mapa przejść

```
Menu główne (Pokój)
├─ Kontynuuj (szyld nad drzwiami) ─────────► gra od ostatniego Zapisu
├─ pasek: Rozdziały ─► Rozdziały (karuzela) ─► Poziomy (karuzela) ─► gra
├─ pasek: Kronika
├─ pasek: Urządź ─► tryb urządzania Pokoju ◄─► Sklep
├─ pasek: Sklep
├─ pasek: Nowa gra ─► wybór Trybu ─► Pilot
├─ ikona: Konto (z Osiągnięciami)
└─ ikona: Ustawienia
```

Każdy ekran ma powrót do menu (przycisk „Menu”/„←” albo „✕” w oknach). Esc / przycisk B pada = wstecz.

## Wspólny styl

- Krój: **Jersey 10** – ten sam co w grze (Pixelify Sans z makiety był za trudny do czytania). Tytuły pikselowe z obrysem 3 px `#2A1426`.
- Kolory:
  - tusz / obrys `#2A1426`, najciemniejszy `#160A14`, tło okien `#1E1024`, panel `#2A1426`, przycisk ciemny `#3A2338`
  - tekst jasny `#FFEBC9`, tekst przygaszony `#B9A6B4` / `#CDB8C7`
  - główny żółty `#FDB51E` (jasna krawędź `#FFDF7E`, ciemna `#D9800F`)
  - róż tytułu `#FF4F8B` (cień `#8A1846`)
  - barwy Rozdziałów: I `#FF4F6D`, II `#FDB51E`, III `#4DA3FF`; zablokowany `#6B6470`
  - Relacje: Negatywna `#FF8FA3`, Neutralna `#D8CDB2`, Życzliwa `#FDB51E`, Bliska `#8FE0B0`
  - papier Kroniki `#F4EEDC`, tusz na papierze `#2A1426`, przygaszony `#6B5A63`
  - „Już wkrótce”: szarości `#4A4850` / `#6E6C73` / `#8A888F`, obrys `#1A181C`, napis `#E8E4EA`
- Przycisk główny (żółty): obrys 3 px `#2A1426`, wewnętrzne światło 4 px u góry, ciemny pas 6 px u dołu, cień 4 px w dół. Przycisk drugorzędny – to samo w odcieniach `#3A2338`.
- Bez zaokrągleń. Grafika skalowana `image-rendering: pixelated`.
- Cele dotykowe min. 44 px. Okna dialogowe przyciemniają Pokój (`rgba(22,10,20,.74)`) zamiast go zasłaniać.

- **Skąd brać wartości**: kolory, siedem wielkości pisma i skala interfejsu są w `src/ui/tokens.css`, te same kolory dla Phasera w `src/ui/colors.ts` (test pilnuje, że się zgadzają). Nowego koloru nie wpisuje się w regułę, tylko używa zmiennej.
- **Ikony**: rzeczy z gry (Pędzel, Czosnek, serce, kłódka, Ulepszenia, Elitarne) to zawsze piksele z `public/assets/ui`; SVG z `kit.ts` zostaje dla strzałek, krzyżyka i pozostałych znaków menu. Jedna ikona znaczy jedną rzecz (pilnuje tego `tests/icons.test.ts`). Rysuje je `tools/icons.mjs`; skala zawsze całkowita.
- **Podgląd Postaci** ma tło `--spot` (jaśniejsza plama w trzech stopniach), żeby ciemne włosy nie znikały, i rozmiar będący wielokrotnością 32 px.
- **Pusta lista** ma rysunek, jedno zdanie i przycisk z tym, co można zrobić (`emptyView`).

## Menu główne (wariant B)

- Tło: Pokój na pełnym ekranie (zmienia się z Wystrojem). Lomdi stoi w pokoju.
- **Kontynuuj** = żółty szyld zawieszony nad drzwiami + podświetlona ramka drzwi. Podpis: „Rozdz. I · Poziom 4”. Kliknięcie drzwi też kontynuuje. Bez Zapisu szyld zmienia się na „Zacznij” (i prowadzi do Nowej gry).
- Prawy górny róg (zawsze widoczny): licznik Pędzli, ikona Konto, ikona Ustawienia.
- **Pasek na dole** (grupy rozdzielone kreską): Rozdziały, Kronika | Urządź, Sklep | Nowa gra.
  - Zakładka nad paskiem: „Schowaj” / „Menu”. Zwinięcie zsuwa pasek w dół (~0,35 s), zostaje sama zakładka.
  - Domyślnie: komputer rozwinięty, telefon zwinięty. Zapamiętywać ostatni stan.
  - Sklep widoczny tylko, gdy jest Zapis (zgodnie z `plan-pokoj-i-sklep.md`).

## Rozdziały

- Pełnoekranowe karty przesuwane w poziomie (swipe / strzałki / klawisze ← →), animacja ~0,45 s.
- Karta: ilustracja Rozdziału na całe tło, ramka z opisem w lewym dolnym rogu: „ROZDZIAŁ I”, tytuł w barwie Rozdziału („Czerwień”), jedno zdanie-hak, opis 2–3 zdania, pasek postępu z 5 segmentów (4 Poziomy + Boss), „Książki 2/4”, przycisk „Wybierz poziom”.
- Zablokowany Rozdział (jest w grze, ale trzeba ukończyć poprzedni): szara ilustracja z plamami jego barwy, tytuł „???”, pytanie („Kto przechowuje żółcień?”), ramka „Ukończ Rozdział I” zamiast przycisku.
- **Rozdział niedostępny (jeszcze nie wydany)**: osobna grafika na całą kartę, bez ramki z opisem. Szary, zamglony Rangalok (sylwetka pałacu), przez cały ekran na ukos (z lewego dołu w prawą górę, ok. 28°) ciężki łańcuch z cieniem, na środku kłódka i metalowa tabliczka z nitami z napisem **„Już wkrótce?”**. Karta jest ostatnia w karuzeli; kliknięcie nic nie robi. Na kanwie: artboard „Rozdział niedostępny – »Już wkrótce?«”.
- Kropki w prawym dolnym rogu w barwach Rozdziałów (szare, gdy zablokowany lub niedostępny). Górny pasek: „Menu”, „ROZDZIAŁY”, Pędzle.

## Poziomy

- Ten sam układ co Rozdziały, otwiera się na Poziomie w toku.
- Ramka: „POZIOM n” + znaczek stanu (UKOŃCZONY / W TOKU · CHECKPOINT n / ZABLOKOWANY), nazwa, opis, wiersz Książki (tytuł albo „??? · Ukryte pomieszczenie nieodkryte”), przycisk „Graj” (od lampki diya) albo „Zagraj ponownie”.
- Zablokowany Poziom: ilustracja w szarości, ramka „Ukończ Poziom 4”.
- Prawy dół: ścieżka 1–2–3–4–B z podpisami; kolor węzła = stan, wybrany uniesiony z jasną obwódką.

## Nowa gra

- Okno nad przyciemnionym Pokojem. Dwie karty Trybu (radio): **Łatwy** – Game over cofa do początku Poziomu; **Klasyczny** – do początku Rozdziału. Mały schemat 1-2-✕-4-B ze strzałką cofnięcia.
- Ostrzeżenie: Trybu nie zmienisz w trakcie gry. Informacja: po Game over 3 życia, Pędzle zostają.
- Ramka „ZOSTAJE: Pokój i Wystrój · Kronika · Malunki · Osiągnięcia” / „OD NOWA: Zapis i postęp Rozdziałów · Pędzle → 0”.
- Przyciski: „Anuluj”, „Zacznij · {Tryb}”.

## Kronika

- Otwarta książka z zakładkami: Relacje, Książki, Przepisy, Scenki, Malunki (z licznikami). Lewa strona – lista, prawa – szczegóły.
- Relacje: lista postaci z `relation`; portret szary, dopóki postać nie odzyskała koloru (`regains`). Szczegóły: jak mówi do Lomdi, gdzie występuje, skala 4 słów z zaznaczonym stanem (bez liczb), krótki opis.
- Książki: znalezione – strona tekstu (≤260 znaków) i strzałki stron; nieznalezione – „???” i Poziom, na którym czekają.
- Przepisy: 12 miejsc, nieodkryte „???”; szczegóły: składniki, kroki, dopisek.
- Scenki: lista obejrzanych (także Końce gry) + „Obejrzyj ponownie”.
- Malunki: galeria obrazów, które gracz namalował dla Safed (najnowszy pierwszy); po prawej wybrany obraz w dużej ramie, temat i „Dla Safed. Wisi też na Sztalugach w Poziomach.”. Bez Malunków – „Pusta sztaluga”.

## Sklep

- Pokój zostaje widoczny po lewej (przesunięty), panel sklepu po prawej (430 px; telefon 350 px).
- Kategorie: Wszystko, Tapety, Podłogi, Meble, Drobiazgi. Siatka 3 kolumny: ikona, nazwa, cena; kupione przygaszone z „Kupione”.
- Wybór rzeczy = **podgląd w Pokoju** (mebel w przerywanej żółtej ramce; tapeta/podłoga nakładana na ścianę/podłogę). Etykieta „Podgląd: …” w lewym dole.
- Stopka: nazwa, kategoria, „Kup za N” i „Zostanie: X Pędzli”; dla kupionej – „Już stoi w twoim pokoju”.

## Urządź pokój

- Różowa ramka wokół ekranu = tryb edycji. Lomdi znika na czas urządzania.
- Zaznaczona rzecz: przerywana ramka z narożnikami + pasek nad nią: ←, →, „Schowaj”.
- Górny pasek: „URZĄDZASZ POKÓJ”, podpowiedź „Przeciągnij rzecz albo zaznacz ją i ← → ↑ ↓”, „Sklep”, „Gotowe”.
- Dół: tacka „SCHOWANE” z rzeczami do przeciągnięcia do Pokoju + „Kup więcej”.

## Konto

- Okno: lewa kolumna – awatar (Lomdi), nazwa gracza, stan Zapisu na serwerze, Tryb tej gry, postęp (Rozdziały, rzeczy w Pokoju, Osiągnięcia), „Wyloguj”. **Bez e-maila** – konto go nie pokazuje.
- Prawa: Osiągnięcia (przeniesione tu z Kroniki) w 2 kolumnach z filtrem Wszystkie / Zdobyte / Do zdobycia; każde z ikoną swojej grupy (`src/core/achievementIcons.ts`); niezdobyte z paskiem postępu; ukryte jako „???”.

## Ustawienia

- Okno z zakładkami w pionie (w grze tylko to, co gra już umie):
  - **Dźwięk**: Muzyka, Efekty (suwaki), Wycisz w tle.
  - **Gra**, część Multiplayer: Wycisz pingi graczy, Zwiń listę drużyny (same numery współgraczy, powalony z odliczaniem), Ukryj cudze Znaleziska (Wyprawa).
  - **Obraz**: Pełny ekran (gdzie przeglądarka pozwala), Wielkość interfejsu (80–150 %, komputer i tablet), Drgania ekranu, Ogranicz błyski (oba domyślnie jak w systemie).
  - **Sterowanie**: klawisze każdej akcji do zmiany (na komputerze: klik na klawisz go zdejmuje, „+” czeka na nowy i zabiera go innej akcji; najwyżej 3 na akcję, żadna nie zostaje bez klawisza; Esc i P to Pauza, 1–9 to pingi – tych nie można zająć), Rozmiar i Widoczność przycisków, Strzałki po prawej, Wibracje.
- Stopka: „Przywróć domyślne”, „Gotowe”. Wersja gry na końcu zakładki **Gra**.
- Z makiety czekają (gra ich jeszcze nie ma): pad, zakładka **Tekst** (tempo tekstu, Język).

## Telefon (poziomo, ~844×390)

- Menu B z domyślnie zwiniętym paskiem; Rozdziały, Kronika, Sklep i Urządź mają osobne makiety w tej skali.
- Zasada: Pokój zawsze widoczny w tle; panele przy krawędziach, nie na środku.

## Do decyzji

- Kolejność zakładek i domyślny stan paska na tablecie.
- Gdzie pokazać nowe wpisy Kroniki (plakietka na „Kronika” w pasku?).
- Prawdziwe ilustracje Rozdziałów/Poziomów (makiety mają zastępcze) i portrety postaci.
- Lista rzeczy Sklepu, ceny i nazwy Osiągnięć.
- Czy Rozdziały II i III, dopóki nie są wydane, też mają pokazywać „Już wkrótce?” zamiast „???”.
