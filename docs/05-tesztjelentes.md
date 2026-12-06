# 5. szakasz – Tesztjelentés és ismert korlátok

Ez a jelentés azt rögzíti, mit ellenőriztünk, mivel és milyen eredménnyel, és mit **nem** tudtunk ellenőrizni. A számok a demo adaton és kitalált klienseken futó tesztekből származnak; a valódi forrásokat (ENTSO-E, HUPX, JAO, Open-Meteo, GIE) a fejlesztői környezet nem éri el.

## 1. Összefoglaló

| Teszt | Mit fed le | Eredmény |
|---|---|---|
| `tests/test_site.py` | mind a 15 oldal szerkezete: cím, nyelv, menü, belső hivatkozások és horgonyok, noscript tartalék, kiegyensúlyozott HTML, nincs külső szkript vagy stíluslap, szóhasználat (nincs „áram” az energia értelmében) | 313 ellenőrzés, hibátlan |
| `tests/test_publish.py` | az elemzés-generátor: tízrészes szerkezet mind a 10 témánál, a közölt számok újraszámolása a `history.json`-ból, hiányzó adat, determinizmus (két futás azonos bájtokat ad), noscript táblázatok | 140 ellenőrzés, hibátlan |
| `tests/test_gfhist.js` | a Historikus adatréteg: óra/negyedóra/nap/hét/hónap/év rács, DST-napok (23 és 25 órás napok), szökőév, súlyozás, folyó időszak, havi tartalék, adat nélküli állapot | 8 próbacsoport, hibátlan |
| `tests/test_inertia.py` | a forgó tömeg becslése: a képlet és a H/LF táblázat egyezése a gyűjtő csoportjaival, érvényes óra és hiány (nem nulla), finom bontású bemenet, RoCoF és sáv, területi összeg és az időben változó tagság (UA, MD, EE, LV, LT), gyűjtés és összesítés végig kitalált klienssel, a közzétételi metszés, 41 gyűjtött zóna (108 ellenőrzés) | rendben |
| `tests/test_fingrid.py` | a Fingrid-letöltő: lapozott és listaválasz, hiányzó negyedórák (óra csak ≥ 3 negyedórából), megszakadás, kulcs nélküli kilépés (19 ellenőrzés) | rendben |
| `tests/test_gfinertia.js` | a megjelenítési réteg számításai: RoCoF és küszöb-E, érzékenységi sáv (azonos az `inertia.py`-val), partíció-szeletelés, hiány = null, összevetés a Fingrid-becsléssel, jellemző sáv, zónasorrend | rendben |
| `tests/test_hist.py` | a visszatöltés és az összesítők: rács, hiány = üres (nem nulla), 70 %-os lefedettségi szabály, CO₂ termeléssel súlyozva, nettó import, maradék terhelés és rámpa-mutatók, manifest hash, újrafuttatás változatlan fájlokat ad, a tár nem tartalmaz kulcsot | 13 próbacsoport, hibátlan |
| `tests/test_status.py`, `tests/test_gflag.js` | az adatfrissesség-napló (`status.json`: utolsó közölt adat és késés adatkörönként, napló 72 futásig, hiányzó fájl = null, nem 0) és a két külön késés-jelzés („Késő forrásadat”: a gyűjtéskori forráskésés 4 órán túl jelez, a szokásos kb. 2,2 órás nem; „Csúszik a gyűjtés”: az 1,5 óránál régebbi fájl jelez; demo nem jelez; a küszöbök felülírhatók; hiányzó adat nem 0) | 17 + 23 ellenőrzés, hibátlan |
| `tests/test_hupx.py` (12 ellenőrzés) | a HUPX-gyűjtő: lapozás, átalakítás, újrapróbálás, 401; minden lekérés között 1,1 s szünet (a HUPX 1 lekérdezés/s korlátja); a típus kis- és nagybetűtől független („PLANNED”), az ismeretlen típus nem „nem tervezett”; gáz-közlések a valódi szerkezetből (mértékegység átváltás nélkül); üres gázlista ≠ sikertelen gáz-lekérés; a gáz hibája nem rontja a villamosenergia-adatot; a felderítő próba csak szerkezetet és darabszámot ír | hibátlan |
| `tests/test_collector_errors.py` | a gyűjtő hibaüzenete (token nélkül, a kérés paramétereivel és az ENTSO-E által megadott okkal) és az aktivált szabályozási energia (17.1.E) tartaléklekérése 400-as hiba esetén (csak 400-nál próbál, más hibánál nem) | 12 ellenőrzés, hibátlan |
| `tests/test_historikus.py` | a Historikus adatok oldal böngészőben: időszak és felbontás, évek összevetése, CSV, hiány kezelése | 91 ellenőrzés, hibátlan |
| `tests/test_gfplants.js` | az erőművi modul logikája böngésző nélkül: vetítés (hat város a határon belül), minden erőmű a magyar határon belül, névpárosítás és kétértelműség, legutóbbi érték, 24 órás energia (≥ 20 érvényes óra), állapotok (termel / 0 MW / nem friss / nincs adat), kiesés, terhelés %, lefedettség, jelalakok | 57 ellenőrzés, hibátlan |
| `tests/test_plants.py` | a `plants.json` integritása (egyedi azonosítók, magyarországi koordináták, források sha256-tal, ASCII tövek, nincs szélerőmű) és a `build_plants.py` szűrése szintetikus CSV-kkel | 22 ellenőrzés, hibátlan |
| `tests/test_gfquality.js` | az adatminőség-jelölések logikája böngésző nélkül: öt minőség, négy különböző vonalstílus, terület-kitöltés, hiányzó adat nem nulla (megszakadó útvonal, tagok összege), budapesti idő CET/CEST a március 29-i és október 25-i átállásnál (23 és 25 órás nap), címke és HTML-szűrés, mozgásgörbék | 40 ellenőrzés, hibátlan |
| `tests/test_tokens.py` | a v3 tokenek: sorozatszínek rögzített sorrendben (világos és sötét), a nyolc erőforrás-típus aliasa, a színpad megegyezik a sötét témával, kontraszt (szöveg ≥ 4,5:1; sötét sorozat ≥ 3:1; világos felületen pontosan a sárga, aqua, magenta van 3:1 alatt), minőség-osztályok, mozgás és csökkentett mozgás, skálák | minden ellenőrzés rendben |
| `tests/test_gfday.js` | „A nap alakja” számításai: helyi nap 23/24/25 órával, nettó terhelés (mért → számított, előrejelzés → előrejelzett, különben nincs adat), esti rámpa, negyedórás árak órás átlaga, megfigyelési szabályok | 43 ellenőrzés, hibátlan |
| `tests/test_wxhist.py` | az időjárási múlt-adattár: kérés (GMT, unix idő, m/s, 100 m-es szél), országos átlag legalább 4 helyből, hiányzó érték null, szökőév (8784 óra), budapesti évhatár, determinisztikus fájl, manifest | 21 ellenőrzés, hibátlan |
| `tests/test_gfwx.js` | az összefüggések számításai: kvantilis, párok, sávmedián és kvartilis, kevés pontú sáv (null), napi párok, hétvége, eltérő rács | 22 ellenőrzés, hibátlan |
| `tests/test_pages.py` | mind a 15 oldal Chrome-ban (Playwright): lásd 3. pont | 926 ellenőrzés, hibátlan |
| `test_collector/freq/hupx/jao/weather/gas/history.py` | az élő gyűjtők (változatlanok): hibatűrés, a hibás forrás nem rontja a meglévő fájlt | mind átment |

