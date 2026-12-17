# GridFlow Analytics

> **Safety first. Power always.** Független, nem hivatalos, nem kereskedelmi elemzési és publikációs platform a magyar villamosenergia-rendszerről. Statikus oldal (GitHub Pages), az adatot ütemezett GitHub Actions futások gyűjtik; a böngészőben nincs titok és nincs külső kérés.

Ez a repó (javasolt név: `GridFlow-Analytics-v2`) a korábbi két oldalcsalád egyesítése: a v2 térképei, az ábrák és a hozzáférhetőség, valamint a v1 szélessége (a Rendszerállapot, az Európai piac, az Időjárás és a Földgáz oldal). A v1 repó (`GridFlow-Analytics`) változatlan marad.

## Az oldal szerkezete (v3, 2026. december 6.)

Az oldal egyetlen lap (`index.html`), nyolc fejezettel: **Most · Erőművek · Piac és határok · Hálózat · Időjárás és gáz · Elemzések · Adattár · Módszertan**. Alapból csak az „első nézet” látszik (kb. 8000 px a korábbi 65 000 px helyett); a részletes ábrák fejezetenként lenyíló részben vannak, és az első megnyitáskor töltődnek be. A régi horgonyok (`#rendszerallapot`, `#terkepek`, `#magyarazo`, `#historikus`…) az új fejezetre visznek; a régi modul-oldalak (`historikus.html` stb.) az egyoldalas nézet megfelelő fejezetére irányítanak.

| Új fájl | Szerepe |
|---|---|
| `assets/gfmap-hu.js` | magyar térképalap (Natural Earth 1:10M; országok, megyék, tavak, folyók), előállítja: `scripts/build_map.py`; Lambert-féle kúpvetület |
| `assets/gfmap.js` | az egyetlen térképmotor: vetítés, nagyítás/húzás, erőműjelek, áramlási nyilak, állandó képpontméretű feliratok |
| `assets/gfnow.js` | a „Most” fejezet: kulcsszámok, térkép határáramlásokkal és erőművekkel, figyelő sor; a „Piac” zónaár-térképe és rangsora |
| `assets/gfplants3.js` + `plants3.json` | az egységes erőműnézet (114 erőmű, 9 típus; állapot, 24 órás görbe, egységek, kiesés), adatbázis: `scripts/build_plants3.py` (OpenStreetMap/Wikidata + ENTSO-E egységszerkezet + a Mátrai Erőmű engedélye) |
| `assets/gfv3.css` | az új vizuális réteg (EB Garamond a címekhez és számokhoz, melegszürke paletta, a térkép és a fejezetek stílusa, a régi modulok egységes kinézete) |

Az erőműveken **egyféle** animáció van (mozgó szaggatott vonal: közölt, nem nulla teljesítmény), és csak közölt adathoz kötődik. A típusszínek a térképen és a diagramokon azonosak (`--s-*`). A régi `gfexplain`/`gfplant` magyarázó jelenetek a kódban megmaradtak, de nem látszanak. Az MEKH és a MAVIR adatait **nem** használtuk. Részletek: `docs/07-atalakitas-v3.md`, a Módszertan `#forrasok` és `#eromuvek` pontja. Az alábbi, régebbi oldaltérkép a modulok fájljait írja le; ezek ma az egyes fejezetek lenyíló részeiben jelennek meg.

## Oldaltérkép

Három főmenüpont van: **Főoldal – Elemzések – Adatok**. Az Adatok belépőoldala (`adatok.html`) tíz csempén mutatja a modulokat; a modulokon morzsasor és modulváltó van, az Aktuális rendszerkép négy nézetét szegmentált választó adja.

| Hely a menüben | Fájl | Mit ad |
|---|---|---|
| Főoldal | `index.html` | görgethető történet: a rendszer jelenlegi képe a mért frekvenciával a háttérben, A nap alakja, határáramlás-nyilak, inverteres arány és forgó tömeg tárcsa, day-ahead ár; majd kiemelt elemzés, publikációk, 36 hónapos trendek, kiemelt témák. A mozgás (`assets/gfhome.js`) mindig mért vagy számított értéket követ (nyíl vastagsága és sebessége ~ MW, tárcsa sebessége ~ GWs); hiányzó adatnál „nincs adat” áll, `prefers-reduced-motion` esetén minden statikus. A főoldal szakaszai az EB Garamond betűtípust használják (SIL Open Font License 1.1, saját tárhelyről: `assets/fonts/`, külső szolgáltatás nélkül); a határáramlások az országtérképen (`hu-geo.json`), a forgó tömeg egy szinkron generátor metszetén látszanak |
| **Rendkívüli jelenségek** (a főoldal tetején) | `figyelo.html` + `assets/gfalert.js` | a már közölt adatokból jelzi, ha szélsőséges az ár (holnapi és mai day-ahead, HU), nagy a frekvenciaeltérés, magas az eltérési ár, vagy nagy a nem tervezett kiesés; nyugodt állapotban egyetlen keskeny sor. Rögzített küszöbök (`CFG`), a Módszertan `#rendkivuli` pontjában leírva |
| Elemzések | `elemzesek.html` | tíz téma, rögzített tízrészes szerkezet, szűrés témára |
| **Adatok (belépő)** | `adatok.html` | tíz csempe a tíz modulra (statikus, JavaScript nélkül is működik), a rendszerkép négy nézete közvetlen linkkel |
| Adatok → Aktuális rendszerkép | `rendszerkep.html` | egységes műszaki rendszerábra (termelés technológiánként → átviteli hálózat → elosztóhálózat → fogyasztás, határkeresztező import/export, frekvencia és egyenleg); a részletes mutatók a `fooldal.html` + `muszaki.html` modulokban, a főoldalon a Rendszerállapot szakaszban; nézetei: `hatarok.html` (Határok és árak), `muszaki.html` (Rendszerállapot), `europa.html` (Európai piac) |
| Adatok → Historikus adatok | `historikus.html` | több év, tetszőleges időszak és felbontás, évek összevetése, CSV (tizedesvessző és tizedespont) |
| Adatok → **Erőművek és termelőegységek** | `eromuvek.html` | **magyar erőművi térkép**: jel = erőmű (alak és szín az energiaforrás, méret a beépített teljesítmény), oldalpanel, szűrők, nagyítás; tényleges termelés csak ellenőrzött ENTSO-E egységadatból |
| Adatok → Időjárási adatok | `idojaras.html` | óránkénti időjárás és hatása a termelésre |
| Adatok → **Aszály és talaj** | `aszaly.html` + `assets/gfovf.js` | az OVF Aszálymonitoring állomásainak térképe (frissesség vagy bármely paraméter), talajnedvesség és -hőmérséklet hat mélységben (animált talajszelvény, idősor, állomások összevetése), aszályindex, vízhiány 35 és 80 cm, csapadékösszegek, területi és időbeli összevetés, összefüggések a villamosenergia-rendszerrel (nem ok-okozat); a saját számítás mindenhol jelölt |
| Adatok → **Forgó tömeg (becslés)** | `forgotomeg.html` | a kontinentális-európai és az északi szinkronterület becsült mozgási energiája (GWs) az ENTSO-E termelési adataiból, érzékenységi sávval, kezdeti RoCoF-fel, zónák hozzájárulásával és a Fingrid-becsléssel való összevetéssel |
| Adatok → **Stresszradar** | `stresszradar.html` | a magyar kiegyenlítő energia mutatói (eltérési ár, eltérés, aFRR/mFRR aktiválás és ajánlat, aktivált energia ára) külön-külön, a 2024 óta mért napokhoz viszonyított percentilissel; összetett index nélkül |
| Adatok → Földgáz és tárolók | `foldgaz.html` | tárolók töltöttsége, LNG, magyar határpontok |
| Adatok → Nemzetközi összehasonlítás | `nemzetkozi.html` | 10 ajánlati zóna, csak azonos definíciójú mutatók: táblázat, rangsor, mix, havi hőtérkép |
| Adatok → Módszertan és adatforrások | `modszertan.html` | források, adatminőségi címkék (`#minoseg`), képletek, összevonási szabályok, az erőművi térkép szabályai (`#eromuvek`), korlátok |
| (Módszertanból) **Vizuális nyelv** | `stilus.html` | **színek, adatminőség-jelölések (mért / számított / becsült / előrejelzett / hiányzó), skálák, mozgásnyelv**; `noindex`, a Módszertan #minoseg pontjáról is hivatkozott; segédkönyvtár: `assets/gfquality.js` |
| (lábléc) Rólunk | `rolunk.html` | célok, függetlenség, adatvédelem, kapcsolat, hivatkozás |

### Rendkívüli jelenségek jelzése (`figyelo.html`, `assets/gfalert.js`)

- **Cél:** ha a közölt adatok szerint szélsőséges jelenség van (például a 2026-12-03-ra közölt, 906,97 €/MWh-s holnapi csúcs), az oldal tetején feltűnő kártya jelenik meg; különben egyetlen keskeny „nincs rendkívüli jelenség” sor.
- **Mit figyel:** day-ahead ár (HU, ma és holnap; magas és mélyen negatív), frekvencia (percátlag, 24 óra), eltérési ár, nem tervezett kiesés (névvel azonosítható termelői egységek; forrása az ENTSO-E és a HUPX IIP közlései, a nagyobbik összeg számít, mert az egységek nem párosíthatók). A nettó import/export jelzése szándékosan nincs (a `data.json` csak kb. egy hétnyi órát tart). A küszöbök az `assets/gfalert.js` `A.CFG` objektumában vannak (egy helyen), a Módszertan `#rendkivuli` pontja közli és indokolja őket. Az eltérési ár küszöbe még nem kalibrált.
- **Szintek:** FIGYELEM, MAGAS, RENDKÍVÜLI: szóval, jellel és vonalvastagsággal is jelölve (nem csak színnel).
- **Árjelzésnél:** pontos érték és időszak, a 15 perces csúcs mellett az óránkénti átlag, a történeti tár teljes hónapjainak csúcs-óraáraihoz mért helyzet (a részleges hónap nélkül), az ársor a küszöbökkel, és „Ugyanekkor az adatokban (együttjárás, nem ok-okozat)”: szomszédos zónák ára, az atomenergia bejelentett rendelkezésre állása, a bejelentett kiesések, a nap- és szélerőművi előrejelzés, a day-ahead menetrend szerinti nettó import. Az okot nem állítja: a piaci ajánlatok, az időjárás okozta fogyasztás és az NTC nincs az adatokban.
- **Hiány:** a hiányzó vagy elavult adat „nincs adat” állapot, nem nyugalom; ha egyik adatfájl sem érhető el, a jelző ezt mondja ki.
- **Adat:** csak a meglévő fájlok (`data.json`, `engineer.json`, `frequency.json`, `history.json`, `hupx.json`); nincs új forrás, kulcs vagy külső kérés. A `hupx.json` nélkül (kulcs nélküli telepítés) vagy 6 óránál régebbi állapotában a nem tervezett kiesés csak az ENTSO-E alapján számol, és ezt kiírja. Az éles `engineer.json` 2026. december 1-jei állapotában csak tervezett kiesés volt (108 tételből 0 nem tervezett), ezért a HUPX nélkül a mutató valószínűleg nem tud jelezni. A jelzés az adatfrissítéssel (kb. 20 percenként) követi a közlést.
- **Teszt:** `tests/test_gfalert.js` (küszöbhatárok, 906,97 €/MWh-s eset, magyar napok, hiány, rendezés), `test_pages::test_figyelo` (nyugodt állapot, jelzés, mobil és asztali, világos és sötét, főoldali elhelyezés, hiányzó adatfájlok).

### Adatfrissesség és késés (`status.py`, `status.json`, `assets/gf.js`)

