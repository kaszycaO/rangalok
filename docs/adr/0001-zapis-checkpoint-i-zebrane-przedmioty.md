# Zapis = Checkpoint + dorobek + ID zebranych przedmiotów

Zapis nie serializuje dokładnego stanu świata. Utrwala ostatni Checkpoint, bieżące Pędzle, życia i Czosnek oraz ID zebranych przedmiotów; pozycja i potwory wracają do Checkpointa. Dzięki temu nie da się zapisać w pułapce, a zapamiętane ID blokują farmienie waluty i żyć przez zapis i wczytanie.

## Considered Options

- **Dokładny stan gry**: wymaga serializacji wszystkich potworów i pozwala zapisać sytuację bez wyjścia.
- **Wyłącznie migawka z Checkpointa**: przy automatycznych Zapisach przycisk „Zapisz” prawie nic by nie robił.

## Consequences

- Każdy przedmiot w pliku Poziomu ma stabilne ID, którego edytor nie zmienia przy edycji.
- Po Game over z ID zebranych usuwane są Cebule. Nie jest to farmienie, bo liczba żyć wraca wtedy do trzech.
- Potwory nie zostawiają przedmiotów, bo Wampirza Mama tworzy Wampirki bez końca.
- Po każdej śmierci Bohaterka traci Czosnek, a zebrane Czosnki wracają na swoje miejsca. Czosnku nie da się gromadzić, więc nie jest to farmienie.
- Śmierć i Game over zapisują się od razu. Inaczej odświeżenie strony oddawałoby stracone życie.
- Plansza otwarta adresem `?level=` służy do testów i nigdy nie zmienia Zapisu.
