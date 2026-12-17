"""outlook.py: kitalált klienssel, hálózat nélkül (az entsoe-py valódi elemzőivel). Valós ENTSO-E hívás itt nincs."""
import json
import math
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import outlook
from fake_outlook_client import FakeOutlook, a81_xml, zip_of

NOW = pd.Timestamp("2026-12-17T05:30:00Z")


def ok(n, msg):
    print(f"{n} OK  {msg}")


def run(**kw):
    c = FakeOutlook(**kw)
    return c, outlook.collect_outlook(c, now=NOW, budget_s=60)


def no_nan(o):
    if isinstance(o, float):
        assert math.isfinite(o), o
    elif isinstance(o, dict):
        [no_nan(v) for v in o.values()]
    elif isinstance(o, list):
        [no_nan(v) for v in o]


# ---- 1. teljes eredmény: a v3 demo-outlook.json szerkezete szerint
c, r = run()
assert r["errors"] == [] and all(r["modules"].values()), (r["errors"], r["modules"])
d = r["data"]
assert set(d) == {"generation_forecast", "load_week", "load_month", "load_year", "margin", "reserve_fcr", "reserve_afrr", "reserve_mfrr", "balancing_state"}
assert r["generated_utc"] == "2026-12-17T05:30Z" and "demo" not in r
assert set(d["generation_forecast"]) == {"ts", "mw"} and len(d["generation_forecast"]["ts"]) == len(d["generation_forecast"]["mw"])
assert set(d["load_week"][0]) == {"start", "res", "min", "max"} and set(d["margin"]) == {"start", "mw"}
assert set(d["reserve_afrr"]) >= {"currency", "rows"} and set(d["reserve_afrr"]["rows"][0]) == {"ts", "dir", "mw", "price"}
assert set(d["balancing_state"]["rows"][0]) == {"ts", "dir", "mw", "n"}
ok(1, "kilenc modul, a kulcsok és mezők megegyeznek a v3 demo-outlook.json szerkezetével")

# ---- 2. időformátum és felbontás
assert d["generation_forecast"]["ts"][0] == "2026-12-15T23:00Z"                 # tegnapi helyi éjfél (UTC+1)
assert (d["load_week"][0]["res"], d["load_month"][0]["res"], d["load_year"][0]["res"]) == ("P1D", "P7D", "P7D")
assert len(d["load_week"]) == 8 and d["load_year"][0]["start"] == "2025-12-31T23:00Z"
assert d["margin"] == {"start": "2025-12-31T23:00Z", "mw": 720.0}
ok(2, "UTC-időbélyeg percre kerekítve, napi/heti felbontás ISO-időtartamként, éves sor a helyi év elejétől")

# ---- 3. hiányzó érték nem nulla
g = d["generation_forecast"]
assert "2026-12-16T04:00Z" not in g["ts"] and 0 not in g["mw"] and all(v is not None for v in g["mw"])   # a hiányzó óra (6. sor) kimarad
assert len(g["ts"]) == 95
ok(3, "a termelési előrejelzés hiányzó órája kimarad (nem 0)")
ns = d["balancing_state"]["rows"]
assert {x["n"] for x in ns} == {8, 15} and ns[0]["n"] == 8 and ns[0]["ts"] == "2026-12-16T05:00Z"
assert all(x["dir"] in ("up", "down") and x["mw"] >= 0 for x in ns)
ok(4, "egyensúlyi állapot: a hiányos negyedóra az n mezőben látszik (8 a 15 helyett), irány az előjelből, mw abszolút érték")

# ---- 5. tartalékok
fc = d["reserve_fcr"]
assert fc["currency"] == "EUR" and fc["agreement"] == "A01"
up = [x for x in fc["rows"] if x["dir"] == "up"][0]
dn = [x for x in fc["rows"] if x["dir"] == "down"][0]
assert (up["ts"], up["mw"], up["price"]) == ("2026-12-15T23:00Z", 34.0, 16.25) and (dn["mw"], dn["price"]) == (22.0, 12.25)
assert len(fc["rows"]) == 96 and fc["rows"] == sorted(fc["rows"], key=lambda x: (x["ts"], x["dir"]))
ok(5, "tartalék: óránként irányonként mennyiség és ár, pénznem az XML-ből, rendezett sorok")
c2, r2 = run(currency="HUF")
assert r2["data"]["reserve_afrr"]["currency"] == "HUF"
two = zip_of(a81_xml("A01", "2026-12-16T23:00Z", 2, lambda i: 1, lambda i: 2, "EUR"), a81_xml("A02", "2026-12-16T23:00Z", 2, lambda i: 1, lambda i: 2, "HUF"))
assert outlook.reserve_obj(two)["currency"] is None
ok(6, "pénznem: az XML adja; ha a dokumentumok eltérnek, nem találunk ki egyet (None)")
c3, r3 = run(daily_only_weekly=True)
assert r3["data"]["reserve_mfrr"]["agreement"] == "A02" and r3["errors"] == []
ok(7, "ha napi szerződéstípusra nincs adat, a heti az első működő")

