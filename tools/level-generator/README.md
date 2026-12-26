# Generator Poziomów

Skrypty, które zbudowały pierwsze dłuższe wersje Ghatów, Rang Mahal i Ogrodów (plan: [docs/plan-rozbudowa-poziomow.md](../../docs/plan-rozbudowa-poziomow.md)), a potem Poziomów rozdziału II.

```
python3 tools/level-generator/ghaty.py        # nadpisuje public/levels/ghaty.json
python3 tools/level-generator/ghaty.py -v     # to samo i mapa w ASCII
```

**Uwaga:** skrypt nadpisuje cały Poziom w `public/levels/`. Poprawki zrobione potem w edytorze przepadną, więc po pierwszej ręcznej zmianie Poziomu nie uruchamiaj już jego skryptu.

- `kit.py`: budowanie Terenu, Skóry i Tła oraz rozstawianie obiektów.
  - Teren: `solid`, `ground`, `hole`, `plat`, `trench` (zatopiony odcinek: kto spadnie, wraca do schodków po lewej).
  - Scenografia: `backdrop`, `house` (budynek w Tle: dach, okna, drzwi), `block` (budynek, po którym się chodzi).
  - Obiekty: `move` (obiekt starego Poziomu, z jego id), `add`, `deco`, `person` (postać z Dymkiem), `vampire`, `brushes`, `arc`.
  - Ukryte pomieszczenia: `L.room(id, kolumny, wiersze)` buduje pokój tymi samymi narzędziami, plus `pool` (płytka woda: kto wpadnie, brodzi do brzegu i wychodzi). W pokoju nie wolno stawiać wrogów ani Terpentyny; sprawdzane jest, czy wszystko da się osiągnąć z Portalu i wrócić do niego.
  - `run(cele)` zapisuje Poziom, wypisuje liczby i problemy: meta lub cel poza zasięgiem, miejsca, z których nie da się wyjść, platformy, do których nikt nie dojdzie, postacie i Checkpointy poza zasięgiem.
- `ghaty.py`, `rangmahal.py`, `ogrody.py`: po jednym Poziomie.
- `galeria.py`, `przenosiny.py`, `wspolnota.py`, `lipnica.py`: Poziomy rozdziału II, każdy z Areną Trytytki. Ich `base/` to Poziomy sprzed rozbudowy (szkice z `chapter2.py`); nie uruchamiaj dla nich `chapter2.py --force`.
- `opieka-nad-kotami.py`: mieszkanie jak przekrojony dom, bez `base/`: pokoje wycięte w ścianach (`room`), otwarte i zamknięte przejścia (`doorway`, `grey_door`), wielkie meble (`furniture`).
- `base/`: Poziomy sprzed rozbudowy (commit `a63c6c4`). Obiekty fabuły (Scenki, postacie, Dymki, Ozdoby) są brane stamtąd z zachowaniem id i tylko przestawiane, więc Zapisy dalej działają. Ukryte pomieszczenia są budowane od nowa, ich obiekty fabuły też zachowują id.

- Nowy Poziom, bez `base/`: `Level('id', kolumny, wiersze, new=dict(name='…', theme='village', heroineColor=6))`; nowe Ukryte pomieszczenie `L.room('id-room', k, w, name='…')`, Portale do niego `L.portal_pair(room, c, r, rc, rr)`. Nie nadpisze istniejącego pliku bez `--force`.
- Zmiana istniejącego Poziomu w miejscu, z poprawkami z edytora: `L = Level.edit('id')` (i `L.open_room('id-room')`), potem te same narzędzia plus `move` obiektu, który już jest, `remove`, `remove_ids`, `find`, `insert_cols`, `delete_cols`. `run()` wypisuje, co się zmieniło. Zapis bez zmian daje plik identyczny co do bajtu.
- Ozdoby: w nowym Poziomie i w trybie edycji `deco(nazwa, c, r)` stawia Ozdobę od kolumny `c` (Ozdoba 48 px zajmuje `c`..`c+2`); w starych skryptach nad `base/` środek wypada w środku kolumny `c`. `check()` zgłasza Ozdoby wystające za krawędź, wchodzące w Teren i zasłaniające okna albo drzwi Tła; `fits()` sprawdza miejsce, `nudge_decors()` przesuwa źle postawione w bok.
- `../level-render.mjs`: rysunek fragmentu Poziomu do PNG, do obejrzenia przed oddaniem.
- `profile.py`: profil trudności Poziomów z `public/levels/` (także poprawionych w edytorze): wrogowie i ich waga na 100 kolumn, najcięższy ekran, najszersza przepaść, Pędzle, Czosnek, Checkpointy, Ozdoby. `profile.py --chapter 2` porównuje Rozdział.

Cały proces nowego Poziomu (Motyw, nowe Ozdoby z podglądem `tools/sprite-preview.mjs`, wywiad, skrypt) opisuje skill `.claude/skills/nowy-poziom/`.

Po wygenerowaniu: `npm run validate` i `npm test`.