Futtatás: README, „Tesztek” szakasz. Az `update.yml` a böngésző nélküli teszteket (gyűjtők, `test_publish`, `test_site`, `test_plants`, `test_gfplants`, `test_gfhist`) minden közzététel előtt lefuttatja; a böngészős próbák kézzel futtatandók, mert a böngésző letöltése lassítaná a 20 percenkénti frissítést.

## 2. Ellenőrzött követelmények

| Követelmény | Hogyan ellenőrzött |
|---|---|
| Három főmenüpont (Főoldal, Elemzések, Adatok) és az Adatok hétmodulos sora minden oldalon, a jelenlegi jelölt | `test_site`, `test_pages` (a menü a `gf.js`-ből jön; JavaScript nélkül a noscript tartalék ugyanazt a tíz hivatkozást adja) |
| Erőművi térkép: csak ellenőrzött egységadatból mutat termelést, a hiány nem nulla, nincs kitalált erőmű, érték vagy üzemállapot | `test_gfplants.js` (állapotok, kétértelmű és ismeretlen egység, hiányzó vagy elavult adat), `test_plants.py` (a nyilvántartás integritása, nincs szélerőmű), `test_pages::test_eromuvek` (73 ellenőrzés: jelek, szűrők, kijelölés, nagyítás, billentyűzet, mélyhivatkozás, lefedettség, `engineer.json` nélkül, régi egységadat, ismeretlen egység, hiányzó `plants.json`) |
| Rendszerkép (egységes ábra), Erőművek kapacitás–termelés, a meglévő nézetek megmaradtak | `test_gfsystem.js` (pillanatkép órája, hiányzó adat ≠ nulla, egyenleg, vonalvastagság), `test_gfcap.js` (kihasználtság), `test_pages::test_rendszerkep` és `test_eromuvek`: a számok a demo adatból újraszámolt értékkel egyeznek; hiányzó adatnál „nincs adat”, nem nulla; a részletes nézetek (Határok, Rendszerállapot, Európai piac, Időjárás, Földgáz) változatlanul működnek |
| Gáz-infrastruktúra kiesések a Földgáz oldalon | `test_pages::test_foldgaz_remit`: a kártya demo adattal (5 közlés, a közölt mértékegység és mennyiség átváltás nélkül, típusok magyarul), mobilon, üres lista („nem közölt”), hiányzó gázlista és hiányzó fájl (a kártya nem tűnik el szó nélkül), hiányzó mennyiség („nincs közölve”, nem 0) és ismeretlen típus (külön megszámolva); `test_gfalert.js`: a típus nélküli HUPX-közlés sem tervezettnek, sem nem tervezettnek nem számít | hibátlan |
| Rendkívüli jelenségek jelzése: rögzített, nyilvános küszöbök; a hiány nem nyugalom; az ok nem állított (együttjárás); a másnapi ár közölt érték, nem előrejelzés; magyar naphatárok | `test_gfalert.js` (küszöbhatárok, a 906,97 €/MWh-s eset, tegnapi csúcs nem jelez, hiányzó HU zóna és elavult frekvencia „nincs adat”, a részleges hónap nincs az előzményben, a küszöb felülírható; a HUPX-közlésekből számolt nem tervezett kiesés: tervezett, még nem kezdődött, már véget ért, nem termelői és MW nélküli közlés nem számít, elavult fájl „nincs friss adat”, két forrásnál a nagyobbik számít és „legalább” áll, a HUPX-tény az áremelkedés jelzésben), `test_gfcap.js` (kiesések tetszőleges pillanatra), `test_pages::test_figyelo` (nyugodt állapot, jelzés, több jelzés sorrendje, hiányzó adatfájlok, főoldali elhelyezés, mobil és asztali, világos és sötét) |
| Történeti tár, több év | `test_hist` + `test_gfhist`: óránkénti UTC rács, DST-napok, szökőév, folyó időszak nem ad félrevezető összesítőt |
| Nemzetközi összehasonlítás, csak azonos definíciójú mutatók | `test_pages::test_nemzetkozi`: a táblázat újraszámolt értékekkel egyezik, a hiányzó zóna „nincs adat”; a zóna (ajánlati zóna) nem ország: a szöveg és a címkék ezt kimondják |
| Adatminőségi címkék (végleges, előzetes, hiányzik, becsült, számított) | `test_site` (a Módszertan öt címkesora), `test_pages` (a címke kirajzolódik a Rendszerkép, a Nemzetközi és az elemzés-oldalakon) |
| 10 témájú publikációs rendszer, rögzített tízrészes szerkezet | `test_publish`: minden elemzésben megvan mind a tíz rész, a számok az adatból számoltak, hiányzó adatnál a rész kimarad vagy „nincs adat”, nem nulla |
| Nincs titok a böngészőben vagy a tárban | `test_hist` (13. pont): a tár nem tartalmaz kulcsot vagy tokent; kézi átnézés: a kulcsok csak a workflow-kban jelennek meg (`${{ secrets.… }}`), a HTML, JS és JSON fájlokban nincs kulcs- vagy token-mintázat; a böngésző nem hív külső szolgáltatást (`test_site`: nincs külső szkript/stíluslap) |
| GitHub Pages-kompatibilitás | `test_pages::test_subpath`: a teljes oldalkészlet a `/GridFlow-Analytics-v2/` alútvonal alatt betölt, a gyökér 404-et ad, így a gyökérre mutató hivatkozások kibuknának; nincs sikertelen kérés |
| Hozzáférhetőség | ugrólink, látható fókusz, Tab-bejárás, minden ábrához aria-összefoglaló és táblázatnézet, világos/sötét/automatikus téma, mobil és asztali nézet, nincs vízszintes túlcsordulás |
| Hibatűrés | hiányzó vagy elavult adatfájl, hiányzó zóna, üres `hist/`: érthető üzenet, nincs kezeletlen JS-hiba |
| Szóhasználat | „villamos energia”, „villamosenergia-rendszer”; az „áram” csak az elektromos áram (A) értelmében; mértékegységek: A, W, Wh |

