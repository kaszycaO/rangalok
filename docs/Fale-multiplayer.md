# Fale – tryb wieloosobowy: specyfikacja (v0.5)

Tryb przetrwania dla 1–6 graczy online (w duchu „Zombies” z Call of Duty): zamknięta Dzielnica, coraz trudniejsze Fale wampirów, sklep w przerwach, wskrzeszanie i ranking.

> **v0.2:** Szare bloki dzielą Dzielnicę na Strefy, a Punkty wejścia za blokami działają dopiero po ich rozbiciu (§4.3).
> **v0.3:** wpisane odpowiedzi na „Do decyzji”. Nowe: mieszanie kolorów w kreatorze (§2.1), szybsze wskrzeszanie we dwoje i we troje (§3.3), Sovereign jako Sprzedawca ulepszeń (§7.1), Błękit zamiast Pomarańczu (§7.3), pauza w Przerwie także w multi (§10).
> **v0.4:** rozstrzygnięte ostatnie sprawy: Sovereign pod własnym imieniem, pauza blokuje wszystkie akcje, Błękit bez zmian względem propozycji.
> **v0.5:** Klasy postaci (§17): Medyk, Tank, Hazardzista i Fanatyk czosnku obok Podstawowej.
> **v0.6:** Pan Stanisław i Posiłki, Klasa Łasuch, droga Nietoperków i znacznik ostatniego wampira (§19).

Słownictwo jak w `CONTEXT.md`. Nowe hasła na końcu (§16).
Wszystkie decyzje są rozstrzygnięte (v0.6). Liczby oznaczone *(balans)* to propozycje startowe do testów.

> **Nazwa trybu.** W `CONTEXT.md` **Tryb** oznacza już poziom trudności (Łatwy / Klasyczny), a **Poziom** to etap Rozdziału. Dlatego tryb nazywa się **Fale**, jego etap to **Fala**, a obszar gry to **Dzielnica**. Słowa „tryb Fal”, „poziom” i „mapa” w tym znaczeniu nie trafiają do kodu ani UI.

---

## 0. Ustalenia (z rozmowy)

| Temat | Decyzja |
|---|---|
| Gracze | 1–6, tylko online, każdy ma własną kamerę. Crossplay komputer ↔ telefon/tablet. |
| Postać | Własna: Manekin kolorowany strefami z palety albo gotowy sprite. Wszystkie korzystają z tego samego zestawu animacji. |
| Gotowe sprite'y | Odblokowane w fabule, kupowane za Pędzle w Sklepie i zdobywane za Osiągnięcia oraz kamienie milowe Fal. |
| Zdrowie | 3 serca. Czosnek odblokowuje oddech i przyjmuje 1 trafienie zamiast serca. |
| Cebula | Samowskrzeszenie: po powaleniu gracz wstaje sam. Cebula się zużywa. |
| Powalenie | 30 s na wskrzeszenie (przytrzymanie Interakcji). Potem gracz jest wyłączony do następnej Fali. |
| Koniec | Wszyscy gracze powaleni lub wyłączeni → koniec meczu, wynik do Rankingu. |
| Fale | Fale 1–20 opisane ręcznie w JSON, potem wzór bez końca. Co 10. Fala to Fala bossa. |
| Wampiry | Zwykłe typy z Rozdziałów I i II, Wampirza Mama, bossowie. Cel: najbliższy gracz. Uciekają przed zionięciem. |
| Ruch wampirów | Graf nawigacji (chodzenie, skok, zeskok). Walidator nie przepuści Dzielnicy z miejscem niedostępnym dla wampirów. |
| Szare bloki | Dzielą Dzielnicę na Strefy jak drzwi w CoD. Rozbija się je Zrywem (Czerwień). Punkty wejścia i inne obiekty za blokami nie działają, dopóki ich Strefa nie zostanie otwarta. |
| Pędzle | Tylko na mecz, każdy gracz ma swoje, bez przekazywania. Za zabójstwo i za Falę. |
| NPC | Tylko w Przerwie: Dadi (Czosnek), Hulia (Cebula i Zupa cebulowa), Sovereign – Sprzedawca ulepszeń (losowa trójka + przelosowanie), Uliczny artysta (Hazard: taniej, ale może wypaść nic albo coś bezużytecznego), Pan Stanisław (Posiłki na kilka Fal, §19). |
| Przerwa | 30 s albo wcześniej, gdy wszyscy wcisną „Gotowe”. |
| Sieć | Backend symuluje cały mecz (autorytatywny serwer), klient przewiduje własny ruch. |
| Poczekalnia | Kod, host wybiera Dzielnicę, powrót po rozłączeniu, publiczne wyszukiwanie gry. Od 1.01.2027 lista publicznych gier i dołączanie do nich także w trakcie meczu (§12.3). |
| Ranking | Dwie tabele: Fala (remis: czas) i Punkty. Podział wg Dzielnicy i liczby graczy (1–6). |
| Znajomi | Nick z numerem (`Lomdi#4821`) albo „Dodaj” po meczu; status: offline / w menu / w grze; zaproszenia do Poczekalni. |
| Gracze między sobą | Bez friendly fire. Skok koledze na głowę = podbicie. Emotki i pingi, bez czatu tekstowego. |
| Dostęp | Od razu, dla każdego zalogowanego. |
| Na start | 1 Dzielnica (potem doszły Dybuk, Haweli, Studnia schodkowa i Dworzec). |
| Nagrody poza meczem | Osiągnięcia Fal, sprite'y za kamienie milowe, Obrazy / Wystrój do Pokoju. |

---

## 1. Przebieg meczu

```
Poczekalnia ─► Odliczanie 3 s ─► Przerwa 0 (krótka, 10 s, NPC dostępni)
   ┌──────────────────────────────────────────────────────────┐
   ▼                                                          │
 Fala n ──(wszystkie wampiry Fali pokonane)──► Przerwa ──(30 s / wszyscy Gotowi)──┘
   │
   └─(wszyscy powaleni lub wyłączeni)──► Koniec meczu ─► Podsumowanie ─► Ranking
```

- **Start:** każdy gracz ma 3 serca i 1 Czosnek, 0 Pędzli i żadnych ulepszeń. Pojawia się na jednym z 6 **Punktów startu** Dzielnicy.
- **Fala** kończy się, gdy pokonane są wszystkie wampiry wliczane do Fali (§5.4). Licznik w HUD: „Fala 7 · zostało 9”.
- **Przerwa:** pojawiają się NPC, gracze kupują. Na początku Przerwy:
  - powaleni wstają z 1 sercem,
  - wyłączeni wracają na Punkt startu z pełnymi sercami, bez Czosnku i bez Cebuli, z zachowanymi Pędzlami i ulepszeniami,
  - każdy żywy gracz dostaje +1 serce (do maksimum); po Fali bossa wszyscy, także powaleni, mają pełne serca.
- **Koniec meczu:** w chwili, gdy żaden gracz nie stoi na nogach (każdy jest powalony bez Cebuli, wyłączony albo nieobecny po rozłączeniu, §11.4). Kamera pokazuje Dzielnicę, która gaśnie do szarości (zgodnie z motywem gry), potem Podsumowanie.

### 1.1 Podsumowanie

- Wynik drużyny: osiągnięta Fala, czas, Punkty; miejsce w obu tabelach Rankingu (jeśli weszło do top 100) albo pozycja względna („lepszy niż 64% drużyn”).
- Dla każdego gracza: zabójstwa, wskrzeszenia, powalenia, zarobione Pędzle, najlepsze ulepszenie.
- Przy współgraczach przycisk **„Dodaj do znajomych”** (§13).
- Przyciski: „Zagraj ponownie” (ta sama Poczekalnia, ten sam skład), „Menu”.
- Nowe Osiągnięcia i nagrody za kamienie milowe (§15) jako plakietki.

---

## 2. Postać gracza

### 2.1 Manekin i strefy

- Jeden **Manekin**: wspólny szkielet, hitbox i zestaw animacji (stanie, bieg, skok, spadanie, zionięcie, rzut, Kołki, Zryw, Podskok, powalenie, wskrzeszanie, emotki). Wszystkie postacie w Falach mają **identyczny hitbox i klatki**. Wygląd nie wpływa na grę: prędkość, skok i oddech zależą tylko od Klasy (§17) i Ulepszeń.
- Sprite Manekina ma **maskę stref** (osobna tekstura z indeksem strefy w kanale). Shader podmienia kolor strefy na kolor wybrany z palety, z cieniowaniem z oryginału (jasność piksela × kolor).
- Strefy *(propozycja)*: skóra, włosy, oczy, góra stroju, dół stroju, buty, dodatek (szal / dupatta / opaska).
- **Paleta:** kolory z palety gry + **mieszanie**, jak farby na palecie malarza:
  - gracz wybiera 2 lub 3 kolory z palety i proporcje (suwaki w krokach 10%); wynik trafia na „paletkę” jako własny odcień,
  - mieszanie liczone w przestrzeni OKLab (miesza się naturalniej niż RGB, bez szarego „błota” w środku),
  - do 8 własnych odcieni na paletce; zapisane z projektem postaci jako zwykłe kolory RGB,
  - nie ma dowolnego koła kolorów: każdy odcień da się wymieszać z palety, więc postacie pasują do świata.
- Kreator: osobny ekran z zakładkami **„Własna”** (strefy, paleta, mieszanie, „Losuj”), **„Gotowe”** (§2.2) i **„Skiny”** (§20). Podgląd postaci jest zawsze widoczny po lewej, Projekt 1–3 i „Zapisz” w nagłówku.
- Konto przechowuje do **3 projektów** postaci. W Poczekalni gracz wybiera, którą gra.

### 2.2 Gotowe sprite'y

- Gotowy sprite to pełna postać (np. Dadi, Hulia, Izabela, Wołodia, Trytytka) narysowana **na szkielecie Manekina**: te same klatki animacji, ten sam hitbox, punkt zaczepienia zionięcia w tym samym miejscu.
- W zakładce „Gotowe” zablokowane postacie są szarymi sylwetkami; po naciśnięciu widać, jak je zdobyć. Postacie z sekretem to `???`.
- Kolory gotowego sprite'a są stałe; strefy można zmieniać tylko w Manekinie.
- Arkusze `sprites/fale-<id>.png` robi `tools/fale-sheets.mjs` ze sprite'ów z fabuły. Postacie z fabuły tylko stoją, więc bieg, skok, zionięcie i powalenie powstają z klatki stania. Lomdi i Trytytka bez maski mają własne klatki. Po zmianie sprite'a w fabule trzeba uruchomić narzędzie jeszcze raz.
- Źródła:

  | Źródło | Zasada |
  |---|---|
  | Fabuła | Sprite postaci odblokowuje się, gdy jej wpis pojawi się w Kronice → Relacje (np. po pierwszej Rozmowie). |
  | Sklep | Nowa kategoria **„Postacie”** w istniejącym Sklepie, płatna Pędzlami z bieżącej gry fabularnej (jak Wystrój). Kupiony sprite należy do konta i zostaje po Nowej grze. |
  | Osiągnięcia / kamienie milowe | Np. Fala 10 / 20 / 30 (§15). |

- Sprite'y bossów i postaci z sekretem fabularnym (np. Sovereign, Blue Prince) odblokowują się dopiero po odpowiedniej Scence, żeby nie zdradzić fabuły.

### 2.3 Nad postacią

- Nick (bez numeru) i pasek serc współgraczy nad ich głowami. Każdy gracz ma kolorową obwódkę (1–6), żeby odróżnić podobnie pokolorowane postacie.
- Kupione Barwy (§7.3) dają postaci delikatną poświatę w danym kolorze. Zniknięcie (Błękit) to efekt shadera na całym sprite'cie, bez nowych klatek animacji.

---

## 3. Zdrowie, Czosnek, Cebula, powalenie

### 3.1 Serca i Czosnek

- **3 serca** (maks. 5 z ulepszeniami; Tank 5, maks. 7, §17).
- **Czosnek** (jak w fabule, najwyżej 1 naraz; ulepszenie „Zapas” i Fanatyk czosnku dają po 1 więcej, §17):
  - bez Czosnku **nie ma zionięcia** (ani rzucania ząbkami, §7.4); zostają Kołki i kupione Barwy,
  - trafienie przy Czosnku zabiera Czosnek zamiast serca,
  - po trafieniu ok. 1 s nietykalności (miganie), jak w fabule.
