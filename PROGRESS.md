# GridFlow v3 – folytatási pont

2026. december 13. · `development/gridflow-integration`

- Az integráció megőrzi a vizuális és a párhuzamos fejlesztői ág történetét. Együtt fut rajta a historikus lefedettségjelzés, a beágyazott Adattár nyelvváltása, a napi energiaösszesítés, a termelési szerkezet és az axonometrikus alállomási ábra mellett az egyvonalas nézet.
- Az európai piaci térképen a vezérlők, a nézetmagyarázatok és az országadatlapok feliratai magyarul és angolul követik a nyelvváltást. A nézet és az időpozíció megmarad. Az árkülönbség, a piaci korlát és a fizikai áramlás külön mutató.
- Ellenőrzések demóadatokon: 64 napi energetikai ellenőrzés, a historikus egység- és böngészőteszt, 63 piaci ellenőrzés. A közös böngészőteszt 1440, 390 és 320 pixeles méretet futtat mindkét témában. Az alállomás külön vizuális ellenőrzése a párhuzamos ágon történt.
- Az időjárási térkép [ebf934a](https://github.com/szokesandor1986/GridFlow-Analytics-v2/commit/ebf934a7068feeed5f549ea9ebf1f1e61148a448) rétegei, jelmagyarázata, idővonala, helyi adatlapja, kurzorinformációja és erőművi becslése magyarul és angolul követik a nyelvváltást. A kiválasztott réteg, időpont és erőmű megmarad. A demó saját adatforrásjelzést kapott. A csökkentett mozgású szélréteg rövidebb, halványabb vonalakat használ, hogy az alaprajz olvasható maradjon.
- 41 időjárásmodell- és 47 rácsellenőrzés, valamint a böngészős regresszió mind a hat méret–téma kombinációban sikeres. A térképet 1440 pixeles világos és 320 pixeles sötét képernyőképen is átnéztem. 320 pixelen az idősor tengelyfeliratai kicsik.

## Gáz és lenyitható időjárási elemzés

- A gáztérkép mind a négy nézete magyarul és angolul működik. A határponti és LNG-részösszegek mellett megjelenik az adatot közlő pontok száma. Az összesítő idősor résként jelöli a hiányos napokat, ezekre becsült belföldi felhasználás sem jelenik meg. [67fdcac](https://github.com/szokesandor1986/GridFlow-Analytics-v2/commit/67fdcac570230b11aa9e3bb3f69ba1cdece13c02) és [34ce615](https://github.com/szokesandor1986/GridFlow-Analytics-v2/commit/34ce615e68d80f5455c9c39f3142c27ab3e2adff)
- A lenyitható időjárási elemzés a vezérlők, idősorok, táblázatok és korrelációs ábrák nyelvét a főoldallal együtt váltja. Az időablak, a kiválasztott települések és az elemzési év megmarad. A paraméterérték nélküli demó URL működik. [26c12c5](https://github.com/szokesandor1986/GridFlow-Analytics-v2/commit/26c12c54489ba97ef92ba9b64e9654d45e8cbae8)
- Sikeres a 38 gázipari ellenőrzés, az időjárási összefüggés- és archívumteszt, a statikus oldalszerkezeti teszt és a közös Playwright-regresszió mind a hat méret–téma kombinációban. Külön böngészőpróba ellenőrizte a hiányzó adatfájlok kétnyelvű jelzését, a részleges gázjelentést és az idősor hézagát. A gázvezetékes térképet 1440 és 320 pixeles, a napelemes elemzés ábráját 1440 és 390 pixeles képernyőképen is átnéztem.
- A régi SPA-teszt két erőművi ellenőrzése már a korábbi integrációs állapotban is eltér. Mindkét állapot két SVG-térképet talál az Erőművek szakaszban, a Most térképén pedig a határnyilak és a kiesésjelölők animációját is látja. A két ellenőrzést külön összehasonlítottam. A teszt állításai változatlanok.
- Következő csomag a lenyitható gáz- és hálózati modulok nyelvi auditja és a mobilos jelmagyarázat ellenőrzése. A gázvezetékes nézetben 320 pixelen a jelmagyarázat túl sokat takar a térképből.
