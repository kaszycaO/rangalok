# Wyprawa – drugi tryb wieloosobowy: specyfikacja (v0.1)

Drużyna 1–6 graczy online przechodzi kolejne Krainy w duchu Risk of Rain: trudność rośnie z czasem, a siła graczy z przedmiotów ze skrzynek. Słownictwo jak w `CONTEXT.md`.

## Ustalenia (z rozmowy)

| Temat | Decyzja |
|---|---|
| Walka | Wampiry mają punkty życia, które rosną z czasem; każda Broń i Kołki zadają obrażenia. Tylko w tym trybie: Fale i fabuła bez zmian. Na starcie Wampirek ginie od jednego trafienia. Gracz zostaje przy sercach. |
| Ogłuszenie | Wampir, który przeżył skok na głowę, przez 0,9 s stoi i nie rani. Strażnika Krainy i Izabeli to nie zatrzymuje: tylko przez 0,5 s nie ranią dotykiem *(balans)*. |
| Skrzynki | Otwarcie kosztuje Pędzle zdobyte na wampirach: mała tanio, duża ok. 2–3 razy drożej *(balans)*; ceny rosną z trudnością. Każdy gracz ma własne Pędzle, te same wydaje w bazarze. Zerują się po grze i nie trafiają do fabuły ani na konto. |
| Łupy | Skrzynkę otwiera się raz, za Pędzle jednego gracza. Przedmiot wypada na ziemię z widoczną nazwą i leży, dopóki ktoś go nie podniesie Interakcją; może to być każdy, więc drużyna dzieli się łupami. Skrzynek jest więcej przy większej drużynie *(balans)*. |
| Depozyty | Słój z pędzlami, otwierany za darmo: 5–10 Pędzli na początku, później więcej, tak jak za wampiry *(balans)*. Pozostali stojący gracze dostają połowę. 6 w Krainie i po 2 więcej na każdego kolejnego gracza. |
| Pingi | Ping pokazuje się w świecie, a gdy jest poza ekranem, przy strzałce na krawędzi z nickiem i treścią. Przez ten czas widać go też pod nickiem gracza w rogu. Tak samo w Falach. |
| Droga do Posągu | Dopóki Posąg śpi, od gracza prowadzi do niego delikatna smuga dymu farb, trasą do przejścia skokiem. Liczy ją strona, więc nie obciąża sieci. |
| Pędzle za zabójstwo | Zabójca dostaje pełną stawkę, każdy inny stojący gracz połowę. |
| Podniesione przedmioty | Nie da się ich wyrzucić ani oddać; niepodniesione przepadają po przejściu do kolejnej Krainy. |
| Kumulacja | Od 1.01.2027 każde Znalezisko ma maksimum działających sztuk i jeden z trzech sposobów kumulowania. **Równo:** każda sztuka dodaje tyle samo. **Lawinowo:** każda mnoży to, co dały poprzednie. **Coraz słabiej:** każda daje mniej niż poprzednia. Zwykłe mają zwykle maksimum 10 albo 5, Rzadkie 5, Epickie 3, Legendarne 1–4; Lekkie stopy działają do limitu biegu. Przedmiot na maksimum nie wypada już ze skrzynek otwieranych przez tego gracza, a nadmiar (np. ze skrzynki kolegi) przyjmuje Safed. |
| Przedmioty dla drużyny | Szybkie ręce, Masz mój miecz, Wspólny koc, Inspiracja, Anioł stróż i Ostatnia scena nie wypadają, gdy w Wyprawie jest jeden gracz. |
| Opisy | Krótki (co rośnie i o ile) na ziemi, po podniesieniu, w panelu i u Safed. Pełny, ze sposobem kumulowania i maksimum, w Kolekcji, w menu nad grą i na kartach kupców. |
| Kolekcja | Ekran w menu Multiplayera ze wszystkimi Znaleziskami i każdą Broń. Nieznalezione są wyszarzone, z nazwą i jakością, ale bez opisu. Zapisuje ją serwer meczów na koncie od razu przy podniesieniu, więc przerwana Wyprawa niczego nie zabiera. Liczy się też to, z czym gracz zaczyna. |
| Broń | Gracz ma zawsze dwa miejsca na Broń i przełącza je przyciskiem „Zmień”; każda Broń ma własne odnowienie. Zaczyna z Czosnkowym oddechem i pustym drugim miejscem. Nowa Broń zajmuje puste miejsce, a gdy oba są zajęte, zastępuje trzymaną, która wypada na ziemię. Oddech też można tak wymienić. Ruchome kołki zajmują jedno miejsce na stałe, ale nie liczą się jako Broń: przełącza się na nie tak samo, a strzelają tylko w powietrzu, także w świetle Oświetleniowca i z HeadCrasherem. |
| Przedmioty ogólne | Np. „+obrażenia” i „krótsze odnowienie” działają na każdą Broń. |
| Efekty | Broń albo przedmiot może nałożyć na wampira efekt. Zaczadzenie: obrażenia w czasie, przedmiot, który nakłada je, gdy trafia czosnkowa Broń. Krwawienie: obrażenia w czasie, nakłada je Nóż do czosnku. Podpalenie: 2 obrażenia na sekundę za każde, do 10 naraz; wszystkie gasną 3 s po ostatnim. Nakładają je Dezodorant z zapalniczką, Rozgrzany olej i Ognisty ślad *(balans)*. Krwawienie i Podpalenie rosną i maleją razem z obrażeniami gracza, np. u Medyka. |
| Moce ruchu | Każdy ma Zryw od startu. Podskok radości i Zniknięcie (oba Epickie) to przedmioty. Posąg, Bramy i większość skrzynek są osiągalne samym skokiem i Zrywem; najwyżej 1–2 duże skrzynki w Krainie wymagają Podskoku albo podbicia. |
| Porażka | Powalenie jak w Falach: 30 s na Wskrzeszenie. Potem Wyłączenie: gracz ogląda innych i wraca w następnej Krainie z połową serc i wszystkimi przedmiotami. Gra kończy się, gdy nikt nie stoi na nogach. |
| Cebula | Gracz solo zaczyna z jedną. Kolejne wypadają ze skrzynek, dla wszystkich; najwyżej jedna naraz. |
| Leczenie | Po 20 s bez trafienia wraca 1 serce i tak dalej, aż do pełna *(balans)*. Pokonanie Strażnika Krainy leczy drużynę do pełna. Przedmioty: szybsza regeneracja, serce co ileś zabójstw, osłona na jedno trafienie, która się odnawia. |
| Oświetleniowiec | W jego świetle i przez 1 s po wyjściu z niego żadna Broń nie działa. Światło nie rani. |
| Długość | Ok. 25–30 minut do Izabeli: 4 Krainy po ok. 5–6 minut i finał *(balans)*. |
| Trudność | Rośnie stale z czasem gry, każda kolejna Kraina dokłada skok, zależy też od liczby graczy; w kolejnej Pętli rośnie dalej bez cofania. Podnosi życie wampirów, ceny skrzynek i dochód Zarządcy. Trafienie wampira (także tym, czym rzuca albo co po nim zostaje) zabiera pół serca, trafienie Strażnika Krainy i Rani Izabeli całe; trudność tego nie zmienia *(balans)*. HUD pokazuje czas i nazwany próg, np. „Spokojnie” → „Szaro” → „Bardzo szaro” → „Rani patrzy”. |
| Zarządca | Pierwsze 8 sekund daje na rozejrzenie się, a pełny Wampir przychodzi dopiero przy trudności 1,12. Dostaje punkty stale, szybciej w większej drużynie, a wraz z trudnością prawie tyle samo (od 1.01.2027: więcej wampirów na początku, mniej naraz od progu „Szaro”). Wampirza Mama rodzi co 5–9 s i ma najwyżej 2 żywe Wampirki *(balans)*. Losuje cel zakupu: czasem od razu najsłabsze, czasem odkłada na Mamę, Strażnika albo Elitarnego. Wampiry wychodzą poza ekranem, w pobliżu losowego gracza. Limit żywych naraz; przy pełnym oszczędza. Podczas walki z Strażnikiem Krainy działa z mniejszym dochodem. |
| Elitarne | Zarządca kupuje je za wyższą cenę od progu „Szaro” (ok. 8. minuty); od drugiej Pętli możliwe dwa modyfikatory naraz. Każdy ma obrys w kolorze swojego modyfikatora oraz jego ikonę i nazwę nad głową; Elitarny daje więcej Pędzli. Modyfikatory: Pancerny, Szybki, Uparty (nie ucieka przed oddechem), Olbrzymi (większy, dużo życia, wolniejszy), Krwiopijca (po trafieniu gracza odzyskuje pełne życie), Wybuchowy (po śmierci plama, która po chwili pęka), Szary (wampiry obok dostają mniej obrażeń). |
| Posąg | Uruchamia go każdy gracz Interakcją, kiedy chce. Boss wychodzi obok, ma pasek życia na ekranie, ściany się nie zamykają. W 1. Krainie ma 40% życia, w 2. 70%, od 3. pełne; każdy kolejny gracz dodaje mu 30% *(balans)*. Po wygranej wypada jeden przedmiot Rzadki lub lepszy na każdego gracza. Bossowie nie powtarzają się, dopóki nie wyczerpie się pula; od drugiej Pętli może wyjść dwóch naraz. |
| Bez spojlerów | W puli bossów nie ma Ruti ani Trytytki bez maski. Trytytka występuje tylko jako „Zamaskowana Wampirzyca”, także w nazwach i Dymkach. Obok niej i Vladimira: wzmocnione zwykłe wampiry i nowy boss. |
| Przejście dalej | Gotowość zgłasza się Interakcją przy Bramie, nad nim widać np. „2/4”. Wszyscy stojący gotowi: od razu; co najmniej połowa: odliczanie 30 s. Przy dwóch Bramach wygrywa więcej głosów, przy remisie po odliczaniu dalsza podróż. Powaleni i Wyłączeni nie głosują, przechodzą z drużyną i wstają w następnej Krainie. Pędzle przechodzą dalej. Przedmioty nie leżą na samej Bramie, a Interakcja działa na to, co bliżej, więc żaden przedmiot nie zablokuje wyjścia. Po otwarciu Bramy Zarządca wraca do pełnego dochodu, a czas płynie. |
| Po 4. Krainie | Dwie Bramy: do Izabeli albo dalej w podróż (kolejne 4 Krainy i ten sam wybór). |
| Nocny targ | Przystanek bez wampirów, w którym czas gry stoi; wychodzi się z niego od razu do następnej Krainy, a po 4. Krainie stoją w nim obie Bramy. Brama do niego otwiera się obok zwykłego z szansą 35% po każdym Strażniku Krainy, ale co najmniej raz na 4 Krainy. Sovereign: trzy karty przedmiotów, osobne dla każdego, z przelosowaniem. Dadi: dwa razy losowa Broń. Safed: zamienia jedno Znalezisko (także Cebulę) albo Broń na Kupon tej samej jakości; najpierw wybiera się z listy, potem „Oddaj”. Kuponem płaci się u Sovereigna zamiast Pędzlami, za jedną kartę tej samej albo gorszej jakości; schodzi najgorszy Kupon, który wystarcza. Ruchome kołki i jedyna Broń gracza nie są na wymianę (ta druga: chyba że ma HeadCrashera). Hulia: zupa (pełne serca) i Cebula. Uliczny artysta: Hazard. Zakup trafia od razu do kupującego; ceny rosną z trudnością. |

