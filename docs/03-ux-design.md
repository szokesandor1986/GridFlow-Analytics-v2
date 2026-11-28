# 3. szakasz – UX/UI dizájnrendszer és információs architektúra

Jóváhagyott kiindulás: a v2 repó továbbfejlesztése, két ág párhuzamosan (új oldalszerkezet + visszatöltő). A meglévő, működő V1 diagramok és a V2 térkép megmaradnak; az új szerkezet köréjük épül.

## 1. Szerkezet (három főmenüpont, az Adatok alatt nyolc modul)

> **Változás (V2 átalakítás, 1. szakasz).** A korábbi hét menüpontot három főmenüpont váltotta: **Főoldal – Elemzések – Adatok**. Az **Adatok** a belépőoldalra (`adatok.html`) visz: hét nagy csempe a modulokra (a Rendszerkép csempéjén a négy nézet közvetlen linkjei is). A modulokon a két menüsor helyett **morzsasor** (`nav.crumb`: Adatok › modul) és **modulváltó** (`select`) van; a Rendszerkép négy nézetét a `nav.views` szegmentált választó adja (az oldal fejlécében, nem külön menüsor). A négy nézet külön fájl marad (az URL-ek és a tartalom változatlan); a valódi egyesítés külön szeletben, később. A Rólunk oldal a láblécben van. A menüt egyetlen helyen, a `gf.js` MENU/DATA/SUB tömbjei határozzák meg; a JavaScript nélküli tartalék menü (noscript) mind a tíz hivatkozást adja.

| Hely | Fájl | Tartalom |
|---|---|---|
| Főoldal | `index.html` | főcím és alcím, kiemelt elemzés, legfrissebb publikációk, a rendszer jelenlegi képe (élő számok), történeti trendek (havi adatból), kiemelt témák, módszertan és források |
| Elemzések | `elemzesek.html`, `elemzesek/<téma>.html` | a tíz téma publikációi rögzített szerkezetben; témaszűrő |
| Adatok (belépő) | `adatok.html` | nyolc csempe a modulokra, statikus HTML (JavaScript nélkül is működik); a csempe egész felülete kattintható |
| Adatok → Aktuális rendszerkép | `rendszerkep.html` + nézetei | A–G szekciók élő összefoglalóval; nézetei (`nav.views`): Áttekintés, `hatarok.html`, `muszaki.html`, `europa.html` |
| Adatok → Historikus adatok | `historikus.html` | ország, kategória, időszak, felbontás, összehasonlítás; letölthető adat |
| Adatok → Erőművek és termelőegységek | `eromuvek.html` | magyar erőművi térkép: jel = erőmű, szűrők, nagyítás, oldalpanel; tényleges termelés csak ellenőrzött ENTSO-E egységadatból |
| Adatok → Időjárási adatok | `idojaras.html` | óránkénti időjárás, település-összevetés |
| Adatok → Földgáz és tárolók | `foldgaz.html` | tárolók, LNG, magyar határpontok |
| Adatok → Nemzetközi összehasonlítás | `nemzetkozi.html` | AT, SK, RO, RS, HR, SI, UA, DE (DE_LU zóna), CZ; csak összevethető definíciók |
| Adatok → Módszertan és adatforrások | `modszertan.html` | adatforrások, képletek, aggregálás, minőségi címkék, az erőművi térkép szabályai, korlátok |
| (lábléc) Rólunk | `rolunk.html` | célok, függetlenség, kapcsolat, licenc és hivatkozás |

A régi „Határok" oldal (`index.html`) tartalma `hatarok.html` néven él tovább (a Rendszerkép C és D szekciójának részletes nézete), így semmi nem vész el; a régi `index.html` helyére a Kezdőlap kerül.

**Rendszerkép szekciók és a részletes nézetük**