## 3. Böngészős teljes oldalteszt

A `test_pages.py` mind a 15 oldalt megnyitja a demo adattal asztali és mobil méretben, világos és sötét módban. A futás során egy hibát találtunk, ami teszt-oldali volt (az ugrólink Enter-je a `#main` horgonyt írta a címbe, és az újratöltés onnan folytatta a Tab-bejárást); a tesztet javítottuk, a lap hibátlan.

Eredmény: **1177 ellenőrzés, hibátlan** (`MINDEN OK`). Lefedett területek:

- minden oldal: nincs JS-hiba, nincs konzolhiba, nincs vízszintes túlcsordulás, a fő tartalom megjelent (asztali és mobil, világos és sötét);
- a hárompontos főmenü, az Adatok hétmodulos sora és az aktuális rendszerkép négynézetes sora, a jelenlegi oldal jelölése, JavaScript nélkül a tíz hivatkozásos tartalék menü;
- Erőművek és termelőegységek: 22 jel, szűrőgombok, kijelölés valódi kattintással és billentyűzettel, panel értékei a demo egységadatból függetlenül újraszámolva, nagyítás (gombok, Ctrl + görgő, BP), `?p=` mélyhivatkozás, lefedettség, hiányzó és régi egységadat, ismeretlen egység, hiányzó nyilvántartás;
- Rendkívüli jelenségek (`figyelo.html`): a demo adattal jelzés a nem tervezett kiesésre, és akkor is, ha az csak a HUPX-közlésekben van (az ellenőrzési sor mindkét forrást kiírja); nyugodt állapotban egy keskeny sor; a 906,97 €/MWh-s holnapi csúcs rendkívüli szintű kártyát ad pontos értékkel, ársorral és az „együttjárás, nem ok-okozat” tényekkel; több jelzés szint szerint rendezve; hiányzó adatfájloknál nem állítja, hogy minden rendben van; a főoldalon a Rendszerállapot előtt, görgetés nélkül látszik; asztali és mobil nézet, világos és sötét mód, nincs vízszintes túlcsordulás;
- Rendszerkép (A–G), Nemzetközi összehasonlítás, Módszertan, Rólunk, Elemzések és a tíz publikációs oldal tartalma és adatai;
- Európai piac (csúszka), Rendszerállapot (országsáv), Időjárás (legfeljebb négy település), Földgáz (térkép);
- téma (automatikus / világos / sötét, megmarad újratöltés után), billentyűzet és fókusz, ábra-összefoglalók és táblázatnézetek;
- adatállapotok (friss, elavult, hiányzó fájl, demo) és az alútvonal (`/GridFlow-Analytics-v2/`);
- Adatok belépőoldal (`adatok.html`): hét csempe a megállapodott sorrendben, a csempe szövegére kattintva (valódi egérkattintás, asztali és mobil) a modul nyílik, a morzsasor és a modulváltó működik, az Európai piac nézet közvetlenül elérhető a csempéről, billentyűzet (Tab, látható fókusz, Enter), JavaScript nélkül is megvan a hét modul és a négy nézet linkje; a régi `subnav` sorok megszűntek; a modulokon morzsasor, hétmodulos modulváltó, a rendszerkép-családban négynézetes választó;
- Vizuális nyelv (`stilus.html`, 51 ellenőrzés): öt minőség soronként terület- és vonalmintával, a címkék szavai, a színpad sötét háttere és sötét sorozatlépései világos témában is, mind a nyolc típus jelmagyarázata, a hiányos görbe megszakadása, csökkentett mozgás (a nyíl áll, a számláló azonnal a végértéket mutatja), a képernyőn kívüli animáció szünetel, a meglévő `.q` címkék változatlanok.