## Broń

| Broń | Działanie | Czosnkowa |
|---|---|---|
| Czosnkowy oddech | jak w Falach | tak |
| Ząbki czosnku | rzut po łuku, jak w Falach | tak |
| Cebulowa bomba | wybucha po chwili i zostawia łzawiącą chmurę, która spowalnia | nie |
| Wianek-bumerang | leci prosto i wraca, trafia w obie strony | tak |
| Kadzidło | krąg dymu wokół gracza, który stale rani | nie |
| Pasta czosnkowa | plama na ziemi, rani wchodzących | tak |
| Kołek osikowy | rzut na wprost, przebija do 3 wampirów w linii | nie |
| Nóż do czosnku | rzut, nakłada Krwawienie | nie |
| Dezodorant z zapalniczką | zionie ogniem jak oddech, nakłada Podpalenie | nie |
| Miecz dwuręczny (od 1.01.2027) | cięcie co 0,6 s: 8 obrażeń wszystkim przed graczem do 2 pól; ma własny przycisk Blok *(balans)* | nie |

**Cięcie** trwa 0,13 s i przez cały ten czas rani każdego, kogo dotknie ostrze, raz na cięcie. Liczy się też miejsce, w którym wampira widać na ekranie gracza, a nie tylko to, gdzie jest już na serwerze. Stuknięcie do 0,25 s za wcześnie albo w trakcie Bloku nie przepada: cięcie rusza, gdy tylko może. Miecz jest rysowany przed graczem i nie zasłania go.