- **Probléma:** az adatfájl lehet friss (`generated_utc`), miközben a benne lévő utolsó közölt óra órákkal régebbi, mert az ENTSO-E/a rendszerirányító késve közöl. A régi „Elavult adat” sáv csak a fájl korát nézte.
- **`status.json`** (az oldalon: `.../status.json`): minden futás után megmutatja adatkörönként (termelés, fogyasztás, határáramlás, eltérési ár, day-ahead ár, frekvencia) az utolsó közölt adat idejét, a `lag_at_collection_h` mezőt (a **forrás** késése a gyűjtés pillanatában) és a `lag_h` mezőt (az adat kora most, a forrás- és a gyűjtési késés összege), a fájlok generálási idejét és korát (`file_age_h`, a **gyűjtés** csúszása), a gyűjtés legutóbbi kísérletét (`engineer-status.json`) és az utolsó 72 futás tömör naplóját. Ebből eldönthető, hogy a **forrás** késik (a fájl friss, a `lag_h` nagy) vagy a **gyűjtés** (a fájl maga régi). A napló az előző élő példányból folytatódik, nincs hozzá commit; kulcsot nem tartalmaz.
- **Az oldalon (két külön jelzés):** (1) „Késő forrásadat”, ha a gyűjtéskor az utolsó közölt óra vége már több mint 4 órával korábbi volt (a szokásos ENTSO-E/MAVIR közlési késés kb. 2–2,5 óra, ezért a küszöb efölött van; `lagHours`); (2) „Csúszik a gyűjtés”, ha az adatfájl 1,5 óránál régebbi (`collectHours`; csak az élő oldalakon: Rendszerállapot, főoldal, Mérnöki nézet, Erőművek), mert ilyenkor az ütemezett futások késnek vagy kimaradtak. A Rendszerállapot fejléce kiírja az óra vége óta eltelt időt. Demo adatnál nem jelez.
- **Mért értékek (2026-12-02/03):** termelés utolsó órája a gyűjtéskor kb. 2,2 órás késésű; az Energy-Charts magyar termelési adata (`public_power`, 15 perces) a mérés pillanatában (2026-12-03 04:20 UTC) 02:00 UTC-ig tartott, vagyis ugyanekkora, kb. 2 órás késésű, így nem frissebb az ENTSO-E-nél. Új forrás ezért nem indokolt.
- **Teszt:** `tests/test_status.py`, `tests/test_gflag.js`.
- **aFRR/mFRR aktivált mennyiség (17.1.E):** az ENTSO-E erre a kérésre (az `entsoe-py` nem küld `processType`-ot) 400-zal válaszol, ezért a „Aktivált aFRR” nincs adat. A gyűjtő most 400 esetén egyszer megismétli a kérést `processType=A16`-tal (**ellenőrizetlen**, hogy ez segít-e), és a hibaüzenet már tartalmazza a kérés paramétereit és az ENTSO-E által megadott okot (token nélkül). Az első éles futás `errors` listája (az `engineer.json`-ban és az `engineer-status.json`-ban) mutatja meg a valódi okot. Teszt: `tests/test_collector_errors.py`.

### Erőművi térkép (`eromuvek.html`)

- **Nyilvántartás:** `plants.json`, a `build_plants.py` építi két nyílt adatbázisból (WRI Global Power Plant Database és JRC Hydropower database, mindkettő CC BY 4.0; a forrásfájl sha256 ellenőrző összege a fájlban van). 22 erőmű, 6338 MW. Szélerőmű és a legtöbb naperőmű nincs benne, mert nincs hozzájuk hiteles, koordinátás nyílt forrás; a hiányt az oldal kimondja (lefedettségi kártya), nem pótoljuk kitalált jellel. A beépített teljesítmény régebbi adat, ezért „tájékoztató”.
- **Tényleges termelés:** az ENTSO-E blokkszintű termeléséből (A73, 100 MW feletti egységek, óránkénti átlag), névegyeztetéssel (a szabály a Módszertanban). Az ENTSO-E összesített termeléséből blokkszintű adat nem állapítható meg, ezért nem is állítjuk. A gyűjtő (`collector.py`) az egységenkénti beépített teljesítményt (A71) is lekéri a terhelés %-hoz.
- **Állapotok:** termel · 0 MW az utolsó közölt órában · nem friss (6 óránál régebbi) · csak beépített teljesítmény ismert („nincs adat”, nem „áll”). Üzemállapotot nem találunk ki.
- **Térkép:** SVG, külső térképszolgáltatás és kulcs nélkül; húzás, + / − / alapnézet / BP gomb, Ctrl + görgő, csípés, billentyűzettel bejárható jelek, `?p=<azonosító>` mélyhivatkozás. A jelek alakja (hatszög, kör, négyzet, rombusz, háromszög…) a színnel együtt kódol, ezért színvakon is olvasható.

A **Rendszerállapot** szakasz (index.html) két rétegű: fent a Rendszerkép (`rendszerkep.html`, `assets/gfsystem.js`): egyetlen ábra a legutóbbi olyan órára, amelyre a fogyasztás, a termelési csoportok és a közlő határok adata megvan; a vonal vastagsága a MW értékkel nő, a mozgás csak irányt mutat (csökkentett mozgásnál áll). Alatta a Részletes rendszerállapot (mutatósáv, a nap alakja, ár, frekvencia, termelés–fogyasztás idősor, mix, egyensúly) kiemelten, nem összecsukva. Az **Erőművek** szakasz (`eromuvek.html`, `assets/gfcap.js`) nem ismétli a rendszerállapotot: technológiánként a beépített teljesítményt és a tényleges termelést mutatja; a kihasználtság = tényleges termelés / beépített teljesítmény × 100 (a kapacitáshoz viszonyított teljesítményarány, nem műszaki rendelkezésre állás). A hiányzó adat „nincs adat”, nem nulla és nem becslés. Ugyanazt a `muszaki.html` modult az SPA kétszer tölti be, eltérő részekkel (`data-hide` / `data-only`, `assets/gfspa.js` `S.partition`).

## Architektúra

Négy réteg, külön felelősséggel: **gyűjtés** (`collector.py`, `freq.py`, `weather.py`, `gas.py`, `hupx.py`, `jao.py`, `backfill.py`) → **tárolás** (a `data` ág és a `hist/` tár) → **feldolgozás** (`aggregate.py`, `hist_store.py`, `publish.py`) → **megjelenítés** (statikus HTML, `assets/`). A böngésző csak a kész fájlokat olvassa.

- **Élő ablak** (20 percenként, `update.yml`): `data.json`, `engineer.json`, `countries.json`, `europe.json`, `frequency.json`, `weather.json`, `hupx.json`; naponta kétszer `gas.json`.
- **Havi összesítés:** `history.json` (heti workflow, `history.yml`).
- **Történeti tár (`hist/`):** óránkénti, UTC rácson, 2019-től, 10 zónára (HU, AT, SK, RO, RS, HR, SI, UA, DE_LU, CZ); 15 perces csak Magyarország utolsó két évére. Napi/heti/havi/éves összesítők, `manifest.json` tartalmi hash-sel. Részletek: `docs/02-adatarchitektura.md`.
- **Adatvezérelt elemzések (`adatelemzesek/`):** négy interaktív elemzés (napenergia–maradék terhelés–árak, importfüggőség, termelési mix 2020–2026, nap és szél: penetráció, komplementaritás, forgó tömeg); az oldalakat a `scripts/build_adatelemzesek.py` állítja elő, az ábrák böngészőben rajzolódnak a `history.json` és a `hist/` adatából (`assets/gfan.js` számol); az Elemzések oldal (`elemzesek.html`) ezekből készít valódi adatú előnézetet. A napelemes kapacitás és a közölt termelés nem vethető össze (a kapacitás a háztartási méretű rendszereket is tartalmazza, a közölt termelés nem), ezért kihasználtságot és kapacitásra vetített rámpa-arányt nem közlünk.
- **Elemzések (`elemzesek/`):** a `publish.py` építi a `history.json` lezárt hónapjaiból, a közzététel előtt, statikus HTML-ként; a számok az adatból számoltak, a szöveget a számított tények választják ki; determinista.
- **Közös kód:** `assets/gf.js` (menü, téma, adatállapot, minőségi címke, táblázatnézet), `assets/gfchart.js` (vonal, halmozott terület, oszlop, hőtérkép, szórás, CSV), `assets/gfhist.js` (a `hist/` tár lekérdezője, havi tartalékkal), `assets/gfpub.js` (az elemzések ábrái), `assets/gf.css` (márkaarculat: mélykék, türkiz, zöld, visszafogott narancs; világos és sötét téma).
- **Demo mód:** minden oldal `?demo=1` címmel kitalált, szintetikus adattal működik (`demo-*.json`, `demo-hist/`, `demo-elemzesek/`), piros „DEMO ADAT” sávval.

Dokumentáció: `docs/01-audit.md` (1. szakasz), `docs/02-adatarchitektura.md` (2.), `docs/03-ux-design.md` (3.), `docs/05-tesztjelentes.md` (5., a tesztelés és az ismert korlátok).

## Első beüzemelés (sorrend)

1. Titkok (Settings → Secrets and variables → Actions): `ENTSOE_TOKEN` (kötelező), `GIE_API_KEY` (gáz), `HUPX_KEY` (elhagyható). Kulcs nem kerül a kódba, a böngészőbe és a chatbe.
2. Pages: Settings → Pages → Source: *GitHub Actions*.
3. Actions → **„Historikus adattár visszatöltése”** → Run workflow (egyszer, kézzel). Ez tölti fel a `hist/` tárat a `data` ágra 2019-től; az ENTSO-E sebességkorlátja miatt több órát is igénybe vehet, és ha az időkeret lejár, újra futtatva folytatja. A napi `hist-update.yml` utána tartja frissen.
4. Actions → **„Hosszú távú adatok”** (`history.yml`) egyszer kézzel, hogy meglegyen a `history.json` (az elemzések ebből készülnek).
5. Actions → **„Adatfrissítés és közzététel”** → Run workflow. A közzététel tartalmazza az oldalakat, a `hist/` tárat és az `elemzesek/` mappát.

Amíg a `hist/` nincs meg, a Historikus adatok és a Nemzetközi összehasonlítás oldal a havi `history.json`-ra esik vissza (csak havi összesítés, kevesebb zóna). Amíg a `history.json` nincs meg, az Elemzések oldal üzenetet mutat.

**Méret és futásidő.** A `hist/` tár becsült mérete 70–100 MB; a 20 percenkénti közzététel ezt minden futásnál feltölti, ezért a futás hosszabb lehet. Ha ez gond, a közzététel ritkítható (az `update.yml` `cron` sora), vagy a tár külön tárhelyre tehető (lásd a döntési pontokat a `docs/02-adatarchitektura.md`-ben).

## Tesztek

