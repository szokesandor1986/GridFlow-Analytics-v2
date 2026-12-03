import json
import sys
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import hupx
from fake_hupx_client import FakeHupx

NOW = datetime(2026, 11, 24, 12, 0, tzinfo=timezone.utc)
nosleep = lambda s: None


def ok(n, msg): print(f"{n} OK  {msg}")


f = FakeHupx(now=NOW)
r = hupx.collect(f, "k", now=NOW, sleep=nosleep)
assert r["errors"] == [], r["errors"]
assert f.calls == 4 and r["pages"] == 3, f.calls              # 8 elem / 3 = 3 oldal + 1 gáz-lekérés (üres)
assert f.last_params[0]["energyTypes"] == "ELECTRICITY" and f.last_params[0]["status"] == "ACTIVE"
assert "cursor" not in f.last_params[0] and f.last_params[1]["cursor"] == "3"
assert f.last_params[0]["eventFrom"] == "2026-11-17" and f.last_params[0]["eventTo"] == "2027-01-08"
ok(1, "lapozás nextCursorral, szűrők")
assert r["count"] == 6, r["count"]                           # duplikátum és a GWh/d elem kiesik
names = [o["name"] for o in r["items"]]
assert len(set(names)) == len(names) and "DEMO egység 5" not in names
o = next(x for x in r["items"] if x["name"] == "DEMO egység 4")
assert o["open_end"] and o["end"] is None
o1 = next(x for x in r["items"] if x["name"] == "DEMO egység 1")
assert o1["planned"] and o1["avail_mw"] == 125 and o1["nominal_mw"] == 250 and o1["reason_hu"] == "Tervezett karbantartás"
assert next(x for x in r["items"] if x["name"] == "DEMO egység 3")["planned"] is False
ok(2, "átalakítás: duplikátum, nem MW egység, nyitott vég, tervezett/nem tervezett")
f = FakeHupx(now=NOW, fail_500=2)
r = hupx.collect(f, "k", now=NOW, sleep=nosleep)
assert r["errors"] == [] and r["count"] == 6
ok(3, "átmeneti 500 után újrapróbálás")
f = FakeHupx(now=NOW, fail_500=99)
r = hupx.collect(f, "k", now=NOW, sleep=nosleep)
assert r["pages"] == 0 and r["errors"] and f.calls == 3
ok(4, "tartós 500: 3 próba, hibaüzenet")
f = FakeHupx(now=NOW, key="jo")
r = hupx.collect(f, "rossz", now=NOW, sleep=nosleep)
assert r["pages"] == 0 and f.calls == 1 and "401" in r["errors"][0]
ok(5, "401: nem próbálkozik újra")
f = FakeHupx(now=NOW)
r = hupx.probe(f, "k", now=NOW, sleep=nosleep)
assert r["errors"] == [] and set(r["datasets"]) == {"szűrő nélkül", "GAS"}
d = r["datasets"]["szűrő nélkül"]
assert d["items"] == 8 and d["counts"]["category"] == {"ELECTRICITY": 8}
assert "message.affectedAsset.name" in d["fields"] and d["with_asset_name"] == 8
assert "unavailabilityType" in "".join(d["counts"]) and d["counts"]["message.unavailabilityType"]["Planned"] > 0
assert f.last_params[-1].get("energyTypes") == "GAS" and "energyTypes" not in f.last_params[0]
txt = json.dumps(r, ensure_ascii=False)
assert "DEMO egység" not in txt and "DEMO Termelő" not in txt and "10WDEMO" not in txt and "Bearer" not in txt and "\"k\"" not in txt
ok(6, "felderítő próba: szerkezet és darabszám, név, cím, résztvevő és kulcs nélkül; szűrő nélkül és gázra kérdez")
sl = []
f = FakeHupx(now=NOW)
hupx.collect(f, "k", now=NOW, sleep=sl.append)
assert sl == [1.1, 1.1, 1.1], sl                                 # 3 oldal: két várakozás, és egy a villamosenergia- és a gáz-lekérés között
f = FakeHupx(now=NOW, gas=4)
sl = []
hupx.collect(f, "k", now=NOW, sleep=sl.append)
assert f.calls == 5 and sl == [1.1, 1.1, 1.1, 1.1], (f.calls, sl)   # 3 + 2 oldal: a lekérések között mindenhol 1,1 s
ok(7, "minden lekérés között 1,1 s szünet (HUPX: legfeljebb 1 lekérdezés/s)")
f = FakeHupx(now=NOW, key="jo")
r = hupx.probe(f, "rossz", now=NOW, sleep=nosleep)
assert all(v["items"] == 0 for v in r["datasets"].values()) and r["errors"]
ok(8, "401: a próba hibát jelez, nem dob kivételt")
# ---- a típus kis- és nagybetűje (a valódi HUPX-ban előfordul a "PLANNED")
f = FakeHupx(now=NOW, upper_planned=1)
r = hupx.collect(f, "k", now=NOW, sleep=nosleep)
o = next(x for x in r["items"] if x["name"] == "DEMO egység 1")
assert o["planned"] is True, o["planned"]
assert hupx.planned_flag("PLANNED") is True and hupx.planned_flag(" planned ") is True and hupx.planned_flag("Unplanned") is False
assert hupx.planned_flag("UNPLANNED") is False and hupx.planned_flag("") is None and hupx.planned_flag(None) is None and hupx.planned_flag("Other") is None
ok(9, "a típus kis- és nagybetűtől független; a hiányzó vagy ismeretlen típus nem „nem tervezett”, hanem None")

# ---- gáz-közlések
f = FakeHupx(now=NOW, gas=4)
r = hupx.collect(f, "k", now=NOW, sleep=nosleep)
assert r["errors"] == [] and r["gas_pages"] == 2 and len(r["gas"]) == 4 and r["count"] == 6
assert f.last_params[-1]["energyTypes"] == "GAS" and f.last_params[-1]["status"] == "ACTIVE"
g = r["gas"][0]
assert g["unit"] in ("GWH", "MCM/D") and g["planned"] is True and g["facility"].startswith("DEMO tároló")
assert g["installed"] is not None and g["unavailable"] is not None and g["available"] is not None
assert {x["event_type"] for x in r["gas"]} == {"Injection unavailability", "Storage unavailability"}
assert all(x["unit"] == ("MCM/D" if x["event_type"].startswith("Injection") else "GWH") for x in r["gas"])   # a mértékegység változatlanul, átváltás nélkül
ok(10, "gáz-közlések: a valódi szerkezetből (facilityName, közvetlen kapacitásmezők), mértékegység átváltás nélkül")
f = FakeHupx(now=NOW, gas=0)
r = hupx.collect(f, "k", now=NOW, sleep=nosleep)
assert r["gas"] == [] and r["gas_pages"] == 1 and r["count"] == 6
ok(11, "nincs gázközlés: üres lista (nem közölt), nem hiba és nem hiányzó adat")
class GasFail(FakeHupx):
    def get(self, url, params=None, headers=None, timeout=60):
        if (params or {}).get("energyTypes") == "GAS":
            e = RuntimeError("HTTP 500"); e.status_code = 500; raise e
        return super().get(url, params, headers, timeout)
r = hupx.collect(GasFail(now=NOW, gas=2), "k", now=NOW, sleep=nosleep)
assert r["count"] == 6 and r["gas"] is None and r["gas_pages"] == 0 and any("gáz" in e for e in r["errors"])
ok(12, "a gáz-lekérés hibája nem rontja a villamosenergia-adatot; a gázlista hiányzik (None), nem üres")
print("MINDEN TESZT ÁTMENT")