**Blok** działa tylko z Mieczem w ręce: przycisk na telefonie (widoczny tylko wtedy) albo klawisz F, który można zmienić w Ustawieniach. Trwa 0,4 s, a potem odnawia się 4 s; Szybkie płuca tego nie skracają. Zasady *(balans)*:

- Zatrzymuje z każdej strony dotyk wampirów i pociski: teczki, pędzle, monety i kłębki. Nie zatrzymuje ataków zaznaczonych na ziemi, fal po lądowaniu, ataków na obszar wokół Strażnika, plam ani Szarości Izabeli.
- Wampir, który dotknął albo rzucił, jest ogłuszony na 0,9 s, jak po Kołkach. Strażnik Krainy tylko przez 0,5 s nie rani dotykiem.
- W czasie Bloku nie można ciąć. Zmiana na drugą Broń kończy Blok. W świetle Oświetleniowca i z HeadCrasherem Blok nie działa.
- Widzi go cała drużyna: miecz pionowo przed graczem i jasna tarcza.

## Strażnicy Krain

Każdy atak zapowiada gest.

| Boss | Ataki |
|---|---|
| Vladimir | jak w Falach: szarża, błysk aparatu, lot; w locie leci jako nietoperz nad najbliższym graczem, a 1,2 s przed nurkowaniem zaznacza na czerwono ziemię, na którą spadnie |
| Zamaskowana Wampirzyca | jak w Falach: krzyk, pędzle, tarcza, wybuch |
| Wampirza Prababcia (nowa) | w bujanym fotelu; toczy kłębki wełny po ziemi, woła Nietoperki, zasłania się szalem |
| Komendant Straży (nowy) | ogromny; skok z falą uderzeniową, rzut teczkami; najpierw trzeba rozbić pancerz |
| Poborca Barw (nowy) | wciąga graczy workiem, stempel spada z góry w zaznaczone miejsce, sypie monetami; wciągnięty gracz traci część Pędzli zamiast serca, a po pokonaniu bossa wracają one do właścicieli |