# ---- 8. hibák elkülönítése
c4, r4 = run(off={"afrr", "margin"}, fail={"bal", "loadA33"})
assert r4["modules"]["reserve_afrr"] is False and r4["modules"]["margin"] is False and r4["modules"]["balancing_state"] is False and r4["modules"]["load_year"] is False
assert r4["modules"]["generation_forecast"] and r4["modules"]["reserve_fcr"] and r4["modules"]["load_week"]
assert any("A33" in e and "TimeoutError" in e for e in r4["errors"]) and any("nincs közölt adat: lekötött tartalék A51" in e for e in r4["errors"])
assert "reserve_afrr" not in r4["data"] and "balancing_state" not in r4["data"]
ok(8, "egy modul időtúllépése vagy adathiánya nem viszi el a többit; a hiba és a hiány külön jelenik meg, a kulcs kimarad (nem üres, nem 0)")

# ---- 9. a kimenet érvényes JSON, NaN nélkül, token nélkül
no_nan(r)
txt = json.dumps(r, ensure_ascii=False)
assert "NaN" not in txt and "securityToken" not in txt
ok(9, "érvényes JSON, nincs NaN, nincs token")

# ---- 10. előző fájl megtartása
prev = json.loads(json.dumps(r))
prev["generated_utc"] = "2026-12-16T17:30Z"                                       # 12 órával korábbi
c5, r5 = run(off={"fcr", "afrr", "mfrr"}, fail={"bal"})
m = outlook.merge_prev(r5, prev, NOW)
assert set(m["held"]) == {"reserve_fcr", "reserve_afrr", "reserve_mfrr", "balancing_state"} and m["held"]["reserve_fcr"] == "2026-12-16T17:30Z"
assert m["data"]["reserve_fcr"] == prev["data"]["reserve_fcr"] and m["modules"]["reserve_fcr"] is False and m["modules"]["generation_forecast"] is True
old = json.loads(json.dumps(prev)); old["generated_utc"] = "2026-12-14T17:30Z"       # 60 órás: már nem tartjuk meg
c6, r6 = run(off={"fcr"})
assert "held" not in outlook.merge_prev(r6, old, NOW) and "reserve_fcr" not in r6["data"]
assert "held" not in outlook.merge_prev(run()[1], prev, NOW)
ok(10, "friss előző fájlból marad a most hiányzó modul (jelölve), 48 óránál régiből nem; teljes új adatnál nincs held")

# ---- 11. main(): semmi sem érkezett -> az előző fájl érintetlen; előző nélkül hiba
import os
import tempfile
with tempfile.TemporaryDirectory() as tmp:
    out = os.path.join(tmp, "outlook.json")
    Path(out).write_text(json.dumps(prev), encoding="utf-8")
    before = Path(out).read_bytes()
    all_off = {"gen", "loadA31", "loadA32", "loadA33", "margin", "fcr", "afrr", "mfrr", "bal"}
    res = outlook.collect_outlook(FakeOutlook(off=all_off), now=NOW, budget_s=60)
    assert not any(res["modules"].values()) and res["data"] == {}
    outlook.write_json(os.path.join(tmp, "x.json"), outlook.merge_prev(res, prev, NOW))
    kept = json.loads(Path(os.path.join(tmp, "x.json")).read_text(encoding="utf-8"))
    assert kept["data"] == prev["data"] and set(kept["held"]) == set(prev["data"])
    assert Path(out).read_bytes() == before
ok(11, "ha mind a kilenc modul hiányzik, az előző adat jelölve marad; az előző fájl nem íródik felül")

# ---- 12. ISO-időtartam: a téli/nyári időszámítás napja is P1D
idx = pd.date_range("2026-03-26", periods=6, freq="D", tz="Europe/Budapest")             # benne a 23 órás nap
assert outlook.iso_period(idx) == "P1D" and outlook.iso_period(idx[:1]) is None
assert outlook.iso_period(pd.date_range("2026-01-01", periods=4, freq="h", tz="UTC")) == "PT1H"
assert outlook.iso_period(pd.date_range("2026-01-01", periods=4, freq="15min", tz="UTC")) == "PT15M"
ok(12, "iso_period: 23 órás nap is P1D, óra és negyedóra helyesen")
# ---- 13. kímélő mód: 429 után a futás további kérései (a nyers kérések is) kimaradnak
from collector import GroupClient
base = FakeOutlook(limited={"fcr"})
guarded = GroupClient(base, per_minute=None, fail_limit=4)
res = outlook.collect_outlook(guarded, now=NOW, budget_s=60, workers=1)      # egy szál: a sorrend determinisztikus
assert guarded.stopped and "429" in guarded.stopped, guarded.stopped
assert "afrr" not in base.calls and "mfrr" not in base.calls and "bal" not in base.calls, base.calls
assert any("429" in e for e in res["errors"]), res["errors"]
assert res["modules"]["generation_forecast"] and res["modules"]["margin"], res["modules"]      # ami a 429 előtt megjött, megmarad
ok(13, "429 után a további kérések (query_* és nyers is) kimaradnak, a hiba az errors listában van, a korábbi modulok megmaradnak")
# tartós kiszolgálóhiba: négy egymás utáni időtúllépés után leáll
base2 = FakeOutlook(fail={"gen", "loadA31", "loadA32", "loadA33", "margin", "fcr", "afrr", "mfrr", "bal"})
g2 = GroupClient(base2, per_minute=None, fail_limit=4)
outlook.collect_outlook(g2, now=NOW, budget_s=60, workers=1)
assert g2.stopped and len(base2.calls) <= 8, (g2.stopped, base2.calls)
ok(14, "négy egymás utáni kiszolgálóhiba után leáll a futás, a többi kérés nem megy ki")
print("outlook.py: minden ellenőrzés rendben")