## 4. Ami nem ellenőrzött (őszintén)

1. **Valódi források.** A fejlesztői környezet nem éri el az ENTSO-E-t, a HUPX-ot, a JAO-t, az Open-Meteót és a GIE-t. A visszatöltés és az élő gyűjtés kitalált klienssel tesztelt; az első éles futás mutathat oszlopnév-, felbontás- vagy hiánymintázat-eltérést. Teendő az első visszatöltés után: a Historikus adatok állapotsorának és a Nemzetközi összehasonlítás hiányzó celláinak átnézése.
2. **A visszatöltés futásideje és az ENTSO-E sebességkorlátja.** 10 zóna, 2019-től, óránkénti adat: több futásra is szükség lehet. A visszatöltés folytatható (a már kész zóna-évet kihagyja), de a tényleges időt csak az éles futás mutatja.
3. **A `hist/` tár mérete.** Becslés 70–100 MB; a mérés a visszatöltés után lehetséges. A 20 percenkénti közzététel ezt minden futásnál feltölti, ezért a futás lassulhat; ha gond, ritkítható a közzététel.
4. **Nem minden kategória van a történeti tárban:** kiesések története, szabályozási energia (aFRR, mFRR) története, frekvencia története, nem magyar zónák beépített kapacitása. Emiatt a 7. és 8. elemzési téma részleges; ezek az élő ablakban (Rendszerállapot) látszanak.
5. **Ukrajna és Szerbia** ENTSO-E-közlése hiányos; a hiány üres marad, de a táblázat és a rangsor ennek megfelelően kevesebb mutatót ad ezeknél a zónáknál.
6. **A JAO CNEC fül** még nincs meg; a `jao.py` felderítő lépése a mezőneveket a logba írja.
7. **Licenc:** a saját szövegekre nincs licenc megadva; a külső adatok forrásainak feltételei érvényesek. Az Open-Meteo ingyenes API-ja csak nem kereskedelmi célra használható.
8. **Valódi böngészők:** a tesztek Chrome-ban futottak. Safari/Firefox nincs kipróbálva; az oldalak egyszerű JavaScriptet és SVG-t használnak, de ezt nem igazoltuk.
9. **Erőművi térkép, valódi adattal.** A blokkszintű (A73) és az egységenkénti kapacitás (A71) valódi ENTSO-E oszlopnevei nem ellenőrzöttek (a feldolgozó tűrő, de a névpárosítás csak az első éles futáson próbálható ki). A nyilvántartás 22 erőmű, 6338 MW, régi nyílt adatbázisokból; szélerőmű és a legtöbb naperőmű hiányzik, mert nincs hozzájuk hiteles, koordinátás forrás. A demo termelési értékei kitaláltak („(DEMO)” névvel és piros sávval).
10. **Kapcsolat és szerzői megjelölés:** a kapcsolat a GitHub Issues; a Rólunk oldal szerzői sora általános. Ha név vagy e-mail kell, azt a tulajdonosnak kell megadnia.

