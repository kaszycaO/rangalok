# Rangalok

Platformówka 2D na przeglądarkę, projektowana najpierw na telefon w poziomie. Słownik pojęć: [CONTEXT.md](CONTEXT.md), decyzje: [docs/adr](docs/adr).

## Komendy

| Komenda | Działanie |
| --- | --- |
| `npm run dev` | serwer deweloperski |
| `npm run api` | serwer kont dla `npm run dev`, baza w `garlic.db` |
| `npm run invite -- --admin` | kod zaproszenia w lokalnej bazie |
| `npm run build` | sprawdzenie typów i build do `dist/` |
| `npm test` | testy logiki |
| `npm run e2e -- --project=android` | testy w Chromium (wymaga builda) |
| `tools/e2e-webkit.sh` | testy iPhone i iPad w WebKit, w kontenerze (wymaga builda) |
| `npm run deploy` | testy, build, serwer kont w Dockerze i kopia do `/var/www/garlic` |
| `npm run deploy:test` | to samo dla wersji testowej: https://reeja.store/garlic-test/ |
| `npm run level:import -- plik.json` | sprawdza planszę i dodaje ją do gry; `--replace` podmienia istniejącą, `--chapter id` wybiera rozdział |
| `npm run validate` | sprawdza wszystkie plansze i assety (także przy buildzie) |
| `npm run assets:placeholders` | rysuje brakujące grafiki zastępcze; `-- --force` nadpisuje wszystkie |
| `npm run assets:sounds` | generuje brakujące dźwięki i muzykę; `-- --force` nadpisuje wszystkie |

## Konta

Gra wymaga logowania, a konto zakłada się kodem zaproszenia (działa raz). Serwer (`server/`) to Node i SQLite bez zależności. Zapis, Kronika, Osiągnięcia i Rekordy są na koncie, ustawienia na urządzeniu; synchronizuje je `src/account/cloudStorage.ts`. Decyzje: [docs/adr/0004](docs/adr/0004-konta-i-zapis-na-serwerze.md).

Panel admina: `/garlic/admin/` (konta, zaproszenia, scenariusze testowe). Pierwszy kod dla admina na serwerze: `docker compose exec api node server/invite.ts --admin`. Konto tylko z Multiplayerem: „Zablokuj fabułę” w Kontach albo „tylko multiplayer” przy tworzeniu kodu. Blokuje to strona gry, a Zapis zostaje na koncie. Baza jest w wolumenie `garlic_data`, a kopie z 14 dni w `/data/backups`.

Lokalnie: `npm run api`, w drugim terminalu `npm run dev`, kod z `npm run invite -- --admin`.

Konto testowe z pełnym postępem gry (wszystkie Poziomy ukończone, wszystkie sceny obejrzane, pełna Kronika, Osiągnięcia i Pokój, do tego 5000 Kromek chleba): `tools/full-progress.ts` składa stan z `public/levels` i fabuły, a `server/tester.ts` zakłada konto albo przywraca mu ten stan. Hasło dostajesz przy zakładaniu konta albo z `--password`. Uruchom to ponownie po zmianach w Poziomach lub fabule.

- lokalnie: `npm run tester -- [nick] [--password]`
- na serwerze: `node tools/full-progress.ts | docker compose exec -T api node server/tester.ts tester`

## Bot Discorda

W `discord/` jest bot serwera Discord gry, osobny pakiet Node (discord.js) i osobny kontener. Służy do obsługi spraw Rangaloka na Discordzie: przyjmuje prośby o dostęp i wysyła kody zaproszeń (domyślnie tylko z Multiplayerem), pokazuje status serwerów i kto gra, alarmuje o awariach, zwołuje ekipę, ogłasza rekordy, zbiera zgłoszenia błędów, publikuje patchnotesy z `public/patchnotes.json` i układa kanały według `discord/layout.json`. Kolejne rzeczy na Discordzie dodawaj w nim. Kody zapisuje wprost w bazie gry (wolumen `garlic_data`), funkcjami z `server/`. `npm run deploy` go nie wdraża, robi to `docker compose -f discord/compose.yaml up -d --build`. Szczegóły: [discord/README.md](discord/README.md).

