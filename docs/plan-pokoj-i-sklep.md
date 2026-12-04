# Plan: konta, pokój, sklep, stragan i Hulia

1. **Konta** (gotowe): [ADR 0004](adr/0004-konta-i-zapis-na-serwerze.md).
2. **Pokój i zakupy – dane** (gotowe). Pokój należy do konta i przetrwa nową grę; Pędzle zerują się z nową grą. Każda rzecz jest do kupienia raz. Zakup od razu zapisuje grę i pokój; testy z edytora niczego nie zmieniają.
3. **Pokój w menu** (gotowe). Akademik Lomdi w Krakowie: widok z przodu, ściany po bokach, sufit, podłoga. Drzwi na wprost po lewej, światło z okien za plecami patrzącego. Pokój jest tłem menu; można go powiększyć. Przycisk „Mój pokój”: przeciąganie rzeczy, „Schowaj”, strzałki na klawiaturze. Pusty jest szary i nabiera koloru z zakupami.
4. **Sklep** (gotowe) z menu, gdy jest Zapis: ok. 15 rzeczy wystroju po 15–80 Pędzli (tapety, podłogi, meble, drobiazgi). Bez żyć i Czosnku. Obrazów nie ma.
5. **Uliczny artysta** (gotowe; roboczo „Sadak Kalakaar”), nachalny; bazar, ghaty, Rang Mahal, ogrody. Pokazuje 3 wylosowane obrazy, kupić można 1 na Interakcję. Trójka zmienia się dopiero po zakupie i jest w Zapisie, osobno dla Poziomu. Kupione wypadają z losowania; pusta jakość oddaje szansę pozostałym. 20 obrazów, parodie znanych dzieł z wampirami i czosnkiem:

   | Jakość | Sztuk | Szansa | Cena |
   | --- | --- | --- | --- |
   | Common | 10 | 60% | 25 |
   | Rare | 5 | 25% | 50 |
   | Epic | 3 | 11% | 100 |
   | Legendary | 2 | 4% | 200 |

6. **Hulia** (gotowe), kuchmistrzyni: głośna, gadatliwa, energiczna, mówi do Lomdi „Mysza”. Bazar, ghaty, Rang Mahal, ogrody; za Cebulą Poziomu, przed trudnym fragmentem. 1 Cebula zebrana w tej grze = 2 Przepisy (czosnkowy i cebulowy; gdy w jednej grupie brak, oba z drugiej). Trzeba mieć co najmniej 2 życia. Oddana Cebula nie wraca do końca gry, także po Game over. Wymiana od razu zapisuje. Znika losowanie Przepisów z Czosnku i Cebuli. Dochodzi po Cebuli w bazarze i ogrodach.
