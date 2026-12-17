"""A scripts/fill_gaps.py tesztje kitalált adatokkal, hálózat nélkül. Futtatás: python -I tests/test_fill_gaps.py"""
import importlib.util
import json
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("fill_gaps", os.path.join(ROOT, "scripts", "fill_gaps.py"))
G = importlib.util.module_from_spec(spec)
spec.loader.exec_module(G)

fails = 0


def check(ok, name):
    global fails
    print(("  OK   " if ok else "  HIBA ") + name)
    fails += 0 if ok else 1


TS = ["2026-12-16T%02d:00:00Z" % h for h in (10, 11, 12, 13)]
NOW = G.parse_ts("2026-12-16T14:00:00Z")


def broken():
    return {"hourly_ts": list(TS), "generated_utc": "2026-12-16T13:30:00Z", "load": {"actual": None, "forecast": None},
            "generation": {"nuclear": None, "gas": None}, "flows": {"AT": {"phys_net": [1, 2, None, 4], "sched_net": None}},
            "units": [], "installed_mw": {}, "outages_gen": [], "outages_tx": [], "modules": {"load": False, "generation": False, "flows": True}}


def prev(generated="2026-12-16T12:30:00Z"):
    return {"hourly_ts": TS[:3], "generated_utc": generated, "load": {"actual": [5000, 5100, None]},
            "generation": {"nuclear": [1500, 1501, 1502]}, "flows": {"AT": {"phys_net": [9, 9, 9], "sched_net": [7, 7, 7]}},
            "installed_mw": {"nuclear": 2000}, "units": [{"name": "A", "type": "B14", "group": "nuclear", "mw": [500, 501, 502]}],
            "outages_gen": [{"name": "x", "start": TS[0], "end": TS[3]}]}


with tempfile.TemporaryDirectory() as tmp:
    t0 = G.parse_ts("2026-12-16T00:00:00Z")
    base = os.path.join(tmp, "h", "HU", "2026")
    os.makedirs(base)
    series = {"load": {"load": [None] * 10 + [4000, 4100, 4200, None]},
              "generation": {"nuclear": [1400] * 14, "gas": [None] * 10 + [800, 810, 820, 830]}}
    for cat, s in series.items():
        with open(os.path.join(base, cat + ".json"), "w", encoding="utf-8") as f:
            json.dump({"t0": t0, "step": 3600, "series": s}, f)

    e = broken()
    filled = G.fill(e, prev(), tmp, NOW)
    check(e["load"]["actual"] == [5000, 5100, 4200, None], "előző fájl az elsődleges, az adattár a maradékot tölti, hiányzó nem nulla")
    check(e["generation"]["nuclear"] == [1500, 1501, 1502, 1400], "termelés: előző, majd adattár")
    check(e["generation"]["gas"] == [800, 810, 820, 830], "ami az előzőben nincs, az adattárból jön")
    check(e["flows"]["AT"]["phys_net"] == [1, 2, None, 4], "a meglévő sorhoz nem nyúl, részleges hiányt sem tölt")
    check(e["flows"]["AT"]["sched_net"] == [7, 7, 7, None], "a hiányzó menetrend az előző fájlból, órára illesztve")
    check(e["units"][0]["mw"] == [500, 501, 502, None] and e["installed_mw"] == {"nuclear": 2000}, "egységek és beépített teljesítmény átvéve")
    check(e["outages_gen"] and filled["load"]["sources"] == ["previous", "archive"], "friss kiesési lista átvéve, a források feljegyezve")
    check(filled["load"]["last"] == TS[2] and e["modules"]["load"] is True and e["filled"] is filled, "utolsó pótolt óra és adatkör-jelzők")

    e = broken()
    G.fill(e, prev("2026-12-14T00:00:00Z"), tmp, NOW)
    check(e["outages_gen"] == [] and e["load"]["actual"][0] == 5000, "régi előző fájlból kiesés nem jön át, mért sor igen")

    e = broken()
    filled = G.fill(e, None, tmp, NOW)
    check(e["load"]["actual"] == [4000, 4100, 4200, None] and filled["load"]["sources"] == ["archive"], "előző fájl nélkül csak az adattár")

    e = broken()
    check(G.fill(e, None, None, NOW) == {} and e["load"]["actual"] is None and "filled" not in e, "forrás nélkül semmit sem talál ki")

    e = broken()
    check(G.fill(e, {"demo": True, **prev()}, None, NOW) == {}, "demo fájlból nem pótol")

    ok = {"hourly_ts": list(TS), "load": {"actual": [1, 2, 3, 4], "forecast": [1, 2, 3, 4]}, "flows": {}, "modules": {"load": True}}
    ok["generation"] = {k: [1, 1, 1, 1] for k in ("nuclear", "gas", "coal", "solar", "wind", "bio", "hydro", "other")}
    before = json.dumps(ok, sort_keys=True)
    G.fill(ok, None, tmp, NOW)
    check(json.dumps(ok, sort_keys=True) == before, "teljes fájlhoz nem nyúl")

    cur = os.path.join(tmp, "engineer.json")
    with open(cur, "w", encoding="utf-8") as f:
        json.dump(broken(), f)
    check(G.main(["--engineer", cur, "--prev", os.path.join(tmp, "nincs.json"), "--hist", tmp]) == 0, "parancssorból fut")
    with open(cur, encoding="utf-8") as f:
        check(json.load(f)["load"]["actual"][0] == 4000, "a pótolt fájl kiíródik")

print("%d hiba" % fails)
sys.exit(1 if fails else 0)
