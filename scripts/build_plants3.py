#!/usr/bin/env python3
"""GridFlow – egységes erőműadatbázis (plants3.json).

Forrás és elv: csak ellenőrizhető tény kerül be, mindenhol forrásjelöléssel.
- OpenStreetMap (ODbL, © OpenStreetMap contributors), Overpass-lekérdezés 2026-12-06: power=plant, HU. Név, hely, névleges teljesítmény
  (plant:output:electricity), üzemeltető, kezdési év, Wikidata-azonosító. Közösségi adat: a teljesítmény tájékoztató, nem hatósági.
- ENTSO-E Transparency Platform (A71/14.1.B egységlista, A73 egységszintű termelés): élő érték és az egységek nevei az oldalon,
  futásidőben jönnek az engineer.json-ból; itt csak az egységek szerkezete (melyik egység melyik erőműhöz tartozik) van rögzítve.
- Mátrai Erőmű blokkadatai: MVM Mátra Energia Zrt. egységes környezethasználati engedélye (Heves Vármegyei Kormányhivatal, KVO 95-7/2024).
- Paks: hálózatra kapcsolás évei – Euronuclear e-news 50 (2016) és World Nuclear Association reaktoradatbázis.
Nincs kitalált érték: ahol egy adat nem ismert, null. A térképen nem szereplő kapacitás (ENTSO-E összes − térképezett) futásidőben számolódik.

Futtatás: python3 scripts/build_plants3.py plants3.json
"""
import json, sys, datetime

# ---------------------------------------------------------------- típusok
KINDS = [
    # kulcs, megnevezés, régi csoport (GFPlants párosításhoz), ENTSO-E csoport
    ("nuclear", "Atomerőmű", "nuclear", "nuclear"),
    ("gas", "Gáz- és olajtüzelésű erőmű", "gas", "gas"),
    ("coal", "Széntüzelésű erőmű (lignit)", "coal", "coal"),
    ("solar", "Naperőmű", "solar", "solar"),
    ("wind", "Szélerőmű", "wind", "wind"),
    ("bio", "Biomassza, biogáz és hulladék", "other", "bio"),
    ("hydro", "Vízerőmű", "hydro", "hydro"),
    ("storage", "Akkumulátoros tároló", "other", None),
    ("other", "Egyéb (geotermikus)", "other", None),
]
KIND = {k[0]: k for k in KINDS}

# ---------------------------------------------------------------- erőművek
# (id, név, típus, MW (OSM), szélesség, hosszúság, üzemeltető, kezdés éve, OSM-azonosító, Wikidata, párosító tőszavak)
P = []
def add(id, name, kind, mw, lat, lon, op=None, since=None, osm=None, wd=None, match=(), **kw):
    d = {"id": id, "name": name, "kind": kind, "fuel": KIND[kind][2], "mw": mw, "lat": lat, "lon": lon, "op": op, "since": since,
         "osm": osm, "wd": wd, "match": list(match), "src": ["OSM"]}
    d.update(kw)
    P.append(d)