- Terpentyna (jeśli jest w Dzielnicy) rani jak w fabule.
- **Leczenie serc:** +1 na początku Przerwy (po Fali bossa pełne serca) i **Zupa cebulowa** u Hulii (12 Pędzli, +1 serce); poza tym ulepszenia wsparcia (§7.5) i Lampka diya (§7.6).

### 3.2 Powalenie

- Utrata ostatniego serca → **Powalenie**: postać leży, może się bardzo wolno czołgać (ok. 20% prędkości chodu), nie atakuje i nie kupuje. Nad nią licznik 30 s.
- Powalona postać **stopniowo szarzeje** przez 30 s (motyw Szarej strefy). Wskrzeszenie przywraca kolory.
- **Wampiry ignorują powalonych** (nie dobijają, nie kucają przy nich).
- Po 30 s bez pomocy → **Wyłączenie**: postać rozpada się w szary Pigment, gracz ogląda współgraczy (przełączanie kamery ←/→) i wraca w najbliższej Przerwie (§1).

### 3.3 Wskrzeszanie

- Inny gracz stoi przy powalonym i **przytrzymuje Interakcję** (E / przycisk pada / przycisk dotykowy) przez **3 s** *(balans)*. Pasek postępu nad obojgiem.
- Wskrzeszający nie może się ruszać ani atakować; trafienie przerywa i zeruje pasek.
- Wskrzeszony wstaje z **1 sercem**, bez Czosnku (chyba że ulepszenie, §7.5), z 2 s nietykalności.
- Nagroda: +3 Pędzle i Punkty za wskrzeszenie (§8).
- **Wskrzeszanie razem:** każdy kolejny gracz przytrzymujący Interakcję przy tym samym powalonym przyspiesza je o 50%:

  | Wskrzeszających | Tempo | Czas (bazowo 3 s) |
  |---|---|---|
  | 1 | ×1,0 | 3 s |
  | 2 | ×1,5 | 2 s |
  | 3 | ×2,0 | 1,5 s |

  - Tempo = 1 + 0,5 × (liczba wskrzeszających − 1). „Szybkie ręce” (§7.5) i Klasa Medyk (§17) dodają po +100% do tempa danego gracza, zanim tempa się zsumują: najszybszy liczy się cały, pozostali w połowie. Np. Szybkie ręce + zwykły gracz = 2,0 + 0,5 = ×2,5.
  - Trafiony wskrzeszający wypada z sumy (pasek nie zeruje się, dopóki ktoś jeszcze trzyma); pasek zeruje się, gdy puszczą wszyscy.
  - Pędzle i Punkty za wskrzeszenie dostaje każdy, kto trzymał w chwili ukończenia.

### 3.4 Cebula (samowskrzeszenie)

- Najwyżej 1 Cebula naraz (widoczna w HUD przy sercach).
- Powalenie z Cebulą: postać upada na 3 s, potem wstaje sama z 2 sercami i 2 s nietykalności. Cebula znika.
- W grze solo Cebula jest jedynym ratunkiem przed końcem meczu.

---

## 4. Dzielnica (obszar gry)

### 4.1 Zawartość (edytor Poziomów, nowy typ dokumentu `"kind": "district"`)

| Obiekt | Liczba | Uwagi |
|---|---|---|
| Teren, Tło, Ozdoby | – | Jak w Poziomach; Motyw (np. Bazar). |
| **Punkt startu** | 6 | Gdzie pojawiają się gracze. |
| **Punkt wejścia** | 6–12 | Skąd wchodzą wampiry (brama, zaułek, cień). Parametr: `types` (opcjonalnie, np. tylko Nietoperki z dachu). Należy do Strefy (§4.3). |
| **Szary blok** | dowolnie | Jak w fabule; rozbijany Zrywem. Granica między Strefami (§4.3). |
| Punkt lądowania | dowolnie | Dla Wampira przenoszącego się jako Nietoperz, jak w fabule. |
| **Stanowisko NPC** | 5 | Dadi, Hulia, Sovereign (Sprzedawca ulepszeń), Uliczny artysta, Pan Stanisław (§19). Stałe miejsca. |
| **Miejsce Wampirzej Mamy** | 2–4 | Gdzie Fala może postawić Mamę. |
| **Haczyk** | 4–8 | Miejsca na Pomocników (§7.6). |
| **Arena bossa** | 0–1 | Opcjonalny prostokąt, do którego wchodzi boss; bez zamykania ścian. |

- **Bez Dziur** (walidator: błąd). Upadek w Dziurę w trybie z powalaniem byłby niejasny.
- **Haweli** (`haweli`): rezydencja w przekroju, 9 Stref, każda w innym pomieszczeniu: Sień (start), Kuchnia, Biblioteka, Sala balowa, Oranżeria, Piwnica, Łaźnia, Pracownia (Uliczny artysta) i Taras. Przejścia między nimi tworzą pętle. Rysuje ją `tools/district-generator/`; po poprawkach w edytorze nie generować jej od nowa.
- **Studnia schodkowa** (`studnia`): indyjska studnia w kształcie litery V, 8 Stref. Dno studni (start) to całe zejście pod gołym niebem: tarasy po obu stronach, markizy między nimi i dachy domów. W ścianach są Świątynia (Uliczny artysta), Herbaciarnia (Pan Stanisław), Krużganek, Skarbiec i Łaźnia, a pod dnem Cysterna i Krypta. Obie strony to pętle, które łączą się na dole.
- **Dworzec** (`dworzec`): nocny pociąg przy peronie, 8 Stref: Hala dworca (start), Peron, Wagon restauracyjny (Pan Stanisław), Wagon sypialny (Uliczny artysta), Parowóz, Nastawnia, Przejście podziemne i Skład bagaży. Biegnie się przez wagony albo po ich dachach (dachy należą do Peronu); między wagonami można zmienić poziom. Obie nowe Dzielnice też rysuje `tools/district-generator/`.
- Rozmiar Dzielnicy na start *(propozycja)*: ok. 3–4 szerokości ekranu × 2 wysokości ekranu, kilka pięter platform, pętla bez ślepych zaułków. Podział *(propozycja)*: Strefa startowa ok. 1,5 ekranu + 2–3 Strefy za Szarymi blokami.

### 4.2 Graf nawigacji i walidacja dostępności

- Edytor przy zapisie buduje **graf nawigacji**: węzły = odcinki stałego gruntu (ciągi kafli, na których da się stać); krawędzie:
  - `walk` – sąsiednie odcinki na tej samej wysokości,
  - `jump` – skok do odcinka w zasięgu parametrów skoku wampira (wysokość ≤ H, odległość ≤ D kafli),
    przed którym wampir przez 1 s zbiera się w miejscu, a miejsce, gdzie wyląduje, delikatnie się podświetla (także w Wyprawie; tak samo widać, gdzie wyląduje Wampir lecący jako nietoperz),
  - `drop` – zeskok z krawędzi,
  - `bat` – tylko dla Wampira: między dowolnym odcinkiem a Punktem lądowania.
- Graf jest zapisany w pliku Dzielnicy (serwer go nie liczy), a walidator i serwer używają tego samego kodu.
- **Reguła dostępności** (z założeń: „zawsze musi być dojście”). Przy Szarych blokach musi być spełniona dla **każdego** stanu bloków, do którego mogą doprowadzić gracze (szczegóły w §4.3):
  1. Każdy odcinek, na którym może stanąć **gracz** (z uwzględnieniem Podskoku radości, Zrywu i podbicia od kolegi), musi być osiągalny dla **chodzącego wampira** (`walk`/`jump`/`drop`) z co najmniej jednego Punktu wejścia.
  2. Z każdego odcinka da się wrócić do reszty grafu (brak pułapek, z których wampir nie wyjdzie).
  3. Każde Stanowisko NPC, Haczyk i Punkt startu stoi na odcinku spełniającym 1 i 2.
- Walidator (`npm run validate`) pokazuje nieosiągalne odcinki na czerwono w edytorze i odrzuca Dzielnicę.
- **Ważne dla zasięgu gracza:** jeśli gracz z Podskokiem i Zrywem dosięga wyżej niż skok wampira, walidator liczy osiągalność gracza z **maksymalnymi** zdolnościami. Projektant musi wtedy dać wampirom drogę (schody, rampa, niższa platforma) albo obniżyć półkę.


### 4.3 Szare bloki i Strefy

**Cel:** jak drzwi w CoD Zombies. Drużyna zaczyna w małej części Dzielnicy i otwiera kolejne części, rozbijając Szare bloki Zrywem. Więcej miejsca i lepsze obiekty kosztują więcej wejść dla wampirów.

**Szary blok w Falach**
- Działa jak w fabule: rozbija go Zryw (Czerwień I, §7.3). Oddech, ząbki, Kołki ani wampiry go nie niszczą.
- Rozbity blok nie wraca do końca meczu. Rozbić go może każdy gracz z Czerwienią, w Przerwie albo w trakcie Fali.
- Blok ustawiony na granicy Strefy ma plakietkę (np. pęknięcia z prześwitem koloru), żeby było widać, że coś za nim jest. Blok tylko dekoracyjny (wewnątrz Strefy) nie zmienia niczego poza Terenem.

**Strefy**
- Edytor sam wyznacza **Strefy**: części grafu nawigacji połączone ze sobą, gdy wszystkie Szare bloki są całe. Strefa z Punktami startu to **Strefa startowa**.
- Projektant nadaje Strefom nazwy do HUD (np. „Kramy”, „Dachy”, „Świątynia”). Liczba Stref jest dowolna.
- Strefa jest **otwarta**, gdy da się do niej dojść ze Strefy startowej przez rozbite bloki. Strefa startowa jest otwarta od początku.
- Każdy obiekt należący do zamkniętej Strefy jest **nieaktywny**:

  | Obiekt w zamkniętej Strefie | Zachowanie |
  |---|---|
  | Punkt wejścia | nie wypuszcza wampirów |
  | Miejsce Wampirzej Mamy | Fala nie stawia tam Mamy |
  | Punkt lądowania | Wampir nie przelatuje tam jako Nietoperz |
  | Stanowisko NPC | NPC się tam nie pojawia |
  | Haczyk | nie można postawić Pomocnika |
  | Arena bossa | boss wchodzi z Punktu wejścia w otwartej Strefie |

- **Otwarcie w trakcie Fali:** obiekty nowej Strefy działają od razu. Kolejne wampiry Fali mogą wyjść z jej Punktów wejścia, a ścieżki wampirów przeliczają się z nowym grafem.
- Nietoperki latają tylko nad otwartymi Strefami. Zamknięta Strefa jest dla nich przeszkodą jak Teren.
- Zamknięta Strefa jest przyciemniona i zamglona (widać sylwetki Ozdób). Po rozbiciu bloku mgła się rozwiewa, a HUD pokazuje „Otwarto: Świątynia”.

**Po co otwierać (projekt Dzielnicy)**
- W dalszych Strefach stoją rzeczy, których nie ma w startowej, np. Stanowisko Ulicznego artysty (Hazard), więcej Haczyków, Lampki diya, wygodniejsze miejsca do obrony.
- Każda otwarta Strefa dodaje Punkty wejścia, więc wampiry przychodzą z większej liczby stron. To jest koszt otwarcia.

**Czerwień musi być dostępna**
- Bez Zrywu nie da się otworzyć żadnej Strefy, a Czerwień jest ulepszeniem. Dlatego **Czerwień I jest stałą ofertą u Sprzedawcy ulepszeń**, poza losową trójką, za 40 Pędzli *(balans)*. Wyższe poziomy Czerwieni dalej pojawiają się w trójce.
- Wystarczy jeden gracz z Czerwienią na drużynę.

