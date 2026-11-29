# Ütemterv: részfeladatok, commit-nevekkel

Minden sor egy commit-méretű részfeladat. A „Commit” oszlop a javasolt commit-üzenet.

| # | Részfeladat | Commit | Állapot |
|---|---|---|---|
| 1a | Vizuális nyelv, tokenek, minőség-jelölések, `stilus.html` | `Vizuális nyelv v3: tokenek, minőség-jelölések, stíluslap` | kész |
| 1b | Három főmenü, Adatok belépőoldal, útvonaljelző, nézetváltó | `Navigáció: három főmenü, Adatok oldal, nézetváltó` | kész |
| 1c | Főoldal: élő sáv, „A nap alakja”, napi megfigyelés | `Főoldal: A nap alakja, élő sáv, megfigyelés` | kész |
| CI | Gyors push-mód, helyi gyorsteszt | `CI: gyors közzététel pushnál, gyorsteszt-szkript` | kész |
| 2a | Elemzések: hat kategória, kategóriánként csoportosított kártyák | `Elemzések: hat kategória, csoportosított kártyák` | kész |
| 2b | A `GF.q` (Végleges/Előzetes) összevonása a `.gq` jelölésekkel | `Minőség-jelölések egységesítése (GF.q → GFQ)` | kész |
| 3 | Időjárás–energia modul (múlt-adattár, három összefüggés-ábra, workflow) | `Időjárás–energia: múlt-adattár és három összefüggés-ábra` | kész |
| 4a | Forgó tömeg (szinkron részarány, csak közelítésként) | `Forgó tömeg: szinkron részarány közelítés` | kész |
| 4b | Stresszradar (ENTSO-E kiegyenlítő energia) | `Stresszradar: kiegyenlítő energia` | kész |
| E1 | Főoldal: tartalék a történeti tárból, korjelzés; térkép egyszerűsítése | `Főoldal: tartalék a történeti tárból; térkép egyszerűsítése` | kész |
| E2 | Elemzések: új szerkezet (kiemelt + adatból rajzolt előnézetek), három adatvezérelt elemzés | `Elemzések: új szerkezet és három adatvezérelt elemzés` | kész |
| E3 | Nap és szél: penetráció, komplementaritás, forgó tömeg kapcsolata; a rámpa kapacitásra vetítésének kivétele | `Nap és szél elemzés; rámpa per GW kivétele` | kész |
| E4 | Főoldal: görgethető történet (hero a mért frekvenciával, határáramlás-nyilak, inverteres arány és forgó tömeg tárcsa, ár), mért értékhez kötött animációk | `Főoldal: görgethető történet és mért értékhez kötött animációk` | kész |
| 5a | Négy víz: típusok, átfolyásos és tározós, e-flow | `Négy víz: típusok és ökológiai minimum vízhozam` | elvetve (az LCA-írás csak szemléletként szolgált, külön oldal nem készül) |
| 5b | Négy víz: szivattyús tározó körfolyamat-hatásfoka | `Négy víz: szivattyús tározó hatásfok` | elvetve (az LCA-írás csak szemléletként szolgált, külön oldal nem készül) |
| 5c | Négy víz: GHG-mérleg, GWP 20/100 csúszka, sávok | `Négy víz: GHG-mérleg és GWP-csúszka` | elvetve (az LCA-írás csak szemléletként szolgált, külön oldal nem készül) |
| 6 | LCA életciklus-lapok irodalmi sávokkal | `LCA-lapok: irodalmi sávok és rendszerhatár` | elvetve (lásd 5a–5c) |
| 7 | Szélerőmű-nyilvántartás bővítése (licenc-ellenőrzés után) | `Szélerőművek: nyilvántartás bővítése` | elhalasztva (a GEM-adat űrlapos letöltés, nem érhető el; más nyílt licencű forrás nincs) |

## Az LCA-írásból átvett módszertani minta (Négy víz és LCA-lapok)

1. **Nem egységes kategória.** A „vízerőmű” alatt külön típus a mérsékelt égövi tározó, az átfolyásos és a szivattyús-tározós; mindegyik saját sávot kap, nem közös átlagot.
2. **Sáv, nem pontérték.** Minden fajlagos kibocsátás (gCO₂eq/kWh) irodalmi tartományként jelenik meg forrással; az ugyanarra az erőműre vonatkozó 3–5-szörös eltérés látszik.
3. **Rendszerhatár kimondva.** Minden lap felsorolja, mi van benne (cement, acél) és mi nincs (szállítás, gépek, csere, hálózat); a hiányzó tétel nem nulla.
4. **Átlátható, reprodukálható számítás.** A képlet és a bemenetek látszanak (pl. beton: m³ × kg cement/m³ × kg CO₂/kg cement, majd élettartamra és éves termelésre osztva).
5. **Időprofil.** A tározói kibocsátás időben változik (1–20., 21–50., 51–100. év); az élettartam-átlag súlyozott átlag, a szakaszhatárok csúszkával állíthatók.
6. **GWP-időhorizont.** A metán GWP-je 20 és 100 évre külön látszik (AR6: 82–86 és 28–34), a csúszka az eredményt azonnal újraszámolja.
7. **Hazai relevancia.** Magyarországon kevés és nem trópusi a vízerőmű, ezért a hangsúly a mérsékelt égövi sávon, az átfolyásos erőműveken és a szivattyús tározó hatásfokán van; a trópusi esetek csak mint határeset-összehasonlítás szerepelnek.
8. **Ökológiai nézet.** E-flow a Tennant-módszerrel (a közepes éves vízhozam százalékában), halátjárhatóság, üledéktranszport; mindegyik jelölt becsültként vagy előírásként, nem mértként.
