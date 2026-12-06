"""OVF Aszálymonitoring gyűjtő: kitalált klienssel, hálózat nélkül (a valós válaszok szerkezete szerint)."""
import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ovf
from fake_ovf_client import FakeOvf, ST_A, ST_B, ST_C, ST_BAD, ST_UNKNOWN, VARS

NOW = datetime(2026, 12, 3, 20, 0, tzinfo=timezone.utc)          # 21:00 helyi idő
ns = lambda s: None


def ok(n, msg):
    print(f"{n} OK  {msg}")


def run(**kw):
    c = FakeOvf(**kw.pop("client", {}))
    main, ora, errs = ovf.collect(c, NOW, sleep=ns, **kw)
    return c, main, ora, errs


# ---- 1. paraméterek dinamikus azonosítása
c, main, ora, errs = run()
assert errs == [], errs
assert [v["key"] for v in main["variables"]] == [k for k, *_ in ovf.WANTED] and len(main["variables"]) == 18
v = {x["key"]: x for x in main["variables"]}
assert v["soil_moist_45"]["varid"] == 11 and v["soil_moist_45"]["unit"] == "V/V %" and v["soil_moist_45"]["kind"] == "mért"
assert v["drought_index"]["kind"] == "számított" and v["drought_index"]["unit"] is None and v["deficit_80"]["varid"] == 18
assert v["precip"]["varid"] == 15 and v["rh"]["varid"] == 14                              # a varid sorrend nem a névsor szerinti
ok(1, "18 paraméter a getvariables-ból azonosítva (név + szint szerint), mért/számított a computed mezőből, hiányzó mértékegység None")
c2, m2, _o, _e = run(client={"drop_varids": (14,), "extra_var": True})
assert "rh" not in {x["key"] for x in m2["variables"]} and any("Relatív páratartalom" in n for n in m2["quality"]["notes"])
assert [x["varid"] for x in m2["extra_variables"]] == [99]
ok(2, "hiányzó paraméter: jegyzet, nem hiba; ismeretlen új változó az extra listában, nem gyűjtjük")

# ---- 3. állomások és koordináták
names = [s["name"] for s in main["stations"]]
assert names == ["Ádánd", "Gyula", "Adatnélküli"], names                                 # a 0,0 koordinátájú kimarad
assert any("Rossz koordináta" in n for n in main["quality"]["notes"])
a = main["stations"][0]
assert abs(a["lat"] - 46.8717) < 0.001 and abs(a["lon"] - 18.1935) < 0.001 and a["eov_x"] == 170073.0 and a["eov_y"] == 584904.0
ok(3, "EOV -> WGS84 (az eovx az északi, az eovy a keleti), érvénytelen koordináta kihagyva és jelezve")

# ---- 4. kérések: mindig explicit időszak, darabolt, statid nélkül
gm = [p for vw, p in c.calls if vw == "getmeas"]
assert gm and all("fromdate" in p and "todate" in p for p in gm), "minden getmeas explicit időszakkal"
assert all((date.fromisoformat(p["todate"]) - date.fromisoformat(p["fromdate"])).days <= 9 for p in gm)
assert all("statid" not in p for p in gm)
hourly_calls = [p for p in gm if p["varid"] == "1"]
assert (hourly_calls[0]["fromdate"], hourly_calls[0]["todate"]) == ("2026-11-30", "2026-12-03"), hourly_calls
daily_calls = [p for p in gm if p["varid"] == "16"]
assert len(daily_calls) == 9 and daily_calls[0]["fromdate"] == "2026-09-05" and daily_calls[-1]["todate"] == "2026-12-03"   # 90 nap, 10 naponként
ok(4, "minden getmeas explicit helyi dátumokkal, legfeljebb 10 napos szeletekben, statid nélkül (állomásonként csoportosítva)")

# ---- 5. legutóbbi érték, idő, hiány
ia, ib = 0, 1
lt = main["latest"]["air_temp"][ia]
assert lt[0] == "2026-12-03T20:00:00Z" and abs(lt[1] - (-2.0 + ((21 + 24 * date(2026, 12, 3).toordinal()) % 5) / 10)) < 1e-9, lt
lb = main["latest"]["air_temp"][ib]
assert lb[0] == "2026-12-03T17:00:00Z", lb                                              # B: csak 6 óránként (18:00 helyi = 17:00Z)
assert main["latest"]["air_temp"][2] is None and main["stations"][2]["last_hour_utc"] is None
assert main["stations"][0]["last_hour_utc"] == "2026-12-03T20:00:00Z"
ok(5, "legutóbbi érték helyi időből UTC-re; a null óra kimarad; az adatnélküli állomás None (nem nulla)")

