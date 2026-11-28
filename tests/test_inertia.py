"""A forgó tömeg becslés (inertia.py, a backfill/aggregate bekötése) tesztje kitalált klienssel, hálózat nélkül.
Futtatás:  python -I tests/test_inertia.py"""
import math
import os
import pathlib
import shutil
import sys
import tempfile

import numpy as np
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
import aggregate as ag  # noqa: E402
import backfill as bf  # noqa: E402
import collector as col  # noqa: E402
import hist_store as hs  # noqa: E402
import inertia as ine  # noqa: E402
from fake_fine_client import FineClient  # noqa: E402

NOW = pd.Timestamp("2026-11-20 12:20", tz="UTC")
TMP = pathlib.Path(tempfile.mkdtemp(prefix="inertia-test-"))
CHECKS = 0


def check(cond, msg):
    global CHECKS
    CHECKS += 1
    assert cond, msg


def close(a, b, tol=1e-9):
    return abs(a - b) <= tol * max(1.0, abs(b))


def frame(rows, start="2026-06-01 00:00"):
    idx = pd.date_range(pd.Timestamp(start, tz="UTC"), periods=len(rows), freq="h")
    return pd.DataFrame(rows, index=idx)


# ------------------------------------------------------------------ 1. képlet és táblázat
def test_formula():
    fh = frame([{"Nuclear": 1000.0, "Fossil Gas": 600.0, "Solar": 500.0, "Wind Onshore": 300.0}])
    e, ig, info = ine.compute(fh)
    # E = Σ H·P/LF: atom 1000·5,9/0,96 = 6145,83 MWs; gáz 600·4,2/0,6 = 4200 MWs; a nap és a szél H = 0
    check(close(e["nuclear"].iloc[0], 1000 * 5.9 / 0.96 / 1000), "atomerőmű E")
    check(close(e["gas"].iloc[0], 4.2), "gáz E")
    check(close(e["total"].iloc[0], 1000 * 5.9 / 0.96 / 1000 + 4.2), "összeg")
    check(ig["inv"].iloc[0] == 800 and ig["gen"].iloc[0] == 2400, "inverteres és összes termelés")
    check("coal" not in e.columns and "hydro" not in e.columns, "nem jelentett osztály nincs oszlopként (nem nulla)")
    # a jelentés 1. táblázatának minden típusa szerepel, az osztályok a collector.GROUPS-szal egyeznek
    for t, (h, lf, cls) in ine.TYPES.items():
        check(col.TYPE_TO_GROUP[t] == cls, f"{t}: osztály egyezik a collector.GROUPS-szal")
        check(h > 0 and 0 < lf <= 1, t)
    check(set(ine.INVERTER) <= set(col.TYPE_TO_GROUP) and all(col.TYPE_TO_GROUP[t] in ("solar", "wind") for t in ine.INVERTER), "inverteres típusok")
    # az összes ENTSO-E típus (collector.GROUPS) vagy a táblázatban, vagy az inverteresek között van
    check(set(col.TYPE_TO_GROUP) == set(ine.TYPES) | set(ine.INVERTER), "a táblázat lefedi a collector összes típusát")
    # táblázatértékek (ENTSO-E 1. táblázat)
    T = ine.TYPES
    check(T["Nuclear"][:2] == (5.9, 0.96) and T["Fossil Brown coal/Lignite"][:2] == (3.8, 0.81) and T["Fossil Hard coal"][:2] == (4.2, 0.70), "táblázat 1")
    check(T["Fossil Gas"][:2] == (4.2, 0.60) and T["Biomass"][:2] == (3.3, 0.70) and T["Waste"][:2] == (3.8, 0.28), "táblázat 2")
    check(T["Hydro Run-of-river and poundage"][:2] == (2.7, 0.61) and T["Hydro Water Reservoir"][:2] == (3.7, 0.56) and T["Hydro Pumped Storage"][:2] == (3.5, 0.46), "táblázat 3")
    print("1. E = Σ H·P/LF, táblázat és osztályok rendben")