## 5. A csomag tartalma

- Oldalak (15): `index`, `elemzesek`, `rendszerkep`, `historikus`, `nemzetkozi`, `modszertan`, `rolunk`, `hatarok`, `muszaki`, `europa`, `idojaras`, `forgotomeg`, `stresszradar`, `foldgaz`, `eromuvek` (`.html`).
- Közös kód: `assets/` (`gf.js`, `gf.css`, `gfchart.js`, `gfhist.js`, `gfpub.js`, `gfplants.js`, ikonok).
- Adatgyűjtés és feldolgozás: `collector.py`, `freq.py`, `weather.py`, `gas.py`, `hupx.py`, `jao.py`, `history.py`, `backfill.py`, `hist_store.py`, `aggregate.py`, `publish.py`, `build_plants.py` (az erőművi nyilvántartás, `plants.json`).
- Workflow-k: `.github/workflows/` (`update`, `history`, `hist-backfill`, `hist-update`, `gas` és társaik), `deploy/` (saját szerveres és tárhelyes változatok).
- Demo adat: `demo-*.json`, `demo-hist/`, `demo-elemzesek/` (kitalált értékek, `?demo=1`).
- Tesztek: `tests/`.
- Dokumentáció: `README.md`, `docs/01–05`.

## Forgó tömeg (4a)

