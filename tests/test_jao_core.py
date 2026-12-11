"""A JAO Core éles gyűjtő tesztje: kitalált klienssel, hálózat nélkül."""
import sys
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import jao

NOW = datetime(2026, 12, 11, 18, 25, tzinfo=timezone.utc)


def row(i, tso, name, presolved, fmax=1000, ram=500, cont=None, **kw):
    r = {"id": i, "dateTimeUtc": "2026-12-11T18:00:00Z", "tso": tso, "cneName": name, "cneEic": "x", "substationFrom": "A", "substationTo": "B",
         "elementType": "Line", "fmaxType": "FIXED", "hubFrom": "HU", "hubTo": "HU", "direction": "DIRECT", "contName": cont, "contTso": "MAVIR" if cont else None,
         "presolved": presolved, "u": 380, "imax": 1500, "fmax": fmax, "frm": 100, "fcore": 200, "fref": 300, "fall": 0, "fuaf": 0, "amr": 50, "cva": 0,
         "iva": 0, "fltn": 0, "ram": ram, "minRamFactor": 70, "justification": "", "ptdf_HU": -0.1234567, "ptdf_AT": 0.05, "ptdf_DE_NO2_BigHub": 9}
    r.update(kw)
    return r


class H:
    def __init__(s, fc_rows=None, fail=None, empty_hours=0):
        s.calls, s.fail, s.fc_rows, s.empty = [], fail or {}, fc_rows, empty_hours

    def get(s, url, params=None, headers=None, timeout=1):
        k = url.rsplit("/", 1)[-1]
        s.calls.append((k, params))
        st = s.fail.get(k)
        if st:
            e = RuntimeError(f"HTTP {st}"); e.status_code = st; e.retry_after = 1; raise e
        if k == "netPos":
            if getattr(s, "max_ahead", None) is not None:
                end = datetime.strptime(params["ToUtc"], "%Y-%m-%dT%H:%M:%S.000Z").replace(tzinfo=timezone.utc)
                if (end - NOW).total_seconds() / 3600 > s.max_ahead:
                    e = RuntimeError("HTTP 400"); e.status_code = 400; raise e
            if getattr(s, "np_rows", None) is not None:
                return {"data": s.np_rows, "rejected": False}
            return {"data": [{"dateTimeUtc": "2026-12-11T19:00:00Z", "hub_HU": -900.5, "hub_AT": 100, "hub_DE_NO2_BigHub": 5},
                             {"dateTimeUtc": "2026-12-11T18:00:00Z", "hub_HU": -1000, "hub_AT": 200}], "rejected": False}
        if k == "maxExchanges":
            return {"data": [{"dateTimeUtc": "2026-12-11T18:00:00Z", "border_AT_HU": 3020, "border_HU_AT": 3585, "border_SK_HU": 4674, "border_HU_SK": 5224, "border_BE_HU": 1}], "rejected": False}
        if k == "finalComputation":
            n = sum(1 for c in s.calls if c[0] == "finalComputation")
            if n <= s.empty:
                return {"data": [], "totalRows": 0, "rejected": False}
            rows = s.fc_rows if s.fc_rows is not None else [row(1, "MAVIR", "Gonyu - Gyor", True, 1718, 1046, "Levice - God"), row(2, "MAVIR", "Paks - X", False),
                                                          row(3, "APG", "Fremd", True, 900, 100)]
            return {"data": rows, "totalRows": 19278, "lastModifiedOn": "2026-12-10T08:47:29Z", "rejected": False}
        raise AssertionError(k)


ns = lambda s: None

h = H()
res, err = jao.collect(h, now=NOW, sleep=ns)
assert res and err == [] and res["mtu"] == "2026-12-11T18:00:00Z", res and res["mtu"]
assert [c[0] for c in h.calls] == ["netPos", "finalComputation", "maxExchanges"]
assert res["counts"] == {"total": 19278, "presolved": 2, "mavir": 2, "mavir_presolved": 1}, res["counts"]
assert [c["cneName"] for c in res["cnec"]] == ["Gonyu - Gyor", "Fremd"]
assert res["cnec"][0]["ptdf"]["HU"] == -0.1235 and "DE_NO2_BigHub" not in res["cnec"][0]["ptdf"] and "ptdf_HU" not in res["cnec"][0]
assert res["net_pos"]["hours"] == ["2026-12-11T18:00:00Z", "2026-12-11T19:00:00Z"] and res["net_pos"]["hubs"]["HU"] == [-1000, -900.5]
assert res["net_pos"]["hubs"]["SK"] == [None, None] and res["bex"] == {"AT>HU": 3020, "HU>AT": 3585, "SK>HU": 4674, "HU>SK": 5224}
print("1 OK  három kérés, csak a presolved sorok, mezők, PTDF-kerekítés, nettó pozíció, MaxBex")