# --- atom
add("paks", "Paksi Atomerőmű", "nuclear", 2000, 46.578, 18.855, "MVM Paksi Atomerőmű Zrt.", 1982, "r7671467", "Q1188635", ["pa_gep", "paks"])
# --- szén
add("matra", "Mátrai Erőmű (Visonta)", "coal", 950, 47.788, 20.070, "Mátrai Erőmű Zrt.", 1973, "w189226150", "Q168477", ["ma2_gep", "matra"])
# --- gáz és olaj
add("dunamenti", "Dunamenti Erőmű", "gas", 794, 47.327, 18.918, "Dunamenti Erőmű Zrt.", 1989, "w100837242", "Q911400", ["dg2_", "dg3_", "dunamenti"])
add("gonyu", "Gönyűi Kombinált Ciklusú Erőmű", "gas", 433, 47.737, 17.804, "E.ON Hungária Zrt.", 2010, "w350933543", "Q30973081", ["gonyu"])
add("csepel", "Csepeli Erőmű", "gas", 401, 47.428, 19.053, "Alpiq Csepel Kft.", None, "w935387423", None, ["csp_", "csepel"])
add("kelenfold", "Kelenföldi Erőmű", "gas", 178, 47.462, 19.055, "Budapesti Erőmű Zrt.", 1914, "r7784562", "Q20440045", ["kf_gt", "kelenfold"])
add("kispest", "Kispesti Erőmű", "gas", 114, 47.457, 19.168, "Budapesti Erőmű Zrt.", 1962, "w223967102", "Q1111392", ["ki_gtst", "kispest"])
add("ujpest", "Újpesti Erőmű", "gas", 111, 47.553, 19.102, "Budapesti Erőmű Zrt.", 1910, "w913872289", "Q18107922", ["ujpest"])
add("debrecen", "Debreceni Erőmű", "gas", 102, 47.518, 21.629, "Veolia Energia Magyarország Zrt.", None, "r3310754", None, ["debrecen"])
add("nyiregyhaza", "Nyíregyházi Erőmű", "gas", 58, 47.956, 21.699, "Veolia Energia Magyarország Zrt.", None, "w332521032", None, ["nyiregyhaz"])
add("eszakbuda", "MVM Észak-Budai Fűtőerőmű", "gas", 50, 47.564, 19.039, "MVM", None, "w15721192", "Q109498175", [])
add("dunaivasmu", "Dunai Vasmű erőmű", "gas", 64.5, 46.944, 18.944, "ISD Power", None, "w1137714335", None, [])
add("dorog", "Dorogi hőerőmű", "gas", 24.6, 47.725, 18.727, "PROMTÁVHŐ Szolgáltató Kft.", 1906, "w3995242", "Q909185", [])
add("kobanya", "Kőbányai Erőmű", "gas", 10, 47.477, 19.119, "Kőbányahő Kft.", None, "w913872288", "Q138427039", [])
add("tatabanya", "Tatabánya Erőmű", "gas", None, 47.561, 18.429, None, 1954, "w242831969", None, ["tatabanya"])
add("kazincbarcika", "Kazincbarcika Fűtőerőmű", "gas", None, 48.259, 20.637, "ALTEO", None, "w1138068220", None, [])
add("sopron", "Soproni Erőmű (ALTEO)", "gas", 6, 47.690, 16.570, "Alteo Energiaszolgáltató Nyrt.", None, "w744526076", None, [])
add("sajoszoged", "Sajószögedi Gázturbinás Erőmű", "gas", 120, 47.940, 20.969, None, None, "w155227479", "Q106413862", ["sajo_gt", "sajoszoged"])
add("liter", "Litéri Gázturbinás Erőmű", "gas", 120, 47.108, 18.014, None, None, "w155044639", "Q106413860", ["liter_gt", "liter"], note="OSM: tüzelőanyag olaj; az ENTSO-E „egyéb” csoportba sorolja.")
add("lorinci", "Lőrinci Gázturbinás Erőmű", "gas", 170, 47.717, 19.678, None, None, "w927794688", "Q1212615", ["lorigt", "lorinci"], note="OSM: tüzelőanyag olaj; az ENTSO-E „egyéb” csoportba sorolja.")
# --- biomassza, hulladék
add("ajka", "Bakonyi Erőmű (Ajka)", "bio", 131.6, 47.096, 17.559, "Bakonyi Erőmű Zrt.", 1992, "w320532053", None, ["bakony", "ajka"],
    note="Az ENTSO-E három tételt közöl (Ajkai Hőerőmű: szén, Bakonyi Bioerőmű: biomassza, Bakonyi Gázturbinás Erőmű: gáz); a névegyezés alapján ide soroltuk.")