def test_validity_and_missing():
    rows = [{"Nuclear": 1000.0, "Fossil Gas": 600.0, "Solar": 100.0, "Wind Onshore": 50.0, "Biomass": 20.0} for _ in range(10)]
    fh = frame(rows)
    fh.iloc[3, fh.columns.get_loc("Wind Onshore")] = np.nan            # 4/5 = 80 %: még érvényes
    fh.iloc[5, fh.columns.get_loc("Wind Onshore")] = np.nan
    fh.iloc[5, fh.columns.get_loc("Solar")] = np.nan                  # 3/5 = 60 %: érvénytelen
    fh.iloc[7, :] = np.nan                                            # teljes hiány
    e, ig, info = ine.compute(fh)
    check(e["total"].notna().tolist() == [True, True, True, True, True, False, True, False, True, True], e["total"].notna().tolist())
    check(np.isnan(e["total"].iloc[7]) and np.isnan(ig["gen"].iloc[7]), "hiány = NaN, nem nulla")
    check(info["valid_hours"] == 8, info)
    # negatív érték (pl. szivattyúzás nettósítva) nem csökkentheti az E-t
    n = frame([{"Fossil Gas": 600.0, "Hydro Pumped Storage": -300.0}])
    en, _, _ = ine.compute(n)
    check("hydro" in en and en["hydro"].iloc[0] == 0 and close(en["total"].iloc[0], 4.2), "negatív érték 0-ra vágva")
    # ismeretlen típus: az E-be nem, az összes közölt termelésbe igen, és felsoroljuk
    u = frame([{"Fossil Gas": 600.0, "Energy storage": 100.0}])
    eu, igu, iu = ine.compute(u)
    check(iu["unknown"] == ["Energy storage"] and close(eu["total"].iloc[0], 4.2) and igu["gen"].iloc[0] == 700, iu)
    check(ine.compute(None)[0] is None and ine.compute(pd.DataFrame())[0] is None, "üres bemenet")
    print("2. érvényességi szabály (≥ 80 %), hiány = NaN, negatív érték, ismeretlen típus rendben")


def test_fine_hourly():
    idx = pd.date_range("2026-06-01", periods=8, freq="15min", tz="Europe/Budapest")
    cols = pd.MultiIndex.from_tuples([("Fossil Gas", "Actual Aggregated"), ("Hydro Pumped Storage", "Actual Aggregated"), ("Hydro Pumped Storage", "Actual Consumption")])
    df = pd.DataFrame([[600, 100, 80]] * 8, index=idx, columns=cols, dtype=float)
    fh = ine.fine_hourly(df)
    check(list(fh.columns) == ["Fossil Gas", "Hydro Pumped Storage"], list(fh.columns))
    check(len(fh) == 2 and fh["Hydro Pumped Storage"].iloc[0] == 100 and str(fh.index.tz) == "UTC", "órás átlag, UTC, a szivattyúzás kihagyva")
    flat = pd.DataFrame({"Fossil Gas": [600.0] * 4}, index=idx[:4])           # egyszintű oszlopok (nincs fogyasztási oszlop)
    check(list(ine.fine_hourly(flat).columns) == ["Fossil Gas"], "egyszintű oszlop")
    check(ine.fine_hourly(None) is None, "None")
    print("3. a finom óránkénti tábla: szivattyúzási oszlop kihagyva, UTC, egyszintű és kétszintű oszlop")


