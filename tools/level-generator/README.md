# Generator Poziomów

Skrypty, które zbudowały pierwsze dłuższe wersje Ghatów, Rang Mahal i Ogrodów (plan: [docs/plan-rozbudowa-poziomow.md](../../docs/plan-rozbudowa-poziomow.md)).

```
python3 tools/level-generator/ghaty.py        # nadpisuje public/levels/ghaty.json
python3 tools/level-generator/ghaty.py -v     # to samo i mapa w ASCII
```

**Uwaga:** skrypt nadpisuje cały Poziom w `public/levels/`. Poprawki zrobione potem w edytorze przepadną, więc po pierwszej ręcznej zmianie Poziomu nie uruchamiaj już jego skryptu.

- `kit.py`: budowanie Terenu, Skóry i Tła oraz rozstawianie obiektów. Na koniec sprawdza, czy metę da się osiągnąć prostymi skokami, czy Portal jest osiągalny, czy nikt nie utknie i czy do każdej platformy da się dojść.
- `ghaty.py`, `rangmahal.py`, `ogrody.py`: po jednym Poziomie.
- `base/`: Poziomy sprzed rozbudowy (commit `a63c6c4`). Obiekty fabuły (Scenki, postacie, Dymki, Ozdoby) są brane stamtąd z zachowaniem id i tylko przestawiane, więc Zapisy dalej działają. Ukryte pomieszczenia zostają bez zmian.

Po wygenerowaniu: `npm run validate` i `npm test`.