| Szekció | Tartalom | Részletes nézet |
|---|---|---|
| A. Termelés és fogyasztás | terhelés, termelés, előrejelzési hiba | `muszaki.html#cGen`, `#cLoad` |
| B. Termelési mix és megújulók | típusonkénti termelés, nap- és szélrészarány, CO₂ | `muszaki.html#cGen`, `europa.html#cMix`, `idojaras.html` |
| C. Határkeresztező áramlások | fizikai és menetrendezett áramlás, NTC | `hatarok.html`, `muszaki.html#cFlow`, `europa.html#cFmap` |
| D. Árak | day-ahead zónaárak, negatív árak | `hatarok.html`, `europa.html#cZone` |
| E. Stabilitás és frekvencia | frekvencia percenként, napi mutatók, eloszlás | `muszaki.html#fq_cMin` |
| F. Erőművi rendelkezésre állás | blokkszintű termelés, kiesések, HUPX | `muszaki.html#cUnits`, `#cOut` |
| G. Terhelési folyamatok és esti rámpa | maradék terhelés, esti rámpa, kacsagörbe | `muszaki.html#cRes`, `europa.html#cDuck` |
| (kapcsolódó) Földgáz | tározók, LNG, határpontok | `foldgaz.html` |

## 2. Vizuális identitás

- **Jelmondat:** „Safety first. Power always." – a fejlécben és a Rólunk oldalon, díszítés nélkül.
- **Színek (világos):** mélykék `#0a2342` (fejléc, jelmondat-sáv), sötétkék `#134074` (hivatkozás, aktív elem), fehér `#ffffff`, világosszürke `#f3f5f7` (oldalháttér), türkiz `#0e9aa7` (kiemelő vonal, jelzés), zöld `#2f8f5b` (megújuló, rendben), visszafogott narancs `#c9741f` (figyelmeztetés, ár). Sötét módban saját, külön lépések (mélykék háttér, világos türkiz kiemelés), nem automatikus színfordítás.
- **Diagramszínek:** a validált, színtévesztés-biztos kategóriaskála (`--c1…--c8`) változatlan marad; a márka színei a keretet adják, a sorozatok azonosítását nem veszik át. Az állapotszínek (zöld, narancs, piros) mellett mindig jel és szöveg áll.
- **Betű:** rendszerbetű (nincs külső betűtípus, nincs külső kérés). Címek: félkövér, szűkebb betűköz; a publikációk törzsszövege 17–18 px, 68 karakteres sorhosszal (magazinszerű olvasás).
- **Elrendezés:** 1100 px-es oszlop; a publikációknál 720 px-es szövegoszlop + szélesebb ábrák. Mobilon egy oszlop, az ábrák vízszintesen nem görgetnek, a táblázat igen.

### v3 vizuális nyelv (1a szelet; részletes referencia: `stilus.html`)