add("pecs", "Pécsi Hőerőmű", "bio", 84.9, 46.064, 18.263, "Pannon Hőerőmű Zrt.", None, "r12554369", "Q7264652", ["pecsi eromu", "pecsi hoeromu"])
add("szarvas_biogaz", "Szarvasi Biogáz Kiserőmű", "bio", 4.17, 46.858, 20.624, "Bioenergie GmbH", 2011, "w543135256", None, [])
add("nagykoros_biogaz", "Nagykőrösi biogázüzem", "bio", 2.0, 47.039, 19.814, "ALTEO NyRt.", None, "r15045390", None, [])
add("zoldforras", "Zöldforrás Biogázerőmű", "bio", 1.2, 46.297, 20.136, "EDF Démász", 2012, "r8344186", None, [])
add("csongrad_biogaz", "Csongrádi biogázerőmű", "bio", 1.19, 46.677, 20.116, "Voltrack Energy Kft.", 2013, "w627416022", None, [])
add("szakoly_bio", "Szakolyi Bioerőmű", "bio", None, 47.738, 21.907, "DBM Dél-nyírségi Bioenergia Művek Zrt.", 2009, "w556010327", None, [])
add("fkf", "Fővárosi Hulladékhasznosító Mű", "bio", 24, 47.582, 19.134, "FKF", 1981, "r17855387", None, [])
add("tura_geo", "Turai geotermikus erőmű", "other", 2.7, 47.604, 19.560, "Mannvit", 2018, "r16272652", None, [])
# --- víz
for a in [
    ("kiskore", "Kiskörei vízerőmű", 28, 47.493, 20.515, "Tiszavíz Vízerőmű Kft.", None, "w172497270", "Q17025650"),
    ("tiszalok", "Tiszalöki vízerőmű", 12.9, 48.026, 21.309, "Tiszavíz Vízerőmű Kft.", None, "w172496518", "Q28830084"),
    ("kesznyeten", "Kesznyéteni vízerőmű", 4.4, 47.996, 21.033, "Hernádvíz Kft.", 1944, "w294585305", "Q110664364"),
    ("ikervar", "Ikervári vízerőmű", 2.28, 47.217, 16.934, "Szombathelyi Vízerőmű Kft.", 1900, "w293835034", "Q1096292"),
    ("dunakiliti", "Dunakiliti duzzasztómű vízerőmű", 2.04, 47.990, 17.326, "Future Hydro Energy Kft.", 2022, "w695727461", None),
    ("bekesszentandras", "Békésszentandrási vízerőmű", 2.0, 46.891, 20.500, "Hydro Power Consulting Kft.", 2013, "w927974978", None),
    ("kvassay", "Kvassay-zsilip vízerőmű", 1.9, 47.461, 19.069, None, None, "w1090323427", None),
    ("kenyeri", "Kenyeri vízerőmű", 1.54, 47.385, 17.036, "KENYERI Vízerőmű Kft.", 2008, "w288238234", None),
    ("sajo_elemer", "Sajó Elemér vízleeresztő műtárgy vízerőmű", 1.42, 47.034, 18.974, "KDVVIZIG", 2021, "w1044498407", None),
    ("gibart", "Gibárti vízerőmű", 1.0, 48.318, 21.163, "Alteo Zrt.", 1903, "w1000921432", "Q56391938"),
    ("felsodobsza", "Felsődobszai vízerőmű", 0.95, 48.262, 21.082, "Sinergy Kft.", 1912, "r13757595", "Q121863498"),
    ("csoronek", "Csörötneki vízerőmű", 0.48, 46.956, 16.348, None, None, "w884054499", None),
    ("kormend", "Körmendi vízerőmű", 0.24, 47.001, 16.599, "Szombathelyi Vízerőmű Kft.", 1930, "r8884690", "Q99571590"),
    ("alsoszolnok", "Alsószölnöki vízerőmű", 0.2, 46.936, 16.205, None, None, "w431765191", None),
    ("pornoapati", "Pornóapáti vízerőmű", 0.11, 47.158, 16.463, None, None, "w886485199", None),
    ("szentpeterfa", "Szentpéterfai vízerőmű", 0.05, 47.099, 16.477, None, 1951, "w1001242839", None),
]:
    add(a[0], a[1], "hydro", a[2], a[3], a[4], a[5], a[6], a[7], a[8], [])
# --- szél
for a in [
    ("level_szel", "Levéli szélerőmű", 24, 47.893, 17.228, None, 2008, "r10412847", "Q20438851"),
    ("mosonszolnok_szel", "Mosonszolnoki szélerőmű", 24, 47.876, 17.182, "E.ON Energiatermelő Kft.", 2007, "r10412848", "Q1179349"),
    ("mosonmagyarovar_szel", "Mosonmagyaróvári szélerőmű", 21.2, 47.885, 17.237, None, 2003, "r10412849", "Q1179341"),
    ("babolna_szel", "Bábolnai szélerőmű", 15, 47.657, 18.005, "Pannon Szélerőmű Kft.", 2010, "r10412850", None),
    ("csem_szel", "Csémi szélerőmű", 12, 47.681, 18.068, "Vento Energetikai Villamosenergiatermelő Kft.", 2010, "r10412851", None),
    ("acs_szel", "Ácsi szélerőmű", 14, 47.679, 17.951, "Vento Energetikai Kft.; Windeo Kft.", 2008, "r10412852", None),
    ("bony_szel", "Bőnyi szélerőmű", 25, 47.669, 17.877, "Euro Green Energy Kft.", 2009, "r10412853", None),
    ("unrofo_szel", "Újrónafői szélerőmű", 3.6, 47.815, 17.174, "Lég-Áram Kft.", 2005, "r10412854", "Q1472869"),
    ("janossomorja_szel", "Jánossomorjai szélerőmű", 11.8, 47.811, 17.148, "Renerwind Kft.; Venteo Kft.", 2008, "r10412855", None),
    ("nagylozs_szel", "Nagylózsi szélerőmű", 11, 47.565, 16.751, "Hungarowind Kft.", 2008, "r10412856", None),
    ("sopronkovesd_szel", "Sopronkövesdi szélerőmű", 12, 47.553, 16.757, "Hungarowind Kft.", 2008, "r10412857", None),
    ("ikervar_szel", "Ikervári szélerőmű", 34, 47.210, 16.884, "Vento Energetikai Kft.", 2011, "r10412858", "Q15228183"),
    ("csenyeb_szel", "Csetényi szélerőmű", 4, 47.304, 18.022, None, 2006, "r10412859", "Q872662"),
]:
    add(a[0], a[1], "wind", a[2], a[3], a[4], a[5], a[6], a[7], a[8], [])