## Wersja testowa

https://reeja.store/garlic-test/ to osobna kopia gry do sprawdzania zmian przed produkcją. `npm run deploy:test` publikuje tam bieżący stan katalogu, także niezacommitowane zmiany. Ma własny serwer kont (`compose.test.yaml`, port 8091, wolumen `garlic-test_data`), więc konta i zapisy są inne niż w `/garlic/`. Zapis w przeglądarce ma klucze z przedrostkiem `garlic-test:` (`STORAGE_PREFIX` przy buildzie), bo obie wersje dzielą localStorage domeny `reeja.store`, a numery kont w obu bazach się powtarzają. Konfiguracja nginx: [deploy/nginx-garlic-test.conf](deploy/nginx-garlic-test.conf).

- kod zaproszenia: `docker compose -f compose.test.yaml exec api node server/invite.ts --admin`
- konto z pełnym postępem: `node tools/full-progress.ts | docker compose -f compose.test.yaml exec -T api node server/tester.ts tester`
- panel admina: https://reeja.store/garlic-test/admin/

## Nowe wersje

Build zapisuje swój identyfikator (commit, `+` przy niezacommitowanych zmianach, i czas) w `dist/version.json` i w kodzie gry; widać go w konsoli przeglądarki i w prawym górnym rogu Ustawień. Otwarta gra sprawdza ten plik co minutę i po powrocie do karty. Gdy pojawi się nowa wersja, przeładowuje się dopiero w bezpiecznym momencie, czyli w menu albo przy starcie Poziomu (wtedy po przeładowaniu ten Poziom rusza sam). W trakcie gry nic się nie dzieje. Przed przeładowaniem zapis trafia na serwer; bez połączenia gra zostaje przy starej wersji, a uruchomiona bez niego bierze ostatnią pobraną. Działa tylko na buildzie, nie w `npm run dev`.

## Gra bez połączenia

Fabuła działa bez serwera, a połączenia wymagają tylko Multiplayer, logowanie i pierwsze uruchomienie na urządzeniu. Pliki gry trzyma w przeglądarce service worker `src/offline/sw.js` (tylko na buildzie, nie w `npm run dev`); ich listę wpisuje do `dist/sw.js` `vite.config.ts`. Bez połączenia gra startuje jako konto ostatnio zalogowane na tym urządzeniu, a po jego powrocie wysyła zmiany na serwer. Decyzje: [docs/adr/0007](docs/adr/0007-start-gry-bez-polaczenia.md).

## Podmiana grafik

Podmień plik PNG w `public/assets/sprites/` (przy budowaniu gry wszystkie trafiają do jednego pliku `assets/pictures.pack`, więc potrzebne jest nowe wydanie). Jeśli zmienia się rozmiar lub liczba klatek, popraw wpis w `public/assets/manifest.json`. Postacie mają klatki 32×32, Teren i drobne obiekty 16×16. Animacja o nazwie `loop` ożywia dowolny obiekt.

`terrain.png` ma 16 kafelków, po jednym na zestaw odsłoniętych krawędzi. Numer klatki to suma: 1 góra, 2 prawo, 4 dół, 8 lewo.

Tła są w `backgrounds`, od najdalszej warstwy. `parallax` 0 stoi, 1 porusza się z Terenem, a `anchor` to krawędź ekranu, do której warstwa przylega. Obrazy powtarzają się w poziomie.

### Motywy i ozdoby

Pole „Motyw” planszy (`theme`) wybiera tło `backgrounds.<motyw>` i `backgrounds.<motyw>-room` (pomieszczenia), muzykę `music.<motyw>` (chyba że w `music` jest utwór o id planszy, np. `music.przenosiny`: wtedy gra ten) oraz grafiki z dopiskiem motywu, np. `terrain-bazar` albo `portal-city`. Czego motyw nie ma, to bierze wspólne. Motywy ogólne nadają się do wielu Poziomów: `city` (ulice miasta, z wersją w kolorze), `interior` (wnętrza: galeria, biuro, restauracja) i `village` (wieś wiosną: wzgórza z drewnianym kościółkiem, chałupy, lipy i krokusy; nocą w Poziomie z `night`). Pozostałe należą do miejsc z Rozdziału I. Ozdoby to grafiki `decor-<nazwa>`: wystarczy dodać wpis w manifeście, a pojawią się w edytorze. Jako ozdoby można też stawiać inne grafiki, zob. Edytor.

