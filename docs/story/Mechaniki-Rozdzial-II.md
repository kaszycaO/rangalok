# Mechaniki – Rozdział II: instrukcje implementacji (v0.8)

> **Deploy tylko przez `npm run deploy:test`.** Żadnego innego polecenia deployu.

Fabuła: `claude/Fabula-Rozdzial-II.md`. Słownictwo jak w `CONTEXT.md` (Poziom, Scenka, Relacja, Pigment…).
Kolejność sekcji jest sugerowaną kolejnością prac: od danych i fabuły do nowych trybów rozgrywki.
**[?]** = drobna decyzja techniczna do potwierdzenia; wszystkie zebrane w „Do decyzji” na końcu.

---

## 0. Dane Rozdziału

- Nowy plik `public/story/chapter-2.json` w tym samym formacie co `chapter-1.json`.
- **Id scenek z prefiksem**, żeby nie zderzyły się z Rozdziałem I: `R2-P-01` (prolog), `R2-1-01` … `R2-4-xx`, `R2-B-01` (boss).
- `characters` jest wspólne dla gry. Relacje z Rozdziału I muszą przechodzić dalej. Walidator powinien sprawdzać, czy id postaci nie dubluje się między plikami.
- Nowe postaci (wartości początkowe Relacji to propozycje):

  | id | name | relation | uwagi |
  |---|---|---|---|
  | `trytytka` | Trytytka | 1 | `calls` do ustalenia; po ugryzieniu nie pamięta. Do pęknięcia Półmaski w Lipnicy występuje jako „Zamaskowana Wampirzyca” (§0a). |
  | `ruti` | Rutidvora | 4 | `calls`: „Lomcia” |
  | `pianisty` | Pianisty | 1 | `regains`: scenka malowania |
  | `piedmont` | Piedmont | 5 | Echo (`echo: true`, §15) |
  | `priest` | Ojciec Benoît | 2 | ksiądz z Francji |
  | `sovereign` | Sovereign | – | ta sama Relacja co `bechehra`, zob. §14; w Rozdziale niebieskim jako Blue Prince |
  | `hunter-1…n` | Łowca | – | bez Relacji |

- **§0a. Postać pod inną nazwą do czasu.** Pole `alias` w `characters`:

  ```json
  "trytytka": {
    "name": "Trytytka",
    "relation": 1,
    "alias": { "name": "Zamaskowana Wampirzyca", "after": "R2-P-05", "until": "R2-4-05" }
  }
  ```

  - Od scenki z `after` (bez niej: od początku), dopóki scenka z `until` nie została obejrzana, gra używa `alias.name` wszędzie: nad kwestiami, na pasku zdrowia, w komunikacie „… to zapamięta” i w Kronice Relacji (z portretem w maseczce i aliasowym `about`, jeśli jest `alias.about`).
  - Relacja jest jedna, liczona po id `trytytka` od pierwszego wyboru w Poziomie 1. Zmienia się tylko wyświetlana nazwa.
  - Po `until` Kronika pokazuje prawdziwą nazwę. Powtórka starej scenki w Kronice pokazuje już prawdziwe imię **[?]** (prościej) albo alias z tamtej chwili.
  - Różnica wobec Wołodii / Vladimira: tam dwa id i Relacja tylko u Wołodii. Tutaj jedno id, bo to wciąż ta sama osoba dla gracza.
  - W Pilocie (Plac Nowy, przed ugryzieniem w R2-P-05) Trytytka jest jeszcze Trytytką, także przy powtórce.
  - Walidator: `until` i `after` muszą wskazywać istniejące scenki.
- `tutorials`: nowe klucze `batling`, `hunter`, `guardVampire`, `specialVampire`, `procession`, `candle`, `doubleJump`.
- `boss` dla Rozdziału II: zob. §8.
- Kronika: Rozdział II w karuzeli z barwą `#FDB51E` (już jest w `Menu-UI.md`).

---

## 1. Barwy: żółć i pomarańcz

**Cel:** Lomdi stopniowo odzyskuje żółć, a w finale także pomarańcz.

- Rozszerz hue mask shadera Lomdi o zakres **żółci** (ok. 45–65°) i **pomarańczu** (ok. 20–45°). Pomarańcz odblokowuje się dopiero, gdy są czerwień i żółć.
- Stopniowanie jak przy czerwieni: każdy Poziom dodaje element stroju (kolczyki → bransoletki → nagietek → haft). Proponuję maskę obszarów sprite'a (osobny kanał / tekstura maski z id elementu) zamiast osobnych sprite'ów.
- Akcja `regain` dostaje parametr barwy: `{ "stage": "regain", "color": "yellow" }`. Bez `color` = `"red"` (zgodność wstecz).
- Stan Barw zapisywany w Zapisie jako zbiór, np. `["red", "yellow", "orange"]`.

**Kryteria:** po Poziomie n Lomdi ma n elementów żółtych; po `R2-B` pełna żółć + pomarańcz; czerwień bez zmian.

**Zrobione (2026-12-20):** maska ma cztery nowe kroki między całą czerwienią (4) a całą żółcią (9): 5 złote kolczyki, 6 bransoletki, 7 nagietek we włosach, 8 haft na sari (`YELLOW_PIECES` w `src/core/colorMask.ts`). Elementy są dorysowane w `heroine.png` i portrecie `lomdi.png`, a w maskach mają kolory kroków. Barwy Lomdi na starcie Poziomu: Galeria 4, Przenosiny 5, Wspólnota 6, Lipnica 7, Restauracja 8, Epilog 9; element przeżytego wspomnienia ma więc od następnego Poziomu.

---

## 2. Styl `laugh` i blokada emocji Barw

**Cel:** Lomdi nie może się śmiać, dopóki nie odzyska żółci.

- Nowy `style: "laugh"` w kwestiach: żółty tekst, delikatne falowanie liter, opcjonalny dźwięk śmiechu.
- Uogólnij zasadę „anger tylko z czerwienią” w walidatorze do tabeli:

  | Styl | Barwa | Lomdi nie może go mieć |
  |---|---|---|
  | `anger` | czerwień | od `P-07` do `B-06` |
  | `laugh` | żółć | od `P-07` do scenki `regain` żółci w `R2-B` |
  | (przyszły) `longing` | błękit | od `P-07` do odzyskania błękitu |