P[[p["id"] for p in P].index("sopronkovesd_szel")]["match"] = ["sopronkoves"]
# --- nap (5 MW felett; a kisebbeket az összesítés fedi)
SOLAR = [
    ("r13557456", "Paksi Naperőmű", 20.6, 46.570, 18.816, "MVM", 2019), ("r13654118", "Kabai naperőmű", 65.7, 47.347, 21.234, None, 2020),
    ("r13662559", "Söjtöri naperőmű", 20.0, 46.691, 16.865, None, None), ("r13956252", "Halimba naperőmű", 19.95, 47.056, 17.533, None, 2022),
    ("r14735795", "Matricum Napelempark", 20.0, 48.020, 19.312, None, None), ("r15534992", "Galgagutai Naperőmű", 50.0, 47.837, 19.400, "KER TOKI Power", None),
    ("r15535042", "Tereskei naperőmű", 20.0, 47.948, 19.172, "Alteo", 2024), ("r15640495", "Szegedi naperőmű", 19.98, 46.323, 20.131, "MVM Zöld Generáció Kft.", 2023),
    ("r16002475", "Zalaegerszegi naperőmű", 24.0, 46.767, 16.845, None, None), ("r16003075", None, 100.0, 46.373, 17.844, "China National Machinery Import & Export", 2021),
    ("r17541238", "Inárcsi Naperőmű", 132.0, 47.269, 19.302, "Electric Power Co.", 2023), ("r18040390", "Tázlári Naperőmű", 63.0, 46.542, 19.469, None, None),
    ("r21441046", "Hódmezővásárhelyi naperőmű", 70.0, 46.362, 20.294, None, 2025), ("r2594499", "Szakolyi naperőmű", 23.0, 47.732, 21.907, None, 2024),
    ("r2601067", "Mezőcsáti Naperőmű", 250.0, 47.777, 20.936, None, 2023), ("r3978632", "Pécsi naperőmű", 10.0, 46.060, 18.256, None, 2019),
    ("r9637509", "Nádasdi naperőmű", 14.5, 46.967, 16.626, None, 2019), ("w1002565356", None, 14.5, 47.507, 18.628, "ASTRASUN Csoport", 2021),
    ("w1135736193", "Gerjen Solar Park", 51.0, 46.519, 18.868, "MET", 2023), ("w1135737477", "Söjtör 2 naperőmű", 25.0, 46.683, 16.877, None, None),
    ("w1157060828", "Szentmártonkátai naperőmű", 23.0, 47.439, 19.733, "KER TOKI Power", None), ("w1190750314", "Kapuvár naperőmű", 25.0, 47.656, 17.030, None, 2020),
    ("w1196332035", "Tiszújvárosi naperőmű", 6.0, 47.913, 21.063, "MOL", None), ("w1196332059", "Bükkábrányi naperőmű", 22.6, 47.893, 20.707, None, 2019),
    ("w1225169947", None, 5.4, 47.691, 17.684, "Rába Nyrt.", None), ("w1303438824", None, 60.0, 46.902, 17.418, "Enlight Renewable Energy", None),
    ("w1314656238", "Szihalmi naperőmű", 69.0, 47.795, 20.459, "Solar Markt; Green Cloud", 2024), ("w1315294846", None, 48.0, 46.425, 19.392, None, 2023),
    ("w1315295517", "Lumen Park Szolnok", 138.0, 47.235, 20.169, None, None), ("w1315295814", "Buzsáki Naperőmű", 77.0, 46.667, 17.573, None, None),
    ("w1346256754", "Ballószögi naperőmű", 66.0, 46.835, 19.530, "MOL", 2025), ("w1353372864", "Szőci naperőmű", 20.0, 47.028, 17.515, None, 2024),
    ("w1353630500", "Szászbereki naperőmű", 70.0, 47.324, 20.132, None, None), ("w1424076344", None, 20.0, 46.879, 20.590, None, 2024),
    ("w1447212723", "TINA 1-2 naperőmű", 40.0, 47.908, 21.096, None, None), ("w1560140356", None, 37.4, 46.315, 20.214, "MOL", 2026),
    ("w1566419217", "Tiszafüred naperőmű", 39.9, 47.596, 20.801, None, None), ("w1567163213", None, 5.0, 46.729, 21.065, None, None),
    ("w323783148", "Balatonberényi naperőmű", 6.9, 46.697, 17.298, None, None), ("w375601045", "Mátrai naperőmű", 15.0, 47.802, 20.060, "Mátrai Erőmű Zrt.", None),
    ("w602035642", "Duna Solar Park 1", 17.6, 47.334, 18.905, "MET Dunai Solar Park Kft.", 2018), ("w648258158", "Felsőzsolcai naperőmű", 19.97, 48.120, 20.889, "MVM", 2018),
    ("w676424124", "Szügyi naperőmű", 16.5, 48.046, 19.310, None, None), ("w706353879", "Csepregi naperőmű", 5.5, 47.411, 16.727, None, None),
    ("w708545789", "Nagykőrösi naperőmű", 6.93, 47.047, 19.840, None, None), ("w713485675", "Barcsi naperőmű", 18.0, 45.971, 17.497, None, 2024),
    ("w776590992", "Rózsaszentmártoni naperőmű", 13.6, 47.776, 19.753, "MVM", None), ("w815695562", "Oroszlányi Naperőmű", 7.5, 47.510, 18.279, "MVM Zöld Generáció Kft.", 2023),
    ("w849297561", None, 12.0, 48.065, 19.323, None, None), ("w866672331", None, 8.62, 46.890, 17.474, "Electron Holding", None),
]
WD = {"r3978632": "Q31093036", "w375601045": "Q65074339", "w602035642": "Q65074237", "w648258158": "Q65074225"}
SOLAR_SUM_CHECK = 1934.0       # az OSM-lekérdezés összege (5 MW és afölötti), ±1 MW
for osm, name, mw, lat, lon, op, since in SOLAR:
    nm = name or "Névtelen naperőmű (OSM %s)" % osm
    add("solar_" + osm, nm, "solar", mw, lat, lon, op, since, osm, WD.get(osm), [])
