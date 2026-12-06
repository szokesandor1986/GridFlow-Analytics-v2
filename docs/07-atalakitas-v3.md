# GridFlow v3 átalakítás: terv és állapot

Kérés (Sándor, 2026-12-06): az egész oldal átalakítása a holaszel.hu / holadelej.hu színvonalán (ötlet, nem másolás):
- a kezdés (narancs „MAGAS !” kártya, „Rendkívüli jelenségek” blokk) bazári: nyugodt, olvasható állapotsor kell;
- minden grafika újra; ahol térkép a reális, ott térkép, nagyon igényesen;
- legyen szerkezete (most egy 52 000 px-es lap, 9 szakasz, ismétlések);
- az erőművekre EGYFÉLE animáció legyen, VALÓS adatokkal (Paks blokkonként, szén, gáz, víz, nap, szél, biomassza);
- laikusnak is érthető, villamosmérnöknek is pontos; „Safety first. Power always.";
- átadás: egy nagy csomagban, tesztelve, Chrome-on át a GitHubra.

Jóváhagyott új források: MEKH engedélyesi nyilvántartás, MAVIR nyilvános erőműállomány, OpenStreetMap/Wikidata, Natural Earth.
Szabályok: nincs kitalált adat; hiány ≠ nulla; mért/számított/becsült/előrejelzett külön; „villamos energia", nem „áram" (az áram mennyiség lehet: A); forrás kiírva.

## Elvek (a tervezési áttekintés után)
- Egyetlen emlékezetes elem: a hazai „vezénylőtábla"-térkép (vékonyvonalas, valós határ, folyók, megyehatár, erőművek műszaki jelekkel, vékony animált áramlási vonalak). Minden más csendes.
- A v1 semleges (melegszürke) paletta marad; a státusz színe csak jel + szó mellett, visszafogott; nincs számozott szakaszjelölő (nem sorrend), nincs csupa nagybetűs címke, nincs „→".
- Szerkezet: rövid lap, fejezetenként „első nézet" + lenyíló „Összes ábra" (a régi modulok ott töltődnek be lustán); felül vékony állapotsor.
- Egyféle erőműnézet: térkép + lista + erőmű-közelkép (blokkok, hűtés, élő érték ahol van).

## Fejezetek
Most (hero térkép + kulcsszámok + figyelő sor) · Erőművek · Piac és határok · Hálózat (frekvencia, forgó tömeg, stresszradar) · Időjárás, víz, gáz · Elemzések · Adattár · Módszertan

## Állapot (2026-12-06, átadáskor)
- [x] térképalap (Natural Earth) → assets/gfmap-hu.js (scripts/build_map.py)
- [x] erőműadatok (OSM/Wikidata, ENTSO-E egységszerkezet, Mátra engedély) → plants3.json. **Az MEKH és a MAVIR adatait nem használtuk.**
- [x] gfmap.js térképmotor
- [x] erőműnézet (gfplants3.js): 114 erőmű; egységszintű szerkezet 10 erőműnél; a nap-erőművek csak kis részben vannak felvéve
- [x] új héj (index.html), nyolc fejezet, állapotsor, figyelő sor
- [x] globális stílus (gfv3.css): kártyák, címkék, számozás eltávolítva, világos és sötét téma
- [x] egyféle erőműanimáció (gm-dash); a régi gfexplain/gfplant jelenetek elrejtve, a fájlok megvannak
- [x] tesztek: test_gfmap.js, test_gfplants3.js, test_gfnow.js (CI-ben), test_spa.py átírva (CI-ben nincs)
- [x] színellenőrzés (dataviz validator, világos és sötét): fényesség és színtelítettség rendben; figyelmeztetés: szén (piros) és biomassza (zöld) színtévesztőknél közel van; világos témában a nap, a szél és az egyéb halvány → szöveges címke kíséri
- [ ] a régi modulok diagramjai (hőtérképek, idősorok) csak stílusban egységesek, nincsenek újrarajzolva
- [ ] az Európa-térképek (europa.html) a régi motorral készülnek, lenyíló részben
- [ ] a Kelenföldi Erőmű részletes adatai (gázturbina típusa és teljesítménye, gőzparaméterek, távhő-hőmérsékletek, hűtés, 120 kV-os csatlakozás, 6 kV-os segédüzemi sín) tőle várjuk
- [ ] élő ellenőrzés a GitHub Pages-en (feltöltés után)
