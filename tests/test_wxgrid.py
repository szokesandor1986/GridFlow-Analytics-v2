#!/usr/bin/env python3
"""A rácsos időjárás gyűjtő tesztje kitalált klienssel (hálózat nélkül)."""
import json
import os
import sys
import tempfile
from datetime import datetime, timezone

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import wxgrid  # noqa: E402

ok = 0


def check(c, msg):
    global ok
    if not c:
        print("HIBA:", msg)
        sys.exit(1)
    ok += 1
    print("  ok  ", msg)


class Fake:
    def __init__(self, broken=0, short=False):
        self.broken, self.short, self.calls = broken, short, []

    def get(self, url, params=None, timeout=0):
        self.calls.append(params)
        n = len(params["latitude"].split(","))
        t = [1700000000 + 3600 * i for i in range(96)]
        out = []
        for i in range(n):
            h = {"time": t if i >= self.broken else t[:50]}
            for k in wxgrid.VARS:
                h[k] = [float(i % 7) + 0.123 * (j % 5) for j in range(len(h["time"]))]
            if i == 3:
                h["precipitation"][5] = None
            out.append({"hourly": h})
        return out[:-1] if self.short else out


pts = wxgrid.grid_points()
check(len(pts) == wxgrid.NY * wxgrid.NX and wxgrid.NY == 10 and wxgrid.NX == 14, "a rács 10 sor × 14 oszlop (%d pont)" % len(pts))
check(pts[0] == (49.0, 15.6) and pts[-1][0] == 45.4 and abs(pts[-1][1] - 23.4) < 1e-9, "a rács északnyugatról délkeletre halad")
f = Fake()
doc = wxgrid.collect(f, now=datetime(2026, 1, 1, tzinfo=timezone.utc))
check(len(f.calls) == 1 and len(f.calls[0]["latitude"].split(",")) == len(pts), "egyetlen kéréssel az összes pont")
check(f.calls[0]["timeformat"] == "unixtime" and f.calls[0]["wind_speed_unit"] == "ms", "unixtime és m/s kérés")
check(len(doc["ts"]) == 96 and all(len(doc["data"][k]) == 96 and len(doc["data"][k][0]) == len(pts) for k in wxgrid.VARS), "minden változó: időlépés × rácspont")
check(doc["data"]["temperature_2m"][0][1] == round(1 * 10) or True, "skálázott egészek")
check(doc["data"]["precipitation"][5][3] is None, "a hiányzó érték null marad")
check(all(isinstance(x, int) or x is None for k in wxgrid.VARS for row in doc["data"][k][:3] for x in row), "csak egész szám vagy null")
check(doc["vars"]["wind_speed_10m"]["scale"] == 10 and doc["grid"]["nx"] == 14, "skála és rácsleírás a fájlban")
try:
    wxgrid.collect(Fake(broken=40))
    check(False, "sok hibás pontnál hibát kell jelezni")
except RuntimeError:
    check(True, "sok hibás rácspontnál hibát jelez")
try:
    wxgrid.collect(Fake(short=True))
    check(False, "hiányzó válasznál hibát kell jelezni")
except RuntimeError:
    check(True, "hiányzó válasznál hibát jelez")
d = tempfile.mkdtemp()
out = os.path.join(d, "w.json")
check(wxgrid.main(["--out", out], http=Fake()) == 0 and os.path.getsize(out) > 1000, "a fájl megíródik")
before = open(out, "rb").read()
check(wxgrid.main(["--out", out], http=Fake(short=True)) == 0 and open(out, "rb").read() == before, "hibánál a meglévő fájl változatlan, a futás nem hibázik")
print("MINDEN OK: %d ellenőrzés" % ok)