**Walidacja (uzupełnia §4.2)**
1. **Strefa startowa** zawiera: 6 Punktów startu, co najmniej 3 Punkty wejścia, Stanowiska Dadi, Hulii i Sprzedawcy ulepszeń (inaczej drużyna nie kupi Czerwieni i utknie).
2. **Szczelność:** gdy bloki są całe, gracz z największym możliwym zasięgiem (Podskok ×2, Zryw, Sprężyna, podbicie od kolegi) nie wyjdzie poza otwarte Strefy. Ściana z bloków musi więc sięgać Terenu albo sufitu; walidator pokazuje na czerwono, którędy da się ją przeskoczyć.
3. **Każda Strefa osobno** spełnia regułę 2 z §4.2: z każdego jej odcinka wampir wróci do reszty Strefy.
4. **Przejście przez rozbity blok** jest dwukierunkowe dla chodzącego wampira (krawędzie w obie strony). Blok w podłodze, przez który da się tylko zeskoczyć, to błąd, chyba że obok jest inna droga powrotu.
5. Przy spełnieniu 1–4 reguła dostępności z §4.2 jest spełniona dla każdego zestawu otwartych Stref, więc walidator nie musi sprawdzać wszystkich kombinacji.
- Każdy obiekt Dzielnicy dostaje w pliku pole `zone` wyliczone przez edytor (projektant go nie wpisuje). Szary blok dostaje `between: ["kramy", "swiatynia"]`.

```json
"zones": {
  "start":     { "name": "Bazar", "start": true },
  "kramy":     { "name": "Kramy" },
  "swiatynia": { "name": "Świątynia" }
},
"greyBlocks": [
  { "id": "gb-1", "tiles": [[40, 12], [40, 13], [40, 14]], "between": ["start", "kramy"] }
],
"spawns": [
  { "id": "sp-5", "x": 58, "y": 14, "zone": "kramy" }
]
```

---

## 5. Wampiry w Falach

### 5.1 Wybór celu

- Cel = **najbliższy gracz po długości ścieżki w grafie** (nie w linii prostej, z aktualnym stanem Szarych bloków), spośród graczy stojących na nogach (nie powalonych, nie wyłączonych, nie nieobecnych).
- Przeliczane co 0,5 s; zmiana celu tylko, gdy nowy jest bliżej o ≥ 20% (histereza, żeby wampir nie „drgał” między dwoma graczami).
- Dotychczasowe zachowania typów zostają, ale **„losowe chodzenie” zastępuje dążenie do celu**. Wampirek w Falach umie skakać według krawędzi `jump` (w fabule bez zmian).
- Wampir (dorosły) nadal przenosi się jako Nietoperz: wybiera Punkt lądowania najbliższy celowi, gdy ścieżka pieszo jest dłuższa niż X.

### 5.2 Ucieczka przed zionięciem

- Wampir, który znajdzie się w stożku zionięcia **dowolnego** gracza albo do 1 kafla przed nim, wycofuje się od źródła przez 1,5 s *(balans)*, potem wybiera cel od nowa.
- Nie uciekają: Służby specjalne (maska), bossowie, Wampirza Mama (statyczna).
- Rzut ząbkami (§7.4) nie wywołuje ucieczki, bo to pocisk, nie chmura.

### 5.3 Typy

| Typ | W Falach | Od Fali *(propozycja)* |
|---|---|---|
| Wampirek | podstawowy, dąży do celu | 1 |
| Nietoperek | lata, rani przy dotyku; ignoruje graf (lot) | 3 |
| Wampir | dąży pieszo, skrót jako Nietoperz | 4 |
| Wampirzy strażnik | pancerz z teczek (2 trafienia) | 5 |
| Urzędnik, Topielec, Niewidek, Oświetleniowiec | zachowanie jak w Rozdziale I, cel = najbliższy gracz | 6–9 |
| Służby specjalne | odporne na oddech, nie uciekają | 12 |
| Wampirza Mama | statyczna, tworzy Wampirki (§5.4) | 14 |
| **Boss** | co 10. Fala (§6) | 10, 20, 30… |

### 5.4 Pojawianie się i liczenie

- Wampiry wychodzą z Punktów wejścia w odstępach `spawnEvery` (losowo z zakresu), z krótką animacją wyjścia (0,5 s, wtedy nie ranią).
- Punkt wejścia jest aktywny, gdy jego **Strefa jest otwarta** (§4.3) i żaden gracz nie stoi bliżej niż 6 kafli *(balans)*. Gdy wszystkie Punkty w otwartych Strefach są zbyt blisko graczy, wybierany jest najdalszy z nich.
- **Limit żywych naraz** (`maxAlive`): reszta Fali czeka w kolejce. To chroni wydajność i czytelność ekranu.
- **Wampirza Mama** liczy się do Fali jako 1 wampir. Jej Wampirki **nie** liczą się do Fali i rozpadają się w Pigment, gdy Mama zostanie pokonana. Mama tworzy Wampirka co 2–5 s, dopóki nie ma trzech żywych (jak w fabule).
- Wampir, który utknął (brak postępu po ścieżce przez 10 s), znika i wraca do kolejki.

### 5.5 Definicja Fal 1–20

Plik `public/waves/waves.json`, wspólny dla Dzielnic; Dzielnica może nadpisać wybrane Fale polem `waves` w swoim pliku. Liczby dla **1 gracza** *(balans)*:

| Fala | Wampirów | Typy (wagi losowania) | Uwagi |
|---|---|---|---|
| 1 | 6 | Wampirek 100 | |
| 2 | 8 | Wampirek 100 | |
| 3 | 10 | Wampirek 80, Nietoperek 20 | |
| 4 | 12 | Wampirek 65, Nietoperek 15, Wampir 20 | |
| 5 | 13 | + Strażnik 10 | gwarantowany 1 Strażnik |
| 6 | 14 | + Urzędnik | |
| 7 | 15 | + Topielec | |
| 8 | 16 | + Niewidek | |
| 9 | 18 | + Oświetleniowiec | |
| 10 | Boss + 6 | eskorta: Wampirek | **Fala bossa** |
| 11 | 19 | mieszanka 1–9 | |
| 12 | 20 | + Służby specjalne 8 | |
| 13 | 21 | | |
| 14 | 22 | + Wampirza Mama ×1 | |
| 15 | 24 | więcej Strażników i Służb | |
| 16–19 | 25 → 30 | Mama ×1–2, rosnące wagi trudnych typów | |
| 20 | Boss + 10 | eskorta: mieszanka | **Fala bossa** |

Przykładowy wpis:

```json
{
  "wave": 5,
  "count": 13,
  "maxAlive": 8,
  "spawnEvery": [1.2, 2.5],
  "types": { "wampirek": 50, "batling": 15, "wampir": 25, "guardVampire": 10 },
  "guaranteed": { "guardVampire": 1 },
  "mothers": 0,
  "boss": null
}
```

Walidator: suma wag > 0, typy istnieją, `guaranteed` ≤ `count`, Fala bossa ma `boss`: `"any"` (losowany z puli, §6; tak mają Fale 10 i 20) albo jednego z imienia.

### 5.6 Skalowanie wg liczby graczy

| Gracze | Liczba wampirów | `maxAlive` | Trafienia bossa |
|---|---|---|---|
| 1 | ×1,0 | 8 | ×1,0 |
| 2 | ×1,6 | 12 | ×1,75 |
| 3 | ×2,2 | 16 | ×2,5 |
| 4 | ×2,8 | 20 | ×3,25 |
| 5 | ×3,4 | 24 | ×4,0 |
| 6 | ×4,0 | 28 | ×4,75 |

- Liczba graczy = gracze w meczu na początku Fali (wyłączeni się liczą, ci, którzy odeszli, już nie).
- Zaokrąglenie w górę. *(balans)*

### 5.7 Fale po 20 (wzór)

- `count(w) = ceil(count(20) × 1,10^(w−20))`, z limitem `maxAlive` bez zmian (Fala trwa dłużej, ekran się nie zapycha).
- Prędkość wampirów +1,5% na Falę, najwyżej +30%.
- Wagi przesuwają się o 2 pkt na Falę od Wampirków do trudnych typów (Strażnik, Służby, Wampir).
- Od Fali 20 część wampirów jest **elitarna**: 10%, co 5 Fal o 5 punktów procentowych więcej, najwyżej 40% *(balans)*. Każdy losuje jedno ulepszenie, ma obrys w jego kolorze oraz ikonę i nazwę nad głową, tak samo jak w Wyprawie:
  - *Pancerny* (niebieski) – pierwsze trafienie zdejmuje tylko pancerz, a z nim obrys,
  - *Szybki* (żółty) – chodzi o 50% szybciej,
  - *Inteligentny* (fioletowy) – odskakuje, gdy gracz spada mu na głowę albo trafia go z bliska; czeka tuż poza zasięgiem gotowego oddechu i rusza, gdy oddech się odnawia, a po 4 s czekania i tak. Po odskoku jest 3 s zmęczony: idzie o połowę wolniej, ma to napisane nad głową i każdy cios go trafia. W powietrzu nie odskakuje.
- Elitarne dają ×2 Pędzli i Punktów.

---

## 6. Fale bossa

- Co 10. Fala. Boss wchodzi do Areny bossa (jeśli jest) albo z najdalszego Punktu wejścia; ściany się nie zamykają.
- **Kto przychodzi:** boss jest losowany z sześciu i żaden nie wraca, dopóki drużyna nie spotkała wszystkich. Potem pula zaczyna się od nowa, ale nigdy tym samym bossem dwa razy z rzędu. Losowanie jest osobne w każdym Meczu.

| Boss | Ataki |
|---|---|
| Zamaskowana Wampirzyca | jak mini-boss z Rozdziału II §7; od Fali 20 zna więcej ataków i lata jako nietoperz (nadal w masce i bez imienia, żeby nie zdradzać fabuły) |
| Izabela | jak w Rozdziale I |
| Vladimir | jak w Rozdziale I, z lotem jako nietoperz |
| Wampirza Prababcia | toczy kłębki wełny, woła Nietoperki (najwyżej 6 naraz), osłania się szalem; chodzi wolno |
| Komendant Straży | skok z falą uderzeniową na boki, rzut trzema Teczkami; 25% jego trafień to pancerz, który spada pierwszy |
| Poborca Barw | wciąga graczy workiem, stempluje zaznaczone miejsca, sypie monetami; wciągnięty gracz traci 20% Pędzli (najmniej 5) zamiast serca, a po pokonaniu bossa Pędzle wracają do właścicieli |

- Ostatni trzej przyszli z Wyprawy i mają te same ataki co tam (`src/sim/bossAttacks.ts`, liczby w `BOSS_ATTACKS`). Po trafieniu tylko się cofają, bez kontry.
- Każdy atak zapowiada gest. Boss lecący jako nietoperz jest widoczny nad najbliższym graczem, a 1,2 s przed nurkowaniem zaznacza na czerwono ziemię, na którą spadnie; rani tylko tego, kto na niej został. Stempel też najpierw zaznacza miejsce.
- **Trafienia do pokonania:** 8 w Fali 10, od Fali 20 10, tyle samo dla każdego bossa, × mnożnik graczy (§5.6) × (1 + 0,1 × numer cyklu po Fali 20). *(balans)*
- Boss wybiera cel jak zwykłe wampiry (najbliższy gracz po ścieżce), ale nie ucieka przed zionięciem.
- Bez Scenek i bez wyborów: tylko Dymki bossa (`lines`). Fale nie zmieniają Relacji ani fabuły.
- Pokonanie: każdy żywy gracz +20 Pędzli, Punkty dla drużyny (§8). Ognik duszy (Rozdział II §15a).

---

## 7. Sklep w Przerwie i ulepszenia

### 7.1 NPC

Wszyscy NPC są odporni na wampiry (fabularnie: nie mają koloru do wyssania albo „pachną czosnkiem”) i pojawiają się w Przerwie, na Stanowiskach NPC. W trakcie Fali Stanowiska są puste (zamknięte kramy) – **poza Dadi**: jej stragan jest otwarty zawsze, bo bez Czosnku niektórych wampirów (np. skaczącego pionowo) nie da się pokonać.