**Półka Posągu.** Strażnik nigdy nie schodzi z płaskiej półki, na której stoi jego Posąg: tam chodzi, tam skacze, szarżuje i nurkuje. Rzuty i fale dosięgają dalej.

**Osłona.** Gdy przez 3 s nikt nie stoi na tej półce ani najwyżej 5 kafli nad nią, Strażnik czeka przy Posągu i nic go nie rani, także wcześniejsze podpalenie czy krwawienie. Widać to po błękitnej otoczce i napisie. Osłona znika, gdy ktoś wróci. Życia nie odzyskuje.

Strażnik, który mimo to utknie, wraca do Posągu jako nietoperz: widać go całą drogę, nikogo nie rani i nie da się go trafić, a miejsce lądowania jest zaznaczone i leży co najmniej 4 kafle od każdego gracza. Po lądowaniu zaczyna od odpoczynku.

## Finał: Rani Izabela

Osobna, zamknięta arena z platformami, bez skrzynek i Zarządcy; wampiry woła tylko Izabela. Jej życie rośnie z liczbą graczy i trudnością. Między fazami krótka przerwa i +1 serce dla każdego. Wyłączony gracz nie wraca do końca walki. Pokonanie jej kończy grę zwycięstwem.

| Faza | Życie | Ataki |
|---|---|---|
| 1. „Drobna sprawa” | 100–66% | wachlarz teczek, szybkie przeloty z falą przy lądowaniu |
| 2. „Termin minął” | 66–33% | unosi się i woła Elitarnych, stemple spadają w zaznaczone miejsca; schodzi po pokonaniu pomocników |
| 3. „Wszystko szare” | 33–0% | szarość zalewa arenę od boków i co kilka sekund zabiera serce stojącym w niej; ataki z faz 1 i 2 razem, krótsze przerwy |

