"""status.py (adatfrissesség-napló) tesztje, hálózat nélkül. Futtatás: python -I tests/test_status.py"""
import json
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import status  # noqa: E402

N = 0


def check(c, m):
    global N
    assert c, m
    N += 1
    print("  ok  ", m)


def w(d, name, obj):
    with open(os.path.join(d, name), "w", encoding="utf-8") as f:
        json.dump(obj, f)


NOW = datetime(2026, 12, 2, 22, 0, tzinfo=timezone.utc)
iso = status.iso
hours = [iso(NOW - timedelta(hours=h)) for h in range(30, -1, -1)]   # ... -> NOW
n = len(hours)


def arr(last_idx):
    return [1.0 if i <= last_idx else None for i in range(n)]


with tempfile.TemporaryDirectory() as d:
    # a fájl friss, de az adat 5 órával régebbi (a forrás késik)
    w(d, "engineer.json", {"generated_utc": iso(NOW - timedelta(minutes=10)), "hourly_ts": hours,
                           "generation": {"gas": arr(n - 1 - 6), "nuclear": arr(n - 1 - 7)}, "load": {"actual": arr(n - 1 - 6)},
                           "flows": {"AT": {"phys_net": arr(n - 1 - 8)}, "SK": {"phys_net": arr(n - 1 - 6)}},
                           "imbalance": {"long": arr(n - 1 - 9), "short": arr(n - 1 - 9)}})
    w(d, "frequency.json", {"generated_utc": iso(NOW - timedelta(minutes=5)), "minute": {"t0": iso(NOW - timedelta(minutes=100)), "step": 60, "mean": [50.0] * 61 + [None] * 40}})
    w(d, "engineer-status.json", {"generated_utc": iso(NOW - timedelta(minutes=10)), "ok": True, "reason": "ok", "errors": ["x"]})
    o = status.build(d, NOW, "schedule", None)
    s = o["sources"]
    check(s["generation"]["last_ts"] == hours[n - 1 - 6], "a termelés utolsó órája a legkésőbbi nem üres érték (csoportok közül)")
    check(abs(s["generation"]["lag_h"] - 5.0) < 0.01, "az óra végétől számolt késés 5 óra: %s" % s["generation"]["lag_h"])
    check(abs(s["generation"]["lag_at_collection_h"] - (5 - 10 / 60)) < 0.01, "a forráskésés a gyűjtés (fájl) idejéhez mér: %s" % s["generation"]["lag_at_collection_h"])
    check(abs(o["file_age_h"]["engineer"] - 10 / 60) < 0.01 and o["file_age_h"]["data"] is None, "a fájl kora külön szerepel, hiányzó fájlnál null")
    check(s["price_da_hu"]["lag_at_collection_h"] is None, "ref nélkül (hiányzó fájl) a gyűjtéskori késés null")
    check(s["flows_physical"]["last_ts"] == hours[n - 1 - 6], "a határáramlásnál a legfrissebb határ számít")
    check(abs(s["imbalance"]["lag_h"] - 8.0) < 0.01, "az eltérési ár késése külön látszik: %s" % s["imbalance"]["lag_h"])
    check(s["frequency"]["last_ts"] == iso(NOW - timedelta(minutes=100) + timedelta(minutes=60)) and abs(s["frequency"]["lag_h"] - 40 / 60) < 0.02, "a frekvencia utolsó nem üres percátlaga, pillanatérték-késéssel")
    check(s["price_da_hu"]["last_ts"] is None and s["price_da_hu"]["lag_h"] is None, "hiányzó fájl: last_ts és lag_h null, nem 0")
    check(o["files_generated_utc"]["engineer"] == iso(NOW - timedelta(minutes=10)) and o["files_generated_utc"]["data"] is None, "a fájlok generálási ideje külön szerepel")
    check(o["collector"]["ok"] is True and o["collector"]["errors"] == ["x"], "a gyűjtés legutóbbi kísérlete átkerül")
    # jövőbeli (le nem zárult) óra: késés 0
    w(d, "engineer.json", {"generated_utc": iso(NOW), "hourly_ts": hours, "generation": {"gas": arr(n - 1)}})
    check(status.build(d, NOW - timedelta(minutes=30), None, None)["sources"]["generation"]["lag_h"] == 0, "a még le nem zárult óra késése 0, nem negatív")
    # napló: folytatódik, azonos időbélyeg nem duplázódik, 72-nél vág
    prev = None
    for k in range(80):
        prev = status.build(d, NOW + timedelta(minutes=20 * k), "schedule", prev)
    check(len(prev["log"]) == status.LOG_MAX, "a napló az utolsó %d futásra korlátozódik" % status.LOG_MAX)
    again = status.build(d, NOW + timedelta(minutes=20 * 79), "schedule", prev)
    check(len(again["log"]) == status.LOG_MAX and again["log"][-1]["t"] == prev["log"][-1]["t"], "azonos időbélyegű futás nem duplázódik")
    check("engineer_file" in prev["log"][-1] and "generation_lag_h" in prev["log"][-1], "a naplóbejegyzés tömör, a késést tartalmazza")
    # nincs semmilyen fájl: nem omlik össze
    with tempfile.TemporaryDirectory() as e:
        o2 = status.build(e, NOW, None, None)
        check(all(v["last_ts"] is None for v in o2["sources"].values()) and o2["collector"] is None, "fájlok nélkül minden null, nincs kivétel")
    # a kimenetben nincs kulcs/token jellegű szöveg
    check("securityToken" not in json.dumps(o) and "Bearer" not in json.dumps(o), "a kimenet nem tartalmaz kulcsot")
print("\ntest_status: %d ellenőrzés OK" % N)