P[[p["id"] for p in P].index("solar_r3978632")]["match"] = ["pecs"]
# --- tárolók
for a in [
    ("alteo_tarolo", "ALTEO Akkumulátoros Energiatároló", 10, 47.667, 17.940, "ALTEO", 2026, "n13669800832"),
    ("alteo_depo_tarolo", "ALTEO akkumulátoros energiatároló (Depónia)", 49.9, 47.686, 17.666, "ALTEO-Depónia Kft.", 2026, "w1486288569"),
    ("buj_tarolo", "Buj Battery hálózatkiegyenlítő energiatároló", 99.8, 48.071, 21.640, "Greenvolt Power", 2026, "w1461032456"),
    ("liter_tarolo", "Litéri Energiatároló", 5, 47.108, 18.015, "MVM Balance", None, "w1378734595"),
    ("akku_park", "Akkumulátorpark", 20, 47.211, 20.158, None, 2025, "w1409757690"),
    ("borze_tarolo", "Akkumulátoros tároló (Energiabörze Power Kft.)", 1, 47.730, 18.256, "Energiabörze Power Kft.", None, "n14077575992"),
]:
    add(a[0], a[1], "storage", a[2], a[3], a[4], a[5], a[6], a[7], None, [], note="Névleges villamos teljesítmény; a tárolt energia (MWh) nem ismert.")

# ---------------------------------------------------------------- egységszerkezet (ENTSO-E egységnevek) és tények
def units(pid, rows):
    p = next(x for x in P if x["id"] == pid)
    p["units"] = [{"n": r[0], "l": r[1], "b": (r[2] if len(r) > 2 else None)} for r in rows]