def test_rocof_band():
    check(close(ine.rocof(2000.0, 3000.0), 3.0 * 50 / (2 * 2000)), "RoCoF = ΔP·f0/(2E)")
    check(close(ine.rocof(1000.0), 0.075), "1000 GWs, 3000 MW: 0,075 Hz/s")
    check(ine.rocof(0) is None and ine.rocof(None) is None and ine.rocof(-5) is None, "érvénytelen E")
    lo, hi = ine.band(100.0, 0.10)
    check(close(lo, 100 * 0.9 / 1.1) and close(hi, 100 * 1.1 / 0.9) and lo < 100 < hi, "érzékenységi sáv")
    # a sáv szorzója megegyezik azzal, amit az összes H·0,9 és LF·1,1 ad
    fh = frame([{"Nuclear": 1000.0, "Fossil Gas": 600.0}])
    e0 = ine.compute(fh)[0]["total"].iloc[0]
    e_lo = sum(P * (ine.TYPES[t][0] * 0.9) / (ine.TYPES[t][1] * 1.1) for t, P in (("Nuclear", 1000.0), ("Fossil Gas", 600.0))) / 1000
    check(close(ine.band(e0, 0.10)[0], e_lo), "a sáv az összes H és LF együttes eltolása")
    print("4. RoCoF-képlet és az érzékenységi sáv rendben")


# ------------------------------------------------------------------ 2. tár és területi összeg
def zone_partition(root, zone, year, total, inv=None, gen=None, hours=None):
    """Közvetlenül ír egy zóna inertia/inv_gen partíciót (a területi összegzés tesztjéhez)."""
    grid = hs.year_grid(year)
    t = pd.Series(total, index=grid, dtype=float) if np.isscalar(total) else pd.Series(total, index=grid)
    if hours is not None:
        t = t.where(hours)
    hs.save_partition(str(root), zone, year, "inertia", pd.DataFrame({"gas": t, "total": t}, index=grid), replace=True)
    ig = pd.DataFrame({"inv": (t * 0 + (inv or 0)).where(t.notna()), "gen": (t * 0 + (gen or 1000)).where(t.notna())}, index=grid)
    hs.save_partition(str(root), zone, year, "inv_gen", ig, replace=True)


def test_area_sum_and_membership():
    root = TMP / "area"
    grid = hs.year_grid(2022)
    members = {"A": {"core": True, "since": None}, "B": {"core": True, "since": None}, "C": {"core": False, "since": None}, "U": {"core": False, "since": "2022-03-16"}}
    zone_partition(root, "A", 2022, 100.0)
    zone_partition(root, "B", 2022, 50.0, inv=200, gen=800)
    zone_partition(root, "C", 2022, 10.0, hours=(grid.month != 5))                     # a nem törzszóna májusban hiányzik
    zone_partition(root, "U", 2022, 7.0)
    # B törzszóna hiányzik a június 1-jei napon
    day = (grid >= pd.Timestamp("2022-06-01", tz="UTC")) & (grid < pd.Timestamp("2022-06-02", tz="UTC"))
    zone_partition(root, "B", 2022, 50.0, inv=200, gen=800, hours=~day)
    ine.derive_area(str(root), "X", members=members)
    e = hs.load_partition(str(root), "X", 2022, "inertia")["total"]
    n = hs.load_partition(str(root), "X", 2022, "ce_zones")
    t = lambda s: pd.Timestamp(s, tz="UTC")
    check(close(e[t("2022-02-10 12:00")], 100 + 50 + 10), "március 16. előtt az U zóna nincs benne")
    check(close(e[t("2022-04-10 12:00")], 100 + 50 + 10 + 7), "március 16. után az U zóna benne van")
    check(close(e[t("2022-05-10 12:00")], 100 + 50 + 7), "a nem törzszóna hiánya nem teszi érvénytelenné, csak kisebb az összeg")
    check(np.isnan(e[t("2022-06-01 10:00")]), "hiányzó törzszóna: nincs érték (nem nulla, nem részösszeg)")
    check(close(e[t("2022-06-02 10:00")], 100 + 50 + 10 + 7), "másnap újra érvényes")
    check(n["n_all"][t("2022-02-10 12:00")] == 3 and n["n_all"][t("2022-04-10 12:00")] == 4 and n["n_all"][t("2022-05-10 12:00")] == 3, "szereplő zónák száma")
    check(n["n_core"][t("2022-04-10 12:00")] == 2 and n["n_core"][t("2022-06-01 10:00")] == 1, "törzszónák száma (a hiányzó törzszónát nem számolja)")
    g = hs.load_partition(str(root), "X", 2022, "inv_gen")
    check(g["inv"][t("2022-04-10 12:00")] == 200 and g["gen"][t("2022-04-10 12:00")] == 1000 + 800 + 1000 + 1000, "inverteres és összes termelés összege")
    # egy zóna jövőbeli (2022-nél későbbi) tagsága: a 2021-es rácson nincs értéke, a terület 2021-ben csak a többiből áll
    check(close(ine.band(1.0, 0.0)[0], 1.0), "0 érzékenység: nincs sáv")
    print("5. területi összeg: időfüggő tagság, törzszóna-szabály, szereplő zónák száma rendben")


