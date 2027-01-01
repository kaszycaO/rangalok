# Bot Discorda

- **#powitanie**: tekst z `content/welcome.md` i przycisk „Poproś o dostęp”.
- **#prośby-o-dostęp** (tylko administratorzy): prośby graczy z powiadomieniem. „Daj dostęp” tworzy w bazie gry kod zaproszenia, taki jak z panelu admina, i wysyła go graczowi. Konto z tego kodu ma tylko Multiplayer; Fabułę odblokowuje admin w panelu gry, w Kontach. Gracz dostaje też rolę „Gracz Rangaloka”; kto ma kod sprzed tej roli, dostanie ją przy starcie bota. Decydują osoby z uprawnieniem „Zarządzanie serwerem”.
- **#gracze-rangaloka**: widzą go tylko osoby z tą rolą. Komuś, kto grał już wcześniej, nadaj ją ręcznie.
- **#szukam-ekipy**: przyciski, którymi gracz woła rolę „Ekipa Rangaloka” do Fal albo Wyprawy, najwyżej raz na 10 minut dla całego serwera. Serwer gry otwiera wtedy pustą publiczną Poczekalnię, a bot podaje jej kod i link; zamyka się ona po 5 minutach bez nikogo. Gdy serwer gry nie odpowie, wołanie idzie bez kodu. Przez 30 minut bot dopisuje do wołania kody otwartych publicznych Poczekalni tego trybu, a gdy z jednej z nich ruszy Mecz co najmniej dwóch osób, „Ekipa już gra”. Kodów prywatnych nie pokazuje. 🔔 włącza i wyłącza tę rolę u siebie.
- **#informacje**: status strony, kont i Multiplayera, sprawdzany co minutę, a do tego liczba osób z otwartą grą, otwarte publiczne Poczekalnie z kodami i trwające Mecze. Bot czyta to z bazy gry.
- **#alarmy** (tylko administratorzy): powiadomienie, gdy część gry przestanie działać i gdy wróci.
- **#zgłoś-błąd**: przycisk z formularzem. Zgłoszenia z wersją gry trafiają na **#błędy** (tylko administratorzy), bez powiadomienia.
- **#rekordy**: nowy rekord Fal (najwyższa Fala w Dzielnicy przy tej liczbie graczy, przy remisie krótszy czas), nowy rekord Wyprawy (najwięcej ukończonych Krain przy tej liczbie graczy, przy remisie szybciej, jak w Rankingu) i każde zwycięstwo nad Rani Izabelą. Pierwszy wynik w Dzielnicy jest rekordem od Fali 5. Gdy bot nie działał, a rekord padł kilka razy, ogłasza tylko ostatni.
- **#patchnotesy**: nowe wpisy z https://reeja.store/garlic/patchnotes.json, sprawdzane co 5 minut.

Nazwy kanałów i ról są w `layout.json`. Bot startuje dopiero, gdy wszystkie istnieją, więc po dodaniu nowych uruchom `npm run plan` i `npm run apply`.

## Pierwsze uruchomienie

1. https://discord.com/developers/applications → New Application → Bot → Reset Token.
2. Skopiuj `.env.example` do `.env` i wklej token. Plik nie trafia do gita.
3. W tym folderze: `npm install`, potem `npm run audit`. Za pierwszym razem polecenie wypisze link, którym dodasz bota na serwer. Uruchom je wtedy jeszcze raz: zapisze obecny układ serwera w `audit.json`.
4. `npm run plan` pokazuje, co się zmieni, a `npm run apply` to wykonuje. Nic nie jest usuwane: kanały z listy `archive` (id) trafiają do ukrytej kategorii „Archiwum”.
5. Na serwerze gry, z plikiem `discord/.env`, w głównym folderze repozytorium: `docker compose -f discord/compose.yaml up -d --build`. To samo polecenie po każdej zmianie bota, tekstu powitania albo `layout.json`.

Logi: `docker compose -f discord/compose.yaml logs -f bot`.

## Patchnotesy

Dopisz wpis w `public/patchnotes.json` i zrób `npm run deploy`. Bot publikuje każde `id` raz, od najstarszej daty. Wpis z `"draft": true` pomija. Późniejsza poprawka wpisu nie zmienia wiadomości na Discordzie.

## Status

Usługa jest oznaczana jako niedziałająca po dwóch nieudanych sprawdzeniach z rzędu. Bot stoi na tej samej maszynie co gra: gdy padnie cała, wiadomość się nie zmieni, ale „Sprawdzono” będzie starsze niż kilka minut. Nie przyjdzie wtedy też alarm.

## Testy

`npm run typecheck` i `npm test`.