h = H(empty_hours=2)
res, err = jao.collect(h, now=NOW, sleep=ns)
assert res and res["mtu"] == "2026-12-11T16:00:00Z" and sum(1 for c in h.calls if c[0] == "finalComputation") == 3
print("2 OK  üres óra: két órával korábbit vesz")

h = H(empty_hours=9)
res, err = jao.collect(h, now=NOW, sleep=ns)
assert res is None and any("nincs adat" in e for e in err) and sum(1 for c in h.calls if c[0] == "finalComputation") == 4
print("3 OK  négy üres óra után nem ír felül")

prev = {"mtu": "2026-12-11T18:00:00Z", "cnec": [{"x": 1}], "net_pos": {"hours": ["2026-12-11T18:00:00Z"], "hubs": {"HU": [-1]}}}
h = H()
res, err = jao.collect(h, now=NOW, prev=prev, sleep=ns)
assert res is None and h.calls == []
print("4 OK  ugyanarra az órára már van fájl: nincs kérés")

h = H(fail={"netPos": 404})
res, err = jao.collect(h, now=NOW, sleep=ns)
assert res and res["net_pos"] is None and res["cnec"] and err
print("5 OK  a nettó pozíció hibája nem viszi el a CNEC-részt")

h = H(fail={"maxExchanges": 404})
res, err = jao.collect(h, now=NOW, sleep=ns)
assert res and res["bex"] is None and res["cnec"]
print("6 OK  a MaxBex hibája nem viszi el a CNEC-részt")

h = H(fail={"finalComputation": 404})
res, err = jao.collect(h, now=NOW, sleep=ns)
assert res is None and err
print("7 OK  a finalComputation hibájánál nem ír felül")

# a RAM-azonosság a nyers sorokon (a frontend ezt mutatja lépésenként): RAM = Fmax - FRM - F0 + AMR - Fltn - CVA - IVA
r = row(9, "MAVIR", "Levice - God", True, 1503, 959)
r.update(frm=150, fcore=571, amr=181, fltn=4, cva=0, iva=0)
assert r["fmax"] - r["frm"] - r["fcore"] + r["amr"] - r["fltn"] - r["cva"] - r["iva"] == r["ram"]
print("8 OK  a RAM-azonosság a valódi mintasoron")
# a JAO netPos adata 15 perces: az óra értéke a negyedórák átlaga; a hiányzó negyedóra nem nulla
h = H()
h.np_rows = [{"dateTimeUtc": "2026-12-11T18:00:00Z", "hub_HU": -1000}, {"dateTimeUtc": "2026-12-11T18:15:00Z", "hub_HU": -1200},
             {"dateTimeUtc": "2026-12-11T18:30:00Z", "hub_HU": None}, {"dateTimeUtc": "2026-12-11T18:45:00Z", "hub_HU": -800},
             {"dateTimeUtc": "2026-12-11T19:00:00Z", "hub_AT": 5}]
res, err = jao.collect(h, now=NOW, sleep=ns)
assert res["net_pos"]["hours"] == ["2026-12-11T18:00:00Z", "2026-12-11T19:00:00Z"], res["net_pos"]["hours"]
assert res["net_pos"]["hubs"]["HU"] == [-1000.0, None] and res["net_pos"]["hubs"]["AT"] == [None, 5.0], res["net_pos"]["hubs"]
print("9 OK  15 perces netPos: óránkénti átlag, a hiányzó érték nem nulla")

# a JAO 400-zal válaszol, ha a ToUtc túl messze van előre: szűkülő ablakkal újrapróbálja, és nem jelent hibát, ha az egyik sikerül
h = H(); h.max_ahead = 12
res, err = jao.collect(h, now=NOW, sleep=ns)
assert res and res["net_pos"] and err == [], err
asks = [c[1]["ToUtc"] for c in h.calls if c[0] == "netPos"]
assert len(asks) == 2 and asks[0] > asks[1], asks
print("10 OK  a túl távoli ToUtc 400-át szűkülő ablak követi")
# a CNEC-rész megvan, a nettó pozíció hiányzik: csak a netPos-t kérjük, a finalComputation-t nem
prev2 = {"mtu": "2026-12-11T18:00:00Z", "cnec": [{"x": 1}], "net_pos": None, "bex": {"AT>HU": 1}, "errors": ["netPos: HTTP 400"]}
h = H()
res, err = jao.collect(h, now=NOW, prev=prev2, sleep=ns)
assert [c[0] for c in h.calls] == ["netPos"] and res and res["net_pos"] and res["cnec"] == [{"x": 1}] and res["bex"] == {"AT>HU": 1} and res["errors"] == [], (h.calls, res)
h = H(fail={"netPos": 404})
res, err = jao.collect(h, now=NOW, prev=prev2, sleep=ns)
assert res is None and [c[0] for c in h.calls] == ["netPos", "netPos", "netPos"] and err
print("11 OK  hiányzó nettó pozíciónál csak a netPos-t kéri újra")
print("MINDEN TESZT ÁTMENT")