```
python -I tests/test_site.py        # oldalszerkezet, hivatkozások, menü, noscript tartalék, szóhasználat (böngésző nélkül)
python -I tests/test_publish.py     # az elemzés-generátor: szerkezet, számok újraszámolása, hiányzó adat, determinizmus
node tests/test_gfhist.js           # a historikus adatréteg (hist és havi tartalék, DST-napok, súlyozás)
node tests/test_gfplants.js         # az erőművi modul logikája: vetítés, névpárosítás, állapotok, 24 órás energia, lefedettség
python -I tests/test_plants.py      # a plants.json integritása és a build_plants.py szűrése (szintetikus CSV-kkel)
bash scripts/gyors_teszt.sh [oldalnév…]   # gyors helyi ellenőrzés commit előtt: böngésző nélküli tesztek + a megadott oldalak böngészős vizsgálata
python -I tests/test_tokens.py      # a v3 vizuális nyelv tokenjei: sorozatszínek, színpad, kontraszt, minőség-osztályok, mozgás
python -I tests/test_ovf.py          # az OVF-gyűjtő kitalált klienssel: paraméter-besorolás, EOV→WGS84, kifejezett időszak, szeletelés, napi lefedettség, cache, hibakezelés
node tests/test_gfovf.js            # az Aszály oldal számítási rétege: frissesség, csoportosítás, ablakösszeg, országos összesítés, korreláció, hónapátlag-levonás
node tests/test_gfexplain.js         # a „Hogyan működik?” ábrák: lépések, kiemelés, léptetés, szövegek, kitalált adat tilalma
node tests/test_gfscheme.js          # a műszaki sémák rajzelemei: vonalvastagság, irány, hiányzó adat, felezőpont, tartályszint
python -I tests/test_wxhist.py       # az időjárási múlt-adattár: kérés, szökőév, legalább 4 helyes átlag, hiányzó érték null, determinisztikus fájl, manifest
node tests/test_gfwx.js             # az Időjárás–energia összefüggések számításai: párok, sávmedián és kvartilis, napi párok, hétvége, hiányzó adat
node tests/test_gfday.js            # „A nap alakja” számításai: helyi nap (23/24/25 óra), nettó terhelés, esti rámpa, órás ár, megfigyelési szabályok
node tests/test_gfquality.js        # az adatminőség-jelölések logikája: vonal- és területstílus, hiányzó adat nem nulla, budapesti idő (DST), címke
python -I tests/test_hist.py        # visszatöltés, összesítés, tár (kitalált klienssel, hálózat nélkül; lassabb)
python -I tests/test_historikus.py  # a Historikus adatok oldal böngészős próbája (Playwright)
node tests/test_gfinertia.js       # a forgó tömeg számítási rétege: RoCoF, érzékenységi sáv, összevetés, zónasorrend
python -I tests/test_inertia.py      # a becslés képlete, érvényesség, területi összeg, tagság, gyűjtés és összesítés kitalált klienssel
python -I tests/test_fingrid.py      # a Fingrid-letöltő: lapozás, hiány, kulcs nélküli kilépés
python -I tests/test_spa.py         # az egyoldalas felület: nyolc fejezet, kezdőképernyő, erőműnézet, árak, régi horgonyok, mobil menü, hibamentesség (Playwright; CI-ben nincs)
python -I tests/test_pages.py       # minden oldal böngészős próbája (Playwright; az Aszály és talaj oldalé külön tesztet kap): mobil, sötét, alútvonal, JavaScript nélkül, adatállapotok, erőművi térkép
```

A gyűjtők tesztjei (`test_collector.py`, `test_freq.py`, `test_hupx.py`, `test_jao.py`, `test_weather.py`, `test_gas.py`, `test_history.py`) változatlanok. A böngészős tesztekhez: `pip install playwright` és `playwright install chromium` (vagy `CHROME_PATH=/usr/bin/google-chrome`); Playwright nélkül kihagyják magukat. Az `update.yml` a böngésző nélküli teszteket futtatja a közzététel előtt.

## Ismert korlátok

- **A valódi adat még nem ellenőrzött.** A sandbox nem éri el az ENTSO-E-t, a HUPX-ot, a JAO-t és az Open-Meteót, ezért a visszatöltés és az élő gyűjtés kitalált klienssel és demo adattal tesztelt. Az első éles futás mutatja meg az esetleges oszlopnév- vagy felbontási eltéréseket; a visszatöltés után érdemes átnézni a Historikus adatok oldal állapotsorát és a Nemzetközi összehasonlítás hiányzó cellákat.
- **Nem minden kategória van a történeti tárban:** a kiesések története, a szabályozási energia (aFRR, mFRR) története, a frekvencia története és a nem magyar zónák beépített kapacitása hiányzik; ezért az elemzések 7. és 8. témája „részleges”. Ezekből az élő ablak a Rendszerállapot oldalon látszik.
- **Nem minden zóna ugyanazt közli.** Ukrajna ENTSO-E-közlése 2022 óta hiányos; Szerbia day-ahead ára gyakran hiányzik. A hiány üres marad, nem nulla.
- **Aszály és talaj (OVF):** az élő működés az első workflow-futásig nem ellenőrzött (a sandbox nem éri el az OVF-et); az adatok tájékoztatók; az aszályindex és a vízhiány skálája és előjele nincs meghatározva; a saját napi sor a visszatöltésig rövid.
- **Erőművi térkép:** a nyilvántartás 22 erőművet tartalmaz (szél és a legtöbb nap- és kiserőmű nélkül); a blokkszintű termelés csak a 100 MW feletti egységekre van, az ENTSO-E egységneveinek valódi alakja az első éles futáson derül ki (a párosítás tévedés helyett „nem párosított” listára teszi, ami nem illeszkedik egyértelműen).
- **JAO Core**: a Hálózat fejezet „Korlátozó hálózati elemek” része a `jao.py --core` kimenetére (`jao_core.json`) épül. Az óránkénti gyűjtés a korlátozó elemeket (presolved CNEC), a Core zónák nettó pozícióját és a magyar határok MaxBex-ét tartalmazza; a MAVIR-elemek mellett a magyar pozíciót érdemben befolyásoló külföldi elemek is szűrhetők (|PTDF(HU)| ≥ 0,05).
- **Licenc:** a saját szövegekre és számításokra nincs licenc megadva (a Rólunk oldal ezt kimondja); a külső adatok forrásainak feltételei érvényesek. Az Open-Meteo ingyenes API-ja csak nem kereskedelmi célra használható.
- A régi (Határok, Rendszerállapot, Európai piac, Időjárás, Földgáz) oldalak működése változatlan; az alábbi szakaszok a korábbi dokumentációjuk.

---

## Korábbi dokumentáció (Határok és Rendszerállapot)

> **Ez a v2.** A korábbi (v1) repó változatlan marad; ez a mappa egy külön repóba (javasolt név: `GridFlow-Analytics-v2`) másolható. A v1-hez képest az adatgyűjtők, a JSON-mezők és a számítások **nem változtak**; a változás a megjelenésben, a hozzáférhetőségben és a közös kódban van. Az alábbi rész a v2 újdonságait írja le, utána a v1 leírása következik (a beüzemelés, az adatforrások és a számítások azonosak).

## Mi változott a v2-ben

- **Közös alap (`assets/gf.css`, `assets/gf.js`).** A színek, a kártyák, a navigáció, a gombok, a táblázatok, a hint- és állapotelemek közös stílusfájlba kerültek (a 30+ azonos szabály nem másolódik oldalanként). A közös kód: téma, adatállapot, betöltésjelző, táblázatnézet, adatbetöltés. Az oldalspecifikus CSS/JS továbbra is az oldalban van; a rajzoló segédfüggvények (`nice`, `el`, `css`) még oldalanként másolatok (lásd „Ami nincs kész”).
- **Téma.** Rendszerbeállítást követ, és a navigáció végén kézi váltó is van (automatikus / világos / sötét); a választás a böngészőben megmarad, az ábrák váltáskor újrarajzolódnak.
- **Adatállapot minden oldalon.** A fejléc alatt címke mutatja, hogy az adat *valós*, *demo*, *elavult* vagy *részben hiányos*, szöveggel és jellel (nem csak színnel), és mikor frissült. A sáv kizárólag a ténylegesen betöltött fájlból készül: elavult, ha az adatgyűjtés a küszöbnél régebben futott (3 óra; a gáznál 36 óra), a demo adat piros „DEMO ADAT” sávot kap, a hiányzó fájl „Hiányzó adat” sávot. Nincs „élő” jelzés: az ENTSO-E adata nem valós idejű, ezt az oldal ki is írja.
- **Első látogatóknak.** Az Áttekintés „Mit látok?” része rövid magyar fogalomtárat ad (nettó import/export, day-ahead ár és hogy nem a pillanatnyi vagy kiegyenlítő ár, az ENTSO-E késése, MW és MWh); az összecsukott/kinyitott állapotot megjegyzi a böngésző.
- **Hozzáférhetőség (cél: WCAG 2.2 AA).** Ugrólink („Ugrás a tartalomra”), látható fókuszkeret minden vezérlőn, `main` célpont, kontrasztosabb másodlagos szöveg és demo-sáv (a világos téma halvány szürkéje 3,5:1-ről 5,1:1-re, a demo-sáv 3,9:1-ről 5,6:1-re), `prefers-reduced-motion` és kényszerített színek kezelése. Minden idősoros és havi ábra szöveges összefoglalót (`aria-label`: utolsó, legkisebb, legnagyobb érték sorozatonként) és az ábra alatt lenyitható **„Adatok táblázatban”** nézetet kap, ugyanazokkal az értékekkel (hiányzó adat: „nincs adat”, nem nulla). A tooltipek mellett így nem csak egérrel érhető el az információ; az érintés `pointerdown` alapon működik. Az Időjárás oldal ábrái nyílgombokkal is bejárhatók. 320 px szélességen és 200 %-os szövegnagyításnál nincs vízszintes görgetés (táblázatok saját görgetősávban).
- **Betöltés és gyorsítótár.** Betöltés közben „Adatok betöltése…” jelzés látszik, hibánál érthető üzenet. Az adatfájlokat a böngésző feltételes kéréssel (`no-cache`: ETag / Last-Modified) frissíti, nincs `?t=` időbélyeg, ezért változatlan fájlnál 304 válasz jön, a teljes fájl nem töltődik újra; a térképgeometria (`europe-geo.json`, `hu-geo.json`) a böngésző gyorsítótárát használja.
- **Hivatkozások.** Minden belső hivatkozás és fájlút relatív, a projekt `/<repó>/` alútvonala alatt működik (tesztelve).
- **Hibajavítás.** A Földgáz oldal magyar határpont-térképén egy nem létező változóra hivatkozó sor megállította a térkép kirajzolását (Budapest-jelölés nélkül maradt, a hiba a betöltés közben némán elnyelődött); ez javítva.
- **Telepítési változatok.** Az `update.yml` a közzétételbe az `assets/` mappát is másolja. A saját szerveres telepítő (`deploy/install.sh`) és a tárhely-feltöltő (`deploy/upload_ftps.py`, `github-actions-tarhely.yml.example`) szintén kezeli az `assets/` mappát, és már mind a 12 oldalt, az `elemzesek/` mappát és a `hist/` tárat másolja; a feltöltő alkönyvtárat is létrehoz (helyi, TLS-es tesztkiszolgálóval kipróbálva, valódi szolgáltatóval nem).
- **Nem változott:** a nettó import/export előjel-konvenciója (+ import, − export), a mértékegységek, a számítások, az adatgyűjtők és a JSON-mezők, a workflow-k ütemezése. A tesztek mind megvannak, és új böngészős próbák is bekerültek.

## Beállítások az új repóban

1. Titkok (Settings → Secrets and variables → Actions): `ENTSOE_TOKEN` (kötelező), `GIE_API_KEY` (gáz), `HUPX_KEY` (HUPX kiesések, elhagyható). Kulcs nem kerül a kódba.
2. Pages: Settings → Pages → Source: *GitHub Actions*.
3. A `data` ág (a gáz- és a hosszú távú adat tárolója) az első futásokkal jön létre; a régi repó `data` ágát nem viszi át magától semmi. A `gas.json` a gáz-workflow, a `history.json` a heti hosszú távú workflow első sikeres futásáig hiányzik (az oldal ezt kiírja, nem nullát mutat); a frekvencia- és az időjárásfájl az új oldal első közzétételétől épül.
4. Az első futtatás: Actions → „Adatfrissítés és közzététel” → Run workflow.

