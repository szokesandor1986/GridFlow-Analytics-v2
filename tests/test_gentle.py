"""A források kímélése: percenkénti fék, leállás tiltásnál és sorozatos hibánál, frissesség-ellenőrzés. Hálózat nélkül.

Futtatás: python -I tests/test_gentle.py"""
import datetime as dt
import json
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import collector as col  # noqa: E402
import freshness  # noqa: E402

fails = 0


def check(ok, name):
    global fails
    print(("  OK   " if ok else "  HIBA ") + name)
    fails += 0 if ok else 1


# ---- percenkénti fék (kitalált órával, valódi várakozás nélkül)
clock = [0.0]
slept = []


def fake_sleep(s):
    slept.append(s)
    clock[0] += s


th = col.Throttle(3, clock=lambda: clock[0], sleep=fake_sleep)
for _ in range(3):
    th.wait()
check(not slept, "a kereten belül nem vár")
th.wait()
check(slept and abs(clock[0] - 60) < 0.2, "a negyedik kérés a következő percre vár")
for _ in range(2):
    th.wait()
check(abs(clock[0] - 60) < 0.2, "az új percben ismét három fér el")


class Resp:
    def __init__(self, code):
        self.status_code = code
        self.text = ""


class HTTPError(Exception):
    def __init__(self, code):
        super().__init__("HTTP %d" % code)
        self.response = Resp(code)


class NoMatchingDataError(Exception):
    pass


class Base:
    def __init__(self, errors):
        self.errors, self.calls = list(errors), 0

    def query_load(self, zone, **kw):
        self.calls += 1
        e = self.errors.pop(0) if self.errors else None
        if e:
            raise e
        return [1]


def run(client, n):
    out = []
    for i in range(n):
        try:
            client.query_load("HU", start=i)
            out.append("ok")
        except Exception as e:  # noqa: BLE001
            out.append(e.__class__.__name__)
    return out


b = Base([HTTPError(429)])
g = col.GroupClient(b)
check(run(g, 3) == ["HTTPError", "EntsoeStopped", "EntsoeStopped"] and b.calls == 1, "429 után egyetlen kérés sem megy ki")

b = Base([HTTPError(599)] * 10)
g = col.GroupClient(b, fail_limit=3)
check(run(g, 5)[3:] == ["EntsoeStopped", "EntsoeStopped"] and b.calls == 3, "sorozatos kiszolgálóhiba után leáll")

b = Base([HTTPError(599), HTTPError(599), NoMatchingDataError(), HTTPError(599), HTTPError(599)])
g = col.GroupClient(b, fail_limit=3)
run(g, 6)
check(b.calls == 6 and g.stopped is None, "a „nincs adat” válasz és a siker nullázza a számlálót")

n = [0]


def boom429():
    n[0] += 1
    raise HTTPError(429)


try:
    col.with_retry(boom429, tries=3, wait=0)
except HTTPError:
    pass
check(n[0] == 1, "429-nél nincs újrapróbálás")

# ---- frissesség
now = dt.datetime(2026, 12, 17, 12, 0, tzinfo=dt.timezone.utc)
with tempfile.TemporaryDirectory() as tmp:
    def doc(name, stamp):
        p = os.path.join(tmp, name)
        with open(p, "w", encoding="utf-8") as f:
            json.dump({"generated_utc": stamp} if stamp else {}, f)
        return p

    check(freshness.is_fresh(doc("a", "2026-12-17T11:50:00Z"), 25, now), "10 perces fájl friss")
    check(not freshness.is_fresh(doc("b", "2026-12-17T11:00:00Z"), 25, now), "egyórás fájl nem")
    check(not freshness.is_fresh(doc("c", None), 25, now) and not freshness.is_fresh(os.path.join(tmp, "nincs"), 25, now),
          "időbélyeg vagy fájl nélkül le kell kérni")
    check(not freshness.is_fresh(doc("d", "2026-12-18T11:00:00Z"), 25, now), "jövőbeli időbélyeg nem számít frissnek")

print("%d hiba" % fails)
sys.exit(1 if fails else 0)
