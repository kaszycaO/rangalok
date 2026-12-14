# Konta z zaproszeniem i Zapis na serwerze

Gra wymaga konta założonego kodem zaproszenia, a Zapis, Kronika i Osiągnięcia należą do konta. Pozwala to grać na wielu urządzeniach, decydować, kto gra, i wczytywać graczom scenariusze testowe. Serwer to Node z SQLite w jednym kontenerze: przy garstce graczy osobna baza tylko dokłada obsługi.

## Considered Options

- **Tylko `localStorage`**: znika z danymi przeglądarki i nie przechodzi na inne urządzenie.
- **Otwarta rejestracja lub konto Google**: nie daje kontroli nad tym, kto gra, albo wymaga danych osobowych.
- **Rozgrywka liczona na serwerze**: niewspółmierna praca, bo nie ma rankingów. Stan z przeglądarki przyjmujemy na wiarę.

## Consequences

- Przeglądarka trzyma kopię stanu, więc utrata połączenia nie przerywa gry. Rozpoczęcie gry wymaga połączenia tylko na nowym urządzeniu i po wylogowaniu ([ADR 0007](0007-start-gry-bez-polaczenia.md)).
- Stan ma numer wersji. Serwer odrzuca zapis oparty na starszej, a gra pyta gracza, który stan zostawić.
- Każdy zapis ma własny identyfikator. Po nim przeglądarka poznaje swój zapis, gdy odpowiedź zginęła.
- Niewysłane zmiany jednego konta czekają w przeglądarce, gdy zaloguje się na niej inne.
- Pliki gry są nadal publiczne: logowanie chroni grę, nie grafiki.