- **Erőforrás-típusok színe** (rögzített szerep → sorozatszín; a típus színe mindenhol ugyanaz, szűrés után sem változik): atom `--c7` (violet), szén `--c8` (piros), biomassza `--c6` (zöld), víz `--c1` (kék), gáz `--c2` (narancs), szél `--c3` (aqua), nap `--c4` (sárga), egyéb `--c5` (magenta); aliasok: `--s-nuclear`, `--s-coal`, `--s-bio`, `--s-hydro`, `--s-gas`, `--s-wind`, `--s-solar`, `--s-other`. Halmozásnál ez a fizikai sorrend alulról felfelé, a rétegek között 2 px rés.
- **Ellenőrzés (dataviz-validátor):** a `--c1…--c8` sorrend mindkét felületen átmegy (CVD ΔE 9,1 világos / 8,4 sötét a szomszédos pároknál). A fizikai halmozási sorrend zöld–piros szomszédos párja figyelmeztetést kap (7,2 / 7,1), ezért ott másodlagos jelölés kötelező: jelmagyarázat, rés és címke. Világos felületen a sárga, az aqua és a magenta 3:1 alatt van (2,17 / 2,82 / 2,69), ezért ott közvetlen címke és táblázatnézet kötelező; a sötét színpadon minden szín megfelel.
- **Türkiz és márkazöld:** kezelőfelületi szín (aktív menü, „most” jelölő, fókusz, állapot), soha nem adatsorozat.
- **Színpad (`.stage`):** mindkét témában sötét (`#06172b`→`#0a2342`, diagramfelület `#102033`), a sötét téma tokenjeivel; a típus-aliasok itt a sötét lépésekre oldódnak fel.
- **Skálák:** térköz 4/8/12/16/24/32/48/72 px (`--sp-1…8`); betű 12/13/14/16/18/22/30/44 px (`--fs-*`); sarok 10/14 px és kapszula; rendszerbetű, nincs külső betűtípus.
- **Adatminőség jelölése** (`GFQ`, `assets/gfquality.js`; osztályok `.gq`, `.gq-measured` stb.): mért = tömör / folytonos vonal; számított = 45°-os vonalkázás / pont-vonal; becsült = pontozott kitöltés / kerek végű pontsor; előrejelzett = szaggatott kontúr, kitöltés nélkül / hosszú szaggatás; hiányzik = megszakított görbe, a hiányzó érték nem nulla és az összegbe sem nullaként megy. A minőséget mindig szó is jelzi (MÉRT, SZÁMÍTOTT, BECSÜLT, ELŐREJELZETT, NINCS ADAT), nem csak minta vagy szín. A meglévő `GF.q` (Végleges, Előzetes, Számított, Becsült, Hiányzó) külön rendszer maradt; az egységesítés az 1b szeletben történik.
- **Kísérő jelölések:** „összefüggés, nem bizonyított ok” (`.corr`) minden kétváltozós ábrán; megjegyzés (`.note`), például a HMKE-megjegyzés; az idő UTC-ben tárolódik, budapesti idő szerint jelenik meg, a zóna (CET/CEST) kiírva.
- **Mozgásnyelv:** folyó nyíl (a szaggatás eltolása, `.flow`), egyszeri kirajzolás 600 ms (`.draw`), számfelfutás 1,7 s enyhe túllendüléssel, mozgó „most” jelölő. Csak a látható elem animálódik (`[data-anim]` + `IntersectionObserver`), `prefers-reduced-motion` esetén minden áll, alacsony teljesítményű eszközön lassabb folyás. Külső könyvtár nincs.

## 3. Közös komponensek

1. **Fejléc és navigáció** (`GF.shell`): márkanév, jelmondat, három főmenüpont, téma-váltó; az aktuális menüpont `aria-current`. Az Adatok részen második sor a nyolc modullal, az aktuális rendszerkép nézetein harmadik sor: Áttekintés · Határok és árak · Rendszerállapot · Európai piac. Mobilon a két sor vízszintesen görgethető.
2. **Adatminőségi címke** (`GF.q`): Végleges · Előzetes · Becsült · Számított · Hiányzó. Jel + szöveg, soha nem csak szín. Meghatározása a Módszertanban; a címke a Módszertan megfelelő pontjára mutat.
3. **Forrássor** minden kártyán (`data-src`), és a hist adatnál a minőségi címke + utolsó adat időpontja.
4. **Adatállapot** (valós / demo / elavult / hiányos): ugyanaz, mint a v2-ben.
5. **Ábra + táblázatnézet + CSV**: minden ábrához lenyitható táblázat; a Historikus modulban CSV-letöltés.
6. **Publikációs sablon**: lásd lent.
7. **Számkártya** (kezdőlap, rendszerkép): érték, mértékegység, időpont, minőségi címke.

## 4. Publikációs sablon (rögzített szerkezet)

Minden elemzés ugyanezt a tíz részt tartalmazza, ebben a sorrendben: **Kérdés · Rövid összefoglaló · Adatok · Módszer · Elemzés · Ábrák · Értelmezés · Következtetések · Korlátok · Források.** A számokat a `publish.py` az adatból számolja építéskor (nem kézzel beírt szám), a szöveg a számított értékekből áll össze; ha egy adat hiányzik, a publikáció ezt a „Korlátok" részben kimondja, és nem tölti ki becsléssel.

A tíz téma: (1) importfüggőség, (2) napenergia részaránya, (3) napenergia és esti rámpa, (4) negatív HUPX-árak, (5) szomszédos zónák árai, (6) termelési mix átalakulása, (7) megújulók és szabályozás, (8) kiesések és importigény, (9) CO₂-intenzitás, (10) szezonális fogyasztás- és termelési trendek.