## Krainy

Na każdy etap losuje się jedną z dwóch. Tylko miejsca z wydanych Poziomów i nowe, bez spojlerów. Ok. 200 × 55 kafli, kilka pięter, pętle zamiast ślepych zaułków. Start, Posąg i skrzynki stają losowo w jednym z wielu przygotowanych miejsc.

| Etap | Kraina 1 | Kraina 2 |
|---|---|---|
| 1 | Dachy bazaru | Stare Miasto |
| 2 | Ghaty (Topielec) | Ogrody (Niewidek) |
| 3 | Studio filmowe (Oświetleniowiec) | Galeria (Urzędnik) |
| 4 | Archiwum (Służby specjalne, Urzędnik) | Pałac (Służby specjalne, Oświetleniowiec) |
| Finał | Sala Tronowa | – |

Podstawowe wampiry (Wampirek, Wampir, Wampirza Mama, Nietoperek, Wampirzy strażnik) są wszędzie; w kolejnych Pętlach specjalne mogą wyjść też we wcześniejszych Krainach.

**Bez Dziur.** Nikt nie może wypaść z Krainy. Rzeka w Ghatach to płytka woda: chodzi się po jej dnie bez utraty serc i bez spowolnienia, wampiry też. Walidator odrzuca Krainę z Dziurą.

**Miejsca na Posąg** są 3–4 w Krainie, każde na płaskiej półce długiej na co najmniej 30 kafli. Tego też pilnuje walidator.

## Znaleziska i Skrzynki

\* nowy; reszta jest w Falach, czasem z innym działaniem.