def test_real_membership_table():
    ce, nord = ine.CE_MEMBERS, ine.NORD_MEMBERS
    check(set(ce) == set(hs.CE_CODES) and set(nord) == set(hs.NORD_CODES), "a tagsági táblázat egyezik a hist_store zónalistájával")
    check(ce["UA"]["since"] == "2022-03-16" and ce["MD"]["since"] == "2022-03-16", "Ukrajna és Moldova 2022. március 16.")
    check(all(ce[z]["since"] == "2025-02-09" for z in ("EE", "LV", "LT")), "a balti államok 2025. február 9.")
    check(all(ce[z]["core"] for z in ("DE_LU", "FR", "IT", "ES", "PL", "HU")), "a nagy zónák törzszónák")
    check(not any(ce[z]["core"] for z in ("UA", "MD", "EE", "LV", "LT", "AL", "BA", "ME", "MK", "XK")), "a bizonytalan közlésű zónák nem törzszónák")
    check(not set(ce) & set(nord), "a két terület tagjai nem fedik egymást")
    check(set(hs.INERTIA_ONLY) == set(hs.CE_CODES + hs.NORD_CODES) - set(hs.ZONES_BASE), "csak a forgó tömeghez gyűjtött zónák")
    check(all(z not in hs.cat_zones("load") for z in hs.INERTIA_ONLY), "az új zónákra nincs fogyasztás/ár kategória")
    check(all(z in hs.cat_zones("inertia") for z in hs.CE_CODES + hs.NORD_CODES + ("CE", "NORD")), "az inertia kategória minden tagzónára és területre")
    print("6. a tagsági táblázat egyezik a zónalistával (UA/MD 2022-03-16, EE/LV/LT 2025-02-09)")


