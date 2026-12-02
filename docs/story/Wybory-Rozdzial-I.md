# Wybory – Rozdział I

Propozycja do poprawy. Źródłem jest `public/story/chapter-1.json`; ten plik to ściąga do czytania.
Liczba przed Odpowiedzią to Sentyment. Id wyborów i Odpowiedzi muszą zostać, bo pamięta je Zapis.

Relacja na początku: Dadi 3, Bechehra 8, Wołodia 4, Chotu 1, Reżyser 1, Izabela -3.
Poniżej 0 Negatywna, 0–2 Neutralna, od 3 Życzliwa, od 8 Bliska.

## P-06 Gabinet Izabeli: Rani Izabela (`izabela-catalogue`)

- **0** (`no`) „Nie.” → dalej fabuła
- **0** (`yes`) „Dobrze. Zrobię.” → Wiedziałam! Na ciebie zawsze można liczyć, złotko. Prowadzi do P-08 i końca gry.

## 1-01 Przebudzenie: Dadi Lahsun (`dadi-awakening`)

- **+1** (`joke`) „Szara, ale gadająca. Edycja limitowana!” → Ha! Humor ci nie wyblakł. To dobrze, przyda się.
- **0** (`calm`) „Siedzenie nigdy mi nie wychodziło.” → To widać. Całą noc wierzgałaś przez sen.
- **-1** (`rude`) „Pani też dziś nie wygląda najlepiej.” → Accha. Szara, gadająca i pyskata. Szczęście, że jestem cierpliwa.

## dadi-portal Dadi o Portalach: Dadi Lahsun (`dadi-portal`)

- **+1** (`honest`) „Trochę się boję.” → To wejdź, bojąc się. Też działa.
- **0** (`brave`) „Wchodzę. Co najgorszego może się stać?” → Zła wróżba, beti. Ale lubię twój zapał.
- **-1** (`distrust`) „A może to ty je zostawiasz?” → Ja? Ja zostawiam tylko rachunki. Wstydź się.

## 1-02 Bechehra na dachu: Bechehra (`bechehra-roof`)

- **+1** (`wave`) „Hej! Ty tam! Zaczekaj, proszę!” → *Postać zatrzymuje się na moment. Potem znika.*
- **0** (`shout`) „Hej! Ty tam!” → *Postać znika.*
- **-1** (`threat`) „Ej! Przestań mnie śledzić!” → *Postać spuszcza głowę i znika.*

## 1-03 Dadi o Bechehrze: Bechehra (`bechehra-gossip`)

- **+1** (`care`) „Może jest samotny.” → Może. Ty jedna o tym pomyślałaś, beti.
- **0** (`neutral`) „Dziwny. Ale kto tu nie jest?” → Mów za siebie. Ja jestem zupełnie zwyczajna.
- **-1** (`fear`) „Wolę trzymać się od niego z daleka.” → Jak chcesz. Bazar ma dużo rogów, ale on ma dużo cierpliwości.

## dadi-turpentine Dadi o Terpentynie: Dadi Lahsun (`dadi-turpentine`)

- **+1** (`joke`) „Wiem, babciu. Wąchałam ją przez całe studia.” → To wyjaśnia twoje poczucie humoru.
- **+1** (`thanks`) „Dzięki, że mnie pilnujesz.” → Ktoś musi, beti. Nogi masz szybsze od głowy.
- **-1** (`rude`) „Wiem, co to terpentyna. Nie jestem dzieckiem.” → Dzieci przynajmniej słuchają.

## 2-04 Turysta z Północy: Wołodia (`wolodia-hello`)

- **+1** (`warm`) „Dzięki. Pokażesz mi potem to zdjęcie?” → Tobie, Lisonok? Nawet w ramce.
- **0** (`neutral`) „Dzięki. Chyba.” → To był komplement. Chyba.
- **-1** (`cold`) „Następnym razem najpierw zapytaj.” → Nu… słusznie. Zasłużyłem.

## 2-04 Turysta z Północy: Wołodia (`wolodia-trust`)