- **Zwykłe:** Ostry czosnek\* (+obrażenia), Dalej (zasięg), Szybkie płuca\* (krótsze odnowienie), Lekkie stopy (bieg), Grube podeszwy\* (mocniejsze Kołki), Ciepłe skarpety\* (szybsza regeneracja), Łowczyni (więcej Pędzli), Szczypta chili\* (szansa na podwójne obrażenia), Rozgrzany olej\* (pokonany wampir wybucha i podpala sąsiadów, także łańcuchowo), Czosnkowy pancerz\* (1 trafienie na Krainę, odnawia go Brama), Odwaga\* (+20% obrażeń wampirom do 3 pól, co czwarta sztuka +1 pole), Targowanie\* (tańsze Skrzynki), Pierwsze wrażenie\* (+30% obrażeń wampirom z pełnym życiem).
- **Rzadkie:** Zaczadzenie\*, Sprężyna (skok), Mocne serce (+1 serce), Termofor\* (serce co ileś zabójstw), Odrzut, Szybkie ręce (Wskrzeszanie), Pogromca\* (+obrażenia bossom i Elitarnym), Cebula, Ruchome kołki\* (w powietrzu wystrzeliwują Kołki w dół; wracają po 3 s, do tego czasu skok na wampira nie działa), Amok\* (+15% obrażeń za każde pełne brakujące serce), Ognisty ślad\* (Zryw przez wampira nakłada 2 Podpalenia i nie boli), Masz mój miecz\* (sojusznicy do 10 pól: +10% obrażeń, Lawinowo; od kilku graczy tylko najsilniejszy), Wspólny koc\* (sojusznikom do 10 pól serca wracają o 25% szybciej; tylko najsilniejszy).
- **Epickie:** Podskok radości, Duże stopy\* (szersze pole Kołków), Zniknięcie, Osłona z wianka\* (blokuje trafienie i się odnawia), Seria (dodatkowy pocisk albo drugie zionięcie, a dla Miecza +60% obrażeń), Łańcuszek lampek\* (trafienie przeskakuje na kolejne wampiry), Inspiracja\* (+15% obrażeń za każdego sojusznika do 10 pól, Lawinowo, liczy się najwyżej 3), Anioł stróż\* (po Wskrzeszeniu obie osoby są nietykalne przez 3 s).
- **Legendarne:** Przez maskę (czosnkowa Broń działa na Służby specjalne), Złoty ząbek\* (co piąty atak zadaje potrójne obrażenia), Duch Dadi\* (towarzyszka, która sama rzuca czosnkiem), HeadCrasher™\* (żadna Broń nie działa, a Skrzynki jej nie dają; spadając, nie dostaje się obrażeń; Kołki ranią każdego wampira, tym mocniej, im wyższy upadek; pokonany wampir odpycha inne o 2 pola), Bollywoodzki finał\* (co 5., z drugim co 3., z trzecim co 2. pokonany wampir ogłusza wszystkie do 10 pól na 2 s), Ostatnia scena\* (gdy stoi tylko ten gracz: +50% obrażeń i szybsze Wskrzeszanie).
- **Broń:** Rzadka: Ząbki czosnku, Pasta czosnkowa, Dezodorant z zapalniczką. Epicka: Nóż do czosnku (od 1.01.2027), Kołek osikowy, Cebulowa bomba, Wianek-bumerang, Kadzidło, Miecz dwuręczny (od 1.01.2027).

Opisy w grze podają dokładne liczby i biorą je z `src/config/expedition.ts`, więc zmiana balansu zmienia też opis.

| Skrzynka *(balans)* | Zwykły | Rzadki | Epicki | Legendarny |
|---|---|---|---|---|
| Mała | 78% | 18% | 3,5% | 0,5% |
| Duża | – | 75% | 21% | 4% |

**Przeklęta skrzynka:** rzadka i darmowa; daje Epicki lub lepszy przedmiot razem z Klątwą na resztę gry. W ok. 40% Krain, najwyżej jedna *(balans)*.

## Klątwy

Klątwa jest przyczepiona do przedmiotu i widoczna przed podniesieniem; dostaje ją ten, kto podniesie. Kumulują się. Zdejmuje je tylko Hulia na Nocnym targu, za sporą cenę.

| Klątwa | Utrudnienie *(balans)* |
|---|---|
| Krucha | −1 maks. serce, nigdy poniżej 1 |
| Wampirzy magnes | wampiry wolą tego gracza jako cel |
| Zadyszka | odnowienie dłuższe o 25% |
| Zimne stopy | regeneracja serc dwa razy wolniejsza |
| Drożyzna | skrzynki kosztują gracza o 40% więcej |
| Dług u Rani | gdy gracz otwiera skrzynkę, obok wychodzi wampir |

## Klasy

Te same co w Falach, bez Łasucha, a od 1.01.2027 także Szermierz, którym gra się tylko w Wyprawie. Wybiera się je w Poczekalni. Klasy z Fal odblokowuje się w Falach, a Szermierza w Wyprawie: trzeba pokonać Kołkami 30 wampirów w jednej Wyprawie. Liczą się też Ruchome kołki i Wampirki od Mamy, a Wyprawa nie musi być wygrana. Nową Klasę pokazuje podsumowanie Wyprawy. Kto wybrał Klasę z innego trybu, gra Podstawową. Zasady w tym trybie *(balans)*:

| Klasa | Zaleta | Wada |
|---|---|---|
| Podstawowa | – | – |
| Medyk | zaczyna z Nożem do czosnku zamiast oddechu, wskrzesza 2× szybciej, bieg +25% | każda Broń −25% obrażeń (także Krwawienie) i −25% zasięgu |
| Tank | 5 serc zamiast 3 | bieg −30% |
| Hazardzista | zaczyna z oddechem, a druga Broń jest losowa (75% rzadka, 25% epicka), każda skrzynka ma 15% szans na jakość o stopień wyższą, los u artysty −50% | skrzynki droższe o 15%, karty Sovereigna o 25% |
| Fanatyk czosnku | zaczyna z oddechem i Ząbkami czosnku, czosnkowa Broń odnawia się o 1/3 szybciej i od startu nakłada słabe Zaczadzenie | zasięg oddechu −25%, skok −15%, każda inna Broń −25% obrażeń |
| Szermierz | zaczyna z Mieczem dwuręcznym zamiast oddechu, 4 serca zamiast 3 | −50% obrażeń wampirom oddalonym o 4 pola lub więcej |

## Ranking, nagrody i dane

- **Kromki chleba** na Skiny i emotki: 10 za Krainę, do 10 za wampiry i 20 za zwycięstwo (docs/Fale-multiplayer.md §20).
- **Ranking** osobny od Fal, podzielony według liczby graczy, z dwiema tabelami: „Najszybciej do Izabeli” (czas zwycięstwa w pierwszej Pętli) i „Najdalsza podróż” (liczba ukończonych Krain, remis: krótszy czas; także po porażce). Przy wyniku zapisuje się też liczba pokonanych wampirów.
- **Osiągnięcia:** Pierwsza podróż (ukończ pierwszą Krainę), Audiencja u Rani (pokonaj Izabelę), Bez paszportu (pokonaj ją solo), Jeszcze jedna rundka (ukończ drugą Pętlę), Zwrot podatku (pokonaj Poborcę Barw, zanim komukolwiek zabierze Pędzle), Z klątwą na ty (pokonaj Izabelę z 3 Klątwami), Ekspresem (pokonaj ją w mniej niż 25 minut), Kolekcjoner (20 przedmiotów naraz).
- **Postacie gracza:** Poborca Barw za pierwsze pokonanie go; Komendant Straży za pokonanie Izabeli (postać Izabeli odblokowuje już fabuła).
- **Dane do balansu**, bez nicków i kont: w której Krainie i od czego giną gracze, co biorą ze skrzynek, jak długo grają, ile wampirów pokonali. Od 25.12.2026 także każda walka ze Strażnikiem i z Izabelą: kto przyszedł, po ilu minutach w Krainie obudzono Posąg, ilu graczy stało i ile przedmiotów (Znaleziska i Broń) mieli średnio, jak długo trwała, ile było w niej Powaleń i czy na niej skończyła się Wyprawa. Od 31.12.2026 także ile życia zostało Strażnikowi po przegranej.
- **Zestawy przedmiotów** (od 31.12.2026): przy każdej walce ze Strażnikiem zapisuje się, co dokładnie miał każdy stojący gracz (Znaleziska, Broń, Cebula) i jak mu poszło w tej walce: trafienia, Powalenia, zabójstwa, zadane obrażenia. Do tego to, co miał na końcu Wyprawy, i ile życia zabrał wampirom czym (każda Broń, Kołki, Duch Dadi, Zaczadzenie, Krwawienie, Podpalenie).
  - Panel admina, zakładka „Balans Wypraw”, stawia graczy z danym przedmiotem (albo parą) obok graczy bez niego, ale tylko po tylu samo ukończonych Krainach i w tak samo licznej drużynie. Bez tego każdy przedmiot wyglądałby na dobry, bo kto zajdzie daleko, ma ich więcej.
  - Poniżej 10 porównań wynik to przypadek i panel to zaznacza. Cała drużyna wygrywa albo przegrywa razem, więc o samym graczu więcej mówią trafienia, Powalenia i obrażenia. Kto ma dany przedmiot, może mieć też więcej innych: to wskazówka, nie dowód.