- Walidator: błąd, gdy Lomdi ma zablokowany styl w scenie z danego zakresu. Kolejność scen bierze z `chapters[].sections[].scenes`.

---

## 3. Sentyment ±3

**Cel:** Rozmowa z Izabelą w Przenosinach zmienia Relację o 3.

- `sentiment` może być dowolną liczbą całkowitą z zakresu −3…3 (dziś −1…1).
- Walidator: ostrzeżenie, gdy |sentiment| > 1 (żeby nie wkradło się przypadkiem), błąd poza −3…3.
- UI: przy |sentiment| ≥ 2 komunikat mocniejszy, np. „Izabela **dobrze** to zapamięta” / „Izabela **długo** to zapamięta”.

### 3a. Wybór zmieniający Relację kilku postaci

**Cel:** „Pójdźmy razem” w pochodzie daje +1 Pianistemu **i** Piedmontowi.

- `character` w wyborze może być tablicą: `"character": ["pianisty", "piedmont"]`. `sentiment` Odpowiedzi dodaje się do Relacji każdej z nich.
- Ukryta Odpowiedź (`requirement`) przy tablicy: pokazuje się, gdy **każda** postać ma co najmniej tyle.
- UI: „Pianisty i Piedmont to zapamiętają”.
- Walidator: każde id z tablicy musi istnieć w `characters`. Zapis odpowiedzi bez zmian (po `choice`).
- `allAnswers` (§14) liczy taki wybór dla każdej postaci z tablicy.

---

## 4. Druga grywalna postać: Trytytka (prolog)

**Cel:** w prologu gracz steruje Trytytką w Krakowie.

- Pole Poziomu `player: "trytytka"` (domyślnie `"lomdi"`). Wybiera sprite, portret i zestaw umiejętności.
- Trytytka: chodzenie i skok. Bez Czosnku, oddechu, Kołków i Zrywu. Jak w Pilocie: bez wrogów i bez śmierci.
- **Świat w prologu jest kolorowy** (Motyw „Kraków – kolor”). Wariant Motywu, nie nowy Poziom od zera: te same Tekstury co w Pilocie, inne nasycenie.
- Akcja `bite` po ugryzieniu Trytytki: `drain` gasi świat do szarości, ale oczy Trytytki zostają czerwone (nowa akcja `redEyes`, `actor`).
- Krok sceny może mieć `look`: postać nosi ten wygląd (jeden z jej `looks`) od tego kroku do końca Scenki. W R2-P-05 `redEyes` ma `"look": "vampire"`, więc ostatnie „Kogo?” Trytytka mówi już z portretem wampirzycy.
- Pędzle zebrane przez Trytytkę **[?]**: proponuję, żeby w prologu ich nie było.

---

## 5. Scenka zależna od finału Rozdziału I

**Cel:** prolog w Sali Tronowej wygląda jak finał, który gracz dostał (Holi wielkie albo małe).

- Nowy warunek obiektu / Scenki: `after` już działa na id scenek, więc wystarczą dwie scenki `R2-P-01a` (`after: B-07`) i `R2-P-01b` (`after: B-08`).
- Jeśli gracz zaczyna od Rozdziału II z menu bez Zapisu z Rozdziału I **[?]**: domyślnie wariant mały.

---

## 6. Rozmowy z Dadi poza samouczkiem

Mechanika już istnieje (NPC + `sceneId` + warunki). Potrzebne tylko dane i jedna drobna rzecz:

- W każdym Poziomie NPC Dadi z Rozmową zależną od postępu.
- Rozmowa „Dlaczego nic nie powiedziałaś wcześniej?”: `after: book-dadi`. Bez przeczytanego zeszytu: inna Rozmowa (`until: book-dadi`), w której Dadi pyta, czy Lomdi wróciła do szarych kamieni.
> **Zrobione (2026-12-07).** Pole NPC `topics`: lista `{ sceneId, after?, until?, liked?, answered? }`. Gdy dostępna jest więcej niż jedna Rozmowa (`sceneId` NPC i Tematy z warunkami spełnionymi), Interakcja pokazuje tytuły Scenek jak przyciski Odpowiedzi, plus „Nic, dziękuję”. Temat wysłuchany już wcześniej jest bledszy. Wybór nie jest zapisywany i nie ma sentymentu. W edytorze: sekcja „Tematy do wyboru”, w każdym wierszu Scenka i warunki `po=`, `do=`, `lubi=`, `odp=`. Dadi z Tematami stoi w Galerii (nowa „Babka z obrazu” R2-1-10, Nietoperek, Łowcy) i w Przenosinach (R2-2-07 albo R2-2-08 zależnie od zeszytu, nowa „Ostatni w pochodzie” R2-2-09, Łowcy; dwa NPC Dadi połączone w jeden).

- **Nowe:** NPC z listą Rozmów do wyboru (temat rozmowy jako pierwszy wybór bez sentymentu), żeby Dadi mogła mieć kilka tematów w jednym miejscu. Jeśli to za dużo pracy: jedna Rozmowa na Poziom.

---

## 7. Mini-boss w Poziomie (Trytytka)

**Cel:** walka z Trytytką w środku Poziomu, po której ona ucieka.

- Nowy obiekt edytora **Arena**: prostokąt (kolumny od–do).
  - Wejście Lomdi zamyka kamerę i ściany areny, startuje Scenkę `introScene`, pokazuje pasek zdrowia z imieniem.
  - Parametry: `character`, `hits` (Poziomy 1–4: 5/6/7/8 na pasku; ucieka z ostatnim punktem, więc trafić trzeba 4/5/6/7), `pace` (1,1/1,2/1,3/1,5), `pattern` (zestaw ataków), `introScene`, `fleeScene` (ucieczka z wyborem do Relacji; bez Rozmowy po walce, zob. niżej).
  - Arena może obejmować Ozdoby z Interakcją (w Lipnicy: ławka z szarą sylwetką, §15). Interakcja w trakcie walki jest wyłączona.
  - Nie da się jej pokonać: gdy zostaje jej 1 trafienie z `hits`, przerywa walkę, mówi coś w `fleeScene`, gracz wybiera Odpowiedź i ona ucieka (akcja `flee`), Mury Areny się rozsypują.
  - Game over w arenie → ostatni Checkpoint. Projektant stawia Checkpoint tuż przed areną.
  - Pokonana raz arena nie wraca po powrocie do Checkpointa (zapis w Zapisie).
