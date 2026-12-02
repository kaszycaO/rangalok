# Własny format Poziomu: Teren na siatce, obiekty swobodnie

Poziom to jeden plik JSON z mapą główną i Ukrytymi pomieszczeniami. Teren jest zapisany jako wiersze znaków na siatce 16 px, a pozostałe obiekty mają dowolne pozycje w pikselach. Siatka wyklucza szczeliny i krzywe styki w Terenie, a swoboda obiektów pozwala układać np. łuki Pędzli.

## Considered Options

- **Wszystko na siatce**: prostsze, ale ogranicza rozmieszczanie obiektów.
- **Wszystko swobodnie**: łatwo o szczeliny między platformami.
- **Osobne pliki pomieszczeń**: eksport to kilka plików, a Portale mogą wskazywać nieistniejące cele.

## Consequences

- Jeden walidator służy grze, komendzie importu i edytorowi.
- Zmiana znaczenia pól wymaga nowego `formatVersion` i migracji istniejących Poziomów.