- **Przerwane Wyprawy** (błąd gry albo restart serwera, np. przy wdrożeniu) też się zapisują, z oznaczeniem powodu. Panel podaje ich liczbę, ale nie wlicza ich do tabel. Do Rankingu i statystyk kont nie trafiają. Nagłe zabicie procesu dalej gubi trwające mecze.
- **Anonimowość:** Ranking trzyma nicki razem z dokładnym czasem i liczbą pokonanych wampirów, więc od 31.12.2026 dane do balansu mają czas w krokach co 2 minuty, a liczbę wampirów co 25. Z pierwszych 34 Wypraw dawało się dopasować do nicków 32, po zaokrągleniu 7. Przy małej liczbie gier osoba z dostępem do bazy dalej może się czasem domyślić. Wcześniejsze zapisy mają dokładne liczby.

## Sieć

Krainy są ok. 7 razy większe od Bazaru, a wampirów i pocisków jest więcej, więc ruch w sieci mierzy się przed wydaniem. Ma być tak mały, żeby gra na danych komórkowych nie miała przez niego lagów.

**Jak to działa.** Serwer liczy grę 60 razy na sekundę i 20 razy na sekundę wysyła każdemu tylko to, co się zmieniło od ostatniej paczki. Całość dostaje się przy wejściu do Krainy i po powrocie do gry. Pliki Krain strona pobiera wszystkie na początku Wyprawy, więc przy Bramie nikt nie czeka. Własną postać strona przewiduje od razu, a innych rysuje z opóźnieniem 70–240 ms, które samo dopasowuje się do łącza. Gdy łącze nie nadąża, serwer pomija paczki zamiast je kolejkować.

**Pomiar 2026-12-25** (`node tools/network-measure.ts`; boty, 5 minut gry, paczki po kompresji z narzutem WebSocketa i TCP):

| | Do gracza średnio | Najgorsza sekunda | Paczka średnio | Największa | Krok serwera średnio | 99% kroków |
|---|---|---|---|---|---|---|
| Wyprawa, 1 gracz | 3,3 KB/s | 4,6 KB/s | 115 B | 0,8 KB | 0,04 ms | ≤ 0,52 ms |
| Wyprawa, 4 graczy | 4,0 KB/s | 5,5 KB/s | 151 B | 0,9 KB | 0,11 ms | ≤ 0,76 ms |
| Wyprawa, 4 graczy, trzecia Pętla | 4,2 KB/s | 5,5 KB/s | 157 B | 1,1 KB | 0,17 ms | ≤ 0,87 ms |
| Fale, 1 gracz | 3,1 KB/s | 4,8 KB/s | 100 B | 0,7 KB | 0,03 ms | ≤ 0,16 ms |
| Fale, 4 graczy | 4,3 KB/s | 6,2 KB/s | 165 B | 0,9 KB | 0,05 ms | ≤ 0,29 ms |

Wyprawa wysyła więc tyle co Fale, ok. 15 MB na godzinę, a każda paczka mieści się w jednym segmencie TCP (ok. 1,4 KB). Najdłuższy pojedynczy krok w tych pomiarach trwał 12–19 ms (budżet kroku to 16,7 ms). W Falach boty tylko chodzą, więc to górna granica liczby wampirów, a nie zwykły mecz.

## Dołączanie w trakcie

Od 1.01.2027 do publicznej Wyprawy można wejść także po starcie, z Listy gier, kodem albo z linku bota. Gracz pojawia się od razu obok drużyny, z losowymi Znaleziskami do połowy średniej drużyny. Wszystkie zasady są w `Fale-multiplayer.md` §12.3.

## Kolejność prac

Gałąź `multiplayer-new`, osobny commit na etap.

1. Silnik: życie i obrażenia, trudność, Zarządca, Elitarne, próbna Kraina.
2. Skrzynki, Znaleziska, Broń, efekty i Klątwy.
3. Posąg, Strażnicy Krain i Bramy.
4. Nocny targ i finał z Izabelą.
5. Ekrany i sterowanie: Poczekalnia, HUD, telefon, podsumowanie.
6. Osiem Krain i Sala Tronowa.
7. Ranking, Osiągnięcia, dane do balansu, pomiar sieci i test całości.