- **Wygląd i Półmaska.** Sprite według projektu autora: blond kręcone włosy w koku z zieloną trytytką, czarna Półmaska z filtrami (jak na portrecie `trytytka-mask.png`), czerwone oczy, błękitna bluza, pomarańczowa torba na skos, czerwone buty. Półmaska jest **kosmetyczna**: nie daje odporności na Czosnkowy oddech (inaczej niż u Służb specjalnych). Potrzebne dwa warianty sprite'a i portretu: w maseczce i bez.
- **Imię na pasku zdrowia** bierze się z `alias` (§0a): w Poziomach 1–4 „Zamaskowana Wampirzyca”. Prawdziwe imię pojawia się dopiero, gdy Półmaska pęknie w Lipnicy.
- **Ataki Trytytki w masce (mini-boss).** Każdy ma zapowiedź gestem, jak u Bossa. Kolejność odblokowania to propozycja:

  | Atak | Zapowiedź | Działanie | Jak uniknąć / skontrować | Od |
  |---|---|---|---|---|
  | **Krzyk** | nabiera powietrza, maska drga | fala dźwięku sunie po ziemi w obie strony; trafienie rani i odrzuca | przeskoczyć falę | Poziom 1 |
  | **Rzut pędzlami** | sięga za plecy | 3 pędzle po łuku, wbijają się w Teren i znikają po 2 s | przejść pod łukiem albo między pędzlami | Poziom 1 |
  | **Tarcza z teczki** | wyciąga teczkę przed siebie | przez 3 s blokuje trafienia od przodu (oddech); teczka miga, gdy się kończy | Kołki z góry albo obejście z tyłu | Poziom 2 |
  | **Wybuch** | świeci, na ziemi pojawia się krąg (1,5 s) | obrażenia obszarowe w kręgu wokół niej | wyjść z kręgu przed końcem zapowiedzi | Poziom 3 |

  - Poziom 4: wszystkie cztery, krótsze przerwy między atakami.
  - **[?]** Wbite pędzle można by zebrać jako Pędzle (np. 1 na rzut, limit na walkę). Mała nagroda za ryzyko, ale łatwo ją farmić, więc domyślnie wyłączone.

- **Ataki Trytytki bez maski (Boss, faza 1):** wszystkie powyższe oraz:

  | Atak | Zapowiedź | Działanie | Jak uniknąć / skontrować |
  |---|---|---|---|
  | **Lot jako nietoperz** | owija się płaszczem | zamienia się w nietoperza, krąży nad areną i nurkuje na Lomdi. Ten nietoperz **rani** (inaczej niż Nietoperz Wampira). W locie odporna na Kołki | uskoczyć przed nurkowaniem; Czosnkowy oddech ją strąca: ląduje ogłuszona na 2 s (okno na trafienie) |
  | **Cios włosami** | odrzuca włosy do tyłu | szybki zamach długimi włosami przed sobą (bicz, krótki zasięg) | przeskoczyć albo odsunąć się poza zasięg |

- Maska to stan postaci: `masked: true` w Arenach Poziomów 1–4, `false` w Bossie. Zmiana stanu przez nową akcję Scenki `unmask` (`actor`): Półmaska pęka i spada (zostaje jako Ozdoba na ławce w Lipnicy). Po `unmask` w `fleeScene` Poziomu 4 Trytytka do końca gry występuje bez Półmaski. Bez maski inny sprite i portret; walidator / dane `pattern` nie powinny pozwolić na Lot i Cios włosami w masce.
- Trytytka nie ginie od trafień, które nie są ostatnim. Po trafieniu chwilę mruga (jak Strażnik, §10).
- Czosnkowy oddech i Kołki działają (poza Tarczą i Lotem). Zryw nie zadaje obrażeń (rozbija tylko Szare bloki).