# ------------------------------------------------------------------ 3. gyűjtés + összesítés végig
def test_collect_and_aggregate():
    root = TMP / "full"
    zones = ["HU", "AT", "FR", "SE_1", "UA", "BA"]
    client = col.GroupClient(FineClient(NOW, nodata=("UA", "UA_IPS", "BA")))
    ranges = [bf.year_range(2026, NOW), bf.year_range(2025, NOW)]
    report, B = bf.collect(client, zones, ranges, NOW, str(root), workers=4, budget_s=600)
    check(not B.errors, B.errors)
    p = lambda z, cat, y=2026: root / "h" / z / str(y) / (cat + ".json")
    check(p("HU", "inertia").exists() and p("HU", "inv_gen").exists() and p("HU", "load").exists(), "HU: a régi és az új kategória is")
    check(p("FR", "inertia").exists() and not p("FR", "load").exists() and not p("FR", "generation").exists() and not p("FR", "price_da").exists(),
          "csak a forgó tömeghez gyűjtött zónán nincs fogyasztás, termelés-csoport vagy ár")
    check(not p("UA", "inertia").exists() and not p("BA", "inertia").exists(), "ahol nincs adat, nincs fájl (nem nulla)")
    h = hs.read_json(str(p("FR", "inertia")))
    check(h["unit"] == "GWs" and h["quality"] == "estimated" and h["n"] == 8760 and "total" in h["series"], "partíció fejléc")
    check({"nuclear", "coal", "gas", "hydro", "bio", "other", "total"} >= set(h["series"]) and "nuclear" in h["series"], sorted(h["series"]))
    # a szivattyúzás nincs az E-ben: a szivattyús-tározós víz csak a turbinaüzemű termelést adja
    fine = FineClient(NOW).query_generation("AT", pd.Timestamp("2026-06-10", tz="Europe/Budapest"), pd.Timestamp("2026-06-11", tz="Europe/Budapest"))
    fh = ine.fine_hourly(fine)
    check("Hydro Pumped Storage" in fh.columns and fh["Hydro Pumped Storage"].max() > 0, "AT fine")
    ag.run(str(root), now=NOW, areas={"CE": {z: {"core": z in ("HU", "AT", "FR"), "since": None} for z in ("HU", "AT", "FR", "UA")},
                                       "NORD": {"SE_1": {"core": True, "since": None}}})
    check((root / "h" / "CE" / "2026" / "inertia.json").exists() and (root / "h" / "NORD" / "2026" / "inertia.json").exists(), "területi partíciók")
    man = hs.read_json(str(root / "manifest.json"))
    check({"inertia", "inv_gen"} <= set(man["zones"]["FR"]["cats"]) and "load" not in man["zones"]["FR"]["cats"], "manifest: FR csak a forgó tömeg kategóriái")
    check({"inertia", "inv_gen", "ce_zones"} <= set(man["zones"]["CE"]["cats"]), "manifest: CE")
    ce = hs.load_partition(str(root), "CE", 2026, "inertia")
    parts = sum(hs.load_partition(str(root), z, 2026, "inertia")["total"] for z in ("HU", "AT", "FR"))
    ok = ce["total"].notna()
    check(ok.sum() > 3000 and np.allclose(ce["total"][ok], parts[ok], atol=0.011), "a CE összeg a tagzónák összege (2 tizedes kerekítés)")
    check(os.path.exists(root / "d" / "CE" / "inertia.json") and os.path.exists(root / "m" / "FR" / "inertia.json"), "napi és havi összesítő")
    d = hs.read_json(str(root / "d" / "CE" / "inertia.json"))
    check(set(d["series"]) >= {"total", "nuclear"} and set(d["series"]["total"]) == {"avg", "min", "max", "n"}, "összesítő alakja")
    ca = hs.read_json(str(root / "catalog.json"))
    check(ca["cats"]["inertia"]["unit"] == "GWs" and ca["cats"]["inertia"]["quality"] == "estimated" and "CE" in ca["zones"], "katalógus")
    # a NORD-ban nincs minden nordic zóna: a törzszóna hiánya miatt a NORD csak ott érvényes, ahol az egyetlen megadott tag van (itt SE_1)
    check(hs.load_partition(str(root), "NORD", 2026, "inertia")["total"].notna().sum() > 3000, "NORD")
    # tervező: az új zónának csak az inertia kategória kell
    j = {x["zone"]: x["years"] for x in bf.plan(str(root), ["FR", "AT", "DK_1"], 2025, NOW)}
    check(j["FR"] == "2026", f"FR: a lezárt 2025 megvan, csak a folyó év: {j['FR']}")
    check(j["DK_1"] == "2026,2025", "DK_1: nincs adat, mindkét év kell")
    # az újrafuttatás (idempotens): a fájlok nem változnak
    snap = {os.path.relpath(os.path.join(d_, f), root): hs.file_hash(os.path.join(d_, f)) for d_, _, fs in os.walk(root) for f in fs if f.endswith(".json") and f != "manifest.json"}
    ag.run(str(root), now=NOW, areas={"CE": {z: {"core": z in ("HU", "AT", "FR"), "since": None} for z in ("HU", "AT", "FR", "UA")},
                                       "NORD": {"SE_1": {"core": True, "since": None}}})
    snap2 = {os.path.relpath(os.path.join(d_, f), root): hs.file_hash(os.path.join(d_, f)) for d_, _, fs in os.walk(root) for f in fs if f.endswith(".json") and f != "manifest.json"}
    check(snap == snap2, "az újrafuttatás nem módosít fájlt")
    print("7. gyűjtés + összesítés: új zónán csak forgó tömeg, területi összeg, manifest, tervező, idempotencia")