- **Böngészős próba (`test_forgotomeg`, `test_forgotomeg_nincs_adat`):** a megjelenített legutóbbi érték egyezik a demo adattár partíciójával; a RoCoF = ΔP·f0/(2E) és a ±10 %, majd ±20 % sáv a képletből jön; a csúszka felső határa 30 %; a példa-kiesés váltása újraszámol; minden ábra kirajzolódik (sáv, „becsült” minta); billentyűzetes bejárás; időablak-váltás és a CSV tartalma (24 óra = 25 sor); NORD értéke egyezik az adattárral; a Fingrid-összevetés látszik és a demo referencia jelölt; mobil és sötét téma; adat nélkül érthető üzenet és kitalált ábra nélkül.
- **Amit nem tudtunk ellenőrizni (nincs hálózat a fejlesztői környezetben):** (1) az ENTSO-E zónánkénti elérhetősége a 31 új zónára (AL, BA, ME, MK, XK, MD, EE, LV, LT stb. közlése hiányos vagy nincs; ezeknél az óra hiányzik, nem nulla); (2) a Fingrid végpont útvonala, paraméterei és lapozása (a letöltő tűrő, de az első éles futás naplóját meg kell nézni); (3) a 41 zónás visszatöltés futásideje (kb. 4200 havi lekérdezés, `max-parallel: 8`). A demo adatok (termelés, forgó tömeg, „Fingrid” referencia) kitaláltak, a számértékek nem valósak.
- **Módszertani korlát:** a becslés alsó becslés (fogyasztók és nem közölt egységek nélkül), a H és LF típusátlag; a sáv nem konfidencia-intervallum.
- **Javított mellékhatás:** a Nemzetközi összehasonlítás oldal a manifest minden zónáját átvette volna; mostantól csak azokat, amelyeknek van a forgó tömegen kívüli kategóriájuk (a 10 ajánlati zóna).

## Stresszradar (4b)