- **+1** (`trust`) „Szukam kogoś, kto wie, co mi się stało. Pomożesz?” → Chciałbym. Naprawdę bym chciał.
- **0** (`neutral`) „Szukam kogoś, kto wie, co mi się stało.” → Rzeka dużo wie. Ale mało mówi.
- **-1** (`secret`) „Nie mówię obcym, dokąd idę.” → Mądra lisica.

## 2-05 Chłopiec od rangoli: Chotu (`chotu-teach`)

- **+1** (`teach`) „Pokażę ci. Uczę dzieci rysować. To znaczy… będę uczyć.” → Naprawdę? Nikt tu już nikogo nie uczy.
- **0** (`quick`) „Mogę ci pokazać. Szybko, bo się spieszę.” → Ja rysuję powoli. Postaram się.
- **-1** (`tease`) „Kwiatów się nie zapomina. Trzeba było ćwiczyć.” → Przepraszam, didi. Próbowałem.

## 2-08 Droga do Rang Mahal: Chotu (`chotu-goodbye`)

- **+1** (`promise`) „Wrócę i narysujemy razem największe rangoli w mieście.” → Obiecujesz? To poćwiczę!
- **0** (`movies`) „Studio filmowe? Zawsze chciałam zobaczyć Bollywood od kuchni.” → Kuchni tam nie ma, didi. Ale są światła!

## 3-03 Reżyser bez akcji: Reżyser (`director-films`)

- **+1** (`fan`) „Klasyka! Babcia puszczała mi je w każdą niedzielę.” → W niedzielę… Zawsze celowałem w niedzielę.
- **0** (`polite`) „Klasyka!” → Tak mówili krytycy. Po latach.
- **-1** (`bored`) „Trzy godziny? Ja bym zasnęła.” → Wszyscy teraz śpią. Z otwartymi oczami.

## 3-04 Czosnek z nieba: Bechehra (`bechehra-rescue`)

- **+1** (`thanks`) „Ty! Dziękuję. Naprawdę.” → *Bechehra kładzie rękę na sercu.*
- **0** (`why`) „Ty! Dlaczego mi pomagasz?” → *Bechehra milczy.*
- **-1** (`suspicious`) „Ty! Czego ode mnie chcesz?” → *Bechehra cofa się o krok.*

## 3-06 Obietnica Reżysera: Reżyser (`director-promise`)

- **+1** (`dance`) „Tylko żeby był taniec w deszczu!” → Deszcz! Tak! Załatwię deszcz!
- **0** (`stunts`) „A kaskaderskie sceny robię sama.” → Widziałem. Ubezpieczyciel dostanie zawału.
- **-1** (`doubt`) „Najpierw niech pan wstanie z fotela.” → …Ostra recenzja. Ale uczciwa.

## 4-03 Znowu Wołodia: Wołodia (`wolodia-offer`)

- **+1** (`invite`) „Możesz iść ze mną. We dwoje raźniej.” → …Nie kuś, Lisonok. Nie wiesz, o co prosisz.
- **0** (`neutral`) „Raczej głodna i zła.” → Najgroźniejsze połączenie.
- **-1** (`accuse`) „Coś ukrywasz, prawda?” → Każdy turysta wozi coś w walizce.

## B-01 Sala Tronowa: Rani Izabela (`izabela-throne`)

- **+1** (`polite`) „Proszę. Nie chcę z panią walczyć.” → Jaka kulturalna! Aż mi cię szkoda. Ale tylko malutko.
- **-1** (`insult`) „Pani nic nie tworzy. Pani tylko zabiera.” → To ocena negatywna, złotko. Zapamiętam.

## B-04 Strażnik czerwieni: Wołodia (`wolodia-reveal`)

- **+1** (`hope`) „Nie musisz tego robić. Wiem, że nie wszystko było grą.” → …Nie mów tak. Będzie mi trudniej.
- **0** (`joke`) „Strażnik? Raczej paser.” → Elegancki paser, jeśli łaska.
- **-1** (`hate`) „Brzydzę się tobą.” → Nu. Tak jest łatwiej.