Wampiry też mogą mieć kostiumy motywu, np. `vampire-rangmahal` z tymi samymi animacjami.

### Tekstury

`textures` w manifeście to tekstury do malowania w edytorze: `sheet`, `label`, `group` (grupa w edytorze). Arkusz ma 16 klatek 16×16, po jednej na każdy układ brzegów (góra 1, prawo 2, dół 4, lewo 8). `inset: true` mają okna i drzwi: ich brzegi rysują się także na tle innej tekstury. Każda plansza ma dostęp do wszystkich. Nie zmieniaj id tekstur użytych w planszach.

Tekstury z `own: true` i `blocks` (Klocki: `sheet`, `label`, `width` i `height` w kratkach) dopisuje `npm run level:import` z własnych, narysowanych w edytorze, zob. Edytor.

### Barwy Lomdi

Grafika z polem `mask` w manifeście odzyskuje Barwy stopniowo. Maska to PNG tej samej wielkości, w którym kolor piksela oznacza stopień: 1 paznokcie `#ff0000`, 2 usta `#00ff00`, 3 brzeg sari `#0000ff`, 4 czerwień `#ffff00`, 5 żółć i pomarańcz `#ff00ff`, 6 błękit i zieleń `#00ffff`. Piksele bez maski (skóra, włosy) wracają w stopniu 7. Stopień ustawia pole „Barwy Lomdi” w edytorze; bez niego Lomdi jest w pełni barwna. Po podmianie `heroine.png` lub `portraits/lomdi.png` popraw też maskę. Wielkość Szarych stref i Plam jest w `src/config/gameplay.ts` (`COLOR`).

## Pokój

Wystrój jest w `src/room/catalog.ts` (nie zmieniaj id: pamięta je konto), a jego grafiki w `public/assets/room/`. Rysowanie: `src/room/view.ts`, perspektywa: `src/room/projection.ts`.

Obrazy sprzedaje tylko Uliczny artysta (obiekt „Uliczny artysta” w edytorze, `artist` w planszy). Lista, jakości, szanse i ceny: `src/room/paintings.ts`, grafiki w `public/assets/room/paintings/` (z ramą). Artysta pokazuje 3 wylosowane obrazy; trójka jest w Zapisie (`offers`, osobno dla Poziomu) i losuje się od nowa dopiero po zakupie. Kupione wypadają z losowania, a szansa jakości bez obrazów przechodzi na pozostałe. Jego zaczepki i powitania: `src/room/artist.ts`, co ile woła: `STORY.callEvery`. Z artystą, Hulią i Safed Lomdi rozmawia jak z innymi postaciami (portrety, odpowiedzi do wyboru); ich id w `characters` to `artist`, `hulia` i `safed`, a pozostałe kwestie tych rozmów są w `src/app.ts`. Wybory w tych rozmowach nie trafiają do Zapisu ani do Relacji. W teście z edytora można oglądać, ale nie kupować.

## Malunki dla Safed

Safed, wędrowna galerzystka (obiekt „Safed” w edytorze, `gallerist` w planszy), spaceruje wokół swojego miejsca i prosi Lomdi o obraz na losowy temat. Płótno ma 28×32 pola, jest 8 kolorów, 4 grubości pędzla, a „Mieszaj” dolewa kolejny kolor do bieżącego tak jak farbę (żółty z niebieskim daje zieleń). Mieszanki zostają pod ręką, po 8 ostatnich. Nagroda to 5 Pędzli za obraz, do +10 za pokrycie płótna (całe przy 90%) i +1 za każdy kolor po pierwszym (do +5). Kolor liczy się od 6 pól, a poniżej 5% pokrycia Safed obrazu nie przyjmie. W jednej grze w każdym Poziomie jest jedno zlecenie: po nim Safed odchodzi, a Poziom trafia do Zapisu (`commissions`). Niedokończony obraz czeka, aż Lomdi wróci do niej w tym samym Poziomie. Teksty i tematy: `src/paint/gallerist.ts`, płótno, mieszanie i nagroda: `src/paint/drawing.ts`, ekran: `src/ui/paintScreen.ts`.