## 5. Hozzáférhetőség és teljesítmény

Billentyűzetes használat, látható fókusz, ugrólink, szöveges összefoglaló és táblázat minden ábrán, kontraszt WCAG AA, `prefers-reduced-motion` és `forced-colors` figyelembevétele; ezek a v2 alapjai, az új oldalak ezeket öröklik. Az oldalak relatív útvonalakat használnak (alkönyvtárban is működnek); minden adatfájlt a `manifest.json` hash-e alapján, tartósan gyorsítótárazva kér a böngésző.

## 6. Ami nem része ennek a körnek

Valós idejű jelzés; kereskedelmi funkciók; külső betűtípus, analitika vagy hirdetés; fizetős vagy hitelesítést kérő külső szolgáltatás (ilyet csak előzetes jóváhagyással vezetek be).


## Térképes erőművi modul: vizuális szabályok

- **Jel = erőmű.** A szín és az alak együtt kódolja az energiaforrást (atom: hatszög, gáz: kör, szén: négyzet, nap: rombusz, szél: háromszög felfelé, víz: háromszög lefelé, egyéb: ötszög), így színvakon és nyomtatásban is olvasható. A méret a beépített teljesítménnyel nő (sugár ≈ 3,4 + 0,42·√MW képpont), a jelek állandó képernyőméretűek nagyításkor.
- **Állapot a kitöltésen és a körvonalon:** teli korong, amelynek területe a terheléssel arányos = termel; tömör, üres jel = csak beépített teljesítmény ismert („nincs adat”, nem „áll”); szaggatott körvonal és vízszintes vonás = 0 MW az utolsó közölt órában; pontozott körvonal = nem friss egységadat; narancs háromság = bejelentett kiesés. A kijelölés tömör, sötét keret (nem szaggatott, hogy ne keveredjen az „áll” jelzéssel).
- **Színek:** a hét energiaforrás színe a `dataviz` ellenőrzőn futott (világos módban megfelelt; sötét módban a figyelmeztetés a második kódolás — az alak — miatt elfogadott).
- **Mozgás:** húzás, + / − / alapnézet / BP gomb, Ctrl + görgő, két ujjas csípés; a sima görgetés az oldalt görgeti, mobilon az alapnézet nem fogja meg az érintést.

## Főoldal (1c) – „A nap alakja”

- Sötét színpad: h1, élő sáv (fogyasztás, jelentett termelés, nettó import, day-ahead ár, hálózati frekvencia – mindegyik minőségjelzéssel, forrással és helyi idővel), majd „A nap alakja” ábra.
- Az ábra egy helyi napot (Europe/Budapest, 23/24/25 órás napok) mutat: típusonkénti termelés, fogyasztás (mért/előrejelzett), nettó terhelés (számított/előrejelzett), esti rámpa, órás day-ahead ár (negatív ár külön jelölve), „most” jelölés. Hat lépés emeli ki a rétegeket; billentyűzettel és táblázatos nézettel is használható. Számítások: `assets/gfday.js`, megjelenítés: `assets/gfstage.js`.
- „A nap megfigyelése” csak akkor jelenik meg, ha számított alapja van (negatív ár; rekord esti rámpa vagy napenergia-részarány legalább 5 teljes referencianaphoz képest; import-irányváltás). A HMKE-megjegyzés a nettó terhelés mellett kötelező.
- Alatta: kiemelt elemzés + 3 legutóbbi, kapcsolódó nézetek (határáramlás, erőművek, időjárás), trendek, témák, módszertan.

## Egységes minőség-jelölés (2b)

Egyetlen jelölési nyelv van: `.gq` (mért, számított, becsült, előrejelzett, nincs adat). A régi `GF.q` ugyanezt rajzolja, a `gfquality.js` leírásaiból; a `gfquality.js` ezért minden oldalon közvetlenül a `gf.js` után töltődik (a `test_site.py` ellenőrzi).

