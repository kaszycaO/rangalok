# Źródła przepisów (Rozdział I)

Przepisy w `recipes` w `chapter-1.json` są skrócone do 4 linijek składników i 3 kroków, ale ilości, temperatury i czasy pochodzą ze źródeł poniżej. Sprawdzone 6 grudnia 2026.

| Przepis (id) | Źródło | Co poprawiono względem poprzedniej wersji |
|---|---|---|
| Lahsun chutney (`lahsun-chutney`) | [Foodviva – Lasun Chutney](https://foodviva.com/chutney-raita-recipes/lasun-chutney-recipe) | Łyżki → **łyżeczki** (chilli, kolendra, kumin, sól); kumin w nasionach; mielenie bez wody; przechowywanie do tygodnia. |
| Naan czosnkowy (`garlic-naan`) | [Baker Bettie – Homemade Garlic Naan](https://bakerbettie.com/homemade-garlic-naan-recipe/) | Dodano olej i szczyptę cukru; 60 g jogurtu; smażenie 1,5–2 min na stronę na rozgrzanej (nie „bardzo gorącej”) patelni; 2 ząbki, 50 g masła. |
| Dal tadka (`dal-tadka`) | [Cook With Manali – Simple Masoor Dal](https://www.cookwithmanali.com/simple-masoor-dal-recipe-red-lentil-dal/) | „Kmin” → **kumin** (nasiona); gotowanie 25 min ze zbieraniem piany; suszone chilli; 1,5 łyżki ghee; dogotowanie z tadką 3 min. |
| Zupa czosnkowa w chlebie (`garlic-soup`) | [VisitCzechia – Zupa czosnkowa](https://www.visitczechia.com/pl-pl/things-to-do/places/gastronomic-tourism/recipes/soups/g-zupa-czosnkowa); [Winiary – czosnkowe miseczki chlebowe](https://winiary.pl/przepisy/czosnkowe-miseczki-chlebowe-zwz) | Proporcje zgodne (10 ząbków, cebula, ziemniaki, 1 l bulionu, majeranek). Dodano sól i wyjaśnienie, po co podpiekać chleby (żeby nie przeciekały). Wersja kremowa ze śmietanką to wariant własny. |
| Zapiekanka z Placu Nowego (`zapiekanka`) | [Mission Food – Zapiekanka](https://mission-food.com/zapiekanka-polish-pizza/); [Wikipedia – Zapiekanka](https://en.wikipedia.org/wiki/Zapiekanka) | Dodano **keczup** (klasyczny dodatek); bagietka przekrojona wzdłuż; 10–12 min w 200°C. Sos czosnkowy to wariant (nawiązanie do P-03). |
| Pieczona główka czosnku (`roast-garlic`) | [The Kitchn – Easy Roasted Garlic](https://www.thekitchn.com/how-to-roast-garlic-in-the-oven-5341) | Oliwa: 2 łyżki → **2 łyżeczki** (1 łyżeczka na główkę); 40 min w 200°C do miękkości. |
| Onion bhaji (`onion-bhaji`) | [Tasty – Onion Bhajis](https://www.tasty.co/recipe/onion-bhajis) | „Kmin” → **mielony kumin**; woda 80 ml → 3–4 łyżki dodawane po łyżce; olej 160°C, smażenie 3–5 min; poprawiony opis smażenia. |
| Pyaaz kachori (`pyaaz-kachori`) | [Tarla Dalal – Pyaaz ki Kachori](https://www.tarladalal.com/pyaaz-ki-kachori-3636r); [Wikipedia – Kanda kachori](https://en.wikipedia.org/wiki/Kanda_kachori) | Do farszu dodano **mąkę z ciecierzycy** (wiąże farsz) i mieloną kolendrę; koper włoski 1 → 2 łyżeczki; odpoczynek ciasta 15 min; smażenie na małym ogniu ok. 10 min. |
| Kachumber (`kachumber`) | [Veg Recipes of India – Kachumber Salad](https://www.vegrecipesofindia.com/kachumber-salad-kuchumber-salad/) | „Kmin” → **prażony kumin**. Reszta bez zmian. |
| Cebularz lubelski (`cebularz`) | [Kwestia Smaku – Cebularze](https://www.kwestiasmaku.com/kuchnia_polska/drozdzowe_wypieki/cebularze/przepis.html) | **50 g świeżych** drożdży + cukier; 60 g masła, 2 łyżeczki soli; 2 duże cebule obgotowane 1–2 min; drugie wyrastanie po nałożeniu farszu; pieczenie 220°C/15 min → **180°C/20 min**. |
| Francuska zupa cebulowa (`onion-soup`) | [Once Upon a Chef – French Onion Soup](https://www.onceuponachef.com/recipes/french-onion-soup.html) | Karmelizacja 40 → **45–55 min**; gotowanie 20 → 30 min pod przykryciem; wino 100 → 150 ml; zapiekanie 3–5 min w żaroodpornych miseczkach. |
| Pierogi z cebulką (`pierogi`) | [Goethe-Institut – Pierogi ruskie (Nysa), PDF](https://www.goethe.de/resources/files/pdf224/pierogi-nysa-przepis1.pdf) | Ziemniaki **ugotowane**; ciepła (nie gorąca) woda + jajko; twaróg 250 → 350 g; 2 cebule (¾ do farszu, reszta do podania); gotowanie **ok. 2 min od wypłynięcia**. |

## Komentarze przy przepisach

Komentarze w polu `dadi` mówi teraz **Hulia** (zwraca się do Lomdi „Mysza”). Klucz pola nadal nazywa się `dadi`, żeby nie psuć kodu. Warto zmienić go w kodzie i walidatorze na `hulia` (albo `comment`), a potem w JSON-ie.

Komentarz przy zupie cebulowej („Ta zupa nie stygnie. Sprawdzone, Mysza.”) nawiązuje do Książki „O tych, co pachną czosnkiem”, w której Hulia jest kucharką z legendy.