- **Python (`tests/test_balancing.py`):** az ENTSO-E oszlopok feldolgozása (long/short, több termékidősor összeadása, üres bemenet), a `backfill.collect` bekötése HU-ra (öt új kategória, csak HU).
- **JS (`tests/test_gfstress.js`):** percentilis (középrang, kevés előzmény → null, hiány kezelése), irány (alacsony = feszesebb), állapot-küszöbök, napi értékek, percentilis-sor.
- **Böngészős (`test_stresszradar`, `test_stresszradar_nincs_adat`):** a kártya értéke és percentilise egyezik a demo adattárral, kártyaválasztás, nincs összetett index, kevés előzmény → nincs adat, mobil/sötét téma, adat nélküli oldal.

## Energy-Charts beépített teljesítmény

- **Python (`tests/test_energycharts.py`):** v2 és v1 válasz feldolgozása, hiány = null, csupa-null típus kimarad, v2 → v1 tartalék, hiba esetén üres kimenet, 429 és Retry-After.
- **Böngészős (`test_eromuvek_installed`):** a demo adatból a 9,1 GW napenergia 9100 MW-ra váltva, az ENTSO-E értékkel való összevetés, a nem megfeleltethető típus „–”, idősor-ábra, értelmezési korlát kimondva.

## Aszály és talaj (OVF Aszálymonitoring)

- **Python (`tests/test_ovf.py`, 19 ellenőrzés, kitalált klienssel, hálózat nélkül):** a 18 paraméter besorolása a `getvariables` válaszból (mért / számított, mélység, mértékegység), az állomáslista és az EOV→WGS84 átszámítás (3 ellenőrző pont a független EPSG:23700 számítással 2 m-en belül), a kifejezett helyi idejű időszak és a legfeljebb 10 napos szeletek, a legutóbbi értékek, a napi érték az óraadatból (legalább 18 órás nap; hiányzó nap nem nulla), az óránkénti fájl, a minőségi és a származtatott-adat megjegyzés, az előző napok egyesítése, a hibakezelés és az újrapróbálás, a gyorsítótár (150 perc), a dátum- és értékfeldolgozás (az őszi óraátállítással), az országos múltbeli összesítés (a rossz koordinátájú állomás is beleszámít az országos értékbe), az egyszeri 25 napos feltöltés szeletelése.
- **JavaScript (`tests/test_gfovf.js`, 44 ellenőrzés):** frissesség évszak szerint (nyáron 4, télen 8 óra), csoportosítás mélység szerint, legutóbbi érték, rangsor, sávozás, napi és óránkénti sor, ablakösszeg lefedettségi küszöbbel, országos összesítés, Pearson-korreláció (n alatt nincs érték, állandó sor nincs érték), hónapátlag-levonás, közös napok, extrém napok.
- **Böngészős (`test_aszaly`, 84 ellenőrzés, asztali és mobil nézet, világos és sötét):** nincs JS- vagy konzolhiba, nincs vízszintes túlcsordulás, a demo adat jelölt, az öt kártyán ott a kötelező OVF-forrássor; minden állomás a térképen, az állomás-választó és a térkép egymást követi, a megjelenített értékek egyeznek a demo fájllal (levegőhőmérséklet, talajnedvesség, aszályindex, a 7 napos csapadékösszeg és a lefedettség újraszámolva); az adat nélküli állomásnál minden érték „nincs adat”, nem nulla; a talajszelvény és az idősor billentyűzettel bejárható, a tooltip egységet és forrást ír; a saját és az OVF-számítás külön jelölt; a területi összevetés 10+10 értéket ad, a teljes lista 43 állomást; a korrelációs táblázat n-nel és időszakkal; a tengelyfeliratok nem kerekítenek hamisan (0,25 lépésnél nem 0,3); a lábléc a származtatott adat jelölését, a felelősségkizárást és a nyers adat tilalmát tartalmazza.
- **Hiányzó adat:** hiányzó `aszaly.json` → érthető üzenet, kitalált érték nélkül; hiányzó óránkénti fájl → a 3 napos nézet üzenetet ad, a napi nézet működik; hiányzó múltbeli összesítés → üzenet, a 90 napos hőmérséklet–fogyasztás ábra megmarad; hiányzó ENTSO-E tár → az összefüggések nem számolnak, a többi kártya működik; elavult adat (30 órás) → az „Elavult adat” sáv megjelenik, demo-jelzés nincs.
- **Egyoldalas felület:** az `index.html#aszaly` az Időjárás szakaszban betölti mind az öt kártyát, a menü továbbra is nyolc szakasz, a modul CSS-e az `.ovf` osztályra szűkített (nem ront el más modulokat).
- **Ami nem ellenőrzött:** az élő OVF-API. A sandbox nem éri el az `aszalymonitoring.vizugy.hu` címet, ezért a gyűjtő a felderített válaszformátumra írt kitalált klienssel, az oldal pedig `demo-aszaly*.json` adattal tesztelt. Az első workflow-futás után ellenőrizendő: az `aszaly.json` állomásszáma, a legutóbbi mérések kora, a `quality.notes` tartalma, a 60 napos visszatöltés és az országos összesítés hossza. Az aszályindex és a vízhiány skálája és előjele nincs meghatározva, ezért az oldal nem értelmezi.