| NPC | Sprzedaje | Interfejs |
|---|---|---|
| **Dadi** | Czosnek | Interakcja = od razu kup (jeśli stać i jest miejsce). |
| **Hulia** | Cebula (20), Zupa cebulowa (12) | Małe okno z 2 pozycjami. Dymki „Mysza!”. |
| **Sovereign** (Sprzedawca ulepszeń) | 3 losowe ulepszenia na gracza + stała oferta Czerwieni I (§4.3) | Okno z trzema kartami, „Kup”, „Przelosuj (N)”. |
| **Uliczny artysta** (Sadak Kalakaar) | **Hazard**: losowanie ulepszenia | Okno „Los z płótna”: płacisz, płótno się odsłania. |
| **Pan Stanisław** | **Posiłki** na 1–5 Fal | Okno jak u artysty, zawsze z wynikiem; Hulia się obraża (§19). |

- **Sovereign i fabuła.** Sovereign nie ma koloru, więc wampiry go ignorują (jak Bechehrę w Pochodzie, Rozdział II §9). Występuje pod własnym imieniem od pierwszego meczu: samo imię nie zdradza fabuły, bo sekretem jest dopiero to, że Sovereign i Bechehra to ta sama osoba. Wygląd, portret i Dymki Sovereigna w Falach nie mogą tego zdradzać.
- Każdy gracz kupuje dla siebie; okno sklepu jest tylko jego, a gra w tle trwa (Przerwa liczy czas).
- Kupowanie przy NPC na telefonie: przycisk Interakcji otwiera okno; karty duże (cele ≥ 44 px).

### 7.2 Losowa trójka i przelosowanie

- Każdy gracz widzi **swoją** trójkę. Nowa trójka na początku każdej Przerwy.
- **Przelosuj:** 5 Pędzli, każde kolejne w tej samej Przerwie +5 *(balans)*.
- Rzadkość jak przy Obrazach: Common / Rare / Epic / Legendary, szanse 60 / 25 / 11 / 4%. Od Fali 10 szanse rosną dla wyższych jakości: 50 / 30 / 14 / 6% *(balans)*.
- Ceny *(balans)*: Common 20, Rare 40, Epic 80, Legendary 150.
- Ulepszenie poziomowane (np. Barwa I → II → III) pojawia się w trójce jako kolejny poziom tego, co gracz już ma. Maksymalny poziom wypada z losowania.

### 7.3 Barwy (moce z fabuły)

Barwy w Falach są **kupowane w meczu**, niezależnie od postępu w fabule.

| Barwa | Poziom I | Poziom II | Poziom III |
|---|---|---|---|
| **Czerwień** | Zryw (jak w fabule); rozbija Szare bloki. Stała oferta u Sprzedawcy (§4.3) | dłuższy Zryw, krótszy odstęp | Zryw zostawia czerwony ślad, który przez 1 s rani wampiry |
| **Żółć** | Podskok radości (podwójny skok) | lądowanie po Podskoku odpycha pobliskie wampiry | drugi Podskok w powietrzu |
| **Błękit** | **Zniknięcie**: 2 s niewidzialności i nietykalności, odnowienie 8 s | odnowienie 6 s | 3 s działania; wampiry, którym zniknął cel, stoją zdezorientowane 1 s |

**Błękit – Zniknięcie (przygotowanie do Rozdziału III):**
- Moc trzeciej Barwy, z której Lomdi skorzysta w Rozdziale III. W Falach pojawia się od razu. **Kod mocy ma być wspólny dla Fal i fabuły**, a w fabule odblokuje się po odzyskaniu błękitu.
- Osobny przycisk („Błękit”; na telefonie przycisk przy skoku). Postać staje się półprzezroczysta i błękitnawa dla siebie i współgraczy, a z punktu widzenia wampirów znika.
- Przez 2 s:
  - wampiry nie wybierają gracza na cel; te, które go goniły, wybierają cel od nowa (§5.1), a wobec braku innych celów stoją,
  - gracz jest nietykalny (dotyk wampira, ataki bossa, Terpentyna),
  - gracz może się ruszać, skakać i wskrzeszać. Wskrzeszanie pod Zniknięciem jest bezpieczne, bo trafienie nie przerywa.
- **Atak w trakcie Zniknięcia** (oddech, ząbki, Zryw, Kołki) kończy niewidzialność, ale nietykalność trwa do końca czasu działania.
- Odnowienie liczy się od końca działania. HUD: ikona Błękitu z licznikiem.
- Do `Jak-pisac-dialogi.md` / Mechanik Rozdziału III: styl `longing` dla Lomdi zostaje zablokowany do odzyskania błękitu (Rozdział II §2), niezależnie od Fal.
- Pomarańcz na razie nie ma mocy i nie występuje w Falach.

### 7.4 Zionięcie i alternatywne zionięcie

**Modyfikacje zionięcia** (każda do 3 poziomów, chyba że zaznaczono):

| Ulepszenie | Działanie | Jakość |
|---|---|---|
| Dalej | +25% zasięgu na poziom | Common |
| Szerzej | szerszy stożek | Common |
| Dłużej | +30% czasu zionięcia | Common |
| Oddech jak smok | krótszy odstęp między zionięciami | Rare |
| Odrzut | zionięcie odpycha wampiry | Rare |
| Chmura | po zionięciu zostaje obłok czosnku na 2 s (rani wchodzących) | Epic |
| Przez maskę | oddech działa na Służby specjalne (1 poziom) | Legendary |

**Alternatywne zionięcie: Ząbki czosnku** (Epic):

- Po zakupie gracz **przełącza** między oddechem a rzutem (przycisk „Zmień”; na telefonie przycisk przy ataku). Ząbki nie zastępują oddechu na stałe.
- Rzut: ząbek leci po łuku, pokonuje pierwszego trafionego wampira (Strażnikowi zdejmuje pancerz), zasięg ok. 2× oddechu. Wymaga Czosnku, jak oddech.
- Ulepszenia ząbków: *Seria* (3 ząbki wachlarzem), *Rykoszet* (odbija się raz od Terenu), *Rozprysk* (mały obszar przy trafieniu), *Mina* (ząbek leży 5 s i rozpryskuje się, gdy wampir na niego wejdzie).

### 7.5 Wsparcie drużyny

| Ulepszenie | Działanie | Jakość |
|---|---|---|
| Szybkie ręce | +100% tempa wskrzeszania (3 s → 1,5 s; Medyk 1,5 s → 1 s) | Rare |
| Czosnek na drogę | wskrzeszony przez ciebie wstaje z Czosnkiem | Rare |
| Ciepła zupa | na początku Przerwy +1 serce wszystkim graczom w promieniu 6 kafli | Epic |
| Okrzyk Dadi | przy wskrzeszaniu wampiry w pobliżu się odsuwają | Epic |

### 7.6 Pomocnicy na mapie

- Stawiani na **Haczykach** Dzielnicy (Interakcja przy wolnym Haczyku w Przerwie albo w trakcie Fali). Działają do końca **następnej** Fali.
- Najwyżej 1 Pomocnik na gracza naraz.

| Pomocnik | Działanie |
|---|---|
| **Wianek czosnku** | promień 3 kafli, wampiry do niego nie wchodzą, a te w środku uciekają; Służby specjalne go ignorują (jak w Rozdziale II §9) |
| **Lampka diya** | promień 3 kafli, gracze w środku odzyskują 1 serce co 10 s; nie odstrasza wampirów |

- **Zgodność z regułą dostępności:** strefa Wianka jest czasowa, ma mały promień, a Służby specjalne ją ignorują, więc nie tworzy trwałego miejsca bez dojścia. Walidator Dzielnicy pilnuje, żeby Haczyki nie stały w wąskich gardłach (np. jedyne przejście na piętro).

### 7.7 Pasywy postaci

| Ulepszenie | Działanie | Jakość |
|---|---|---|
| Mocne serce | +1 maks. serce (do 2 razy) | Rare |
| Lekkie stopy | +10% prędkości biegu (do 3 razy) | Common |
| Sprężyna | +1 kafel wysokości skoku (1 poziom; walidator Dzielnicy to uwzględnia, §4.2) | Rare |
| Łowczyni | +20% Pędzli za zabójstwa (do 2 razy) | Common |
| Zapas | można nosić o 1 Czosnek więcej | Rare |

### 7.8 Klątwy

- Pojawiają się w trójce jako osobny rodzaj karty (fioletowa ramka). **Kosztują 0 Pędzli** i dają nagrodę za utrudnienie.
- Działają **tylko na gracza, który je wybrał**, żeby nie karać drużyny.

| Klątwa | Utrudnienie | Nagroda |
|---|---|---|
| Krucha | −1 maks. serce | +50% Pędzli za zabójstwa |
| Bez czosnku | Dadi nie sprzedaje ci Czosnku przez 2 Fale | kolejne ulepszenie Legendary w trójce |
| Wampirzy magnes | wampiry wolą cię jako cel (+30% do „bliskości”) | ×2 Punktów za zabójstwa |
| Pośpiech | twoja Przerwa trwa 15 s, nie możesz klikać „Gotowe” | −30% cen u Sprzedawcy |

### 7.9 Hazard u Ulicznego artysty

- Cena losowania: 12 Pędzli *(balans)*, rośnie o 4 przy każdym losowaniu w tym samym meczu.
- Wynik *(balans)*:

  | Wynik | Szansa |
  |---|---|
  | **Puste płótno** (nic) | 30% |
  | **Bezużyteczne** (żart bez wpływu na grę, np. „Oddech pachnie fiołkami”, kapelusz z czosnku, pigment w kropki) | 20% |
  | Common / Rare | 38% |
  | Epic | 9% |
  | Legendary | 3% |

- Bezużyteczne są widoczne kosmetycznie do końca meczu. Pełna lista śmiesznych przedmiotów do napisania (dane, nie kod).
- Hazard nie daje Klątw.

---

## 8. Pędzle i Punkty

| Zdarzenie | Pędzle (zdobywa) | Punkty (drużyna) |
|---|---|---|
| Wampirek, Nietoperek | 1 (zabójca) | 10 |
| Wampir, Urzędnik, Topielec, Niewidek, Oświetleniowiec | 2 | 20 |
| Strażnik, Służby specjalne | 3 | 30 |
| Wampirza Mama | 5 | 50 |
| Elitarny | ×2 | ×2 |
| Boss | 20 (każdy żywy) | 500 × numer cyklu |
| Wskrzeszenie | 3 (każdy wskrzeszający) | 50 |
| Koniec Fali | 5 + nr Fali (każdy żywy, także powalony; bez wyłączonych) | 100 × nr Fali |
| Fala bez żadnego powalenia | – | +50% Punktów za Falę |

- „Zabójca” = gracz, którego atak zadał ostatnie trafienie. Bez asyst w pierwszej wersji.
- Pędzle meczu **zerują się po meczu** i nie trafiają do fabuły ani na konto.
- Ceny *(balans)*: Czosnek 8, Cebula 20, Zupa cebulowa 12.

---

## 9. Gracze między sobą

- **Bez friendly fire:** oddech, ząbki, Kołki, Zryw i ślad Czerwieni nie działają na graczy.
- **Podbicie:** gracz spadający na głowę innego gracza odbija się jak od wampira (wysokość jak przy Kołkach), bez obrażeń i bez Kołków. Poza tym gracze się przenikają. Podbicie **nie** odnawia ładunków Zrywu i Podskoku (inaczej łatwo wejść tam, gdzie wampiry nie sięgną).
- **Pingi i emotki:** koło wyboru (klawisz / przycisk pada / przycisk dotykowy):
  - pingi z markerem w świecie i na krawędzi ekranu: „Tutaj!”, „Pomocy!”, „Wampir!”, „Idę do sklepu”, „Gotowe”,
  - emotki (dymek z ikoną nad postacią): cztery ma każdy („Cześć!”, „Taniec”, „Dzięki!”, „Ups”), 50 kolejnych jest tylko w Losowaniu (§20).
  - Pingi są stałe (klawisze 1–5), a emotki na klawisze 6–9 gracz wybiera w Postaci, w zakładce Emotki. Wybór zapisuje się z Postacią. Emotkę, której konto nie ma, zastępuje w kole jedna z czterech podstawowych, a serwer meczów ją pomija.
- Limit: 3 pingi / 5 s na gracza (anty-spam). W Ustawieniach: „Wycisz pingi graczy”.

---

## 10. HUD i sterowanie

