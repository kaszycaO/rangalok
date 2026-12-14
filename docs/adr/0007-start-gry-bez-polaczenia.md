# Start gry bez połączenia: pliki w przeglądarce i ostatnie konto

Fabuła działa w całości w przeglądarce, a serwera potrzebuje tylko Multiplayer. Dlatego gra uruchamia się też bez połączenia na urządzeniu, na którym ktoś już się zalogował. Pliki gry trzyma service worker (`src/offline/sw.js`), a konto, które grało tu ostatnio, i jego Zapis są w `localStorage`. Zmienia to ADR 0004, według którego rozpoczęcie gry wymagało połączenia.

## Considered Options

- **Pliki najpierw z pamięci przeglądarki**: szybszy start, ale nowa wersja pojawiałaby się dopiero przy drugim uruchomieniu i kłóciłaby się z przeładowaniem do nowej wersji (`src/core/updates.ts`).
- **Gra bez konta, gdy nie ma połączenia**: pozwalałaby zacząć na nowym urządzeniu, ale zapis niczyjej gry trzeba by potem łączyć z kontem.
- **Gotowa biblioteka (Workbox)**: robi więcej, niż trzeba, a własny plik ma około stu linii i żadnych zależności.

## Consequences

- Z połączeniem zawsze odpowiada sieć. Pliki z przeglądarki wchodzą dopiero, gdy sieć zawiedzie albo milczy 5 s. Strona uruchomiona z nich bierze stamtąd także resztę, żeby nie mieszać dwóch wersji.
- Build wpisuje do `sw.js` listę plików z ich skrótami. Po nowej wersji pobierają się tylko zmienione, a niekompletna wersja nie zastępuje poprzedniej. Muzyka (11 MB) pobiera się na końcu, a przy oszczędzaniu danych wcale; bez niej gra jest cicha.
- Po powrocie połączenia gra wysyła zmiany. Jeśli ktoś w tym czasie grał na tym koncie gdzie indziej, gracz wybiera zapis tak jak dotąd (ADR 0004).
- Pierwsze uruchomienie na urządzeniu i logowanie nadal wymagają połączenia. Po wylogowaniu gra bez połączenia się nie uruchomi.
- Zablokowane konto może grać w fabułę bez połączenia, ale nic nie wyśle na serwer.
- Przeglądarka może usunąć pliki, np. Safari po dłuższym czasie bez wizyty. Wtedy start znów wymaga połączenia.