## Ami nincs kész, vagy nem ellenőrzött

- A közös JS csak a téma, az adatállapot, a betöltés és a táblázatnézet; az ábrázoló segédfüggvények továbbra is oldalanként ismétlődnek.
- A hőtérképek, a földrajzi térképek és a frekvencia-hisztogram összefoglalója a meglévő szöveges `aria-label`; táblázatnézetet az idősoros és havi ábrák kaptak. A térképek értékei szövegesen a térkép feliratain és a táblázatokban is olvashatók.
- Az import/export színe (kék/piros) mellett a nyíl iránya, a szöveges felirat (import/export) és a táblázatnézet is megkülönbözteti az irányt; a nettó-import oszlopdiagram oszlopai szín mellett csak a táblázatnézetben és a tooltipben kapnak szöveges előjelet.
- A diagram-tooltipek billentyűzettel csak az Időjárás oldalon járhatók be; a többi oldalon a táblázatnézet a billentyűzetes megfelelő.
- Az Open-Meteo, a HUPX, a JAO és a fizikai-áramlás alapú nettó import élő működése éles futásig ellenőrizetlen (a sandbox nem éri el ezeket); demo adattal és kitalált klienssel tesztelt.
- A színkontraszt a szöveget érinti; az ábrák sárga/zöld sorozatszíne a világos háttéren a 3:1 alatt lehet, ezért minden ábrán szerepel jelmagyarázat és táblázatnézet.

---

Statikus oldal, amely az ENTSO-E Transparency Platform adataiból mutatja:

- a magyar határokon át mért fizikai áramlást (AT, SK, UA, RO, RS, HR, SI), határonként és nettó import/export bontásban,
- a day-ahead zónaárakat (HU és a szomszédos zónák),
- a nettó importot és a day-ahead árgörbét, az időablak 24 órától 7 napig állítható,
- egy sematikus Magyarország-vázlaton nyilakkal a határonkénti nettó áramlást.

A **Rendszerállapot** (korábban Mérnöki nézet) (`muszaki.html`) ezen túl, szintén ENTSO-E adatokból:

- termelés típusonként (halmozott diagram, a nettó import sraffozva a termelés fölött, a nettó export a nulla alatt, a fogyasztás vonala; összetétel-táblázat, kihasználtság a beépített teljesítményhez), termelés-alapú CO₂-intenzitás becslés és az országok összevetése,
- **ország- és időablak-választó**: a pillanatkép, a termelés, a CO₂, a fogyasztás, a maradék terhelés, a nap/szél, az eltérési ár és az SNSP bármely, a `countries.json`-ban szereplő országra (kb. 17 zóna), 24 órától 7 napig. A nettó import mindenhol a fizikai határkeresztező áramlás összege (a zóna külső határain, befelé mínusz kifelé; több zónából álló csoportnál, például DK, NO, SE, IE, a csoport külső határain), így a termelés, a fogyasztás és a nettó import mérlege kiegyenlített; a határonkénti áramlás, a blokkszintű termelés, a kiesések és az aFRR/mFRR csak Magyarországra készül,
- fogyasztás és day-ahead előrejelzése, az előrejelzési hiba,
- maradék terhelés (fogyasztás − nap − szél), legnagyobb óránkénti emelkedés, nap- és szélelőrejelzés a tényhez képest,
- határkeresztező fizikai és menetrendezett áramlás, a különbségük (hurok- és tranzitáramlás), NTC-kihasználtság, ahol van ilyen adat,
- blokkszintű termelés hőtérképen (100 MW feletti egységek),
- termelői és hálózati kiesések idővonala,
- eltérési ár, aktivált aFRR és mFRR energia, eltérési mennyiség,
- nem-szinkron részarány (SNSP) becslése és importfüggés.

Az **Európai piac** nézet (korábban Európa és trendek) (`europa.html`):

- az európai zónák (kb. 18) day-ahead ára hőtérképen és táblázatban, az árkülönbség a magyar zónához,
- több éves, havi összesítések 2019-től: termelési mix, a napenergia részaránya és csúcsa, negatív árú órák, déli és esti ár, a maradék terhelés déli minimuma és az esti rámpa, évi terhelési tartamgörbe, import határonként, a magyar ár konvergenciája a választott zónákhoz, éves összefoglaló.

Az **Időjárás** nézet (`idojaras.html`, adat: `weather.py` → `weather.json`): a magyar nap- és szélerőművek termelését alakító időjárás, az Open-Meteo ingyenes API-jából (kulcs nélkül, óránként): globális sugárzás (W/m²), szélsebesség 120 m magasságban (m/s), hőmérséklet, felhőzet, csapadék, az elmúlt 3 napra (a modell elemzése) és a következő 5 napra (előrejelzés). A magyar átlag hat település (Budapest, Győr, Pécs, Szeged, Debrecen, Miskolc) egyszerű átlaga, nem termeléssúlyozott. Az ábrákon legfeljebb négy további hely (a hat magyar település és hat szomszédos főváros) kapcsolható be összehasonlításra. A sugárzás és a szél ábrája alatt ugyanazon az időtengelyen látszik az ENTSO-E tényleges és előrejelzett nap-, illetve szél-termelése (MW) az `engineer.json`-ból. Az időablak ±1 nap, ±3 nap vagy a teljes tartomány; minden ábra billentyűzettel (nyílgombok) bejárható, és alatta táblázat is van (helyek, napi összesítés).

Egy Python szkript (`collector.py`) időnként lekéri az adatot, és négy fájlba írja: a `data.json` az áttekintő oldalé, az `engineer.json` a mérnöki nézeté (magyar adatok), a `countries.json` a mérnöki nézet országválasztójáé (más zónák fogyasztása, termelése, nettó pozíciója, eltérési ára), az `europe.json` az európai árakéi. Az alapértelmezett visszatekintés 168 óra (`--hours`), ebből választ az időablak; a blokkszintű termelés (a leglassabb lekérdezés) csak 72 órát kér. Az országadatok időkerete külön állítható (`--countries-budget`, alapból 420 s: a fizikai áramlásokhoz kb. 220 további lekérdezés kell), és `--skip-countries` kihagyja őket. A nettó importot a gyűjtő a szomszédos zónapárok fizikai áramlásából számolja (ENTSO-E 12.1.G). Az ENTSO-E day-ahead nettó pozíciója előjel nélkül érkezik (az `entsoe-py` abszolút értéket ad vissza), ezért nem használható; a gyűjtő csak diagnosztikaként számol egy korrelációt a menetrendi pozíció és a fizikai nettó import között (`netpos_corr`). Az órát csak akkor fogadja el, ha a határok legalább 70 %-ának adata megvan, a hiányos órák üresen maradnak, nem nullák. A lekérdezések párhuzamosan futnak (8 egyszerre), a fontosabbak elöl, minden résznek külön időkerete van (alapból 4 perc), amelynek lejártakor a hátralévő lekérdezések kimaradnak, és a hibák nem akadályozzák egymást. A több éves adatot egy másik szkript (`history.py`) gyűjti, hetente egyszer, külön workflow-ban (`.github/workflows/history.yml`): a hiányzó éveket 2 évenkénti csoportokban, párhuzamos futásokban tölti le, majd egy összefésülő lépés írja a havi összesítést a repó gyökerébe (`history.json`). Az évet csak akkor jelöli lezártnak, ha minden lekérdezése lefutott; a hiányos évet a következő futás újra próbálja. Az első futás után csak a folyó évet frissíti. A gyűjtő workflow-k (gáz, hosszú távú adat) az eredményt nem a `main` ágra, hanem egy külön `data` ágra mentik (`scripts/save_data.sh`), így nem ütköznek a kézi feltöltésekkel; az Adatfrissítés ezt tölti be közzétételkor (`scripts/load_data.sh`), és a mentés után a gyűjtő el is indítja. Az ENTSO-E token csak a szkriptben, a GitHub titkai között él, a böngészőbe nem kerül.

## Beüzemelés GitHub Pages-en

1. **Token.** Az ENTSO-E fiókodban (My Account → Web API Security Token) generálj tokent. Ha nincs ilyen menüpont, a RESTful API hozzáférést a transparency@entsoe.eu címen kell kérni.
2. **Repó.** Hozz létre egy GitHub-repót, és töltsd fel ennek a mappának a tartalmát (a rejtett `.github` mappával együtt). A Pages ingyenesen nyilvános repóval működik.
3. **Titok.** Settings → Secrets and variables → Actions → New repository secret. Név: `ENTSOE_TOKEN`, érték: a token.
4. **Pages.** Settings → Pages → Source: *GitHub Actions*.
5. **Első futtatás.** Actions → „Adatfrissítés és közzététel" → Run workflow. Sikeres futás után az oldal a `https://<felhasználó>.github.io/<repó>/` címen elérhető, utána 20 percenként frissül.

A workflow nem commitol, minden futás új közzétételt készít, így a repó előzménye nem hízik.

## Beüzemelés saját szerveren (GitHub helyett)

Debian vagy Ubuntu alapú gépre (bérelt VPS, vagy Raspberry Pi OS) való. Az 1–2 magos, 1 GB memóriás gép bőven elég.

1. Másold fel a projekt mappáját a szerverre (például `scp -r hu-hatar-aramlas felhasznalo@szerver:`).
2. Futtasd rootként: `sudo ./deploy/install.sh` (IP-címen, HTTP-n), vagy `sudo ./deploy/install.sh adat.pelda.hu` (saját tartománnyal, HTTPS-sel). Tartománynál az A rekord előbb mutasson a szerverre, és a 80-as meg a 443-as port legyen nyitva.
3. A telepítő bekéri az ENTSO-E tokent (nem látszik a képernyőn), `600` jogosultsággal az `/etc/hu-aramlas.env` fájlba menti, majd beállítja a Caddy webszervert és egy systemd időzítőt, ami 15 percenként lefuttatja a gyűjtőt.
4. Ellenőrzés: `systemctl list-timers hu-aramlas.timer`, napló: `journalctl -u hu-aramlas.service -n 50`.

Otthoni gépnél a tartományos HTTPS-hez port-továbbítás kell a routeren; ha ezt nem szeretnéd, a Cloudflare Tunnel használható helyette. Ez a mappa nem tartalmazza a beállítását.

## Beüzemelés webtárhelyen (Rackhost és hasonlók)

Ez a legegyszerűbb út, ha már van vagy venni akarsz egy sima webtárhelyet. A tárhelyen nem kell Python, cron vagy SSH: csak a `index.html`, a `muszaki.html`, a két demo fájl (`demo-data.json`, `demo-engineer.json`) és a `data.json` meg az `engineer.json` kerül rá. Az adatot továbbra is a GitHub gyűjti, és minden futás végén FTPS-en feltölti.

1. Hozz létre egy GitHub-repót a projekttel, és vedd fel a titkot: `ENTSOE_TOKEN` (lásd fent).
2. Kérdezd meg a szolgáltatótól, vagy nézd meg a tárhely adminisztrációs felületén: mi az FTP-szerver címe, van-e **FTPS** (FTP TLS-sel) támogatás, és melyik mappából szolgálja ki a weboldalt (gyakran `public_html` vagy `www`). Egy külön FTP-felhasználót érdemes erre a célra létrehozni.
3. Vedd fel a titkokat: `FTP_HOST`, `FTP_USER`, `FTP_PASS`, és ha kell, `FTP_DIR` (pl. `/public_html`).
4. Másold a `deploy/github-actions-tarhely.yml.example` fájlt a `.github/workflows/update.yml` helyére (felülírva az eredetit), majd az Actions fülön indítsd el kézzel a workflow-t.