# ---- 6. napi adat: formátum, hiány, lefedettség
dd = main["daily"]
assert dd["dates"][-1] == "2026-12-03" and len(dd["dates"]) == 90 and dd["dates"][0] == "2026-09-05"
di = dd["drought_index"]
assert di[-1][ib] == 0.53 and di[-1][ia] == 0.53 and di[-1][2] is None                  # ".53000" -> 0.53; "2026-12-3" -> a mai nap
d5 = dd["dates"].index("2026-11-05")
assert di[d5][ib] is None and di[d5][ia] is not None                                     # B 5-én null: hiányzó, nem nulla
d1 = dd["dates"].index("2026-11-07")
assert di[d1][ia] is None and di[d1][ib] is not None                                     # A: a 7. nap hiányzik a sorból (nincs sor)
dm = dd["air_temp"]
assert dm[dd["dates"].index("2026-12-02")][ia] is not None and dm[-1][ia] is None        # a mai részleges nap nincs a származtatott napi sorban
assert dm[dd["dates"].index("2026-12-02")][ib] is None                                   # B: naponta 4 érték < 18 óra: nincs napi átlag
exp = [round(-2.0 + ((h + 24 * date(2026, 12, 2).toordinal()) % 5) / 10, 3) for h in range(24)]
assert abs(dm[dd["dates"].index("2026-12-02")][ia] - round(sum(exp) / 24, 3)) < 1e-9
ok(6, "napi adat: ÉÉÉÉ-H-N és .62000 formátum, hiány = None, óraadatból napi átlag csak ≥18 órából, a mai részleges nap kimarad")
sd = dd["soil_moist_10"][dd["dates"].index("2026-12-02")][ia]
assert sd is None or isinstance(sd, float)
pr = dd["precip"][dd["dates"].index("2026-12-02")][ia]
assert pr is not None and pr > 1.0                                                        # csapadék: összeg (nem átlag)
ok(7, "a csapadék napi összege összeg, nem átlag")