## Műszaki sémák (gáz gépészeti rajz, villamos egyvonalas rajz)

- `tests/test_gfscheme.js`: a rajzelemek tiszta részei. A vonalvastagság négyzetgyökös, 2–7 px, hiányzó vagy nulla értéknél nincs mozgó vonal; az irányt a pontsor megfordítása adja; a hiányzó érték szaggatott, mozdulatlan vezeték (nem nulla); a felezőpont a hosszon múlik; a tartály szintje a töltöttséggel arányos, hiányzó adatnál nincs szint; a szövegek escape-elve.
- `tests/test_pages.py semak` (58 ellenőrzés): mindkét séma asztali és mobil nézeten (viewBox 1000/420, nincs túlcsordulás, nincs JS-hiba, nincs NaN/undefined); a kiírt nettó értékek egyeznek a demo fájlból számolttal, előjellel; minden futó vonalon van nyílhegy; mért és számított jelölés; forrás a kártyán; szöveges változat; a csúszka másik napot/órát mutat; a lejátszás indít és leállít; csökkentett mozgásnál nincs animáció, a nyílhegy marad; hiányzó határpont, tároló vagy határ adatnál „nincs adat” vezeték, a nettó egyenleg a hiányzó nélkül, részlegesként jelölve.
- Nem ellenőrzött: az éles ENTSOG, AGSI+ és ENTSO-E adatok mellett a rajz viselkedése (a sandboxból ezek nem érhetők el); a valós adatnál az első napok hiányosak lehetnek.

## Hogyan működik? (animált magyarázó ábrák)

- `tests/test_gfexplain.js`: a közös alap tiszta részei (lépésszám-értelmezés, kiemelés, körbeforduló léptetés, escape) és a hat jelenet: minden lépéshez van kiemelt ábraelem, nincs nem létező lépésre hivatkozás, a csoportok kiegyensúlyozottak, a koordináták számok, nincs „áram” az energia helyén, nincs NaN/undefined, az atomerőmű lépései nem tartalmaznak kitalált nyomás- vagy hőmérséklet-értéket, minden ábra megjegyzése kimondja, hogy az arányok szemléltetők.
- `tests/test_pages.py magyarazo` (böngészős): hat ábra, lépésszám, pöttyök és lépések egyezése, halványodás, élő értékek a demó fájlok utolsó értékével (termelés, számított kihasználtság, Paks-blokkok, frekvencia), kivitelváltás (szél, gáz), szünet (a gomb és az animáció megáll), automata léptetés, billentyűzet, csökkentett mozgás (animáció nincs, szüneteléssel indul, lépések gombbal járhatók), hiányzó termelési és frekvenciafájl (nincs kitalált vagy nulla érték), mobil (nincs túlcsordulás, érinthető méret), egyoldalas nézet.