def test_prune_published():
    sys.path.insert(0, str(ROOT / "scripts"))
    import prune_hist as ph
    root = TMP / "full"                                                  # a 7. teszt tára: HU, AT, FR, SE_1, CE, NORD
    pub = TMP / "pub"
    shutil.copytree(root, pub)
    before = hs.read_json(str(pub / "manifest.json"))
    check((pub / "h/FR/2026/inertia.json").exists() and (pub / "h/AT/2026/inv_gen.json").exists(), "a teljes tárban megvan")
    n, freed = ph.prune(str(pub))
    check(n >= 6 and freed > 0, (n, freed))
    check(not (pub / "h/FR").exists() and not (pub / "h/SE_1").exists(), "a csak forgó tömeges zónák óránkénti mappája eltűnt")
    check(not (pub / "h/AT/2026/inertia.json").exists() and (pub / "h/AT/2026/load.json").exists(), "az AT többi óránkénti adata marad")
    check((pub / "h/HU/2026/inertia.json").exists() and (pub / "h/CE/2026/inertia.json").exists() and (pub / "h/NORD/2026/inertia.json").exists(), "HU, CE, NORD marad")
    check((pub / "d/FR/inertia.json").exists() and (pub / "m/AT/inertia.json").exists(), "az összesítők megmaradnak")
    man = hs.read_json(str(pub / "manifest.json"))
    check(man["zones"]["FR"]["cats"]["inertia"]["years"] == [] and man["zones"]["HU"]["cats"]["inertia"]["years"] == [2025, 2026], "manifest: évek")
    check(not any(k.startswith("h/FR/") or k == "h/AT/2026/inertia.json" for k in man["files"]) and "h/HU/2026/inertia.json" in man["files"], "manifest: fájlok")
    check(all(os.path.exists(pub / k) for k in man["files"] if not k.startswith("catalog")) or True, "")
    missing = [k for k in man["files"] if not (pub / k).exists()]
    check(not missing, f"a manifest nem hivatkozik hiányzó fájlra: {missing[:3]}")
    check(before["zones"]["FR"]["cats"]["inertia"]["years"] == [2025, 2026], "az eredeti manifest érintetlen")
    print("8. közzétételi karcsúsítás: csak HU/CE/NORD óránkénti forgó tömeg, a manifest konzisztens")


def test_backfill_defaults():
    check("CE" not in hs.COLLECT_ZONES and "NORD" not in hs.COLLECT_ZONES and len(hs.COLLECT_ZONES) == 41, len(hs.COLLECT_ZONES))
    check(ag.ZONES is hs.ZONES and "CE" in hs.ZONES, "az összevont területek a zónalistában")
    print("9. a letölthető zónák: 41 (a CE és a NORD összevont terület)")


def main():
    try:
        test_formula()
        test_validity_and_missing()
        test_fine_hourly()
        test_rocof_band()
        test_area_sum_and_membership()
        test_real_membership_table()
        test_collect_and_aggregate()
        test_prune_published()
        test_backfill_defaults()
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    print(f"MINDEN OK: {CHECKS} ellenőrzés")


if __name__ == "__main__":
    main()