- A „végleges” és az „előzetes” **nem külön minőségi osztály**, hanem az ENTSO-E mért adat revíziós állapota (90 napos konvenció): a MÉRT címke mellett kis szóként látszik („MÉRT · előzetes”).
- Az elemzések számított értékek: „SZÁMÍTOTT · előzetes / végleges” (az alapadat állapotát öröklik).
- Kulcsok: `GF.q("final"|"prelim"|"calc"|"est"|"miss"|"measured"|"forecast")`, `GF.qrev(osztály, "final"|"prelim")`.
- A Módszertan „Adatminőségi címkék” fejezete az öt osztályt és a két revíziós állapotot magyarázza. A régi `.q` stílusszabályok megszűntek; az erőművek üzemanyag-címkéje külön `.tagfuel`.

## Időjárás–energia összefüggések (3. részfeladat)

Az Időjárás oldal „Összefüggések” szekciója három ábra: sugárzás ↔ jelentett nap-termelés, 100 m-es szél ↔ jelentett szélerőművi termelés, napi átlaghőmérséklet ↔ napi fogyasztás (hétköznap és hétvége külön). Pontfelhő és sávmedián (SZÁMÍTOTT: pont-szaggatott vonal, kvartilis-sáv), évválasztó, tooltip, billentyűzet, táblázatnézet. Az ENTSO-E oldal MÉRT, az időjárás BECSÜLT (modell-újraelemzés, nem mérés). Kötelező kísérők: „összefüggés, nem bizonyított ok” és ábránként a „Mit nem mutat” megjegyzés (HMKE, a szélerőművek helyének hiánya, a súlyozatlan hőmérséklet, a munkaszüneti napok). Sáv csak legalább 30 pontból; kevesebből a görbe megszakad.

## Forgó tömeg (4a)

- **Oldal:** `forgotomeg.html` (Adatok › Forgó tömeg). Fent ragadós vezérlősáv: terület (CE / NORD), óránkénti időablak (24 óra, 7 nap, 30 nap), példa-kiesés, érzékenységi csúszka (0–30 %). Alatta: legutóbbi érvényes óra (csempék), becsült forgó tömeg sávval, osztályonkénti halmozás, kezdeti RoCoF, inverteres részarány szórása, hosszabb táv, napszak–hónap hőtérkép, zónák hozzájárulása, ellenőrzés a Fingrid becslésével, módszer és korlátok.
- **Hitelesség:** minden szám BECSÜLT címkét kap; a vonal pontozott (becsült vonalstílus), a területek „becsült” mintával (GFQ). A sáv felirata „paraméteres forgatókönyv, nem konfidencia-intervallum”. A hiányzó óra megszakítja a vonalat és a területet (nem nulla). A tengely nullától indul. A RoCoF „csillapítatlan, kezdeti” érték; az ENTSO-E jelentés küszöbei jelentés-megállapításként szerepelnek, nem saját határértékként. A szórásnál „összefüggés, nem bizonyított ok” jelölés és a beépített kapcsolat megjegyzése.
- **Diagramkönyvtár:** `GFChart.line` új `ranges` opciója (sorozat körüli sáv, hiánynál megszakad, a tooltip kiírja a határokat), `GFChart.stack` új `quality` opciója (GFQ-minta) és a hiányzó óra megszakítja a területet.

## Stresszradar (4b)

- **Oldal:** `stresszradar.html` (Adatok › Stresszradar). Felül idősor-ablak (90 nap, 1 év, 2024 óta) és vizsgált nap; alatta csoportosított mutató-kártyák (érték, percentilis-sáv a 80. és 95. jelöléssel, állapot: szokásos / emelkedett / kiugró / nincs adat). Egy kártya kiválasztása a részletes napi idősort (a 80. és 95. percentilis küszöbvonalával) és az elmúlt 7 nap óránkénti képét váltja át; összefoglaló táblázat és módszertani rész zárja.
- **Hitelesség:** nincs összetett index; a közölt érték MÉRT, a percentilis SZÁMÍTOTT jelölést kap; a hiány „nincs adat”, nem nulla; kevés előzménynél nincs percentilis; az együttjárás nem ok.