- **HUD gracza:** serca, Czosnek (i drugi przy „Zapasie”), Cebula, Pędzle, aktywne ulepszenia (ikony z poziomem), przełącznik oddech/ząbki.
- **HUD meczu:** „Fala n”, „zostało X”, w Przerwie licznik czasu i „Gotowe 2/4”.
- **Przyciski akcji na komputerze** (prawy dolny róg): Oddech / Broń, „Zmień na …” (Fale) albo „Zmień Broń” (Wyprawa), Zryw i Błękit / Zniknięcie. Na każdym jest przypisany klawisz, także po zmianie w ustawieniach. Stany: gotowy, wybrany atak (żółta ramka), odnawia się (sekundy na przyciemnionym tle), działa (niebieska ramka i sekundy), „Brak Czosnku” (czerwona ramka), jeszcze nie kupiony (szary, bez klawisza). Na ekranie dotykowym ich nie ma, bo tam są przyciski sterowania.
- **Ulepszenia** (Fale) i **Znaleziska** (Wyprawa) otwierają się przyciskiem jako przewijana lista: na komputerze w lewym dolnym rogu, na telefonie pod tabliczką gracza.
- **Współgracze:** lewy górny róg: nick, kolor obwódki, serca, stan (powalony z licznikiem / wyłączony / rozłączony). Mały czerwony plus na krawędzi ekranu wskazuje kierunek do powalonych.
- **Powiadomienia** pod tabliczką Fali: najwyżej 3 naraz. O powaleniu nie ma powiadomienia, bo widać je na liście drużyny i na pasku gracza. Podniesione Znaleziska (Wyprawa) są mniejsze i pokazują się po jednym: własne przed cudzymi, 2,8 s, a gdy czekają następne, 1,4 s (`src/fale/newsQueue.ts`). Cudze można ukryć, a listę drużyny zwinąć do samych numerów: Ustawienia → Gra.
- **Wygląd HUD-u** (makieta „Rangalok – Fale (UI multiplayer)”): wszystko na tabliczkach, ikony zamiast słów; ja i drużyna w lewym górnym rogu, Fala / Przerwa na środku u góry, Punkty, pingi i menu w prawym górnym, atak i Barwy w prawym dolnym. Każdy gracz ma numer i kolor: 1 żółty, 2 róż, 3 mięta, 4 pomarańcz.
- **Sterowanie dotykowe** (też w fabule): lewy kciuk – ◀ ▶; prawy – łuk akcji: Skok (największy, w rogu), Oddech obok, Interakcja nad Skokiem, Zryw i Błękit wyżej na łuku, „Zmień” przy ząbkach. Interakcja mówi, co zrobi: Kup, Losuj, Wskrześ (przytrzymaj, pasek postępu w przycisku), Postaw, Gotowe. Ping na prawej krawędzi na wysokości kciuka: przytrzymaj, przesuń kciuk, puść = wyślij. Na telefonie HUD w jednej linii u góry, „Gotowe” i „Pauza” w Przerwie w prawym górnym rogu. W Przerwie, gdy nie ma z czym wejść w Interakcję, przycisku nie ma: „Gotowe” i podpisana „Pauza” są u góry po prawej.
- **Pauza:** tylko w **Przerwie**, w solo i w multi. W trakcie Fali menu otwiera się nad grą, a mecz toczy się dalej.
  - Pauza zatrzymuje licznik Przerwy na serwerze i **blokuje wszystkie akcje**: ruch, zakupy, Interakcje, pingi i „Gotowe”. Otwarte okna sklepu są nieaktywne. Wszyscy widzą „Pauza – Lomdi#4821”.
  - Wznawia gracz, który zatrzymał, albo każdy inny po 15 s. Pauza kończy się sama po 2 min.
  - W multi każdy gracz może zatrzymać grę raz na Przerwę, żeby nikt jej nie przeciągał.
  - Pauza w meczu publicznym (Szybka gra) działa tak samo.
  - Czas pauzy nie wlicza się do czasu w Rankingu.
- **Muzyka i dźwięki:** w meczu muzyka gra tylko w **Przerwie** (do zakupów): przez ostatnie 15 s cichnie, a cisza znaczy, że Fala się zaczęła. W Poczekalni gra muzyka menu. Efekty jak w fabule: własne skoki, zionięcia i Zrywy od razu (z przewidywania), współgraczy tylko na ekranie. Pokonany wampir rozpryskuje się w Pigment, a jego dusza odlatuje.
- **Menu główne:** Fale otwiera kafelek **Multiplayer**, osobna część przed „Nową grą”. Tryb wybiera się na ekranie „Multiplayer” (§12.1).

---

## 11. Sieć i backend

### 11.1 Model

- **Serwer autorytatywny.** Serwer meczu liczy całą symulację: ruch i kolizje graczy, wampiry, ataki, ekonomię, Fale, wynik. Klient wysyła tylko **wejście** (klawisze/przyciski z numerem klatki), a dostaje **stan**.
- **Stały krok symulacji:** 60 Hz na serwerze; wysyłka stanu do klientów 20–30 Hz *(do testów)*.
- **Klient:**
  - **przewiduje własny ruch** (te same reguły fizyki), a po każdym stanie z serwera koryguje się (rekoncyliacja: cofa do potwierdzonego stanu i odtwarza niepotwierdzone wejścia),
  - innych graczy i wampiry pokazuje z **interpolacją** 70–240 ms w przeszłości, zależnie od łącza; snapshoty układa według numeru klatki serwera, a nie chwili dotarcia, więc nierówna sieć nie szarpie ruchem,
  - efekty natychmiastowe (animacja zionięcia, dźwięk) odpala od razu, ale trafienia i śmierci wampirów potwierdza serwer.
- **Kompensacja opóźnienia dla ataków:** serwer sprawdza trafienie zionięciem względem pozycji wampirów sprzed RTT/2 gracza (najwyżej 150 ms). Bez tego gracz z większym pingiem „spudłuje” w widoczne wampiry.
- **Kołki i podbicie** rozstrzyga serwer. Klient przewiduje odbicie własnej postaci; jeśli serwer nie potwierdzi, korekta.

### 11.2 Wspólny kod symulacji (wymaganie architektoniczne)

