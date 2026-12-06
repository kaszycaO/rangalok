# Jak pisać dialogi

Cała fabuła siedzi w [public/story/chapter-1.json](../../public/story/chapter-1.json). Po każdej zmianie uruchom:

```sh
npm run validate
```

Walidator sprawdza odwołania (postacie, scenki, akcje) i długości kwestii; błędy i ostrzeżenia pisze po polsku.

## Scenka

Scenka to jedna rozmowa albo przerywnik. Klucz to jej id (np. `"1-02"`); poziomy odwołują się do niego (NPC, Wyzwalacz).

```json
"1-02": {
  "title": "Dadi na bazarze",
  "outfit": "modern",
  "steps": [ ... ]
}
```

| Pole | Wymagane | Znaczenie |
|---|---|---|
| `title` | tak | Tytuł widoczny w kronice. |
| `steps` | tak | Kolejne kroki rozmowy (patrz niżej). |
| `outfit` | nie | Strój Lomdi na portrecie; bez niego sari. |
| `ends` | nie | `true` – poziom kończy się po tej scence. |
| `over` | nie | `true` – cała gra kończy się po tej scence. |
| `requirement` | nie | **Zablokowana scenka**: `{ "character": "dadi", "relation": 3 }`, opcjonalnie z `"refusal"` – patrz [Zablokowana scenka](#zablokowana-scenka). |

Każda scenka powinna też trafić do rozdziału w `chapters`, inaczej nie pojawi się w kronice (walidator ostrzeże).

## Kroki rozmowy

W `steps` są cztery rodzaje kroków.

### 1. Kwestia

```json
{ "speaker": "dadi", "text": "Arre, beti! Jedz czosnek!" }
```

- `speaker` – id postaci z `characters` (Lomdi to `lomdi`).
- `text` – co mówi. Zalecane do **100 znaków** (ok. 2 linijki).
- `style` – opcjonalnie, jak to powiedziano:

| `style` | Wygląd |
|---|---|
| *(brak)* | Zwykła kwestia. |
| `"thought"` | Myśl: kursywa, fioletowawy kolor. |
| `"anger"` | Złość: **CAŁOŚĆ WIELKIMI LITERAMI**, czerwony kolor. Tekst piszesz normalnie, gra sama zamienia go na wielkie litery. |

```json
{ "speaker": "lomdi", "text": "To ostatni raz.", "style": "thought" },
{ "speaker": "izabela", "text": "Na wczoraj, złotko!", "style": "anger" }
```

### 2. Narracja

Opis bez mówiącego, wyśrodkowany, w kolorze pomarańczowym.

```json
{ "narration": "TRZASK DRZWIAMI" }
```

### 3. Akcja na scenie

Coś, co dzieje się na ekranie między kwestiami.

```json
{ "stage": "approach", "actor": "izabela" }
```

| `stage` | Co się dzieje | Potrzebuje |
|---|---|---|
| `vanish` | postać znika | `actor` |
| `approach` | postać doskakuje do Lomdi | `actor` |
| `leave` | postać odchodzi | `actor` |
| `retreat` | postać się cofa | `actor` |
| `come` | postać podchodzi do Lomdi z brzegu ekranu | `actor` |
| `glimpse` | postać mignie na brzegu i znika | `actor` |
| `laugh` | ta, która przyszła, śmieje się | `actor` |
| `eat` | postać daje Lomdi zapiekankę | `actor` |
| `draw` | postać dorysowuje rangoli | `actor` |
| `bloom` | rangoli i postać odzyskują kolory | `actor` |
| `appear` | boss wychodzi jako ta postać | `actor` |
| `flee` | boss ucieka | `actor` |
| `burst` | boss rozpryskuje się w pigment | `actor` |
| `enter` | Lomdi wychodzi z Portalu | `portal` |
| `slam` | trzask drzwi | – |
| `bite` | ugryzienie | – |
| `flash` | błysk zdjęcia | – |
| `ambush` | wampiry otaczają Lomdi | – |
| `rescue` | spada czosnek i je przegania | – |
| `drain` | gasną wszystkie kolory | – |
| `white` | wszystko robi się białe | – |
| `wait` | chwila przerwy | – |
| `regain` | Lomdi odzyskuje czerwień | – |
| `holi` | przychodzą przyjaciele, sypie się proszek; `"grand": true` – z całym miastem | – |
| `dance` | taniec | – |
| `collapse` | Lomdi upada | – |

`actor` to id postaci, która stoi w tym samym obszarze poziomu.

### 4. Wybór

Lomdi odpowiada; gracz wybiera jedną z Odpowiedzi.

```json
{
  "choice": "dadi-garlic-taste",
  "character": "dadi",
  "options": [
    {
      "id": "love",
      "text": "Uwielbiam czosnek!",
      "sentiment": 1,
      "reply": [{ "speaker": "dadi", "text": "Accha! Moja krew!" }]
    },
    {
      "id": "meh",
      "text": "Może być.",
      "sentiment": 0,
      "reply": []
    },
    {
      "id": "secret",
      "text": "Dadi, nauczysz mnie swojego przepisu?",
      "sentiment": 1,
      "requirement": 5,
      "reply": [{ "speaker": "dadi", "text": "Tobie? Haan. Tylko tobie." }]
    }
  ]
}
```

Pola wyboru:

| Pole | Znaczenie |
|---|---|
| `choice` | Id wyboru, **unikalne w całej fabule i stałe** – zapis gry pamięta po nim odpowiedź. Nie zmieniaj go po wydaniu. |
| `character` | Czyja Relacja się zmienia (i czyja Relacja odsłania ukryte Odpowiedzi). |
| `options` | Odpowiedzi: 2 lub 3 zwykłe, razem z ukrytymi najwyżej 4. |

Pola Odpowiedzi:

| Pole | Znaczenie |
|---|---|
| `id` | Id odpowiedzi, unikalne w tym wyborze i stałe (zapis gry). |
| `text` | Co mówi Lomdi. Zalecane do **65 znaków**. |
| `sentiment` | `1` – miło, `0` – obojętnie, `-1` – niemiło. Dodaje się do Relacji z `character`. |
| `requirement` | Opcjonalne. **Ukryta Odpowiedź**: pojawia się tylko, gdy Relacja z `character` wynosi co najmniej tyle (liczba całkowita). |
| `reply` | Co dzieje się po tej odpowiedzi: kwestie, narracja, akcje (bez kolejnych wyborów). Może być puste. |

Zasady:

- Kolejność odpowiedzi jest losowana, więc ta miła nie zawsze jest na górze.
- Gdy Odpowiedź ma `sentiment` inny niż 0, gracz widzi „*Postać* to zapamięta”.
- Wybór, na który już odpowiedziano, nie jest pokazywany ponownie: przy powtórce scenki Lomdi po prostu mówi wybraną odpowiedź.
- Ukryta Odpowiedź ma inny kolor przycisku, żeby gracz wiedział, że odblokowała ją Relacja.
- Zawsze muszą być co najmniej 2 Odpowiedzi bez `requirement`, żeby gracz miał wybór, nawet gdy nic się nie odsłoni.

## Relacja i `requirement`

Relacja postaci = `relation` z `characters` (wartość początkowa, domyślnie 0) + suma `sentiment` wszystkich Odpowiedzi danych tej postaci w całej grze (wybór liczy się do postaci z pola `character`).

Gracz widzi ją słownie:

| Wartość | Relacja |
|---|---|
| poniżej 0 | Negatywna |
| 0–2 | Neutralna |
| 3–7 | Życzliwa |
| 8 i więcej | Bliska |

Przykład: Dadi zaczyna z `"relation": 3`. Jeśli Lomdi dała jej wcześniej dwie miłe odpowiedzi (+2), Relacja wynosi 5, więc Odpowiedź z `"requirement": 5` się pokaże, a z `"requirement": 6` jeszcze nie.

Wskazówki:

- `requirement` porównuje Relację w chwili wyboru, więc liczą się tylko odpowiedzi udzielone wcześniej.
- Progi z tabeli to dobre punkty odniesienia: `3` – postać jest Życzliwa, `8` – Bliska.
- Sama ukryta Odpowiedź też ma `sentiment` i zmienia Relację jak każda inna.

### Zablokowana scenka

Odwrotność ukrytej Odpowiedzi: cała scenka może wymagać Relacji. Gdy Relacja z `character` jest **niższa** niż `relation`, zamiast scenki pojawia się tylko narracja:

> Lomdi czuje, że nie powinna teraz zaczynać rozmowy, i przechodzi obojętnie.

```json
"2-07": {
  "title": "Chotu zdradza sekret",
  "requirement": { "character": "chotu", "relation": 3, "refusal": "Nie chcę z Tobą teraz rozmawiać." },
  "steps": [ … ]
}
```

| Pole | Znaczenie |
|---|---|
| `character` | Czyja Relacja decyduje. Musi mieć `relation` w `characters`. |
| `relation` | Najmniejsza Relacja, przy której scenka zagra (liczba całkowita). |
| `refusal` | Opcjonalne. Co mówi wtedy `character` zamiast narracji. Pomiń, gdy postaci nie widać na planszy (np. Dadi w samouczku). |

- Odmowa nie liczy się jako obejrzenie scenki: nie trafia do kroniki, a scenkę można odbyć, wracając w to miejsce. NPC dalej czeka na rozmowę; wyzwalacz zadziała znowu, gdy Lomdi wyjdzie z jego zasięgu i wróci. Gdy Relacja wzrośnie (np. po miłych odpowiedziach w innych scenkach), scenka zagra normalnie.
- Nie można blokować scenek z `ends` lub `over` – poziom albo gra nie mogłyby się skończyć.
- Samouczek z wymaganiem odmawia raz na podejście: zagra znowu po śmierci, Checkpoincie z wczytaniem lub ponownym wejściu na poziom.
- Scenki Bossa grają zawsze: w walce wymaganie się nie liczy (Boss nie czeka na lepszą Relację).

## Postacie

```json
"characters": {
  "dadi": { "name": "Dadi Lahsun", "relation": 3 },
  "chotu": { "name": "Chotu", "relation": 1, "regains": "2-05" }
}
```

| Pole | Znaczenie |
|---|---|
| `name` | Imię nad kwestią. |
| `relation` | Wartość początkowa Relacji. Postać bez tego pola nie pojawia się na liście Relacji. |
| `regains` | Id scenki, po której postać jest w kolorze (wcześniej szara). |

## Gdzie pojawiają się scenki

Scenkę uruchamia obiekt poziomu (ustawiany w edytorze poziomów):

- **NPC** (`sceneId`) – rozmowa po Interakcji,
- **Wyzwalacz** (`sceneId`) – scenka, gdy Lomdi przejdzie przez jego kolumnę,
- **Dymek** (`lines`) – krótkie zdanie nad głową, bez zatrzymywania gry.

Obiekty mogą mieć warunki:

| Warunek | Znaczenie |
|---|---|
| `after` | pojawia się po obejrzeniu scenki / przeczytaniu Książki o tym id |
| `until` | znika po obejrzeniu scenki / przeczytaniu Książki o tym id |
| `liked` | tylko gdy ta postać lubi Lomdi (Relacja co najmniej Życzliwa) |
| `answered` | tylko po danej odpowiedzi, zapisanej jako `wybór/odpowiedź`, np. `dadi-garlic-taste/love` |

## Pozostałe części pliku

- `tutorials` – która scenka Dadi pokazuje się przy pierwszym spotkaniu z elementem (np. `"garlic": "dadi-garlic"`).
- `books` – Książki z ukrytych pomieszczeń: `title` i `pages` (strona do ok. **260 znaków**). Id Książki nie może być takie jak id scenki.
- `recipes` – Przepisy: `title`, `item` (`garlic` albo `onion`), `dadi`, `ingredients`, `steps`.
- `boss` – fazy walki (`character`, okrzyki `lines`, `breath`, scenki po fazie, opcjonalnie `music` – utwór z `music` w `public/assets/manifest.json`, grany od wejścia tej fazy; bez niego gra muzyka poziomu) i `finale` (`grand` gdy co najmniej `friends` postaci lubi Lomdi, inaczej `modest`).
- `talk` – co mówią Hulia (`hulia`), Jaro (`artist`) i Safed (`safed`), opisane niżej.

## Hulia, Jaro i Safed (`talk`)

Te postacie nie mają scenek: ich rozmowy składa gra, zależnie od tego, co Lomdi może im dać albo kupić. Teksty są w `talk`, osobno dla każdej postaci.

- **Lista kwestii** (np. `calls`, `ready`, `greetings`) to pula: postać mówi **jedną** z nich, wylosowaną. Dopisz kwestię, a rozmowa będzie się rzadziej powtarzać. Lista nie może być pusta.
- **Odpowiedź** (np. `give`, `look`) to `{ "text": "…", "reply": ["…"] }`: `text` mówi Lomdi, a postać odpowiada jedną kwestią z `reply` (bez `reply` nic nie mówi).
- **Rozmowa po kolei** (u Safed: `offer.steps`, `again.steps`, `empty`, `failed`, `paid`) to lista kwestii i narracji jak w scence, mówionych po kolei.
- `calls` to okrzyki w dymku, gdy Lomdi jest blisko.
- W rozmowach Safed gra wstawia `{subject}` (temat obrazu; tylko w `offer` i `again`) i `{reward}` (zapłata w Pędzlach; tylko w `paid`).

| Postać | Części |
|---|---|
| `hulia` | `calls`; zależnie od sytuacji: `ready` (Lomdi ma Cebulę), `noOnion`, `weak` (za mało żyć), `learned` (zna już wszystkie Przepisy), `served` (już dziś się wymieniły); odpowiedzi `give` i `keep`; `recipes` (przed pokazaniem Przepisów), `failed` (nie udało się zapisać) |
| `artist` | `calls`, `greetings`, odpowiedzi `look` i `notToday`, `later` (już dziś coś kupiła), `soldOut` (ma już wszystkie obrazy), `bought`, `failed` |
| `safed` | `calls`, `subjects` (tematy obrazów, do **60 znaków**), `offer` i `again` (`steps` oraz odpowiedzi `now` – maluje – i `later`), `empty` (pusty obraz), `failed`, `paid` |

Opisy sytuacji, w których są liczby (np. „Za Cebulę: −1 życie, +2 Przepisy”), zostały w kodzie: zależą od zasad gry.

## Limity w skrócie

| Co | Zalecane maksimum |
|---|---|
| Kwestia / narracja | 100 znaków |
| Odpowiedź | 65 znaków |
| Temat obrazu Safed | 60 znaków |
| Strona Książki | 260 znaków |
| Odpowiedzi w wyborze | 2–3 zwykłe + ukryte, razem 4 |