A feltöltő szkript (`deploy/upload_ftps.py`) kötelezően titkosítva és ellenőrzött tanúsítvánnyal csatlakozik. Ha a tárhely csak sima FTP-t tud, a szkript hibával leáll, és a jelszó nem megy ki titkosítatlanul. Ilyenkor kérj FTPS-t vagy válts szolgáltatót. A szkriptet helyi, TLS-es teszt FTP-szerverrel próbáltam ki (feltöltés, felülírás, rossz jelszó, nem ellenőrizhető tanúsítvány, hiányzó mappa), valódi szolgáltatóval nem.

Ha a tárhelyen van SSH, cron és Python 3, a gyűjtő közvetlenül ott is futhat: `pip install --user -r requirements.txt`, majd egy 15–20 percenként futó cron-feladat: `ENTSOE_TOKEN=... python collector.py --out /elérési/út/data.json`. Ez a változat nincs kipróbálva.

## Kipróbálás a gépeden

```
pip install -r requirements.txt
export ENTSOE_TOKEN="a-te-tokened"
python collector.py --out data.json
python -m http.server
```

Ezután a `http://localhost:8000` címen az éles adat látszik. A `http://localhost:8000/?demo=1` és a `http://localhost:8000/muszaki.html?demo=1` cím a mellékelt, szintetikus `demo-data.json` és `demo-engineer.json` fájlt tölti be, piros „DEMO ADAT" sávval. Ez csak a kinézet előnézete, nem valós mérés. A demo fájlokat a `python -I tests/make_demo.py` állítja elő.

A `tests/` mappa tesztjei kitalált klienssel ellenőrzik a gyűjtők számítását és hibatűrését (hálózat nélkül): `python -I tests/test_collector.py`, `test_gas.py`, `test_freq.py`, `test_history.py`, `test_hupx.py`, `test_jao.py`, `test_weather.py`. A `tests/test_collector.py` a nettó importot is ellenőrzi: a határonkénti fizikai áramlások összegével kell egyeznie.

A `tests/test_pages.py` böngészős próba (Playwright): mind a 12 oldalt megnyitja a demo adattal asztali és mobil méretben, világos és sötét módban, és ellenőrzi, hogy nincs JavaScript-hiba, nincs vízszintes túlcsordulás, megjelenik a tartalom, a csúszka húzása közben nem tűnnek el a mutatógombok, a Rendszerállapot vezérlősávja nem takarja ki az oldalt, az Időjárás oldalon legfeljebb négy hely választható. A v2 próbái ezen felül: kézi témaváltó (megmarad újratöltés után), ugrólink és látható fókusz, minden ábrához összefoglaló és táblázatnézet, a Földgáz térkép teljes kirajzolása, az adatállapotok (friss, elavult, hiányzó fájl, demo) elfogott `data.json` válaszokkal, és a teljes oldalkészlet a `/GridFlow-Analytics-v2/` alútvonal alatt (a gyökér 404-et ad, így a gyökérre mutató hivatkozások kibuknak). Futtatás: `pip install playwright && playwright install chromium`, majd `python -I tests/test_pages.py` (telepített Chrome-mal: `CHROME_PATH=/usr/bin/google-chrome`). Ha a Playwright nincs telepítve, a teszt kihagyja magát. Az Actions nem futtatja, mert a böngésző letöltése lassítaná az óránkénti frissítést.