Malunki należą do konta (`garlic-girl:drawings`, ok. 1 KB każdy, zostaje 24 najnowszych) i po nowej grze nadal wiszą na Sztalugach: każda Sztaluga pokazuje jeden z nich zawsze ten sam, zmniejszony o połowę na jej płótno 14×16. W teście z edytora można malować, ale nic się nie zapisuje.

## Podmiana dźwięków

Podmień plik w `public/assets/sounds/` albo wskaż inny w `sounds` i `music` w manifeście. Działają WAV, MP3 i M4A; muzyka w MP3 może mieć słyszalną przerwę w pętli. Lista dźwięków jest w `src/config/sounds.ts`.

## Plansze

Pliki są w `public/levels/`, a kolejność w `chapters.json`. Adres `/garlic/?level=id` uruchamia wybraną planszę. Format opisują typy w `src/level/types.ts`, a reguły obiektów `src/level/objects.ts`. W `chapters.json` pole `prologue` to wstęp grany raz przed Poziomami, a `other` to plansze poza Rozdziałem (`akademia`, `poligon`).

Poziomy w przygotowaniu: pole `upcoming` Rozdziału wymienia jego ostatnie Poziomy, jeszcze niewydane, np. `"upcoming": ["opieka-nad-kotami", "lipnica", "restauracja"]`. Ich karty stoją na liście z napisem „Już wkrótce”, a po ostatnim wydanym Poziomie nie ma przycisku „Następny poziom”. Konto admina gra je normalnie. Mogą to być tylko ostatnie Poziomy po kolei, aż do Bossa; Epilog czeka razem z Bossem, a Pilota nie wpisuje się wcale (Rozdział z niegotowym wstępem po prostu czeka w całości). Wydanie Poziomu to usunięcie go z `upcoming`.

## Fabuła

Teksty są w `public/story/chapter-1.json`: `characters` (postacie), `tutorials` (co tłumaczy Dadi), `scenes` (scenki), `chapters` (podział Scenek w Kronice na rozdziały i działy). Krok scenki to kwestia (`speaker`, `text`, opcjonalnie `style: "thought"`), opis (`narration`) albo wybór (`choice`, `character`, 2–3 `options` z `sentiment` -1, 0 lub 1; `reply` może zawierać też akcje). Krok może też być akcją (`stage`): `vanish`, `approach` i `leave` z polem `actor` (postać znika, doskakuje, odchodzi), `enter` z polem `portal` (Lomdi wychodzi z Portalu), `eat` z polem `actor` (Lomdi zjada zapiekankę od tej postaci), `draw` i `bloom` (postać rysuje najbliższą Ozdobę `rangoli`, a potem odzyskuje z nią kolor), `flash`, `retreat`, `ambush` i `rescue` (wampiry otaczają Lomdi, potem spada czosnek), `slam`, `bite`, `drain`, `white`, `wait`. Pole `facing` kwestii, opisu lub wyboru mówi, czyj portret stoi od tego kroku po prawej (bez niego: kto mówił ostatnio, a na początku scenki pierwsza osoba, która się odezwie). Pole `outfit` scenki zmienia portret Lomdi, a `ends` kończy po niej planszę, a `over` całą grę. Kwestia ma do 100 znaków, Odpowiedź do 65. Pole `regains` postaci to scenka, po której ma ona kolory: sprite `npc-<id>-color` i portret `portrait-<id>-color`. W świecie w kolorze ten sprite i portret nosi też każda inna postać, która je ma, a `ends` lub `over` gra się zawsze, także bez powtarzania Scenek. Nie zmieniaj id wyborów i Odpowiedzi: pamięta je Zapis. Ściąga: [docs/story/Wybory-Rozdzial-I.md](docs/story/Wybory-Rozdzial-I.md).

Kronika pamięta każdą Odpowiedź wybraną w którejkolwiek grze (`answers` w `garlic-girl:chronicle`), a zakładka „Wybory” pokazuje je przy każdym wyborze; nieznane to „???”, bez treści i Sentymentu. Kolejność to kolejność Scenek w `chapters`: `src/story/choices.ts`.