units("paks", [("PA_gép%d" % i, "%d. turbógenerátor" % i, (i + 1) // 2) for i in range(1, 9)])
units("matra", [("MÁ2_gép3", "MÁ2 gép 3"), ("MÁ2_gép4", "MÁ2 gép 4"), ("MÁ2_gép5", "MÁ2 gép 5")])
units("dunamenti", [("DG2_gép15", "G2 gép 15"), ("DG3_gép7", "G3 gép 7"), ("DG3_gép8", "G3 gép 8")])
units("gonyu", [("GÖNYÜ_gép1", "gép 1")])
units("csepel", [("CSP_GT1", "1. gázturbina"), ("CSP_GT2", "2. gázturbina"), ("CSP_ST", "gőzturbina")])
units("kelenfold", [("KF_GT", "gázturbina")])
units("kispest", [("KI_GTST", "gáz- és gőzturbina (együtt jelentve)")])
units("sajoszoged", [("Sajó_GT", "gázturbina")])
units("liter", [("Litér_GT", "gázturbina")])
units("lorinci", [("LORIGTae", "gázturbina")])

def facts(pid, rows):
    next(x for x in P if x["id"] == pid)["facts"] = [{"t": t, "s": s} for t, s in rows]

facts("paks", [
    ("Négy VVER-440/V213 típusú nyomottvizes reaktorblokk; hálózatra kapcsolásuk 1982, 1984, 1986 és 1987.", "Euronuclear e-news 50 (2016); WNA reaktoradatbázis"),
    ("Blokkonként kb. 500 MW bruttó villamos teljesítmény, összesen kb. 2000 MW; az ENTSO-E 1915,6 MW beépített teljesítményt közöl.", "OSM; ENTSO-E 14.1.B"),
    ("Az ENTSO-E nyolc turbógenerátort közöl (PA_gép1–8). A blokkokhoz rendelésük (1–2, 3–4, 5–6, 7–8) a számozásból következik, hatósági adat nem rögzíti.", "ENTSO-E A73; a párosítás becslés"),
])
facts("matra", [
    ("Az engedély szerint öt lignittüzelésű blokk (a turbinák névleges teljesítménye: I–II. 100 MW, III. 212 MW, IV–V. 232 MW) és két 33 MW-os gázturbina; összesen 950 MW.", "MVM Mátra Energia Zrt. egységes környezethasználati engedélye, Heves Vármegyei Kormányhivatal, 2024"),
    ("Az ENTSO-E egységnevei (MÁ2_gép3–5) és az engedély blokkjai közti megfeleltetés nem közölt, ezért nem állítjuk.", "ENTSO-E A73"),
])

# ---------------------------------------------------------------- ellenőrzés és kiírás
def check():
    ids = [p["id"] for p in P]
    assert len(ids) == len(set(ids)), "ismétlődő azonosító"
    s = sum(mw for _o, _n, mw, *_ in SOLAR)
    assert abs(s - SOLAR_SUM_CHECK) < 1.0, "a naperőmű-összeg eltér az OSM-lekérdezéstől: %.2f" % s
    for p in P:
        assert 45.7 < p["lat"] < 48.7 and 16.0 < p["lon"] < 23.0, p["id"]
        assert p["mw"] is None or p["mw"] > 0, p["id"]
        assert p["kind"] in KIND, p["id"]

def main(out):
    check()
    doc = {
        "schema": 3,
        "generated": datetime.date.today().isoformat(),
        "note": "Erőművek: OpenStreetMap-közösségi adatok (ODbL) és ENTSO-E egységszerkezet. A névleges teljesítmény tájékoztató; élő értékek csak az ENTSO-E egységszintű adatából jönnek (100 MW feletti egységek).",
        "attribution": "© OpenStreetMap contributors (ODbL), Wikidata (CC0), ENTSO-E Transparency Platform, Natural Earth (közkincs)",
        "kinds": [{"k": k[0], "l": k[1], "fuel": k[2], "entsoe": k[3]} for k in KINDS],
        "plants": P,
    }
    with open(out, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    by = {}
    for p in P:
        by.setdefault(p["kind"], [0, 0.0]); by[p["kind"]][0] += 1; by[p["kind"]][1] += (p["mw"] or 0)
    print(len(P), "erőmű;", {k: (v[0], round(v[1], 1)) for k, v in by.items()})

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "plants3.json")