# ---- 8. óránkénti fájl
assert ora["minutes_since_epoch"] and ora["window_days"] == 3
s1 = ora["series"]["air_temp"][str(ia)]
t0 = int((NOW - timedelta(days=3)).timestamp() // 60)
assert all(t >= t0 for t, _v in s1) and all(isinstance(x, float) for _t, x in s1) and s1 == sorted(s1)
assert str(2) not in ora["series"]["air_temp"], "az adatnélküli állomás nincs benne"
assert all(v is not None for ser in ora["series"]["soil_moist_10"].values() for _t, v in ser)
ok(8, "aszaly-oras.json: csak az utolsó 3 nap, perc-időbélyeggel, hiányzó órák nélkül, adatnélküli állomás nélkül")

# ---- 9. minőség és jelölés
q = main["quality"]
assert q["unknown_station_ids"] == 1 and q["stations_without_data"] == ["Adatnélküli"] and q["stations_listed"] == 4
assert any("ismeretlen állomásazonosító" in n for n in q["notes"]) and any("nincs adata" in n for n in q["notes"])
assert "tájékoztató jellegűek" in main["quality_note"] and "nem az OVF által szolgáltatott eredeti adat" in main["derived_note"]
assert main["source"].startswith("Országos Vízügyi Főigazgatóság (OVF)") and "Aszálymonitoring API" in main["source"]
json.dumps(main, allow_nan=False); json.dumps(ora, allow_nan=False)
ok(9, "adatminőség: ismeretlen azonosító és adatnélküli állomás jelezve; forrás, tájékoztató jelleg és „saját számítás” megjegyzés a fájlban; nincs NaN")

# ---- 10. előző fájl átvétele (a 90 napos napi sor)
prev = json.loads(json.dumps(main))
for key in ("air_temp", "soil_moist_10"):
    prev["daily"][key][10][ia] = 12.34                       # régi nap, amit az óraadat már nem fed le
prev["stations"] = list(reversed(prev["stations"]))          # más sorrend: az azonosító számít, nem a sorszám
for k in ("air_temp", "soil_moist_10"):
    for row in prev["daily"][k]:
        row.reverse()
for i, s in enumerate(prev["stations"]):
    s["i"] = i
c3, m3, _o3, _e3 = run(prev=prev)
assert m3["daily"]["air_temp"][10][ia] == 12.34 and m3["daily"]["soil_moist_10"][10][ia] == 12.34
assert m3["daily"]["air_temp"][dd["dates"].index("2026-12-02")][ia] == dm[dd["dates"].index("2026-12-02")][ia]
assert m3["fetch"]["carried_days_from_previous"] > 0
assert run(prev={"schema": 99, "daily": {}})[1]["fetch"]["carried_days_from_previous"] == 0
ok(10, "az óraadatból számolt régebbi napi értékek az előző fájlból (azonosító szerint) maradnak, a friss lekérés felülírja")

# ---- 11. hibatűrés
c4, m4, _o4, e4 = run(client={"error_all": True})
assert m4 is None and any("Not valid request" in e for e in e4)
ok(11, "az API hibaüzenete (Not valid request) érthető hibaként jelenik meg, nincs kivétel, nincs fájl")
c5, m5, _o5, e5 = run(client={"fail": {("getmeas", "8"): 99}})
assert m5 is not None and any("Talajnedvesség 10 cm" in n for n in m5["quality"]["notes"]) and m5["latest"]["soil_moist_10"] == [None, None, None]
assert m5["latest"]["air_temp"][0] is not None and any("HTTP 500" in e for e in e5)
ok(12, "egy paraméter lekérése sikertelen: a többi megvan, a hiány jegyzetben, az érték None (nem nulla)")
c6, m6, _o6, e6 = run(client={"fail": {("getmeas", "1"): 1}})
assert m6["latest"]["air_temp"][0] is not None and not any("getmeas varid=1" in e for e in e6)
ok(13, "átmeneti 500 után újrapróbálás")

# ---- 14. cache
import tempfile, os
with tempfile.TemporaryDirectory() as d:
    p = os.path.join(d, "aszaly.json")
    ovf.write_json(p, main)
    assert ovf.fresh_enough(p, NOW + timedelta(minutes=100), 150) and not ovf.fresh_enough(p, NOW + timedelta(minutes=200), 150)
    assert not ovf.fresh_enough(os.path.join(d, "nincs.json"), NOW, 150)
    bad = dict(main, schema=99); ovf.write_json(p, bad)
    assert not ovf.fresh_enough(p, NOW + timedelta(minutes=1), 150)
ok(14, "cache: 150 percnél frissebb fájlnál nincs új lekérés; hiányzó vagy más sémájú fájlnál van")

# ---- 15. elemzés
assert ovf.parse_value(".62000") == 0.62 and ovf.parse_value(".0") == 0.0 and ovf.parse_value(None) is None and ovf.parse_value("") is None
assert ovf.parse_value("-10.186") == -10.186 and ovf.parse_value("nan") is None and ovf.parse_value("abc") is None
assert ovf.parse_day("2026-12-3") == "2026-12-03" and ovf.parse_day("2010-1-1") == "2010-01-01" and ovf.parse_day("rossz") is None
u, loc = ovf.parse_hour("2026-12-03 21:00:00.000")
assert ovf.iso(u) == "2026-12-03T20:00:00Z" and loc.hour == 21
u, _ = ovf.parse_hour("2026-07-01 12:00:00.000")
assert ovf.iso(u) == "2026-07-01T10:00:00Z"                                              # nyári időszámítás
u, _ = ovf.parse_hour("2018-06-01 00:20:00.000")
assert ovf.iso(u) == "2018-05-31T22:20:00Z"                                              # régi adat: nem egész óra
assert ovf.iso(ovf.parse_hour("2026-10-25 02:30:00.000")[0]) == "2026-10-25T00:30:00Z"  # kétértelmű óra: az első előfordulás
assert ovf.parse_hour("2026-03-29 02:30:00.000") is not None and ovf.parse_hour("nem dátum") is None
P = {"entries": [[{"statid": "a", "date": "d1", "value": "1"}], {"0": {"date": "d2", "value": None}, "1": {"date": "d3", "value": "2"}}, {"date": "d4", "statid": "b", "value": "3"}, "x"]}
assert [p[1] for p in ovf.points(P)] == ["d1", "d2", "d3", "d4"] and ovf.points({"entries": []}) == [] and ovf.points(None) == []
ok(15, "értékek (.62000, null, nan), napi és órás időformátum, nyári idő, régi nem egész óra, kétértelmű óra; mindkét válaszelrendezés")

# ---- 16. országos múltbeli összesítés
class H(FakeOvf):
    pass
hc = H()
res, herr = ovf.history(hc, NOW, from_year=2026, sleep=ns)
assert herr == [] and res["from"] == "2026-01-01" and res["stations_requested"] == 4
assert all("statid" in p and "fromdate" in p and "todate" in p for vw, p in hc.calls if vw == "getmeas")
S = res["series"]
i = S["dates"].index("2026-12-03")
assert S["drought_index"]["n"][i] == 3 and S["drought_index"]["mean"][i] == 0.53 and S["drought_index"]["median"][i] == 0.53       # A, B és a rossz koordinátájú (de érvényes mérésű) állomás; C-nek nincs adata; az ismeretlen azonosítót nem kérjük
assert S["drought_index"]["p10"][i] == 0.53 and "tájékoztató" in res["quality_note"] and "saját számítás" in res["derived_note"]
assert S["dates"] == sorted(S["dates"]) and len(S["deficit_35"]["n"]) == len(S["dates"])
assert all(n <= 3 for n in S["drought_index"]["n"]) and S["drought_index"]["n"][S["dates"].index("2026-01-05")] == 2     # január 5.: B null (5-ével osztható nap), C nincs adat
ok(16, "országos összesítés: állomásonként, explicit időszakkal; átlag/medián/percentilis és állomásszám; hiány nem kerül az átlagba")
assert ovf.percentile([1, 2, 3, 4], 0.5) == 2.5 and ovf.percentile([], 0.5) is None and ovf.percentile([5], 0.9) == 5
r, e = ovf.history(FakeOvf(error_all=True), NOW, 2026, ns)
assert r is None and e
ok(17, "percentilis; hibás API-nál a múltbeli összesítés nem készül, nincs kivétel")

# ---- 18. egyszeri feltöltés (hosszabb óraadat) darabolva
c7 = FakeOvf()
m7, o7, e7 = ovf.collect(c7, NOW, sleep=ns, hourly_days=25)
hc7 = [p for vw, p in c7.calls if vw == "getmeas" and p["varid"] == "1"]
assert len(hc7) == 3 and hc7[0]["fromdate"] == "2026-11-09" and hc7[-1]["todate"] == "2026-12-03", hc7
assert m7["daily"]["air_temp"][dd["dates"].index("2026-11-20")][ia] is not None
assert all(date.fromisoformat(p["todate"]) - date.fromisoformat(p["fromdate"]) <= timedelta(days=9) for p in hc7)
ok(18, "egyszeri feltöltés: 25 napnyi óraadat 10 napos szeletekben; az óránkénti fájl így is csak 3 napot tart")

# ---- 19. EOV-ellenőrző értékek (a független pyproj/EPSG:23700 eredményei)
REF = [((650000, 200000), (47.14412, 19.04745)), ((813782, 140397), (46.58782, 21.18483)), ((584904, 170073), (46.87170, 18.19354))]
for (y, x), (la, lo) in REF:
    a_, b_ = ovf.eov_to_wgs84(y, x)
    assert abs(a_ - la) < 2e-5 and abs(b_ - lo) < 2e-5, ((y, x), a_, b_)            # kb. 2 m
ok(19, "EOV -> WGS84: 3 ellenőrző pont a független EPSG:23700 átszámítással 2 méteren belül egyezik")
# ---- 20. HTTP-fejléc: a requests latin-1-gyel kódolja; az ékezetes (pl. ű) fejléc éles futáskor kivételt dobott (2026-12-04, első éles futás)
import glob, re as _re, os as _os
ovf.USER_AGENT.encode("latin-1")
assert ovf.USER_AGENT.isascii(), ovf.USER_AGENT
root = _os.path.join(_os.path.dirname(__file__), "..")
for f in glob.glob(_os.path.join(root, "*.py")):
    for m_ in _re.finditer(r'"User-Agent":\s*"([^"]*)"', open(f, encoding="utf-8").read()):
        m_.group(1).encode("latin-1")
ok(20, "a User-Agent fejléc ASCII, minden gyűjtőé latin-1-kódolható (az első éles futás ezen bukott)")
print("MINDEN TESZT ÁTMENT")