Pole `relation` postaci to Relacja na początku; progi są w `src/story/relations.ts`. Osiągnięcia: `src/core/achievements.ts`.

`books` to Książki (`title`, `pages` – strony do 260 znaków, `\n` to nowy wiersz), a `recipes` to Przepisy (`title`, `item`: `garlic` lub `onion`, `dadi`, `ingredients`, `steps`; składniki i kroki razem do 260 znaków). Obiekt Książka wskazuje Książkę, którą czyta się Interakcją; jej id działa w warunkach `after` i `until` tak jak id scenki. Przepisy daje Hulia (obiekt „Hulia”, `cook` w planszy): za 1 Cebulę zebraną w tej grze i 1 życie (trzeba mieć co najmniej 2) daje 2 nieznane Przepisy, czosnkowy i cebulowy, a gdy w jednej grupie nic nie zostało, oba z drugiej. Oddana Cebula jest w Zapisie (`traded`) i nie wraca do końca gry, także po Game over. Jej teksty: `src/story/cook.ts`. Książki i Przepisy zostają w Kronice po nowej grze.

`boss` opisuje walkę: dwie `phases` (`character`, okrzyki `lines`, reakcja na oddech `breath`, `scenes` po fazie) i `finale` (`grand` przy co najmniej `friends` Relacjach od Życzliwej w górę, inaczej `modest`). Obiekt Boss stoi w planszy bez Końca; arena sięga 20 kratek w lewo i 5 w prawo od niego, a jego pole wskazuje Checkpoint zdobywany po pierwszej fazie. Czosnek w takiej planszy wraca po 10 s. Po każdym trafieniu Boss ładuje wybuch krótkiego zasięgu (`BOSS.burst`). Odpowiedzi w rozmowach pokazują się w losowej kolejności. Kolejność ataków: `src/core/bossBrain.ts`, liczby: `BOSS` w `src/config/gameplay.ts`. Grafiki: `boss-izabela`, `boss-vladimir`, `folder`. Akcje złego zakończenia: `collapse` (Lomdi pada), `come` i `laugh` (postać podchodzi i się śmieje). Akcje finału: `appear`, `flee`, `burst`, `regain`, `holi`, `dance` (oba z `grand`), `glimpse`.

W planszy służą do tego obiekty Postać, Scenka (rusza raz, gdy Bohaterka przekroczy jej kolumnę) i Dymek, a pole „Dadi tłumaczy nowości” włącza objaśnienia. Postać, Scenka, Dymek, Ozdoba i przedmioty mogą mieć warunki „Dopiero po scence” (`after`), „Znika po scence” (`until`) i „Tylko gdy lubi Lomdi” (`liked`, Relacja co najmniej Życzliwa) i „Tylko po Odpowiedzi” (`answered`, `wybór/odpowiedź`). „Okrzyki wampirów” (`taunts`) padają, gdy wampir zauważy Lomdi. Scenka działa też wtedy, gdy Bohaterka przeskoczy jej kolumnę. Portrety są w `public/assets/portraits/` (64×64, twarzą w prawo), figurki w `sprites/npc-*.png`.

## Podsumowanie Poziomu

Na końcu Poziomu (nie Pilota) gra zapala do trzech lampek diya: Pędzle (wszystkie, także w Ukrytych pomieszczeniach), Kolor (każdy postawiony wampir pokonany w tej grze; w Poziomie z Bossem zapala się sama) i Bez poprawek (bez straty życia). Pokazuje też czas (tylko gry, bez pauz i Scenek), śmierci i odkrycia: Ukryte pomieszczenie, Książkę, Przepisy od Hulii, Malunek dla Safed i Obraz od artysty, o ile Poziom je ma. Czas i śmierci są w Zapisie (`levelTime`, `levelDeaths`) i zerują się na starcie Poziomu, a odwiedzone pomieszczenia to `rooms`.

Rekordy (najwięcej lampek w jednej grze, najlepszy czas) należą do konta (`garlic-girl:records`) i są na kartach Poziomów. Logika: `src/core/summary.ts`, ekran: `src/ui/summary.ts`.