- **Ustalenia z 2026-12-07 (zastępują wcześniejsze punkty tej sekcji, gdzie się różnią):**
  - **Spotkanie.** Trytytka stoi w Arenie widoczna od wejścia do Poziomu, w Półmasce, bez wykrzyknika (jak Izabela). Gdy Lomdi podejdzie, sama rusza `introScene`, a po bokach spadają z nieba dwa **Mury Areny**: szare, ale Zryw ich nie rozbija. Tylko dwie pionowe ściany, bez platform w środku. Po ucieczce Mury się rozsypują.
  - **Bez Rozmowy po walce.** Nie ma NPC `trytytka` z `afterScene` ani wykrzyknika. Wybór do Relacji (`trytytka-1…4`) jest w `fleeScene`: walka staje, krótka wymiana zdań, wybór, ucieczka. Gracz nie może go ominąć. Pole `afterScene` znika z Areny.
  - **Lomdi nie wie, że to Trytytka, aż do Lipnicy.** Alias trwa do pęknięcia Półmaski. Lomdi rozmawia z nią jak z obcą wampirzycą, która ma ją „zatrzymać”, i niczego nie podejrzewa. Wskazówki są tylko dla gracza (zielona trytytka na podłodze, blond loki). Sceny R2-2-03…06, R2-3-04…06 i R2-4-04/05 do przepisania; id wyborów i sentymenty zostają, zmienia się tekst (ADR 0003). „To ty” i `unmask` przechodzą do `fleeScene` Lipnicy.
  - **Ataki:** Poziom 1 Krzyk i Pędzle, Poziom 2 + Tarcza, Poziom 3 + Wybuch, Poziom 4 (Lipnica) te same cztery, bez nowego ataku, szybsze tempo i więcej trafień. Lot i Cios włosami tylko u Bossa.
  - **Sprite.** `boss-trytytka-mask.png` przerysowany na podstawie `boss-trytytka.png` (te same 16 klatek i włosy) z czarną Półmaską z filtrem; w masce bez klatek Ciosu włosami. Arkusz z kucykiem i jasną maseczką odpadł.
  - **Zrobione (2026-12-07).** Arena wcześniej w ogóle nie powstawała (obiekt bez sprite'a kończył `addObject` za wcześnie), więc żadna walka z Trytytką się nie odpalała. Naprawione razem z powyższym; test `e2e/arena.spec.ts`.
  - **Trudniejsza walka (2026-12-13).** Przerwy między atakami skrócone o 40% (`REST` w `src/core/bossBrain.ts`, też w Bossie). W Arenach po trafieniu Trytytka mruga, jest nietykalna i nie rani dotykiem, aż zacznie następny atak, więc każde kolejne trafienie wymaga uniknięcia ataku.

---

## 8. Boss z przerwaniem fazy

**Cel:** w połowie fazy Trytytki walka zatrzymuje się dla Scenki poświęcenia, potem zaczyna się faza Ruti.

- Rozszerzenie `boss.phases[]`:

  ```json
  "boss": {
    "phases": [
      {
        "character": "trytytka",
        "hits": 5,
        "interruptAt": 2,
        "lines": ["Stój!", "Nie znam cię!"],
        "breath": "Fuj, czosnek!",
        "scenes": ["R2-B-03", "R2-B-04", "R2-B-05"]
      },
      {
        "character": "ruti",
        "lines": ["Puk, puk!", "A znasz ten?"],
        "breath": "Hahaha… khe, khe!",
        "scenes": ["R2-B-07"]
      }
    ],
    "finale": { "grand": "R2-B-08", "modest": "R2-B-09", "friends": 4 }
  }
  ```

- `interruptAt: 2` = gdy faza ma 2 kreski zdrowia (po 3 z 5 trafień), walka natychmiast staje i odpalają się `scenes` po kolei. Faza kończy się bez dobijania.
- Checkpoint po fazie 1 jak dotąd (system Faz). Game over w fazie 2 nie powtarza Scenki poświęcenia.
- Nowe akcje do Scenek:

  | `stage` | Co się dzieje | Potrzebuje |
  |---|---|---|
  | `shield` | postać wskakuje między Lomdi a atakującego | `actor` |
  | `face` | Bechehra na chwilę ma twarz (podmiana sprite'a z rozjaśnieniem) | `actor` |
  | `crumble` | postać rozpada się w barwną smugę, która odpływa (nie Pigment na ziemi) | `actor`, `color` |
  | `scream` | krzyk, drgania ekranu | `actor` |
  | `kneel` | postać klęka | `actor` |
  | `unmask` | maska postaci pęka i spada; postać zostaje bez maski | `actor` |
  | `release` | dusza postaci jaśnieje i odlatuje do oryginalnego świata (§15a) | `actor` |
  | `diwali` | zapalają się lampki diya, rangoli, fajerwerki; `"grand": true` – całe miasto i fajerwerki, bez – garstka przyjaciół i rząd lampek | – |
  | `lamp` | Lomdi stawia jedną lampkę (dla Sovereigna) | – |

- Finał Rozdziału II to **Diwali** (nie Holi). `finale` działa tak samo jak w Rozdziale I (`grand` / `modest` wg liczby przyjaciół). Do `CONTEXT.md`: hasło **Holi** zmienić na ogólne **Święto** (finał Rozdziału: Holi, Diwali…), a Holi i Diwali jako jego przykłady.

- Pocisk Ruti: „suchar” z krótkim napisem nad pociskiem (losowany z listy `lines`).

---

## 9. Nowy typ Poziomu: Pochód (Przenosiny)

> **Zrobione (2026-12-07).** Pole Poziomu `procession` (`choice`, `ahead`, `scene`, `time`, `wreaths`, `ward`) i obiekty `stop`, `marcher` (`characterId`, `untargetable`), `hook`, `wave` (`enemy`, `count`, `delay`, `every`, `stopId`). Różnice wobec opisu niżej:
> - Pochód kończy się na **ostatnim Przystanku**, nie na mecie: dalej Poziom toczy się zwyczajnie (w Przenosinach Arena na dziedzińcu). Meta otwiera się po dojściu pochodu. Zwykłe Checkpointy wolno stawiać dopiero za ostatnim Przystankiem.
> - Pochód sam przechodzi stopnie do 2 kratek i przeskakuje Dziury łukiem; znaczników trasy nie ma.
> - Wampiry w Poziomie z pochodem celują w najbliższy cel (Lomdi albo członek, którego można ugryźć). Gryzący wampir stoi w miejscu; Pianisty zagaduje wampira na chwilę.
> - Za każdego zwykłego członka, który doszedł, są 2 Pędzle (przy mecie).
> - Przy rozpoczęciu Poziomu od nowa Scenka z wyborem gra znowu; nowa Odpowiedź zastępuje starą (Relacja liczy się z ostatniej Odpowiedzi, więc się nie sumuje).

**Cel:** pochód sam idzie przez Poziom, a Lomdi chroni go przed wampirami.

### Struktura
- Pole Poziomu `mode: "procession"`. Poziom dzieli się na **odcinki** między **przystankami** (znacznik w edytorze; każdy przystanek jest Checkpointem).
- **Pochód**: 5–6 postaci (`marcher`) idzie po Terenie ze stałą prędkością (wolniej od Lomdi). Przeskakuje proste uskoki według znaczników trasy postawionych przez projektanta.
- **Kamera / „dynamiczna mapa”**: Lomdi może oddalić się od pochodu najwyżej o szerokość ekranu do tyłu. Lewa granica przesuwa się razem z pochodem (stary fragment się zamyka). Do przodu limit działa tylko w trakcie marszu (zob. Zapas czasu); na tej granicy Lomdi mówi w Dymku „Muszę poczekać na pochód.”.
- **Arena w Pochodzie** (2026-12-10): dopóki pochód nie dojdzie do ostatniego Przystanku, Lomdi zatrzymuje się na brzegu Areny i mówi w Dymku „Najpierw pochód. Poczekam, aż dojdą.”. W Przenosinach ostatni Przystanek stoi tuż przed Areną Trytytki.

### Wybór na starcie pochodu
**Raz**, na pierwszym przystanku (start Poziomu), Rozmowa z pochodem z dwiema Odpowiedziami (Lomdi jest organizatorką). Wynik obowiązuje dla wszystkich odcinków:

| Odpowiedź | Skutek |
|---|---|
| **„Pójdę przodem”** | Na każdym przystanku start **Zapasu czasu**: licznik (w Przenosinach 15 s, od 2026-12-10; można go ustawić per odcinek) z widocznym zegarem i dzwonkiem na koniec. Lomdi może iść naprzód odcinka bez limitu kamery i wieszać wianki. Fale jeszcze nie ruszają (najwyżej pojedyncze wampiry wartownicze). Po czasie pochód rusza z przystanku i zaczynają się fale. Lomdi może skończyć wcześniej Interakcją przy pochodzie. |
| **„Pójdźmy razem”** | Na każdym przystanku pochód rusza od razu, bez Zapasu czasu i bez wieszania przed marszem. **+1 Relacji z Pianistym i Piedmontem** (wybór z tablicą postaci, §3a). „Pójdę przodem” ma sentyment 0. |

- Wybór jest zwykłym `choice` zapisywanym w Zapisie. Po powrocie do Checkpointa nie pyta ponownie, tylko działa wybrana opcja.
- **[?]** Przy powtórce Poziomu z menu: proponuję pytać od nowa (Poziom zaczyna się od zera), ale bez zmiany Relacji, tak jak przy powtórkach innych wyborów.

### Wianki czosnku
> **Zmienione (2026-12-09).** Haczyk stoi przy Fali, a wianek na nim blokuje na zawsze Fale do 2 kratek obok: ich wampiry już nie wyjdą (a powieszony w trakcie Fali zatrzymuje resztę). Kręgu odstraszania i pola `ward` już nie ma. Wianki (`procession.wreaths`, w Przenosinach 6) są na cały Pochód, nie na Przystanek; po powrocie na Przystanek Lomdi ma tyle, ile miała, gdy pochód tam doszedł. Wieszać można w Zapasie czasu i w marszu. Nad Haczykiem, przy którym wianek jeszcze coś da, świeci wykrzyknik (tylko gdy Lomdi ma wianki). Fal Służb specjalnych nie da się zablokować.

- Na trasie **haczyki** (obiekt `hook`). Na starcie odcinka Lomdi bierze z wozu **zapas wianków** (np. 3; liczba per odcinek, widoczna w HUD).
- Interakcja przy haczyku wiesza wianek. Wianek odstrasza wampiry w promieniu (nie wchodzą w strefę, a te w środku uciekają) przez czas do ustalenia (np. 25 s od ruszenia pochodu, nie od powieszenia, żeby wieszanie w Zapasie czasu się opłacało).
- Wieszać można też w trakcie marszu, ale wtedy wampiry już atakują. Na tym polega utrata przewagi.
- Służby specjalne (maski) ignorują wianki. To naturalny kontratak na przygotowanie.

### Walka
- **Fala** (definicja: typy, liczba, punkty wejścia, opóźnienia) przypisana do odcinka, startuje z ruszeniem pochodu.
- **Gryzienie**: wampir celuje w najbliższy cel (Lomdi lub członek pochodu). Ugryzienie członka trwa 1,5 s z widocznym paskiem. Trafienie wampira przerywa. Ukończone ugryzienie wysysa członka (§12).
- **Porażka**: gdy wyssana jest połowa pochodu naraz → powrót do ostatniego przystanku.
- **Nagroda**: Pędzle za każdego członka u celu; Osiągnięcie „Nikt nie został w tyle” (zrobione 2026-12-07: `nobodyLeft`, przy Mecie, tylko gdy Pochód szedł od pierwszego Przystanku w tej wizycie i nikogo nie wyssano; powrót do Przystanku po rozpadzie albo wczytanie z dalszego Checkpointu go nie daje).
- **Bechehra** idzie w pochodzie jako nietykalny członek. Wampiry go ignorują (nie ma koloru). To jest celowe i widoczne.
- **Pianisty i Piedmont** idą w pochodzie jako nazwani członkowie (portret, Dymki w marszu). Obaj **nietykalni**: parametr członka `untargetable: true` (ten sam co u Bechehry).
  - Pianisty: wampiry, które podejdą, zatrzymują się na chwilę, bo je zagaduje (Dymek o pałacach), potem odchodzą. Czysto wizualny gag, bez wpływu na walkę.
  - Piedmont: Echo, wampiry go przenikają (sprite przechodzi przez sprite).
  - Próg porażki („połowa pochodu”) liczy tylko członków, których można ugryźć. Bechehra, Pianisty i Piedmont się nie liczą. Projektant daje co najmniej 4 zwykłych członków.

---

## 9a. Noc i świece (Poziom 3, Francja)

**Cel:** mistyczny Poziom nocny, w którym światło jest zasobem.

- Pole Poziomu `night: true`.
- **Ciemność:** nakładka przyciemniająca ekran. Widać krąg wokół Lomdi (ok. 3–4 kafle promienia, miękka krawędź). Poza kręgiem Teren widać słabo (sylwetki), a wampiry tylko po **czerwonych oczach** (osobna warstwa rysowana nad ciemnością). Zrobione: oczy rysuje się na samej ciemności, więc w świetle Lomdi i świec znikają razem z nią; co kilka sekund mrugają. Nietoperki i wampir w postaci nietoperza mają żółte oczy, jak na swoich arkuszach. Miejsca oczu na arkuszach są w `src/world/eyes.ts`; `tests/eyes.test.ts` pilnuje, czy przerysowany arkusz ma je w tym samym miejscu. Szare strefy w ciemności niewidoczne.
- **Świeca** (nowy obiekt): zgaszona albo zapalona. Lomdi zapala ją Interakcją albo przejściem obok (do ustalenia na testach). Zapalona daje stały krąg ciepłego światła (ok. 4 kafle).
  - **Wampiry omijają krąg zapalonej świecy** (nie wchodzą, te w środku wycofują się). Bezpieczne wysepki i ścieżki.
  - Wyjątki: **Nietoperki gaszą świece**, przelatując przez płomień. **Służby specjalne** wchodzą w światło (maska, zimna krew).
  - Uwaga na Oświetleniowca z Rozdziału I: jego reflektor to zimne światło, które wysysa kolor. Świeca to ciepłe światło wspólnoty. Muszą się wyraźnie różnić barwą i efektem.
- Checkpointy (diya) też świecą jak świece.
- Stan świec zapisuje się w Zapisie do najbliższego Checkpointa (po powrocie do Checkpointa świece za nim są znów zgaszone).
- **Dostępność:** w Ustawieniach → Obraz suwak „Jasność nocy” (zwiększa krąg i jasność tła).
- Samouczek: Ojciec Benoît przy pierwszej świecy (`priest-candle`), nie Dadi.

---

## 10. Nowe wampiry

Wspólne: Szara strefa, Okrzyk, Pigment i Plama jak u pozostałych wampirów. Każdy dostaje scenkę samouczka (`tutorials`).

### Wampirzy strażnik (`guardVampire`)
- Chodzi jak Wampirek, ale wolniej. Pancerz z teczek.
- **Pierwsze trafienie** (oddech, Kołki) zdejmuje pancerz bez obrażeń. Przez **2 s** jest niewrażliwy (miga, odpycha Lomdi przy Kołkach, oddech się odbija).
- Drugie trafienie po 2 s go pokonuje.
- Samouczek: Izabela (`izabela-guardVampire`), nie Dadi.

### Wampirze służby specjalne (`specialVampire`)
- Maska przeciwczosnkowa: **odporny na Czosnkowy oddech** (efekt „pff”, maska paruje).
- **Zawsze idzie w stronę Lomdi** (poziomo; zatrzymuje się na krawędzi, nie skacze **[?]**). Szybszy od Wampirka.
- Pokonują go tylko Kołki.
- Wariant: Łowca może zerwać mu maskę czosnkiem **[?]**.

### Nietoperek (`batling`)
- Tylko lata (falujący lot po prostej albo krążenie wokół punktu). **Zadaje obrażenia przy dotyku.**
- Ginie od oddechu i Kołków.
- **Ryzyko pomyłki** z Nietoperzem (postać Wampira, nie rani). Inny wygląd: mniejszy, z żółtymi oczami, krótkim piskiem. Dadi mówi to w samouczku.
- Do `CONTEXT.md` dopisać hasło **Nietoperek** z różnicą wobec Nietoperza.

### Starsze wampiry
Wszystkie typy z Rozdziału I (z Topielcem, Oświetleniowcem, Niewidkiem i Urzędnikiem) mogą wystąpić w każdym Poziomie Rozdziału II.

---

## 11. Malowanie dla Pianistego

> **Zrobione (2026-12-07).** Akcja sceny `paint` z polem `subject` otwiera Sztalugę Safed w środku Rozmowy; Dialog chowa się na ten czas i wraca po oddaniu obrazu. Bez zapłaty (napis „Gotowy do oddania.”). Za mało farby: Sztaluga zostaje otwarta i można malować dalej. ~~Wyjście ze Sztalugi też pozwala scenie iść dalej, żeby fabuła nie utknęła.~~ Zmiana (2026-12-09): „Odejdź” przerywa scenę. Zamiast reszty padają kwestie z pola `left` akcji `paint` (Pianisty: przykro mu, nic nie pamięta, prosi o namalowanie), bez `bloom`, a scena zostaje niewidziana, więc przy następnej Rozmowie zaczyna się od nowa. „Pomiń” zatrzymuje się przed Sztalugą jak przed wyborem. Postać z `regains` jest szara do swojej sceny także w świecie w kolorze (po `recolor` z prologu). Obraz trafia do obrazów Lomdi tak jak zlecenia Safed. W R2-1-05 akcja stoi po narracji „Lomdi maluje pałac…”, przed `bloom` Pianistego. Na razie bez osobnej grafiki wzorca: motyw jest podany słowami.

- **Ta sama minigra co w zleceniach Safed**, z nowym motywem: **pałac w Stradamiu**. Bez nowej mechaniki, tylko nowe dane i grafika obrazu.
- Wywołanie z Rozmowy z Pianistym: scenka przed minigrą (Pianisty opowiada o pałacach), minigra, scenka po (akcja `bloom` dla Pianistego, `regains`).
- Różnice wobec zlecenia Safed: brak zapłaty w Pędzlach (nagrodą jest kolor Pianistego) i brak porażki, która blokuje fabułę. Jeśli minigra Safed może się nie udać, tu przy porażce można spróbować od razu jeszcze raz.
- Grafika: pałac w Stradamiu w formacie, jakiego używa minigra Safed.

**Pan Stanisław (2026-12-26, Lipnica).** Ta sama minigra: prosi o obraz na wystawę (R2-4-06, wybór `stanislaw-painting`: +3 / 0 / −1), potem Lomdi maluje mu cmentarz w Lipnicy Murowanej (R2-4-07). W podziękowaniu przywozi rosół: akcja `soup` oddaje życia do liczby z początku gry (nigdy nie zabiera) i daje Czosnek, raz na grę. Relacja od 3. Nie ma go na Diwali, więc nie liczy się do wielkiego finału (`absent`).

---

## 12. Łowcy wampirów i wysysanie NPC

**Cel:** jedna wspólna mechanika dla Łowców i członków pochodu.

- Obiekt `hunterSpawn` w edytorze z szansą pojawienia się (np. 50%) i typem broni.
- Łowca chodzi, szuka wampirów w zasięgu i rzuca czosnkiem co 3 s. Czosnek Łowcy pokonuje Wampirki i Nietoperki, ogłusza większe wampiry na 1 s.
- Wampiry wybierają cel: najbliższy spośród Lomdi i Łowców / członków pochodu.
- **Wyssanie NPC:** NPC szarzeje i siada. Zapisuje id wampira, który go wyssał. Pokonanie tego wampira → NPC wstaje w kolorze, Dymek z podziękowaniem i Czosnek u jego stóp (raz na Łowcę, do restartu Poziomu; Czosnek się nie sumuje, więc nie ma czego farmić).
- Lomdi nie rani Łowców, a Łowcy nie ranią Lomdi.
- Osiągnięcie: „Ratowniczka” – uratuj 10 Łowców.

---

## 13. Podskok radości (moc żółci)

**Cel:** po odzyskaniu żółci Lomdi ma podwójny skok.

- Drugi skok w powietrzu: raz, potem trzeba dotknąć ziemi **albo wampirzej głowy** (jak Zryw).
- Zryw i Podskok mają osobne ładunki: w jednym skoku można użyć obu.
- Efekt: żółty błysk i pyłek pod stopami.
> **Zrobione (2026-12-07).** Rozdział może mieć `epilogue` w `chapters.json`. Rozdział II ma `epilog` („Poranek po Diwali”). Restauracja nadal kończy Rozdział i daje żółć, a ekran „Rozdział ukończony!” prowadzi przyciskiem „Epilog” dalej. Epilog ma swoją kartę „EPILOG” na liście Poziomów, otwartą po ukończeniu Rozdziału. W Poziomie: Dadi z `dadi-doubleJump` (samouczek i NPC), półka na 4 kratki z Czosnkiem do ćwiczenia, półka na 5 kratek z Cebulą, nad nią druga, na 10 kratek, a na niej Książka `book-sovereign` („Ostatnia notatka”). Przy Mecie Scenka R2-E-01 „Niebieski”. Samouczek mocy czekający w kolejce (np. Podskok po Zrywie) nie przepada już, gdy pierwszeństwo ma inny: zagra przy następnej okazji.

- Analog „Szarych bloków”: Poziom-epilog z samouczkiem Dadi (`dadi-doubleJump`) i nagrodą na wysokiej półce. Proponowana nagroda: Książka od Dadi albo ostatnia notatka Sovereigna **[?]**.
- Wysokie półki w Poziomach Rozdziałów I–II z sekretami tylko dla Podskoku (powód do powtórek).

---

## 14. Relacje na ostatni Rozdział

- Bechehra i Sovereign to ta sama osoba. Dwa id dla dwóch imion nad kwestiami, ale **jedna Relacja**: `sovereign` dostaje pole `sameAs: "bechehra"`, które przekierowuje Relację.
- Zapisz w Zapisie flagi potrzebne później: Relacje `trytytka`, `bechehra`, `izabela`, oraz czy Lomdi uratowała wszystkich z pochodu.

### Warunek Blue Prince
Opcjonalny boss Rozdziału niebieskiego pojawia się, gdy **każda** odpowiedź dana w wyborach z `character: "bechehra"` w Rozdziałach I i II ma `sentiment: -1`. To 6 wyborów: `bechehra-roof`, `bechehra-gossip`, `bechehra-rescue` oraz pochód, ksiądz i poświęcenie z Rozdziału II.

- Nie opieraj tego na liczbie Relacji, bo wartość zależy od Rozdziału I i od ukrytych Odpowiedzi. Sprawdzaj odpowiedzi wprost. Nowy warunek obiektu / sceny:

  ```json
  "allAnswers": { "character": "bechehra", "sentiment": -1 }
  ```

  Bez pola `chapter` warunek sprawdza całą grę. Opcjonalne `chapter` zostaje na przyszłość.

- Brzeg: wybór, którego gracz nie zobaczył, **nie** psuje warunku. Wymagane jest co najmniej jedno udzielone −1. Dlatego wybory Bechehry powinny być obowiązkowe (Wyzwalacz, nie NPC). Sprawdź to w Rozdziale I: `1-03` to rozmowa z Dadi; jeśli da się ją ominąć, gracz może dostać Blue Prince bez jednej odpowiedzi. Albo zrobić ją obowiązkową, albo uznać to za dopuszczalne.
- Odpowiedzi zapisane przed tą zmianą (stare Zapisy) już mają te wybory, więc nic nie trzeba migrować.
- Walka z Blue Prince daje Osiągnięcie **„Rozdarte serce”**. Osiągnięcie dopisać już teraz jako ukryte („???”), żeby lista była stabilna.

---

## 15. Echa i dziura we wspomnieniu

- **Echo** (Piedmont): postać ze złotą poświatą i 85% krycia. Pole `echo: true` w `characters` daje ten efekt na sprite'cie i portrecie.
- **Dziura we wspomnieniu** (Lipnica): Ozdoba `memory-hole` (w edytorze „Dziura we wspomnieniu”): szara, szumiąca sylwetka Trytytki siedzącej na ławce, lekko drga (arkusz `decor-memory-hole.png`, 4 klatki szumu i klatka w kolorze). Scenkę odpala zwykły Wyzwalacz obok. Akcja Scenki `recall` (bez `actor`): najbliższa sylwetka drga i na chwilę pokazuje Trytytkę w kolorze (R2-4-05, przed „To ty”). W Lipnicy stoi na ławce z R2-4-03 i na ławce w Arenie, obok Półmaski.

---

## 15a. Dusza wraca do domu

Zasada fabularna: pokonany wampir nie ginie. Jego dusza wraca do oryginalnego świata (Krakowa). Proponowany efekt, żeby gracz to widział:

- Po rozpadzie w Pigment z miejsca wampira unosi się mały biały ognik i odlatuje w górę (ok. 1 s, bez wpływu na grę).
- Przy bossach i mini-bossach ognik jest większy i ma osobną akcję Scenki `release` (`actor`): postać jaśnieje i odlatuje.
- Ustawienie „Ogranicz błyski” zmniejsza jasność ognika.
- Do `CONTEXT.md` dopisać przy haśle **Pigment**: „…a dusza wampira wraca do oryginalnego świata”.

---

## 16. Dane bez nowego kodu

> **Zrobione (2026-12-07).** Hulia: 12 Przepisów w `chapter-2.json` (`recipes`). Czosnek: aïoli, rasam, kurczak z czterdziestoma ząbkami, ryż cytrynowy, bombay aloo, żur z Lipnicy. Cebula: pissaladière, kanda poha, pulao szafranowy, placki ziemniaczane, konfitura z cebuli, kadhi pakora. Hulia daje je losowo spośród nieznanych, tak jak dotąd. „Książka kucharska Hulii Nowak” wymaga teraz wszystkich 24. Jaro: 10 Obrazów (5 pospolitych, 3 rzadkie, 1 epicki, 1 legendarny) dołączonych do **wspólnej puli**, bo Pokój to jedna kolekcja; grafiki to placeholdery z `generate-placeholders.mjs`. Ruti: 12 sucharów w Dymku `ruti-jokes` przy jej NPC w Galerii i we Wspólnocie oraz 4 nowe krótkie `lines` bossa.

- **Hulia**: 12 nowych Przepisów (6 czosnek, 6 cebula) w `recipes`, losowane tylko spośród nieodblokowanych. Żółty motyw: kurkuma, szafran, cytryna; ukłon w stronę Francji (np. aïoli) i Lipnicy.
- **Jaro**: nowa pula Obrazów Rozdziału II (np. 10 sztuk, te same jakości). Do decyzji: osobna pula czy dołączone do wspólnej.
- **Safed**: bez zmian. Pojawia się w Poziomach Rozdziału II tak jak w Rozdziale I.
- **Ruti**: lista sucharów (Dymki w Poziomach i `lines` bossa).

---

## 16a. Koty: Kosma i Roma (2026-12-26)

Pole Poziomu `cats`. Koty idą śladem Bohaterki, więc wejdą wszędzie tam, gdzie ona, także przez Portale. Same skaczą na wampiry w zasięgu wzroku, każdy na innego: Wampirek i Nietoperek znikają, większe są ogłuszone na 1,6 s. Bossów i Dybuka nie ruszają. Kotów nic nie rani.

- **Kocimiętka** (obiekt `catnip`): w połowie miejsc przy każdym wejściu. Kto ją poczuje, biegnie, tarza się i przez 10 s nie walczy.
- **Duża Kocimiętka** (`"big": true`, w edytorze „Rodzaj: Duża”): stoi zawsze, a koty zostają przy niej przez całe 10 s, także gdy chwilę wcześniej trafiły na zwykłą. Na miejsca, w których Bohaterka ma walczyć sama.
- **Arena**: gdy Mury się zamykają, oba koty siadają w środku przy ścianie, od której weszła Bohaterka, i patrzą. Nie walczą, nie mają Furii i nie czują Kocimiętki. Po ucieczce mini-bossa wracają na jej ślad.
- **Furia**: tylko Kosma, co 18–32 s, ok. 5 s; biega w obie strony po podłodze i ogłusza albo pokonuje, kogo spotka. Lomdi woła „Kosma!”.
- **Scenka `tangle`**: `{ "stage": "tangle", "actor": "trytytka", "look": "tangled" }`. Kosma biegnie do aktorki po podłodze i wskakuje jej we włosy (arkusz `boss-trytytka-tangled`, portret `trytytka-tangled`) i wraca do Lomdi, gdy ta ucieknie (`flee`).

Liczby: `CAT` i `CATNIP` w `src/config/gameplay.ts`.

---

## 17. Słowniczek do `CONTEXT.md`

Dopisać: **Trytytka**, **Ruti**, **Łowca**, **Wampirzy strażnik**, **Służby specjalne**, **Nietoperek**, **Arena**, **Mini-boss**, **Pochód**, **Przystanek**, **Fala**, **Wyssanie** (NPC), **Podskok radości**, **Echo**, **Dziura we wspomnieniu**, **Wianek**, **Haczyk**, **Zapas czasu**, **Odcinek**, **Blue Prince**.

---

## Kolejność prac (propozycja)

1. Dane: §0, §2, §3, §14 (walidator i format; bez nowej rozgrywki).
2. Nowe wampiry (§10) i Łowcy z wysysaniem NPC (§12). Testowalne w istniejących Poziomach.
3. Arena i mini-boss (§7).
4. Barwy żółć/pomarańcz (§1) i prolog z Trytytką (§4, §5).
5. Pochód (§9): najpierw marsz i fale, potem Zapas czasu, wianki i wybór na starcie.
5a. Noc i świece (§9a).
6. Boss z przerwaniem (§8).
7. Podskok radości (§13), malowanie (§11), Echa (§15), ognik duszy (§15a).

---

## Do decyzji

Rozstrzygnięte (2026-12-07):

1. §0a: powtórka scenki w Kronice po rozpoznaniu pokazuje prawdziwe imię.
2. §4: w prologu z Trytytką nie ma Pędzli.
3. §5: bez obejrzanego B-07 (wielkie Holi) prolog gra wariant mały. W praktyce Rozdział II otwiera się tylko po ukończeniu Rozdziału I w tym samym Zapisie, więc wariant zawsze zgadza się z finałem.
4. §7: wbite pędzle Trytytki nie są do zebrania.
5. §9: wybór „przodem / razem” przy powtórce Poziomu pada od nowa, bez zmiany Relacji.
6. §9a: świeca zapala się przejściem obok.
7. §10: Służby specjalne stają na krawędzi.
8. §10: Łowca nie zrywa maski (pierwsza wersja).
9. §12: za uratowanie Łowcy jest Czosnek.
10. §13: nagroda w Poziomie-epilogu z Podskokiem to ostatnia notatka Sovereigna.
11. Trytytka woła Lomdi „Lomdi”: po ugryzieniu nie pamięta, więc nie używa zdrobnienia.
12. Zryw nie zadaje obrażeń i nie chroni przed ugryzieniem; rozbija tylko Szare bloki (jak w Rozdziale I).
13. „Mól książkowy” i „Wszystkie drogi” są zablokowane, dopóki gra nie ma wszystkich Rozdziałów (`GAME_COMPLETE` w `src/core/achievements.ts`).
14. Wielkie Diwali: Trytytki, Ruti i Izabeli na nim nie ma (`finale.absent`), więc nie liczą się do progu 4 przyjaciół.
15. Poziomy Rozdziału II mogą swobodnie używać Szarych bloków (Lomdi ma Zryw od Rozdziału I) i półek dostępnych tylko z Podskokiem radości (nagroda na powtórkę, nigdy Pędzle).
16. Prolog to trzy Poziomy po kolei (`"prologue": ["sala-holi", "plac-nowy", "sala-holi-powrot"]` w chapters.json): Holi w Sali Tronowej (R2-P-01a/b kończy Poziom) → Kraków jako Trytytka (R2-P-05 kończy Poziom) → powrót na Holi (R2-1-01, Lomdi idzie do drzwi galerii) → Poziom 1. W Sali Tronowej Lomdi chodzi w sari (pole Poziomu `sari`). Cały prolog jest w kolorze niezależnie od odpowiedzi z Rozdziału I (pole Poziomu `inColor`); szary jest tylko obraz Lomdi w korytarzu ASP. „Pomiń wstęp” pomija cały prolog.