Minden oldal alján látszik a verzióbélyeg (például „Oldalverzió: 2026-11-24 / 3"). Ha módosítás után a böngésző a régi oldalt mutatja, ezzel lehet ellenőrizni, melyik változat fut.

## Mit érdemes tudni az adatról

- **Nem valós idejű.** A fizikai áramlást az ENTSO-E a rendszerirányítók közlése után teszi közzé, jellemzően órás felbontásban és határonként eltérő késéssel. A fő szám az utolsó olyan óra, amelyre minden elérhető határ adata megvan, az értékek órás átlagok (MW).
- **Előjel.** Pozitív érték import (a szomszédból Magyarországra), negatív export. Egy határ nettó értéke az import és az export különbsége.
- **Az ár day-ahead ár.** A másnapi piac zónaára, nem a pillanatnyi, az intraday vagy a kiegyenlítő energia ára. Az SDAC 2025. október 1. óta 15 perces piaci időegységgel dolgozik, az oldal a forrás felbontását követi.
- **Hiányzó adat.** Egyes határokra vagy zónákra az ENTSO-E nem mindig közöl adatot (jellemzően UA, ritkábban RS ára). Ilyenkor az oldal ezt kiírja, nem pótol és nem becsül.
- **MAVIR.** A MAVIR saját adatait a mavir.hu adatközlő oldala publikálja. Hivatalos, nyilvános API-t nem találtam hozzá, ezért ez az oldal az ENTSO-E-re épül. A MAVIR saját közlése eltérhet ettől.
- **Elavulás.** Ha az adatgyűjtés három óránál régebben futott le, az oldal sárga figyelmeztetést mutat. Sikertelen futásnál az előző közzététel marad élő.
- **Ütemezés leállása.** A GitHub nyilvános repóban 60 nap repóaktivitás nélkül automatikusan kikapcsolja az ütemezett workflow-kat. Ilyenkor az Actions fülön egy kattintással újra lehet engedélyezni, vagy egy új commit is elég.
- **Rendszerállapot: származtatott értékek.** A maradék terhelés, a rámpa, az előrejelzési hiba, a nem menetrendezett áramlás (fizikai − menetrendezett), a CO₂-intenzitás és az SNSP az ENTSO-E közölt adataiból számolt érték, nem hivatalos rendszerirányítói mutató. A CO₂-tényezők az IPCC AR5 WG3 Annex III életciklus-mediánjai (egyéb: 700 g/kWh, becslés), és csak a hazai termelésre vonatkoznak, az importéra nem.
- **Rendszerállapot: ami hiányozhat.** Nem minden adatkör érhető el mindig a magyar zónára: a blokkszintű termelés, az eltérési adatok és a kiesések közlése változó lehet. Ha egy adatkör hiányzik, az oldal kiírja, és nem pótol. A Core régió határain nincs határonkénti nap előtti NTC (flow-based kapacitásszámítás, adata a JAO-n), ezért a kihasználtság-táblázat csak ott jelenik meg, ahol az ENTSO-E közöl NTC-t (jellemzően a szerb határ). A háztartási napelemek nagy része nem szerepel a közölt termelésben.
- **Az első éles futás után ellenőrizd.** A mérnöki lekérdezéseket kitalált klienssel próbáltam ki, valódi ENTSO-E válasszal még nem, ezért az oszlopnevek vagy időfelbontások apró eltéréseit az első éles futás mutatja meg. Az Actions napló kiírja, melyik adatkör van meg és melyik nem, az oldal alján pedig a „Részletek az adatgyűjtésről" megnyitható.
- **Forrásmegjelölés.** Az oldal láblécében szerepel az ENTSO-E Transparency Platform mint forrás. Nyilvános közzététel előtt érdemes elolvasni az ENTSO-E felhasználási feltételeit.

### Térkép, nagyítás, kiegyenlítés (3. kör)

- **Térkép** (`europa.html`): négyzetrácsos (tile-grid) térkép az európai zónákról, váltható mutatóval: a legutóbbi óra day-ahead ára, a különbség a magyar árhoz, a 12 havi átlagár, a negatív árú órák száma 12 hónapra, a termelés-alapú CO₂-intenzitás, a megújuló részarány és a nettó import/export. Az ár az `europe.json`-ból, a 12 havi mutatók a `history.json`-ból, a CO₂/részarány/import a `countries.json`-ból és a magyar zónára az `engineer.json`/`data.json`-ból számolódnak. A térkép betöltése nem lassítja az oldalt: az extra fájlok az első kirajzolás után töltődnek, és ha valamelyik hiányzik, csak az adott mutató tűnik el.
- **Nagyítás:** a Földgáz, a Rendszerállapot, a Határok és az Európai piac oldal grafikonjain egérrel végighúzott szakasz nagyít (a hozzá tartozó grafikonok együtt), dupla kattintás vagy a „Vissza az időablakra" gomb visszaállít. Érintőképernyőn az időablak-gombok és a ◀ ▶ léptetők használhatók.
- **Kiegyenlítés a Rendszerállapot nézetben:** (1) aFRR/mFRR aggregált ajánlatok és aktivált energia az ENTSO-E GL EB 12.3.E adatából (`query_aggregated_bids`, A24 dokumentumtípus; a régi 17.1.E közlés megszűnőben van, azért volt üres az aFRR/mFRR), az aktivált energia ára (17.1.F); (2) a **17.1.I pénzügyi mérleg** (a rendszerirányító havi kiadásai a tartalékokra és az aktivált kiegyenlítő energiára, valamint a nettó eltérés-elszámolási bevétel; havi, helyi pénznemben, a közlés kb. M+3 hónapig késik). Az A01/A02 irányjelölés megfeleltetése (kiadás/bevétel) feltevés; az első éles futás naplója kiírja a nyers szerkezetet, hogy ellenőrizhető legyen.

### Földgáz (`foldgaz.html`, `gas.py`)

A `gas.py` naponta kétszer fut (`.github/workflows/gas.yml`), és a repó gyökerébe írja a `gas.json` fájlt; a 20 perces közzétételi workflow ezt másolja az oldalra. Három forrást használ, egymástól függetlenül: a GIE ALSI platformot (az LNG-terminálok napi készlete GWh-ban, a kiadás a gázrendszerbe GWh/nap, a névleges legnagyobb készlet (DTMI) és referencia-kiadás (DTRS); EU összesen, országonként és terminálonként, a terminálok napi sorozata az utolsó 400 napra; ugyanaz a `GIE_API_KEY` kulcs és `x-key` fejléc, mint az AGSI+-nál; ha az ALSI nem elérhető vagy elutasítja a kulcsot, csak figyelmeztetés készül, a többi rész ettől még frissül), a GIE AGSI+ platformot (tározói töltöttség, tárolt mennyiség, betáplálás és kivétel; ingyenes személyes kulcs kell hozzá, a GitHub titkok közé `GIE_API_KEY` néven, a kulcs a `x-key` fejlécben megy, korlát: 60 hívás/perc) és az ENTSOG átláthatósági platform API-ját (a magyar határpontok fizikai áramlása, kulcs nem kell; a határpontokat a szkript futáskor az `/interconnections` végpontról deríti fel). A tározói adat inkrementális: a második futástól csak az utolsó ~2 hét töltődik újra. Ha az egyik forrás hibázik, a másik adata frissül, a hibás rész előző értéke marad (a `gas.json` `notes` mezője jelzi). A tesztet a `tests/test_gas.py` adja kitalált klienssel (`python -I tests/test_gas.py`), a demó pedig `europa.html?demo=1` címmel nyitható (`demo-gas.json`).


### Hálózati frekvencia a Rendszerállapot nézetben (`muszaki.html`, `freq.py`)

A `freq.py` az Energy-Charts API (Fraunhofer ISE) `/v2/frequency` végpontját használja: a kontinentális európai szinkronterület frekvenciája, 1 másodperces felbontásban, kulcs nélkül (CC BY 4.0, forrásmegjelölés: energy-charts.info). A nyers adatot nem tároljuk: napi (UTC) összesítés készül (átlag, szórás, minimum/maximum időponttal, a ±50 és ±100 mHz-es sávon kívül töltött idő, legnagyobb df/dt, 10 mHz-es hisztogram), plusz az utolsó 24 óra percenkénti min/átlag/max sorozata. A korlát 2 kérés/perc, ezért futásonként legfeljebb 3 nap kérődik (a mai, a tegnapi és egy hiányzó régebbi), a 60 napos visszamenőleges sorozat így néhány óra alatt töltődik fel. Az előző állapotot az `update.yml` az élő oldalról tölti le (`frequency.json`), ezért nincs külön workflow és nincs commit. A tesztet a `tests/test_freq.py` adja (`python -I tests/test_freq.py`), a demó `muszaki.html?demo=1` (`demo-frequency.json`).

## Európai áramlási térkép (4. kör)

- `europa.html`: valódi országhatáros térkép (`europe-geo.json`, Natural Earth alapú) két kártyával: zónatérkép (ár, CO₂ stb.) és **áramlási térkép**.
- Az áramlási térkép a 33 szomszédos zónapár fizikai határkeresztező áramlását (ENTSO-E 12.1.G) mutatja az elmúlt 48 órára; a nyíl vastagsága arányos a MW-tal, a zóna színe a térképen szereplő határok nettó pozíciója. Az óra csúszkával választható.
- Adat: `collector.py` → `collect_europe` → `europe.json` (`flow_ts`, `flows`). Ez kb. 68 további ENTSO-E lekérdezés, ezért a `collect_europe` időkeretét szükség esetén emeld.
- A fizikai áramlás nem a kereskedelmi menetrend; a nyilak egyenes vonalak a zónaközéppontok között, nem a tényleges vezetékek.

## HUPX kiesések (REMIT) és az idősáv-figyelmeztetés (5. kör)

- `hupx.py` a HUPX Inside Information Platformról (`iip.hupx.hu/api/v1/umm`, Bearer-kulcs) kéri le a villamosenergia-kiesések legfrissebb verzióit (7 nappal ezelőttől 45 napra előre), és `hupx.json`-t készít. A Mérnöki nézet "Kiesések a HUPX közlései szerint" kártyája ezt mutatja (Gantt-sáv és táblázat az okkal).
- **Kulcs:** GitHub → Settings → Secrets and variables → Actions → New repository secret, név: `HUPX_KEY`. Kulcs nélkül vagy hiba esetén a lépés kimarad, a kártya nem jelenik meg, a közzététel megtörténik.
- **Felhasználási feltételek (2026-12-02-i állás):** a HUPX weboldalának feltételei szerint a HUPX tartalmának továbbadása írásos engedélyhez kötött, az indexekre és árakra külön szabály vonatkozik, a REMIT-közlésekre (IIP) viszont a HUPX adatértékesítési oldala nem tartalmaz külön újrafelhasználási szabályt. A közlések a piaci szereplők kötelező közzétételei, és az ACER értelmezése szerint az IIP-nek korlátlan hozzáférést és letöltést kell adnia. A figyelő csak levezetett tényeket mutat (egység neve, MW, tervezett vagy nem, ok, időszak) forrásmegjelöléssel; a nyers adatsor továbbra is csak a már meglévő `hupx.json`. A kulcshoz tartozó feltételeket és a HUPX-tól kért írásos megerősítést érdemes megőrizni (`data@hupx.hu`).
- **A HUPX írásos válasza (2026-12-03):** a HUPX IIP üzemeltetője megerősítette, hogy a közlések a leírt módon (levezetett tények, forrásmegjelöléssel) felhasználhatók, külön megkötésük nincs. Az API-n csak a túlterhelés elleni korlát van érvényben: legfeljebb 1 lekérdezés másodpercenként, az összesített lekérdezésszámra nincs korlát. A gyűjtő több oldalnál az oldalak között 1,1 másodpercet vár, így a korlátot betartja. A levelet érdemes megőrizni.
- **Gáz-közlések (2026-12-03, a felderítő próba alapján):** a `hupx.py` a villamosenergia-kiesések mellett a `GAS` kategóriát is lekéri (külön, a lekérések között 1,1 s szünettel), és a `hupx.json` `gas` listájába írja: létesítmény, típus (betáplálási vagy tárolói kiesés), tervezett-e, időszak, a kieső/elérhető/névleges mennyiség **a közölt mértékegységben** (MCM/D vagy GWH, átváltás nélkül), ok. A Földgáz oldal „Gáz-infrastruktúra kiesések a HUPX közlései szerint” kártyája mutatja. A `gas: []` azt jelenti, hogy a HUPX nem közölt ilyet, a `gas: null` azt, hogy a gáz-lekérés nem sikerült; a kettő külön szöveget kap. A próba szerint (2026-12-03) 8 aktív gázközlés volt, mind tervezett, a legutóbbi 2026-11-09-i. Az `OTHER` kategória (3 közlés, típus és mértékegység nélkül) nincs feldolgozva.
- **Hibajavítás (2026-12-03):** a HUPX a kiesés típusát hol „Planned”, hol „PLANNED” alakban közli, az eddigi pontos egyezés a nagybetűs változatot nem tervezettnek vette, ami téves „nem tervezett kiesés” jelzést adhatott. A típus most kis- és nagybetűtől független; a hiányzó vagy ismeretlen típus nem „nem tervezett”, hanem külön számolt (`planned: null`), és a figyelő sem tervezettnek, sem nem tervezettnek nem számítja, az ellenőrzési sorban kiírja a darabszámot.
- **Felderítő próba (gáz és egyéb közlések):** a `python hupx.py --probe` a `hupx_probe.json`-ba írja, hogy a HUPX IIP szűrő nélkül és gázra milyen mezőket, kategóriákat, típusokat és mértékegységeket ad (darabszámokkal; név, cím, résztvevő nélkül). Az első éles futás után ebből építjük a gáz-közlések valódi feldolgozását (a Földgáz oldalhoz), mert a szerkezetet a sandboxból nem látjuk. Addig a próba semmit nem jelenít meg az oldalon.
- A Határok és a Mérnöki nézet óránkénti idősáv-választója mellett figyelmeztetés jelenik meg, ha az éles adat rövidebb a választott ablaknál (ilyenkor a hosszabb ablakok ugyanazt mutatják).

## JAO (6. kör, felderítő lépés)

A `jao.py --core` óránként legfeljebb egyszer három kérést küld a JAO Publication Toolnak (kulcs nélkül): `netPos` (−24…+24 óra; a JAO 15 perces értékeiből óránkénti átlag), `maxExchanges` (a magyar határok) és egyetlen óra `finalComputation`-je (≈19 000 sor, 35 MB; ebből csak a végleges tartományt meghatározó, „presolved” sorok maradnak, ≈150). Az eredmény `jao_core.json`; ha a CNEC-rész nem érkezik meg, a meglévő fájl érintetlen marad. A RAM-azonosságot (RAM = Fmax − FRM − F₀ + AMR − Fltn − CVA − IVA) a valódi JAO-adat mind a 19 278 során ellenőriztük, az oldal ezt mutatja lépcsős ábrán. A régi felderítő `jao_probe.json` mellette még készül.

## Térképek (7. kör)

- `hu-geo.json` (Natural Earth, a Magyarország körüli kivágás) adja a magyar térképet: Áttekintés (villamos energia: nyilak a határokon, a szomszéd színe a day-ahead árkülönbség) és Földgáz (határpontok, nap csúszkával).
- Az európai áramlási térképen vékony vonalak és ütközésmentes MW-értékek vannak.
- Az Áttekintés árgrafikonjának külön időablaka van (24 órától 60 napig); a gyűjtő az ársort 60 napra tölti le (`price_days`).
- Mobilon a magyar térkép oldalra görgethető, hogy a feliratok olvashatók maradjanak.

## Időjárás (8. kör, `idojaras.html`, `weather.py`)

- **Forrás:** Open-Meteo Forecast API (`api.open-meteo.com/v1/forecast`), kulcs nélkül. Az ingyenes használat **nem kereskedelmi célra** szól; a szolgáltatás adatai CC BY 4.0 licenc alatt állnak, a forrásmegjelölés („Open-Meteo.com") az oldal láblécében és az ábrák alatt szerepel. Kereskedelmi felhasználáshoz fizetős előfizetés kell, ezt az oldal üzleti célú használata előtt rendezni kell.
- **Változók:** `temperature_2m`, `wind_speed_120m` (m/s), `shortwave_radiation` (az előző óra átlaga, W/m²), `cloud_cover`, `precipitation` (az előző óra összege). Idő: UTC, `timeformat=unixtime`; az oldal helyi (budapesti) időben jeleníti meg.
- **Helyek:** 6 magyar település (az átlag ezekből) és 6 szomszédos főváros. Egy kéréssel kérdezi le mindet, a válasz helyenként egy lista. Az `update.yml` a közzététel előtt futtatja (`weather.py --out weather.json`), a hiba nem állítja meg a közzétételt; hibánál az oldal kiírja, hogy az időjárás elavult.
- **Pontosság:** a múltbeli rész modell-elemzés, nem helyszíni mérés; a magyar átlag egyszerű átlag, nem a beépített napelem- és szélerőmű-kapacitás szerint súlyozott. Az időjárás és a tényleges termelés kapcsolatát a leállások, a korlátozások és a háztartási napelemek (amelyek nem szerepelnek az ENTSO-E adatban) is torzítják.
- **Teszt:** `python -I tests/test_weather.py` kitalált klienssel (`tests/fake_weather_client.py`); a demó `idojaras.html?demo=1` (`demo-weather.json`, szintetikus adat, piros „DEMO ADAT" sávval). A valódi Open-Meteo válaszra az első éles futás derít fényt, a sandboxból nem volt elérhető.

## Időjárás–energia összefüggések (3. részfeladat)

- **Múlt-adattár:** `wxhist.py` → `wx/` (a `data` ágon). Forrás: Open-Meteo Historical Weather API (ERA5-alapú modell-újraelemzés, 2019-től, 100 m-es szél, kb. 5 napos késés). A hat magyar hely egyszerű átlaga, legalább négy helyből; a hiányzó érték null. **Minősége becsült, nem mért.** Licenc: CC BY 4.0, ingyenesen csak nem kereskedelmi használatra.
- **Workflow:** `wx-update.yml` hetente fut (kézzel is). Ha a `wx/` még nincs a `data` ágon, 2019-től visszatölt; különben az utolsó 20 napot frissíti, menti a `data` ágra, és elindítja a közzétételt. Az `update.yml` a `wx/` mappát betölti és közzéteszi.
- **Oldal:** az Időjárás oldal „Összefüggések” szekciója három ábrát ad évválasztóval: jelentett nap-termelés ↔ globális sugárzás, jelentett szélerőművi termelés ↔ 100 m-es szél, napi fogyasztás ↔ napi átlaghőmérséklet (hétköznap / hétvége). Számítás: `assets/gfwx.js`, rajzolás: `assets/gfwxchart.js`. Minden ábra mellett MÉRT (ENTSO-E), BECSÜLT (időjárás), SZÁMÍTOTT (sávmedián) címke, „Mit nem mutat” megjegyzés és a kötelező „összefüggés, nem bizonyított ok” jelölés van.
- **Demó:** `idojaras.html?demo=1` a `demo-wx/` mappát használja (`python tests/make_demo_wx.py`; kitalált adat, a demo-hist/ 2026-os óránkénti adatából származtatva).
- **Első üzembe helyezés:** Actions → „Időjárási múlt-adattár (Open-Meteo)” → Run workflow (egyszer, kézzel), utána az Adatfrissítés elindul, és az összefüggések megjelennek.

## Aszály és talaj (OVF Aszálymonitoring, `aszaly.html`, `ovf.py`)

- **Forrás:** Országos Vízügyi Főigazgatóság (OVF), Operatív Vízhiány Értékelő és Előrejelző Rendszer, Aszálymonitoring API (`https://aszalymonitoring.vizugy.hu/api.php`, POST, kulcs nélkül). Minden releváns nézeten ott a forrássor: „Forrás: Országos Vízügyi Főigazgatóság (OVF) – Operatív Vízhiány Értékelő és Előrejelző Rendszer, Aszálymonitoring API.”
- **Feltételek (OVF közlése):** az adat a forrás megjelölésével, módosítás nélkül közölhető és szabadon feldolgozható; a származtatott adat önálló feldolgozás, nem az OVF eredeti adata, az OVF a tartalmáért nem felel; kereskedelmi felhasználás csak származtatott adatra lehet, a nyers adat értékesítése és továbbadása tilos. Az oldal ezért háromféle értéket jelöl: **mért** (óraadat, módosítás nélkül), **számított (OVF)** (aszályindex, vízhiány 35 és 80 cm, ahogy az OVF közli) és **számított (saját)** (napi átlag és összeg, országos összesítés, csapadékösszeg, korreláció). Nyers adat letöltése nincs. Az adatok az OVF szerint tájékoztató jellegűek.
- **Beépített paraméterek (18):** levegőhőmérséklet, relatív páratartalom, csapadék (Csapadek60, mm/óra), talajhőmérséklet és talajnedvesség 10, 20, 30, 45, 60 és 75 cm-en, aszályindex, vízhiány 35 és 80 cm. A paramétereket a gyűjtő a `getvariables` válaszból azonosítja (név és szint alapján); ismeretlen paraméter az `extra_variables` mezőbe kerül, az oldal nem mutatja.
- **Állomások:** a `getstations` listájából (a felderítéskor 137). Az EOV-koordinátát (eovx = északi X, eovy = keleti Y) a gyűjtő WGS84-re számítja át (≤ 0,65 m eltérés a pyproj-hoz képest, a teszt független ellenőrzése 2 m-en belül). Érvénytelen koordinátájú állomás nem kerül a térképre, de az országos összesítésben szerepel, és a minőségi panel megnevezi.
- **Lekérdezés:** minden kérés POST, kifejezett helyi idejű időszakkal, legfeljebb 10 napos szeletekben, paraméterenként az összes állomásra (az állomásonkénti csoportosítás megmarad). Gyakoriság: 3 óránként (`ovf-update.yml`, `23 */3 * * *`), mert a telemetria nyáron 2, télen 6 óránként küld, és az adat legalább 1 órával később jelenik meg. **Gyorsítótár:** az előző `aszaly.json` 150 percen belül nem kér újra (kézi indítás felülbírálja); a már gyűjtött napok megmaradnak és egyesülnek az újjal; teljes hiba esetén az előző fájl marad.
- **Fájlok (a `data` ágon):** `aszaly.json` (legutóbbi értékek, 90 napi napi sor), `aszaly-oras.json` (az utolsó 3 nap óraadata), `aszaly-hist.json` (az aszályindex és a vízhiány országos napi összesítése 2010-től, kézi indítással). A közzétételt az `update.yml` végzi, a `?demo=1` mód a `demo-aszaly*.json` fájlokat használja (`python tests/make_demo_ovf.py`; kitalált adat, mindenhol DEMO-val jelölve).
- **Számítások:** napi érték az óraadatból helyi napra, csak legalább 18 értékes órából (különben a nap hiányzik, nem nulla); csapadékösszeg 7, 30 és 90 napra, ha a napok legalább 80%-ára van érték; országos összesítés (medián, 10. és 90. percentilis) legalább 5 állomásból (a 2010-től számoltnál legalább 3-ból). **Az aszályindex és a vízhiány skáláját és előjelét az OVF nem határozza meg, ezért az oldal nem minősít és nem sávoz.** Az őszi ismétlődő órát az első előfordulásnak vesszük.
- **Összefüggések (D):** az OVF országos napi átlaghőmérséklete és az ENTSO-E napi fogyasztás (hétköznap/hétvége, 2 °C-os sávmedián, saját hőség- és fagyküszöb, nem hivatalos riasztási fokozat); az országos aszályindex- és vízhiány-medián és az ENTSO-E napi fogyasztás, vízerő-, nap- és szélerőművi termelés korrelációja (legalább 30 közös nap, nyers és hónapátlag-levonott r, az időszak és az n mellette). **Összefüggés, nem bizonyított ok.** Csak tényleges közös időszakon számol, különben kimondja, hogy nincs elég adat.
- **Első üzembe helyezés:** Actions → „Aszály és talaj adatok (OVF)” → Run workflow, `feltoltes = igen` (60 nap óraadat a napi sorhoz) és `multbeli_osszesites = igen` (országos összesítés 2010-től, hosszabb futás). Utána az Adatfrissítés elindul. A sandbox az OVF-et nem éri el, ezért az élő működés az első futásig nem ellenőrzött; a gyűjtő és az oldal kitalált klienssel, illetve demo adattal tesztelt.
- **Ismert korlátok:** tájékoztató adat (az adatsorok egy része nem feldolgozott); a skála és az előjel meghatározatlan; a saját napi sor a visszatöltésig rövid lehet; az országos érték az állomások egyszerű összesítése, nem területsúlyozott; az 1 órás őszi óraátállítási kétértelműség; az API-t az OVF előzetes értesítés nélkül módosíthatja (a gyűjtő ilyenkor hibát jelez, és az előző fájl marad).

## Előretekintés és tartalékok (ENTSO-E, `outlook.py`, `outlook.json`)

- **Mire való:** a v3 „Előretekintés és tartalékok” blokkja olvassa. A v2 oldalai nem használják; a fájl a `main`-en való közzététellel kerül az oldalra, ahonnan a v3 előnézet a telepítéskor átmásolja.
- **Lekérdezések (Magyarország):** másnapi összes termelési előrejelzés (A71/A01, óránként), heti/havi/éves fogyasztás-előrejelzés legkisebb és legnagyobb értékkel (A65/A31, A32, A33), éves tartaléktöbblet-előrejelzés (A70/A33; az `entsoe-py` 1.0.0-ban nincs rá metódus, ezért nyers kérés), lekötött tartalék FCR, aFRR és mFRR termékre (A81/B95: mennyiség és ár irányonként, napi szerződéstípus, ha arra nincs adat, akkor heti) és az aktuális egyensúlyi állapot (A86/B33, negyedórás átlag és a pontok száma).
- **Gyakoriság és tárolás:** 3 óránként (`outlook-update.yml`, `41 */3 * * *`), 150 percnél frissebb fájlnál nincs új lekérés (kézi indítás felülbírálja). Az eredmény a `data` ágra kerül, a mentés után elindul az Adatfrissítés. Kulcs: ugyanaz az `ENTSOE_TOKEN` titok.
- **Adatszabályok:** ami nem érkezett, az hiányzik (a kulcs kimarad, nem 0 és nem üres sor); a hiányos negyedóra az `n` mezőben látszik; a pénznemet a válasz XML-je adja, ha a dokumentumok eltérnek, `null`; egy modul hibája nem viszi el a többit; ha egy modul most nem jött meg, de az előző fájlban 48 óránál frissebb van, az marad, és a `held` mező jelzi (modul → az eredeti időbélyeg); ha semmi sem jött, az előző fájl érintetlen marad; a hibák token nélkül kerülnek az `errors` listába.
- **Kímélő mód:** a fő gyűjtő `GroupClient`-jén keresztül fut (percenként legfeljebb 20 kérés, 429-re vagy 4 egymás utáni kiszolgálóhibára leáll a futás); ez a nyers kérésekre (A70, A81) is érvényes. Egy futás kb. 11 kérés.
- **Teszt:** `python -I tests/test_outlook.py` (kitalált kliens, az `entsoe-py` valódi elemzőivel; 14 ellenőrzés).
- **Mi nincs ellenőrizve:** valós ENTSO-E hívással a kód még nem futott. A kérések paraméterezését az `entsoe-py` 1.0.0 forrása és az ENTSO-E dokumentáció szerint írtuk, de hogy a magyar zónára melyik lekérdezés ad ténylegesen adatot (különösen a tartalékok és az A70), az első éles futás naplójából és az `errors`/`modules` mezőkből derül ki. Az ENTSO-E időtúllépései (2026. december 16–17.) ezt a gyűjtőt is érinthetik.

## Műszaki sémák (gáz gépészeti rajz, villamos egyvonalas rajz)

Két oldalon kapcsolási rajz is van a számok mellett. Új adatforrás és új gyűjtés nélkül, a meglévő fájlokból rajzol.

| Oldal | Kártya | Adat | Mit mutat |
|---|---|---|---|
| `foldgaz.html` | „A magyar gázrendszer gépészeti sémája” | `gas.json` (ENTSOG határpontok, GIE AGSI+ tározók) | országonkénti napi nettó áramlás, tározó töltöttsége, besajtolás/kivétel, a felhasználás számított közelítése (hazai kitermelés nélkül) |
| `hatarok.html` | „Egyvonalas séma: a határkeresztező kapcsolatok” | `data.json` (ENTSO-E 12.1.G) | szomszédonkénti óránkénti nettó áramlás egy jelképes gyűjtősínen, számított nettó import (a hiányzó határ nélkül, részlegesként jelölve) |

- Közös rajzelemek: `assets/gfscheme.js` (csövek, szelep, kompresszor, tartály, gyűjtősín, megszakító, szakaszoló), stílusok a `assets/gf.css` végén (`.sc-*`).
- Szabályok: a cső teste állandó vastagságú, a benne futó vonal vastagsága a mennyiséggel nő (négyzetgyökös skála, az elmúlt 365 nap / 7 nap maximumához); az irányt a nyílhegy mutatja csökkentett mozgásnál is; a hiányzó adat szaggatott „nincs adat” vezeték, nem nulla; a szelepek, a kompresszor, a megszakítók és a szakaszolók jelképesek, üzemállapotot nem mutatnak; nincs vezetéknyomvonal, feszültségszint vagy topológia.
- Tesztek: `node tests/test_gfscheme.js` (tiszta számítások), `python3 tests/test_pages.py semak` (böngészős: irányok, értékek a fájlból, hiányzó adat, csökkentett mozgás, csúszka, lejátszás).
- Ismert korlát: a sémák PNG-ként nem menthetők (a többi grafikon mentőgombja csak a beágyazott stílusú ábrákat másolja).

## Hogyan működik? (animált magyarázó ábrák, `magyarazo.html`)

Hat lépésenként magyarázó, animált ábra, új adatforrás és új gyűjtés nélkül: szélerőmű (hajtóműves / direkt hajtású), napelem, gázturbina (egyszerű / kombinált ciklus), nyomottvizes atomerőmű (a folyóvizes hűtéssel), rendszeregyensúly és frekvencia, vízerőmű.

- A bal oldalon a lépés szövege, a jobb oldalon az SVG-ábra; a lépés kiemeli az érintett elemeket, a többi halványodik, a feliratok eltűnnek. Szünet gomb, lépések gombbal, pöttyökkel és nyílbillentyűvel is; csökkentett mozgásnál az ábra áll, és nem lép magától tovább.
- Az ábra az **elvet** mutatja: az arányok, a fordulatszám és a mozgás sebessége szemléltetők, ezt minden ábra alatt kimondjuk. Nincs kitalált gépadat (nyomás, hőmérséklet, típusadat).
- Az ábra alatti sáv a legutóbbi mért értéket mutatja a meglévő fájlokból, minőségjelölővel és forrással: termelés (`engineer.json`, ENTSO-E), a kihasználtság számított jelöléssel, a Paks-blokkok blokkszintű értéke (ENTSO-E, 100 MW feletti egységek), a hálózati frekvencia (`frequency.json`, Energy-Charts). A mozgást az érték nem vezérli. Hiányzó fájlnál az érték nincs kitalálva, a sáv kimondja.
- Kódok: `assets/gfexplain.js` (közös alap, tiszta részekkel), `assets/gfexplain-scenes.js` (jelenetek és lépésszövegek), stílusok az `assets/gf.css` végén (`.ex-*`).
- Tesztek: `node tests/test_gfexplain.js`, `python3 tests/test_pages.py magyarazo`.
- Nincs benne: Duna vízállás/vízhőmérséklet/vízhozam. Az OVF engedélyezte az adatok használatát, a gyűjtés és a Paks-hűtés ábrájának élő adata külön lépésben kerülhet be.

## Forgó tömeg (4a részfeladat, `forgotomeg.html`)

- **Mit mutat:** a szinkron termelők becsült mozgási energiáját (GWs) a kontinentális-európai (CE) és az északi (NORD) területre, érzékenységi sávval, a kezdeti frekvenciaváltozási sebességgel (RoCoF = ΔP·f0/(2E), példa-kiesés 1000/1500/3000 MW), erőmű-osztályonként, napszak–hónap hőtérképpel, zónánkénti hozzájárulással és az inverteres részarányhoz viszonyítva. Minden érték BECSÜLT; a sáv paraméteres forgatókönyv, nem konfidencia-intervallum.
- **Módszer:** ENTSO-E „Inertia and RoCoF”, 5.2.3.1 („offline”): E = Σ H·P/LF típusonként; nap és szél H = 0; a fogyasztók mozgási energiája nincs benne (alsó becslés). A részletes szabályok (érvényes óra: a zóna jelentett típusainak ≥ 80 %-a, tagság időbeli változása, a H/LF táblázat) a Módszertan `#forgo-tomeg` szakaszában vannak. Számítás: `inertia.py` (gyűjtéskor) és `assets/gfinertia.js` (megjelenítés).
- **Adatgyűjtés:** a `backfill.py` zónánként külön finom bontású termelési lekérdezést (`nett=False`) is futtat; 41 zóna (a 10 eredeti + 31 csak a forgó tömeghez gyűjtött). Az új kategóriák: `inertia` (GWs, 2 tizedes), `inv_gen` (inverteres és összes közölt termelés, MW), `ce_zones` (a területi összegben szereplő zónák száma), `inertia_ref` (Fingrid, csak NORD). A CE és NORD terület az `aggregate.py` futásakor áll elő a tagzónákból.
- **Közzététel:** a `scripts/prune_hist.py` a közzétett `hist/` mappából törli az óránkénti `inertia` és `inv_gen` partíciókat a HU, CE és NORD kivételével (a `data` ág mindent megőriz); a többi zónához napi/heti/havi/éves összesítés marad.
- **Fingrid-ellenőrzés:** `fingrid.py`, `FINGRID_API_KEY` GitHub Secret (a workflow a `FINGRID_KEY` környezeti változóba adja át) (`x-api-key` fejléc). Kulcs nélkül az oldal a Fingrid által közölt jellemző sávhoz (120–280 GWs) viszonyít, a letöltő üzenetet ír és hiba nélkül kilép. **A végpont (260. adatkészlet) és a lapozás az első éles futáson ellenőrizendő.**
- **Első éles lépések:** (1) GitHub Secret `FINGRID_API_KEY` (megvan); (2) „Historikus adattár visszatöltése” (41 zóna, kb. 4200 havi lekérdezés), utána a naplók ellenőrzése: mely zónáknak (AL, BA, ME, MK, XK, MD, EE, LV, LT stb.) nincs vagy hiányos a közlése; (3) az óránkénti frissítő workflow a Fingrid-lépéssel (`--update-days 14`) fut.
- **Demo:** `?demo=1`, a `demo-hist/` 34 zónával (20 CE-törzszóna, az északi zónák, kitalált termelés és kitalált „Fingrid” referencia, piros demo-sávval). `python -I tests/make_demo_hist.py` építi újra.

## Stresszradar (4b részfeladat, `stresszradar.html`)

- **Adat:** csak HU, 2024-től a `hist/` tárban, új kategóriák: `imb_price` (eltérési ár: long/short), `imb_volume`, `bal_afrr`, `bal_mfrr` (felfelé/lefelé aktivált és ajánlott MW), `bal_price` (aktivált energia ára). Letöltés: `backfill.collect` (HOME-ágon), feldolgozás: `balancing.py`. Forrás: ENTSO-E 17.1.F/G/H, 12.3.E; ugyanazok a lekérdezések, mint a `collector.py`-ban.
- **Számítás:** `assets/gfstress.js` (tiszta függvények, `tests/test_gfstress.js`). 12 külön mutató, mindegyik a saját napi történetéhez mért percentilissel (középrang, legalább 30 korábbi nap); nincs összetett index és nincs súly. A „emelkedett” (≥80.) és „kiugró” (≥95.) jelölés megjelenítési jelölés, nem határérték.
- **Ellenőrzendő az első éles futáson:** az ENTSO-E oszlopnevek (long/short, Up/Down, Offered/Activated) és az eltérés-mennyiség mértékegysége (MW).

## Energy-Charts: beépített teljesítmény (`energycharts.py`, Erőművek oldal)

- **Adat:** Energy-Charts API `/v2/installed_power` (HU, havi lépés; tartalék: v1, majd éves), CC BY 4.0. Kimenet: `installed-hu.json` (az `update.yml` ütemezett futása készíti, az előző állapotot az élő oldalról tölti le; hiba esetén nem íródik felül). Korlát: 2 kérés/perc.
- **Megjelenítés:** az Erőművek oldal „Beépített teljesítmény két független forrásból” kártyája: típusonként az Energy-Charts értéke (a közölt egységből MW-ra váltva), az ENTSO-E országos értékével csak az egyértelműen megfeleltethető típusokra (atom, gáz, szén, nap, szél). Az eltérés nem mondja meg, melyik forrás pontosabb.
- **Ellenőrzendő az első éles futáson:** a v2 válasz szerkezete (`series`, `data`, `unit`) és a típusnevek; ismeretlen egységnél az oldal nem vált át és nem vet össze.


## Egyoldalas felület (index.html)

Az `index.html` az egyetlen belépési pont: rögzített menü, nyolc szekció (Rendszerállapot, Térképek, Elemzések, Villamosenergia-piac, Erőművek, Időjárás, aszály és földgáz, Historikus adatok, Módszertan; az Aszály és talaj modul az Időjárás szakaszban, az `#aszaly` horgonyon nyílik, nincs új menüpont). A korábbi oldalak (`europa.html`, `historikus.html` stb.) modulforrásként megmaradnak: az `assets/gfspa.js` a görgetéskor lustán betölti őket a megfelelő szekcióba (a modul `<main>` tartalmát és szkriptjeit egy saját hatókörű `document`-tel futtatja, így az azonosítók nem ütköznek). A régi címek átirányítanak az egyoldalas nézetre; önállóan `?modul=1` paraméterrel nyithatók meg (a tesztek így használják őket). Az energiahordozók színe állandó: `--s-nuclear`, `--s-gas`, `--s-wind`, `--s-solar`, `--s-hydro`, `--s-coal`, `--s-bio`, `--s-other`, `--s-import`, `--s-export`, `--s-load` (a `--f-*` ugyanezekre mutat), a `GFChart` az azonos azonosítójú sorozatot automatikusan ezzel színezi.

## Bemutató- és magyarázó modulok (v3, 2026. december)

Az alábbi kis modulok az egyoldalas felület (`index.html`) fejezeteibe kerülnek; mindegyik tiszta számítási részből (Node-ban tesztelhető) és vékony rajzoló rétegből áll, hiányzó adatnál nem nullát, hanem „nincs adat” állapotot mutat, és tiszteletben tartja a csökkentett mozgást.

| Modul | Hol jelenik meg | Mit csinál | Teszt |
|---|---|---|---|
| `assets/gftour.js`, `assets/gftour.css` | Erőművek: szélerőmű | vezetett, lépéses jelenet; a szélfizika tiszta függvény (`GFTour.windPhysics`) | `tests/test_gftour.js` |
| `assets/gfcnec.js` | Hálózat: „Korlátozó hálózati elemek” | a JAO Core napi előre számított kapacitása (jao_core.json): a legszűkebb magyar és a magyar pozíciót érintő külföldi elemek RAM/Fmax szerint, lépcsős ábra (Fmax → RAM), PTDF(HU), a Core-zónák nettó pozíciója, a magyar nettó pozíció 48 órája, MaxBex; nem mért terhelés | `tests/test_gfcnec.js`, `tests/test_jao_core.py` |
| `assets/gfoutage.js` | Most: „Kiesések és korlátozások”; Földgáz: gázrendszeri kiesések; térképjelek | az ENTSO-E (15.1, 10.1) és a HUPX REMIT közölt kiesései: összevonás, tervezett/nem tervezett bontás, forrásonkénti összeg (a két forrás nincs összeadva), idővonal, erőműhöz rendelés (pulzáló gyűrű a térképen); a hiányzó MW nem nulla | `tests/test_gfoutage.js` |
| `assets/gfpano.js` | fejléc | élő panoráma: az elemek mozgása a pillanatkép órájának valós termeléséhez igazodik | `tests/test_gfpano.js` |
| `assets/gfspa.js` (adatminőség-sor) | minden fejezet eleje | a fejezet adatainak minősége (MÉRT / SZÁMÍTOTT / BECSÜLT / ELŐREJELZETT / NINCS ADAT) | `tests/test_gfsecdata.js` |
| `assets/gfmotion.js` | fejléc (Mozgás: be/ki) | az animációk kézi ki-/bekapcsolása (`localStorage gf-motion`), a rendszerbeállítást nem írja felül | `tests/test_gfmotion.js` |

**Közös elvek.** Mértékegységek pontosan (MW, MWh, €/MWh); a villamos energia „villamos energia” (a szóhasználatot a `tests/test_site.py` és a modulok tesztjei ellenőrzik); minden ábrának van szöveges alternatívája vagy táblázatnézete; a színnel kódolt jelentés mellett mindig szó is áll.

A teljes tesztcsomag: `bash scripts/run_tests.sh`.

## Átviteli hálózat a térképen (ENTSO-E 2024 térkép alapján)

- **Forrás:** az ENTSO-E „Interconnected Network of ENTSO-E 2024” vektoros PDF-térképe (© ENTSO-E). A vezetékeket a `scripts/extract_entsoe_pdf.py` olvassa ki a PDF rajzából (`pdftocairo -svg`), a fok-hálózat feliratainak helyéből illesztett Lambert-kúpvetülettel (illesztési hiba kb. 0,6 pont, < 1 km), és `data-src/entsoe-grid.json` néven menti. A vonalak csomópontig érnek és átnyúlnak a határokon. Színek: kék 750, bíbor 500, piros 380–400, narancs 300–330, zöld 220, fekete 132–150 kV; az egyenáramú és az építés alatti vezetékeket nem rajzoljuk.
- **Pontosság:** a térkép maga is általánosított rajz (a csomópontok néhány km-re lehetnek a valós helytől: pl. Paks kb. 5–7 km), ezért a vonalvezetés nem hivatalos adatállomány, nem méretezési alap.
- **Összeállítás:** `python3 scripts/build_grid.py --ne ne_50m_admin_0_countries.geojson --entsoe data-src/entsoe-grid.json --osm data-src/osm-hu-grid.json --out assets` → `assets/gfgrid-hu.js`, `assets/gfgrid-eu.js`. Az OSM csak a magyarországi 110–150 kV-os réteget és az alállomások nevét adja (az alállomást a legközelebbi ENTSO-E csomópontra illesztjük, 10 km-en belül).
- **Újrakészítés új PDF-ből:** `python3 scripts/extract_entsoe_pdf.py <uj.pdf>`, majd a fenti összeállítás. Teszt: `tests/test_entsoe_pdf.py` (vetület), `tests/test_gfmap.js` (az adatfájlok).