## Przyciski na ekranie

Ustawienia → Sterowanie → „Rozłożenie przycisków” (tylko na ekranie dotykowym) pozwala przeciągnąć każdy przycisk w dowolne miejsce, także te, których gracz jeszcze nie ma, a na telefonie również przycisk pingów. Nachodzące na siebie przyciski są czerwone. Układ zapisuje się w Ustawieniach na tym urządzeniu jako środek przycisku w częściach ekranu (`src/core/touchLayout.ts`, `src/ui/arrange.ts`); „Strzałki po prawej” odbija go na drugą stronę. Nowy przycisk w `index.html` potrzebuje `data-place` i wpisu w `TOUCH_PLACES`.

## Zryw i Szare bloki

Po ukończeniu Rozdziału I Lomdi ma Zryw: krótki doskok przed siebie, na ziemi i raz w powietrzu (odnawia go lądowanie albo Kołki). Należy do Zapisu (`dash`): nowa gra i Game over w Trybie Rzeczywistym go zabierają, Klasyczny nie. W teście z edytora Zryw jest zawsze, żeby dało się sprawdzić sekrety. Liczby: `HEROINE.dash` w `src/config/gameplay.ts`, zasady: `src/core/dash.ts`.

Szary blok (obiekt „Szary blok”, `greyBlock` w planszy) stoi jak Teren i rozbija go tylko Zryw. Wraca przy każdym wejściu do Poziomu. Kilka jeden na drugim zamyka przejście do sekretu: w Poziomach Rozdziału I stoją skrytki z Książką w środku (ściany po dwa bloki i dach). W skrytce nie kładź Pędzli, bo lampka Pędzli wymagałaby wtedy Zrywu. Dadi tłumaczy go raz (`tutorials.greyBlock`), a po Rozdziale I tłumaczy Zryw (`tutorials.dash`).

## Wampiry Motywów

Każdy Motyw ma swojego wampira; wszystkie giną od oddechu, liczą się do Koloru i do „Wszystkich kolorów”, a Dadi tłumaczy każdego raz (`tutorials.<typ>`). Liczby są w `src/config/gameplay.ts`.

- **Topielec** (`waterVampire`, Ghaty, `WATER_VAMPIRE`): stoi na powierzchni wody w Dziurze (walidator to sprawdza) i wyskakuje pionowo, szybciej, gdy Lomdi jest blisko; przed skokiem bulgocze. Pod wodą nie da się go trafić, a Kołki na nim nie działają. Zasady skoku: `src/core/leap.ts`.
- **Oświetleniowiec** (`lightVampire`, Rang Mahal, `LIGHT_VAMPIRE`): stoi i omiata podłogę reflektorem w obie strony, dopóki podłoga ciągnie się równo. Szara strefa jedzie ze światłem, a w świetle Lomdi traci Czosnek, ale nie życie.
- **Niewidek** (`hedgeVampire`, Ogrody, `HEDGE_VAMPIRE`): chodzi jak Wampir, prawie niewidoczny, i nie woła Okrzyków; zdradza go Szara strefa, a oddech na chwilę go odsłania.
- **Urzędnik** (`clerkVampire`, przed Bossem, `CLERK_VAMPIRE`): gdy widzi Lomdi, po geście rzuca Teczką łukiem jak Izabela. Teczka rani jak Terpentyna, oddech ją zdmuchuje. Rytm rzutów: `src/core/thrower.ts`.

## Edytor

Adres `/garlic/editor/` (lokalnie `npm run dev`, potem `/editor/`). Szkic zapisuje się w przeglądarce. „Zapisz” (Ctrl+S) trzyma planszę w edytorze pod jej id, a „Zapisane…” pozwala ją otworzyć albo usunąć; to wciąż tylko ta przeglądarka. „Testuj” uruchamia planszę w grze bez wpływu na Zapis (gdy są błędy, pokazuje je i pozwala testować mimo to), a „Eksportuj” pobiera plik dla `npm run level:import`.

