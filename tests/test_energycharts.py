"""Energy-Charts beépített teljesítmény (energycharts.py): v2 és v1 válasz, hiány-kezelés, tartalék, hiba. Hálózat nélkül.
Futtatás:  python -I tests/test_energycharts.py"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import energycharts as ec  # noqa: E402

CHECKS = 0


def check(c, m):
    global CHECKS
    CHECKS += 1
    assert c, m


V2 = {"unit": "GW", "resolution": "P1M", "license": "CC BY 4.0",
      "series": [{"id": "solar", "name": "Solar"}, {"id": "wind", "name": "Wind onshore"}, {"id": "empty", "name": "Geothermal"}],
      "data": [{"timestamp": "2024-01-01T00:00+01:00", "values": {"solar": 4.1, "wind": 0.32, "empty": None}},
               {"timestamp": "2024-02-01T00:00+01:00", "values": {"solar": 4.2, "wind": None, "empty": None}}]}
V1 = {"time": ["01.2024", "02.2024"], "production_types": [{"name": "Solar", "data": [4100.0, None]}, {"name": "Nuclear", "data": [2000, 2000]}], "unit": "MW"}


class Fake:
    def __init__(self, routes):
        self.routes, self.calls = routes, []

    def get(self, url, params=None, headers=None, timeout=0):
        self.calls.append((url, (params or {}).get("time_step")))
        r = self.routes.get(url.replace(ec.BASE, ""))
        if isinstance(r, Exception):
            raise r
        if r is None:
            e = RuntimeError("HTTP 404"); e.status_code = 404; raise e
        return r


class NoWait:
    def wait(self):
        pass


def test_parse():
    p = ec.parse(V2, "monthly")
    check(p["periods"] == ["2024-01", "2024-02"] and p["unit"] == "GW", "v2: időszakok és a közölt egység")
    s = {x["id"]: x for x in p["series"]}
    check(s["solar"]["values"] == [4.1, 4.2] and s["wind"]["values"] == [0.32, None], "v2: a hiány null, nem nulla")
    check([x["id"] for x in ec.usable(p["series"])] == ["solar", "wind"], "a csupa-null típus kimarad")
    q = ec.parse(V1, "monthly")
    check(q["periods"] == ["2024-01", "2024-02"] and q["series"][0]["values"] == [4100.0, None] and q["unit"] == "MW", "v1: oszlopos alak")
    check(ec.period_label("2024", "yearly") == "2024" and ec.period_label("2024-03-01T00:00+01:00", "yearly") == "2024", "éves címke")
    check(ec.period_label("???", "monthly") is None and ec.parse({}, "monthly")["series"] == [], "ismeretlen alak: üres, nem találgat")
    check(ec.num("x") is None and ec.num(None) is None and ec.num(0) == 0.0, "a nulla érvényes érték, a szöveg hiány")


def test_collect():
    f = Fake({"/v2/installed_power": V2})
    o = ec.collect(f, throttle=NoWait())
    check(o["time_step"] == "monthly" and len(o["series"]) == 2 and o["unit"] == "GW" and not o["errors"], "v2 havi lekérés")
    check(len(f.calls) == 1, "egy kérés elég (2 kérés/perc korlát)")
    f = Fake({"/installed_power": V1})
    o = ec.collect(f, throttle=NoWait())
    check(o["series"] and o["errors"] and o["time_step"] == "monthly", "v2 hiba esetén v1 tartalék, a hiba jelezve")
    f = Fake({})
    o = ec.collect(f, throttle=NoWait())
    check(o["series"] == [] and o["time_step"] is None and o["errors"], "ha minden hibás: üres kimenet, nincs kitalált adat")
    e = RuntimeError("HTTP 429"); e.status_code = 429; e.retry_after = 3
    waits = []
    f = Fake({"/v2/installed_power": e})
    ec.collect(f, throttle=NoWait(), sleep=waits.append)
    check(waits and waits[0] == 3, "429: a Retry-After fejléc szerint vár")


if __name__ == "__main__":
    test_parse()
    test_collect()
    print(f"test_energycharts: {CHECKS} ellenőrzés OK")