- Logika rozgrywki (fizyka, AI wampirów, ataki, Fale, ekonomia) musi działać **bez renderowania** w Node.js na serwerze i w przeglądarce w kliencie, z jednego źródła.
- To prawdopodobnie największa praca: obecny kod Poziomów trzeba rozdzielić na **symulację** (czyste dane i krok `step(state, inputs)`) i **prezentację** (sprite'y, shadery, dźwięk). Proponuję osobny ADR (np. `adr/0006-serwer-meczow-fale.md`) przed implementacją, z porównaniem: własny serwer na WebSocketach vs gotowy framework pokojów (np. Colyseus).
- Losowość tylko z ziarna meczu po stronie serwera (trójki ulepszeń, Hazard, wybór typów wampirów).

### 11.3 Usługi backendu

| Usługa | Odpowiada za | Stan |
|---|---|---|
| **Konta** | logowanie, nick + numer | istnieje (ADR 0004); dochodzi numer `#0000` |
| **Poczekalnie** | tworzenie, kody, skład, host, gotowość, publiczne wyszukiwanie | pamięć (np. Redis), krótkotrwały |
| **Serwer meczu** | symulacja meczu, 1 proces obsługuje wiele meczów | pamięć |
| **Obecność** | status znajomych (offline / w menu / w grze) | pamięć, heartbeat |
| **Znajomi** | zaproszenia do znajomych, lista, blokowanie | baza |
| **Wyniki i Ranking** | zapis meczu, tabele, statystyki konta | baza |
| **Kosmetyka** | projekty postaci, posiadane sprite'y | baza (przy koncie) |

### 11.4 Rozłączenie i powrót

- Rozłączony gracz ma **60 s** na powrót *(balans)*. W tym czasie jego postać jest **nieobecna**: znika z planszy (półprzezroczysta sylwetka w miejscu rozłączenia), wampiry jej nie celują, nie może zginąć, nie zbiera Pędzli za Fale.
- Powrót: klient po ponownym połączeniu dostaje pełny stan (także rozbite bloki i otwarte Strefy), a postać wraca w miejscu sylwetki z 1 s nietykalności. Jeśli rozłączenie zdarzyło się w powaleniu, wraca powalona z resztą licznika.
- Po 60 s gracz **opuszcza mecz** (jego Pędzle i ulepszenia przepadają; w Podsumowaniu „opuścił w Fali n”).
- Jeśli wszyscy pozostali są powaleni lub wyłączeni, a jedyny „stojący” jest nieobecny → koniec meczu (nieobecność nie przedłuża gry).
- Wszyscy rozłączeni naraz → serwer czeka 60 s (zminimalizowani 3 min), potem kończy mecz i zapisuje wynik.
- **Zminimalizowana gra na telefonie**: system usypia stronę, więc nie odpowiada ona na pingi. Strona mówi o tym serwerowi, zanim zaśnie (`minimised`), a on trzyma miejsce **3 min** *(balans)*: w meczu postać jest nieobecna jak po rozłączeniu, w Poczekalni miejsce ma napis „Zaraz wraca…”. Gdy grają tylko nieobecni, mecz stoi. Po powrocie strona daje staremu łączu 1,5 s na odpowiedź, potem łączy się od nowa. Na komputerze ukryta karta gra dalej, jak dotąd.
- **Poza meczem** (wybór trybu, Poczekalnia, Podsumowanie) strona łączy się ponownie sama i do skutku: co 0,5 s, potem coraz rzadziej, najwyżej co 5 s, a od razu, gdy wróci sieć. Telefon tuż po odblokowaniu zwykle jeszcze jej nie ma. „Łączę ponownie…” pojawia się dopiero po 0,7 s, a otwarte okna (np. kreator) zostają. Przycisk naciśnięty bez połączenia zadziała zaraz po powrocie. Do Poczekalni, której serwer już dla niej nie trzyma, strona wraca kodem; gdy jej nie ma, mówi „Tej Poczekalni już nie ma”. Serwer co 20 s pinguje też graczy poza Poczekalnią, bo nginx zamyka łącze po minucie ciszy.
- **Numery wejść** rosną przez cały czas działania strony, także po powrocie do meczu. Serwer przyjmuje tylko nowsze wejścia, więc liczenie od zera blokowało gracza, gdy spóźnione wejście starej sceny trafiło do nowej kolejki.
- **Martwe łącze** (np. telefon przełączył się z Wi-Fi na dane): serwer uznaje gniazdo za zerwane po 10 s ciszy, a strona po 4 s bez wiadomości sama łączy się ponownie. Nowe połączenie tego samego konta przejmuje miejsce od starego, nawet jeśli serwer nie zauważył jeszcze jego zamknięcia.
- Gdy powrót się nie uda, ekran „Nie udało się wrócić” ma przycisk **Połącz ponownie** (i „Wróć do Fal”).
- **Błąd serwera w meczu** zatrzymuje tylko ten mecz: bez wyniku w Rankingu i bez Klas (jego stan może być błędny), a drużyna wraca do Poczekalni z komunikatem „Mecz przerwał błąd serwera”. Inne mecze grają dalej. Serwer zapisuje w logu seed i krok, żeby test mógł odtworzyć mecz. Odrzucona ramka (za duża, zepsuta) zamyka tylko gniazdo tego gracza, a w meczu ma on zwykłą minutę na powrót.

### 11.5 Wiadomości (szkic protokołu)

| Kierunek | Wiadomość | Zawartość |
|---|---|---|
| K → S | `input` | numer klatki, przyciski, kierunek |
| K → S | `interact` / `buy` / `reroll` / `gamble` / `ready` / `ping` / `emote` | id i parametry |
| S → K | `snapshot` | numer klatki, ostatnie potwierdzone wejście gracza, pozycje i stany obiektów (delta) |
| S → K | `event` | zdarzenia jednorazowe: zabójstwo, powalenie, zakup, rozbicie bloku i otwarcie Strefy, start Fali, koniec meczu |
| S → K | `shop` | prywatna trójka gracza, ceny |
| S ↔ K | `hello` / `resume` | wersja protokołu, token sesji meczu |

- **Wersja protokołu** w `hello`: niezgodny klient dostaje „Zaktualizuj grę” zamiast błędu w trakcie meczu.

---

## 12. Poczekalnia i dołączanie

### 12.1 Poczekalnia

- **„Multiplayer”** w menu otwiera wybór trybu: kafelki **Fale** i **Wyprawa** z krótkim opisem, obok profil gracza (postać, najlepszy wynik, Klasa) i skrót Rankingu (tylko na szerokim ekranie). Tła kafelków to widoki Haweli i Pałacu (`public/assets/modes/`), z `tools/level-render.mjs`. Niżej kod Poczekalni z „Dołącz”, **Szybka gra** i **Utwórz Poczekalnię**; w nagłówku **Ranking** i Znajomi.
- **Utwórz Poczekalnię:** gracz zostaje hostem; Poczekalnia dostaje **kod 6 znaków** bez mylących znaków (bez 0/O, 1/I/L), np. `K7Q-3MX`. Kod ważny, dopóki Poczekalnia istnieje.
- Ustawienia hosta: tryb, Dzielnica, **Publiczna / Prywatna**. Dzielnice mają obrazki `public/districts/<id>.png`, które robi `node tools/level-render.mjs <id> --district --picture`; na telefonie wybiera się je w oknie „Gdzie gracie?”.
- Widok: 6 miejsc z postaciami graczy, nickami i Klasami; puste miejsce to „Zaproś”. Naciśnięcie własnej postaci otwiera kreator, „Klasa” wybór Klasy (§17), a potem „Gotowe”. Host ma „Start”, aktywny, gdy wszyscy gotowi (albo gdy jest sam).
- Host wychodzi → hostem zostaje najdłużej obecny gracz.
- Host może wyrzucić gracza (przed startem).
- **W trakcie meczu** do prywatnej Poczekalni nikt nie wejdzie, a do publicznej tak (§12.3). Po meczu „Zagraj ponownie” wraca do tej samej Poczekalni.

### 12.2 Szybka gra (publiczne wyszukiwanie)

- Dołącza do publicznej Poczekalni tego samego trybu, która jeszcze nie wystartowała i ma wolne miejsce. W Falach najpierw szuka wybranej Dzielnicy, potem dowolnej innej; przy równych szansach wygrywa najpełniejsza. Gdy brak – tworzy nową publiczną.
- W publicznej Poczekalni: jeśli są ≥ 2 osoby i wszyscy gotowi, start po 10 s odliczania nawet bez hosta (żeby nikt nie blokował).
- Publiczne mecze liczą się do Rankingu tak samo.

---

### 12.3 Lista gier i dołączanie w trakcie

Ustalenia z 1.01.2027, wspólne dla Fal i Wyprawy.

- **Lista gier** (przycisk na ekranie „Multiplayer”) pokazuje publiczne Poczekalnie i trwające publiczne gry: miejsce, skład, Falę albo Krainę. Odświeża się co 3 s. Z listy albo kodem można wejść wszędzie tam, gdzie jest wolne miejsce. Szybka gra nadal wybiera tylko Poczekalnie przed startem.
- **Poczekalnia od bota:** gdy ktoś woła o ekipę na Discordzie, serwer otwiera pustą publiczną Poczekalnię, a bot podaje jej kod i link (`?poczekalnia=K7Q3MX`). Jeśli jest już otwarta publiczna Poczekalnia tego trybu z wolnym miejscem, bot podaje jej kod. Hostem zostaje pierwsza osoba, która wejdzie.
- **5 minut:** pusta Poczekalnia od bota zamyka się po 5 minutach. Gdy ktoś wejdzie, czas przestaje płynąć, a gdy wyjdzie ostatnia osoba, liczy się od nowa. Zmieniona na prywatną znika od razu, gdy opustoszeje, tak samo jak założona przez gracza.
- **Wejście w trakcie:** w Falach w najbliższej Przerwie (do tego czasu gracz ogląda mecz; Przerwa potrwa wtedy jeszcze co najmniej 15 s), w Wyprawie od razu obok drużyny, z chwilą nietykalności. Kto tylko czekał na wejście, nie podtrzymuje przegranej gry i nie trafia do wyniku.
- **Wyrównanie** *(balans)*: połowa średniej drużyny. W Falach Pędzle warte połowy średnio zarobionych, w Wyprawie losowe Znaleziska do połowy średniej liczby. Liczby są w `LATE` (`src/config/gameplay.ts`).
- **Powrót:** kto wyszedł na dobre, może wrócić na swoje miejsce ze swoimi statystykami. W Falach traci Ulepszenia i dostaje wyrównanie, w Wyprawie zachowuje Znaleziska. Kto wyszedł z Wyprawy powalony, wraca dopiero w następnej Krainie.
- **Wynik** liczy się w Rankingu dla największej liczby graczy, którzy grali naraz. Kromki, Osiągnięcia i Klasy gracz dostaje tylko za Fale i Krainy, w których grał.
- W trakcie gry nie da się nikogo wyrzucić. Kto chce grać tylko ze znajomymi, zakłada prywatną Poczekalnię.

## 13. Znajomi

- **Identyfikator:** nick + 4 cyfry, np. `Lomdi#4821`. Numer nadaje serwer przy tworzeniu nicku; para nick+numer jest unikalna. Ten format widać w Koncie i na liście znajomych.
- **Dodawanie:**
  - wpisanie `nick#numer` → zaproszenie, które druga strona przyjmuje albo odrzuca,
  - przycisk „Dodaj do znajomych” przy współgraczach w Podsumowaniu meczu; przy znajomym jest „Jesteście znajomymi”, przy zaproszonym „Zaproszenie wysłane”, a gdy sam zaprosił – „Przyjmij zaproszenie”,
  - ponowne zaproszenie znajomego albo kogoś, kto jeszcze nie odpowiedział, serwer odrzuca i strona mówi, dlaczego.
- **Lista znajomych:** nowa ikona w prawym górnym rogu (obok Konta). Panel z boku nad Pokojem:
  - sekcje: Zaproszenia (przychodzące / wysłane), Znajomi,
  - przy znajomym **status**: *offline*, *w menu*, *w grze* (bez szczegółów, czy to fabuła czy Fale),
  - akcje: „Zaproś” (gdy ja mam Poczekalnię, a znajomy jest online), „Usuń”, „Zablokuj”,
  - okno „Zaproś” w Poczekalni odświeża się samo co 5 s (w oknie „Znajomi” statusy też); znajomych offline pokazuje bez przycisku,
  - strona mówi serwerowi, gdzie jest gracz, co 30 s (w menu co 5 s), a po nieudanej próbie, wybudzeniu telefonu lub powrocie sieci od razu albo do 5 s; po 75 s ciszy gracz jest offline.
- **Zaproszenie do gry:** znajomy dostaje powiadomienie (toast) „Lomdi#4821 zaprasza do Fal” z „Dołącz” / „Odrzuć”. Ważne 2 min. Gdy znajomy jest w meczu lub w Scence, powiadomienie czeka do powrotu do menu. „Dołącz” = wejście do Poczekalni z kodem.
- Zapraszać może każdy członek Poczekalni.
- Limit 100 znajomych. Zablokowany gracz nie może zaprosić ani wysłać zaproszenia do znajomych.
- Ustawienia → Konto: „Pokazuj mój status znajomym” (wł./wył.).

---

## 14. Ranking i statystyki

### 14.1 Ranking

- Wpis Rankingu = **drużyna z jednego meczu**: nicki i postacie (zrzut projektu z chwili meczu), Dzielnica, liczba graczy, osiągnięta Fala, czas do końca ostatniej ukończonej Fali, Punkty, data.
- **Dwie tabele:**
  1. **Fala:** najwyższa ukończona Fala; remis rozstrzyga krótszy czas.
  2. **Punkty:** suma Punktów meczu (§8).
- **Podział:** Dzielnica × liczba graczy (1–6). Na start: 1 Dzielnica × 6 × 2 tabele = 12 tabel.
- Liczba graczy wpisu = **najwięcej graczy naraz w meczu** (gracz, który odszedł, nie obniża kategorii).
- Wygląd: tabela, którą sortuje się nagłówkami „Fala” i „Punkty” (w Wyprawie „Krainy” i „Czas”). Na telefonie Dzielnica jest listą rozwijaną, a przewija się sama tabela.
- Widok: top 100 + własny najlepszy wpis z pozycją. Każdy wynik drużyny to osobny wpis, więc gracz może wystąpić kilka razy z różnymi składami. **Ten sam skład** (te same konta w tej samej Dzielnicy i kategorii) ma w tabeli tylko swój najlepszy wynik.
- Wynik liczy i zapisuje **wyłącznie serwer meczu**, więc klient nie może go podrobić.
- Zmiana balansu (np. nowe Fale 1–20) może wymagać **sezonu** Rankingu; pole `balanceVersion` we wpisie od początku, sezony później.

### 14.2 Statystyki konta

W Koncie nowa zakładka **„Fale”**: rozegrane mecze, najlepsza Fala (wg liczby graczy), suma zabójstw, wskrzeszeń, powaleń, ulubione ulepszenie.

---

## 15. Nagrody poza meczem i Osiągnięcia

### 15.1 Kamienie milowe

Za **pierwsze** osiągnięcie Fali (w dowolnym składzie):

| Fala | Nagroda *(propozycja)* |
|---|---|
| 10 | sprite „Lomdi w stroju bazarowym” |
| 15 | Obraz do Pokoju (osobna pula „Oblężenie”, np. 5 Obrazów) |
| 20 | sprite „Zamaskowana Wampirzyca” |
| 25 | Wystrój: „Wieniec czosnku nad drzwiami” |
| 30 | sprite Trytytki bez maski (tylko gdy gracz obejrzał `unmask` w fabule; inaczej później) |

Nagrody należą do konta (jak Pokój) i zostają po Nowej grze.

*Wykonane:* „osiągnięcie Fali” liczy się jako jej **przetrwanie** (pokonanie). Postacie: „Lomdi w stroju bazarowym” (10), „Zamaskowana Wampirzyca” (20), „Trytytka bez maski” (30, widoczna dopiero po Scence `R2-4-05` z `unmask`). Pula Oblężenie ma 5 Obrazów: pierwszy za pierwsze przetrwanie Fali 15, każdy następny mecz, w którym przetrwano Falę 15, daje kolejny, póki pula się nie wyczerpie. Nagrody wylicza klient ze statystyk konta (`/api/fale/stats`) po meczu i przy starcie, więc dochodzą też na innym urządzeniu.

### 15.2 Osiągnięcia Fal *(propozycje nazw)*

| Osiągnięcie | Warunek |
|---|---|
| Pierwsza zmiana | Przetrwaj Falę 5 |
| Bazarowa straż | Przetrwaj Falę 20 |
| Anioł stróż | Wskrześ 50 graczy (łącznie) |
| Samotna wilczyca | Przetrwaj Falę 15 solo |
| Szczęśliwy los *(dawniej Hazardzistka, §17.4)* | Wylosuj Legendary u Ulicznego artysty |
| Niewidzialna ręka | Wskrześ gracza pod Zniknięciem, gdy obok są 3 wampiry |
| Puste płótno | Wylosuj „nic” 3 razy w jednym meczu |
| Na krawędzi | Wstań z Cebuli 5 razy w jednym meczu |
| Przeklęta | Ukończ Falę 15 z 3 Klątwami |
| Cała czwórka | Przetrwaj Falę 10 w co najmniej 4 osoby bez wyłączenia nikogo |
| Dzielnica bez tajemnic | Otwórz wszystkie Strefy przed Falą 10 |
| Za zamkniętymi drzwiami | Przetrwaj Falę 15, nie otwierając żadnej Strefy |

---

## 16. Słowniczek do `CONTEXT.md`

Nowa sekcja **„### Fale”**:

- **Fale**: tryb wieloosobowy (1–6 graczy online), w którym drużyna broni się w Dzielnicy przed coraz trudniejszymi Falami wampirów. _Avoid_: Tryb Fal, survival, zombies (bo **Tryb** = trudność).
- **Fala**: jedna runda Fal; kończy się, gdy wszystkie jej wampiry są pokonane. (To samo słowo co w Pochodzie z Rozdziału II: zestaw wampirów z punktami wejścia.)
- **Dzielnica**: zamknięty obszar gry w Falach, np. Bazar. _Avoid_: Mapa, plansza, Poziom.
- **Punkt wejścia**: miejsce w Dzielnicy, z którego wychodzą wampiry; działa tylko w otwartej Strefie. _Avoid_: Spawn.
- **Strefa**: część Dzielnicy oddzielona Szarymi blokami; otwiera się po rozbiciu bloku Zrywem. _Avoid_: Pokój (to Pokój Lomdi w menu), sektor.
- **Szary blok**: (hasło ogólne, jeśli go jeszcze nie ma) blok Terenu, który rozbija tylko Zryw. W Falach dzieli Dzielnicę na Strefy.
- **Przerwa**: czas między Falami, kiedy działają NPC i sklep.
- **Powalenie**: stan gracza po utracie ostatniego serca; czeka 30 s na Wskrzeszenie.
- **Wskrzeszenie**: podniesienie powalonego gracza przez przytrzymanie Interakcji. _Avoid_: Revive.
- **Wyłączenie**: koniec gry gracza do następnej Przerwy, gdy nikt go nie wskrzesił.
- **Manekin**: wspólny szkielet postaci w Falach, kolorowany strefami.
- **Postać gracza**: Manekin z kolorami gracza albo gotowy sprite. _Avoid_: Awatar (to obrazek w Koncie).
- **Zniknięcie** (roboczo): moc Błękitu – 2 s niewidzialności i nietykalności; w Falach od razu, w fabule od Rozdziału III.
- **Ulepszenie**: zakup w meczu Fal zmieniający zdolności gracza do końca meczu.
- **Klątwa**: darmowe Ulepszenie z utrudnieniem i nagrodą.
- **Hazard**: losowanie Ulepszenia u Ulicznego artysty.
- **Pomocnik**: Wianek albo Lampka postawiona na Haczyku w Dzielnicy.
- **Poczekalnia**: miejsce zbierania drużyny przed meczem, z kodem. _Avoid_: Lobby.
- **Ranking**: tabele najlepszych wyników Fal. _Avoid_: Leaderboard.
- **Znajomy**: inne konto dodane przez `nick#numer`.
- **Klasa**, **Podstawowa**, **Medyk**, **Tank**, **Hazardzista**, **Fanatyk czosnku**, **Łasuch**, **Akcesorium**: hasła w `CONTEXT.md`, zasady w §17.

---

## 17. Klasy postaci

Klasa daje graczowi zaletę kosztem innych statystyk. Punktem odniesienia jest **Podstawowa**, czyli postać sprzed wprowadzenia Klas.

### 17.1 Klasy

| Statystyka | Podstawowa | Medyk | Tank | Hazardzista | Fanatyk czosnku |
|---|---|---|---|---|---|
| Prędkość biegu | 130 px/s | **+25%** | **−30%** | – | – |
| Wysokość skoku | 3,9 kafla | – | – | – | **−15%** |
| Zasięg oddechu | 44 px | **−50%** | – | – | **−25%** |
| Czas trwania oddechu | 1 s | – | – | – | – |
| Cooldown oddechu | 3 s | **5 s** | – | – | **2 s** |
| Tempo wskrzeszania | ×1 (3 s) | **×2 (1,5 s)** | – | – | – |
| Serca na starcie i maks. | 3 | – | **5** | – | – |
| Najwięcej Czosnków | 1 | – | – | – | **2** |
| Ceny (§17.3) | – | – | – | **losy −50%, karty Sovereigna +25%** | – |

- „–” znaczy: jak Podstawowa. Wszystkie liczby to *(balans)*.
- −15% skoku dotyczy **wysokości**, nie prędkości wybicia.
- Szósta Klasa, Łasuch, zmienia tylko zakupy: §19.3.
- Każda Klasa zaczyna Mecz z 1 Czosnkiem. Trafienie zabiera Fanatykowi jeden Czosnek, jak każdemu.
- **Ząbki czosnku (§7.4) są takie same dla wszystkich.** Klasa zmienia tylko oddech, tak jak Ulepszenia oddechu.

**Zasada dostępności.** Każda Klasa, bez Ulepszeń i bez podbicia od kolegi, musi dojść wszędzie tam, gdzie Podstawowa. Sprężyna i Lekkie stopy wypadają losowo, więc nie można na nie liczyć. Stąd granice: już przy −20% skoku gracz nie wejdzie na półki co 3 kafle, a przy −50% prędkości nie przejdzie całego Bazaru. Pilnuje tego `npm run validate`: każda Klasa musi skakać co najmniej tak jak wampir (3 kafle w górę, 4 kolumny w bok). Walidator Dzielnicy wymaga, żeby wampiry doszły wszędzie i z powrotem (§4.2), więc taka Klasa też dojdzie wszędzie, na każdej mapie.

### 17.2 Klasa a Ulepszenia

- **Procenty się dodają**, liczone od wartości Podstawowej: Tank z Lekkimi stopami III ma −30% + 30% = 100% prędkości, a Medyk z Dalej III ma −50% + 75% = 125% zasięgu. Każde Ulepszenie daje więc każdej Klasie tyle samo.
- **Cooldown oddechu to wyjątek:** Klasa ustala bazę, a „Oddech jak smok” skraca ją o 20% na poziom. Na poziomie III: Podstawowa 1,2 s, Medyk 2 s, Fanatyk 0,8 s. Przy dodawaniu Fanatyk miałby 0,2 s, czyli prawie ciągłe zionięcie.
- **Ulepszenie o tym samym efekcie co Klasa sumuje się z nią:**

  | Klasa | Ulepszenie | Razem |
  |---|---|---|
  | Medyk | Szybkie ręce | ×3 (1 s) |
  | Fanatyk czosnku | Zapas | 3 Czosnki |
  | Tank | Mocne serce II | 7 serc |

- Karty dostają opisy prawdziwe dla każdej Klasy: Zapas „Nosisz o 1 Czosnek więcej.”, Szybkie ręce „Wskrzeszasz szybciej: +100% tempa.”

### 17.3 Ceny Hazardzisty

| Cena | Podstawowa | Hazardzista |
|---|---|---|
| Los u Ulicznego artysty | 12, 16, 20, 24… | 6, 8, 10, 12… |
| Karty Sovereigna (Common / Rare / Epic / Legendary) | 20 / 40 / 80 / 150 | 25 / 50 / 100 / 188 |
| Czerwień I (stała oferta), przelosowanie, Dadi, Hulia | – | bez zmian |

- Czerwień I jest bez dopłaty, bo artysta zwykle stoi za Szarymi blokami: dopiero ona daje dostęp do zalety tej Klasy.
- „Pośpiech” (§7.8) sumuje się z dopłatą: +25% − 30% = −5%. Czerwień I ma u niego zwykłe −30%.

### 17.4 Odblokowanie

Podstawowa jest dostępna od razu. Pozostałe odblokowuje się raz na konto, spełniając warunek **w jednym Meczu**:

| Klasa | Warunek |
|---|---|
| Medyk | Wskrześ innych graczy 2 razy. |
| Tank | Przyjmij 10 trafień (także tych, które zabierają Czosnek). |
| Hazardzista | Wylosuj 3 razy puste płótno albo coś bezużytecznego (powtórki się liczą). |
| Fanatyk czosnku | Kup u Dadi 5 Czosnków. |
| Łasuch | Kup u Pana Stanisława 3 Posiłki. |

- Liczy i zapisuje serwer po Meczu, tak samo jak Osiągnięcia Fal (§15.2). Wcześniejsze Mecze się nie liczą.
- Medyka nie da się odblokować solo.
- Zablokowaną Klasę widać w wyborze razem z warunkiem.
- Konto admina ma od razu wszystkie Klasy, do prób. Nic się przy tym nie zapisuje: po odebraniu roli zostają tylko te zdobyte w Meczach.
- Osiągnięcie „Hazardzistka” (`faleGambler`) zmienia tytuł na **„Szczęśliwy los”**, żeby nie myliło się z Klasą. Identyfikator zostaje, więc nikt go nie traci.

### 17.5 Wybór

- W Poczekalni, do startu Meczu; potem Klasa jest stała do końca Meczu.
- Niezależnie od Postaci gracza (§2): każdy wygląd może mieć każdą Klasę.
- Klasy mogą się powtarzać w drużynie.
- Gra pamięta ostatni wybór; bez wyboru gra się Podstawową.
- Serwer sprawdza, czy konto ma wybraną Klasę odblokowaną.
- Ikona Klasy jest przy nicku w Poczekalni i w Meczu.
- Ranking się nie zmienia: ta sama wersja balansu, jedna tabela, bez Klas przy wynikach.

### 17.6 Akcesoria

| Klasa | Akcesorium |
|---|---|
| Podstawowa | brak |
| Medyk | apteczka (teczka z krzyżem) |
| Tank | tarcza |
| Hazardzista | as w ręce |
| Fanatyk czosnku | wianek czosnku na szyi |
| Łasuch | śliniak i widelec |
| Szermierz (tylko Wyprawa) | kapelusz z piórem |

- Nakładka na sprite: osobny arkusz na Klasę z tymi samymi 12 klatkami 32×32 co Manekin. Pasuje do Manekina i gotowych sprite'ów i nie zależy od kolorów gracza.
- Nakładka robi to samo co postać: odwraca się z nią, szarzeje przy Powaleniu i blednie przy Zniknięciu.

### 17.7 Kolejność prac

1. Dane Klas i statystyki w symulacji (§17.1–17.3), z testami; nowe opisy dwóch kart. - Done
2. Walidacja: zasada dostępności dla każdej Klasy i limit prędkości gracza podniesiony z 1,3 do 1,55 (Medyk z Lekkimi stopami III). Bazar i Dybuk przechodzą obecne reguły także przy 1,55. - Done
3. Odblokowania i zmiana tytułu Osiągnięcia (§17.4). - Done
4. Wybór w Poczekalni, protokół i ikony (§17.5). - Done
5. Akcesoria (§17.6). - Done
6. Próba na telefonie, w tym HUD z 7 sercami i 3 Czosnkami. - Done (emulacja Pixela 7 w Chromium; na prawdziwym telefonie jeszcze nie)

### 17.8 Do obserwacji w testach

- **Fanatyk czosnku może być za mocny.** Krótszy cooldown prawie wyrównuje mniejszy zasięg, −15% skoku nie odcina żadnej półki, a drugi Czosnek dostaje za darmo.
- **Medyk solo** nie ma kogo wskrzeszać, więc zostaje mu tylko prędkość.

---

## 18. Dane do balansu

Serwer meczów po każdym Meczu zapisuje anonimowe liczby. Ogląda je admin w panelu, w zakładce **Balans**, i może je pobrać jako JSON. - Done

**Co się zapisuje**

- **O Meczu:** Dzielnica, liczba graczy, ostatnia pokonana Fala, Fala, w której Mecz się skończył, czas w minutach.
- **O graczu:** Klasa, trafienia (w której Fali, kto trafił, czy zabrał Czosnek czy serce, czy skończyło się Powaleniem), Czosnki zabrane światłem Oświetleniowca, Powalenia, Wyłączenia, Wskrzeszenia, zabójstwa, oddechy w trakcie Fali i ile z nich trafiło, zdobyte Pędzle, kupione Czosnki, Cebule i Zupy, losowania u artysty, Ulepszenia na koniec, Fala wyjścia przed końcem.
- **O bossie** (od 31.12.2026): kto przyszedł w której Fali, ile sekund trwała walka (puste, gdy drużyna przegrała) i ile było w niej Powaleń. Panel pokazuje to w tabeli „Bossowie”.
- **Kto trafił:** typ wampira, boss z imienia, Teczka Urzędnika albo Terpentyna. Teczka rzucona przez bossa liczy się jako boss.

- **Celność oddechu:** część oddechów, które choć jednemu wampirowi coś zrobiły: pokonały go, zraniły albo zbiły pancerz. Trafienie kilku naraz to dalej jeden celny oddech. Spłoszenie wampira, zdmuchnięcie Teczki i zionięcie na Służby specjalne bez „Przez maskę” to pudło. Oddechy w Przerwie, Ząbki i Chmura się nie liczą.

**Anonimowość**

- Bez konta, nicku, kodu Poczekalni i dokładnej godziny: zostaje tylko tydzień (data poniedziałku). Gracze są w losowej kolejności, a wpis ma losowy klucz, żeby nie dało się go zestawić z Rankingiem po kolejności.
- Ranking (§14) osobno trzyma nicki, Falę i czas. Gdy w tygodniu zagrano mało Meczów, osoba z dostępem do bazy może się domyślić, który to był.

**Wersja liczb.** Każdy wpis ma skrót liczb, od których zależy Mecz (stałe z `config/gameplay.ts` używane przez symulację, Ulepszenia, Fale). Liczby samej fabuły i teksty się nie liczą. Zmiana którejkolwiek z tych liczb zaczyna nową wersję, więc panel nie miesza Meczów sprzed zmiany balansu i po niej. Nie zależy to od `BALANCE_VERSION` Rankingu. Zmiana mapy Dzielnicy nie zaczyna nowej wersji.

**Jak czytać.** Trafienia i reszta są w przeliczeniu na jedną rozegraną Falę gracza, bo dłuższy Mecz to więcej trafień. Późniejsze Fale są trudniejsze, więc Klasę, która dochodzi dalej, trafia się też częściej: trzeba patrzeć razem na średnią Falę. Przy kilku Meczach różnice to przypadek.

Mecz, w którym nie zaczęła się żadna Fala, nie jest zapisywany.

Mecz przerwany błędem gry albo restartem serwera (np. przy wdrożeniu) zapisuje się od 31.12.2026 z oznaczeniem powodu. Panel podaje liczbę takich Meczów, ale nie wlicza ich do tabel; do Rankingu i statystyk kont nie trafiają. Nagłe zabicie procesu dalej gubi trwające Mecze.

---

## 19. Pan Stanisław i Posiłki

Uzgodnione i wykonane 2026-12-26 (protokół 12: strona i serwer meczów wychodzą razem).

### 19.1 Zasady

- **Pan Stanisław** to piąty NPC Przerwy, z własnym Stanowiskiem. Nie musi stać w Strefie startowej: na Bazarze stoi na Kramach, w Dybuku w Barze, w Haweli w Kuchni.
- Losowanie wygląda jak Hazard u Ulicznego artysty (§7.9), ale zawsze daje Posiłek: bez pustych płócien i rzeczy bezużytecznych.
- **Cena: 10 Pędzli**, stała, bez wzrostu *(balans)*.
- **Jedno losowanie na Przerwę** na gracza (Łasuch: 5, §19.3).
- Najpierw losuje się jakość z szansami 60 / 25 / 11 / 4%, taką samą w każdej Fali *(balans)*, potem Posiłek, każdy z równą szansą. Średnio Posiłek działa 1,6 Fali.

  | Jakość | Ile Fal |
  |---|---|
  | Zwykłe | 1 |
  | Rzadkie | 2 |
  | Epickie | 3 |
  | Legendarne | 5 |

- Posiłek działa od zakupu. Pierwszą liczoną Falą jest najbliższa, a kończy się razem z ostatnią. Czas biegnie też graczowi powalonemu i wyłączonemu.
- Różne Posiłki działają naraz. **Ten sam** wylosowany znowu dodaje swoje Fale do pozostałych, a efekt się nie zwiększa.
- **Hulia się obraża:** po Posiłku nie sprzedaje temu graczowi do końca tej i przez całą następną Przerwę. Liczy się kolejność: przed Posiłkiem można u niej kupić w tej samej Przerwie. Innych graczy to nie dotyczy.

### 19.2 Posiłki *(balans)*

| Posiłek | Działanie | Uwagi |
|---|---|---|
| Rosół | +25% prędkości biegu | Dodaje się do Klasy i Lekkich stóp (§17.2). |
| Kulki ziemniaczane z rybą | 20% szans na uniknięcie trafienia | Jeden rzut na trafienie: po uniku gracz ma zwykłą 1 s nietykalności. Działa na wampiry, bossów i Teczki, nie na Terpentynę. |
| Kotlet schabowy | +1 serce | Jak Mocne serce: maksimum i od razu jedno serce. Na koniec maksimum wraca, a gracz nie spada poniżej 1 serca. |
| Pierogi ruskie | +100% tempa wskrzeszania | Jak Szybkie ręce, sumuje się z nimi. Nie wypadają w Meczu solo. |
| Gulasz | +40% zasięgu oddechu | Dodaje się do Klasy i „Dalej”. Nie zmienia Ząbków. |
| Kurczak | +50% wysokości skoku | Wysokości, nie prędkości wybicia (§17.1). |

- `PLAYER_LIMITS` musi uwzględnić Rosół i Kurczaka. Próba z +40% biegu i +50% skoku: Bazar, Dybuk i Haweli przechodzą walidację bez zmian w mapach.
- Wyprawa używa tego samego limitu prędkości dla Lekkich stóp, więc musi zostać przy obecnym 1,55.

### 19.3 Klasa Łasuch

| | |
|---|---|
| Zaleta | do 5 Posiłków w jednej Przerwie |
| Wady | karty Sovereigna +50% (Common / Rare / Epic / Legendary: 30 / 60 / 120 / 225); Hulia nigdy nic nie sprzedaje |
| Odblokowanie | kup u Pana Stanisława 3 Posiłki w jednym Meczu |

- Czerwień I i przelosowanie bez dopłaty, jak u Hazardzisty (§17.3).
- **Tylko w Falach.** W Poczekalni Wyprawy Klasa jest zablokowana z wyjaśnieniem; kto ją miał wybraną, gra tam Podstawową.
- **Akcesorium:** śliniak w czerwoną kratę i widelec w ręce.
- Wcześniejsza nazwa robocza: Student.

### 19.4 Poprawki z tej samej partii

- **Nietoperki** szukają drogi przez wolną przestrzeń, zamiast lecieć prosto i ślizgać się po ścianach. W próbie z nieruchomym graczem w Strefie startowej nie doleciały w 2 z 24 przypadków na Bazarze, 8 z 24 na Dybuku i 9 z 18 w Haweli.
- **Ostatni wampir Fali** ma znacznik nad sobą, a poza ekranem strzałkę na krawędzi. Wampirki Mamy i bossa się nie liczą, jak w „zostało X”.
- **Koło pingów na telefonie:** pola nie nachodzą na siebie, także wybrane, które rośnie o 14%.

### 19.5 Odrzucone

- **Nóż do czosnku dla Medyka.** W Falach prawie każdy wampir ma jedno trafienie, więc nóż z Wyprawy byłby dużo mocniejszy od oddechu, a około 40% kart Sovereigna nie działałoby na Medyka. Medyk zostaje bez zmian.

---

## 20. Kromki chleba, Skiny i emotki

Dodane 2026-12-31 (protokół 15, tabela `skins`). Obowiązuje w Falach i w Wyprawie. Liczby są w `src/config/bread.ts` *(balans)*.

### 20.1 Zarabianie

| Tryb | Za co | Kromki |
|---|---|---|
| Fale | każda przetrwana Fala | 5 |
| Fale | Fala bossa (co 10.) dodatkowo | 15 |
| Wyprawa | ukończona Kraina | 10 |
| Wyprawa | każde 20 pokonanych wampirów drużyny, najwyżej 10 Kromek | 1 |
| Wyprawa | zwycięstwo | 20 |

- Przykłady: Fala 6 daje 30, Fala 10 daje 65, Fala 20 daje 130, wygrana Wyprawa 70. Podniesione 2027-01-01 (było 1 i 10): mecz Fal dawał ok. 0,7 Kromki na minutę, a Wyprawa ok. 3.
- Kto został do końca, dostaje co najmniej 1. Kto wyszedł, ma tylko Fale do tej, w której wyszedł, albo Krainy ukończone razem z drużyną.
- Kromki zapisuje serwer meczów w jednej transakcji z wynikiem. Mecz przerwany błędem albo niezapisany ich nie daje.

### 20.2 Skiny

| Jakość | Cena | W Sklepie | Tylko z Losowania |
|---|---|---|---|
| Rzadki | 120 | Marian Hydraulik, Harry Portier, Środa Adamska, Indyk Jones, Homar Simson, Milionek, Janusz Brawo | Naruciak Uzumakaron, Łysajtama |
| Epicki | 300 | Eman Hunter, Czarodziejka z Chałwy, Monki D. Bufet, Kanciasty Bób, Bzyk Astralny | Gerard z Rybii, Elza z Lodówki, Tandyr Komoda, Książę Wegeta |
| Legendarny | 800 | Lord Wiader, Ogrek Kiszony | Son Czosnku, Gandolf Kolorowy, Pikaczosnek, Totolotek |

Skin zmienia tylko wygląd. Arkusze rysuje `tools/skins.mjs` na 12 klatkach Manekina, więc Akcesoria Klas pasują bez zmian. Nowy Skin to wpis w `READY` (`src/sim/looks.ts`) i rysunek w tym narzędziu.

### 20.3 Losowanie

- Kosztuje 60. Szanse są pokazane na ekranie: emotka 70%, Skin rzadki 20%, epicki 8%, legendarny 2%.
- Losuje się rodzaj, potem emotkę albo Skin tej jakości, których konto nie ma (Skiny także z tych do kupienia). Gdy konto ma już wszystkie z tego rodzaju, wraca 30 Kromek.
- Wynik pokazuje taśma jak w Losie z płótna (§7.9, `src/fale/reel.ts`), 4,5 s z przyciskiem „Pomiń”. Obrazki na niej są losowane według prawdziwych szans.
- Emotek nie można kupić. Ikony rysuje `tools/emotes.mjs`; nowa emotka to wpis w `EXTRA_EMOTES` (`src/sim/signals.ts`) i rysunek w tym narzędziu.
- Kto ma wszystkie Skiny i emotki, nie może losować.

### 20.4 Bezpieczeństwo

Kromki, Skiny i emotki są w osobnej tabeli, a nie w stanie konta, bo stan zapisuje strona. Kupno i Losowanie liczy API (`GET /api/skins`, `POST /api/skins/buy`, `POST /api/skins/draw`), a serwer meczów sprawdza w tej tabeli, czy konto może grać danym Skinem i pokazać daną emotkę. Konto testowe (`server/tester.ts`) dostaje dopełnienie do 5000 Kromek.

---

## Kolejność prac (propozycja)

1. **ADR serwera meczów** i wydzielenie symulacji od prezentacji (§11.2). Bez tego reszta nie ruszy. - Done
2. Dzielnica w edytorze: nowe obiekty, graf nawigacji, walidator dostępności, Strefy i Szare bloki z walidacją szczelności (§4). - Done
3. Serwer meczu **solo**: Fale 1–10 z JSON, wybór celu i ucieczka (§5), serca, Czosnek, koniec meczu (§1, §3). - Done
4. **Multi 2–4:** przewidywanie i rekoncyliacja, interpolacja, Poczekalnia z kodem (§11, §12.1). Testy z symulowanym pingiem 150 ms i 2% utraty pakietów. - Done
5. Powalenie, Wskrzeszanie, Cebula, podbicie, pingi i emotki (§3, §9). - Done
6. Przerwa i NPC: Dadi, Hulia, Sprzedawca z trójką, Hazard (§7.1–7.2, §7.9). - Done
7. Ulepszenia partiami: zionięcie i ząbki → Czerwień i otwieranie Stref (§4.3) → pozostałe Barwy → wsparcie → pasywy → Pomocnicy → Klątwy (§7). - Done
8. Fale 11–20, wzór po 20, Fale bossa (§5.5–5.7, §6). - Done
9. Wyniki, Ranking i statystyki (§14). - Done
10. Rozłączanie i powrót (§11.4). - Done
11. Kreator postaci, gotowe sprite'y, kategoria „Postacie” w Sklepie (§2). - Done
12. Znajomi, obecność, zaproszenia (§13). - Done
13. Szybka gra, Osiągnięcia, kamienie milowe (§12.2, §15). - Done

---

## Do decyzji

Brak otwartych spraw. Liczby oznaczone *(balans)* czekają na testy.