Narzędzia są zawsze w górnym pasku. Z lewej jest katalog z wyszukiwarką: obiekty gry, każda Postać z fabuły osobno, Ozdoby, Tekstury i Moje obiekty. Ozdobą może być każda grafika z manifestu poza kafelkami terenu i tekstur: `decorId` to nazwa `decor-<nazwa>` albo, gdy takiej nie ma, klucz arkusza (np. `zapiekanka`). Ozdoba „Obraz z grafiką” (`frame`) bierze grafikę wgraną w ustawieniach: edytor zmniejsza ją do wybranego dłuższego boku (24–64 px) i zapisuje w planszy jako `image` (PNG w data URL), a rama, kolorowa albo szara jak świat, dorysowuje się sama. Z prawej są ustawienia zaznaczonego obiektu: dla Postaci i Scenki podgląd pierwszych kwestii i warunki „Kiedy widoczna” opisane słowami. Tam też „Dodaj albo utnij z boku” powiększa obszar z każdej strony; obiekty jadą razem z Terenem.

„Zapisz jako obiekt” (O): obrysuj coś zbudowanego (Teren, Tło, obiekty), nazwij, a trafi do Moich obiektów w katalogu, dostępnych w każdej planszy tej przeglądarki. Wstawia się go kliknięciem, środkiem pod kursorem; puste kratki są przezroczyste, a Start, Koniec i to, czego nie może mieć pomieszczenie, się pomija.

Malowanie: wybierz warstwę (Teren albo Tło) w pasku, teksturę w katalogu i narzędzie Maluj lub Prostokąt. Budynek to prostokąt ściany i dachu na warstwie Tło, a na nim okna i drzwi. Tekstury już użyte w planszy są na początku listy.

Własne Tekstury i Klocki: admin rysuje je w edytorze pikseli („Nowa tekstura” w Teksturach, „Nowy klocek” w Klockach, ✎ przy własnej, żeby zmienić). Tekstura to 16 klatek 16×16, jedna na każdy układ brzegów: pomarańczowa kreska pokazuje odsłonięty brzeg, a podgląd maluje nią mały pokój. Najszybciej narysować klatkę 0, „Kopiuj klatkę”, „Wklej do wszystkich” i dorysować brzegi. Klocek ma od 1×1 do 4×4 kratek, stoi jak Teren ze wszystkich stron i zawsze trafia w kratki. Narzędzia: ołówek (P), gumka (E, też prawy przycisk), wiadro (F), pipeta (K, też Alt), Ctrl+Z; „Wgraj PNG” bierze arkusz dokładnego rozmiaru (dla tekstury także jedną kratkę 16×16 do wszystkich klatek). Zapisują się na serwerze (trzeba być zalogowanym w grze; zmieniać może tylko admin) i są w katalogu każdej planszy w każdej przeglądarce. „Testuj” i „Eksportuj” dokładają do planszy te użyte (`own`), a `npm run level:import` zapisuje je jako `public/assets/sprites/texture-<id>.png` i `block-<id>.png` z wpisami w manifeście, a z planszy je zdejmuje (docs/adr/0005).

| Skrót | Działanie |
| --- | --- |
| V, B, G, R | zaznaczanie, malowanie, gumka, prostokąt (z Alt malowanie i prostokąt usuwają) |
| I | pobranie tekstury z planszy |
| O | zapisanie obrysowanego fragmentu jako własnego obiektu |
| Ctrl+S | zapis planszy w edytorze |
| kółko, Shift+kółko, Ctrl+kółko | przesuwanie w pionie, w poziomie, powiększenie |
| prawy lub środkowy przycisk | przesuwanie widoku |
| Shift+klik, ramka | zaznaczanie wielu obiektów |
| Alt przy przeciąganiu | odwraca przyciąganie |
| strzałki, Shift+strzałki | przesunięcie o 1 px, o kratkę |
| Ctrl+D, Delete, Ctrl+Z, Ctrl+Shift+Z | powielenie, usunięcie, cofnięcie, ponowienie |

## Strojenie ruchu

Wszystkie wartości są w `src/config/gameplay.ts`.

## Sterowanie na klawiaturze

Strzałki lub A/D: ruch. Spacja, W lub strzałka w górę: skok. X: oddech. E: interakcja. C lub Shift: Zryw (po Rozdziale I).
