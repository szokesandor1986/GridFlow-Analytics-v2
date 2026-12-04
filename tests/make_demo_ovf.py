"""Szintetikus DEMO adat az Aszály és talaj oldal előnézetéhez (demo-aszaly.json, demo-aszaly-oras.json, demo-aszaly-hist.json). NEM valós mérés.

Az ovf.py saját függvényein át készül, kitalált klienssel (tests/fake_ovf_client.py), ezért a séma pontosan megegyezik az éles fájlokéval.
Az állomások KITALÁLT helyek ("Demó állomás NN"): a magyar határon belüli rácspontok, nem valódi mérőállomások; az értékek sima képletek.
A kimenetben "demo": true és a forrás „DEMO – szintetikus adat”; az oldal ezt csak a ?demo=1 módban tölti be, és DEMO sávot mutat.

Használat:  python -I tests/make_demo_ovf.py        (a projekt mappájába írja a három demo-fájlt)
"""
import importlib.util
import json
import math
import pathlib
import re
import sys
from datetime import datetime, timedelta, timezone

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
import fake_ovf_client as F  # noqa: E402
import ovf  # noqa: E402

NOW = datetime(2026, 11, 23, 13, 0, tzinfo=timezone.utc)          # a többi demo-fájllal azonos időszak (helyi 14:00)
HIST_FROM = 2024                                                   # a demo-hist/ ENTSO-E napi tára is 2024-től van

# ---- a magyar határon belüli rácspontok (a hu-geo.json vetületével ellenőrizve)
KX, BX, KY, BY = 74.72773143, -1090.236486749, 74.72773143 * 180 / math.pi, 4249.5980873
geo = json.loads((ROOT / "hu-geo.json").read_text(encoding="utf-8"))
nums = [float(v) for v in re.findall(r"-?\d+\.?\d*", geo["zones"]["HU"])]
ring = list(zip(nums[0::2], nums[1::2]))


def project(lat, lon):
    return KX * lon + BX, BY - KY * math.log(math.tan(math.pi / 4 + lat * math.pi / 360))


def inside(x, y):
    c = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def to_eov(lat, lon):
    """WGS84 -> EOV Newton-iterációval az ovf.eov_to_wgs84 inverzére (az ovf.py csak az irányt ismeri, amire a gyűjtőnek szüksége van)."""
    y, x = 650000.0 + (lon - 19.0485) * 75000, 200000.0 + (lat - 47.1441) * 111200
    for _ in range(12):
        la, lo = ovf.eov_to_wgs84(y, x)
        ja = [(ovf.eov_to_wgs84(y + 1, x)[i] - la if i == 0 else ovf.eov_to_wgs84(y + 1, x)[1] - lo) for i in (0, 1)]
        jb = [(ovf.eov_to_wgs84(y, x + 1)[0] - la), (ovf.eov_to_wgs84(y, x + 1)[1] - lo)]
        det = ja[0] * jb[1] - ja[1] * jb[0]
        dla, dlo = lat - la, lon - lo
        y += (dla * jb[1] - dlo * jb[0]) / det
        x += (ja[0] * dlo - ja[1] * dla) / det
    return round(y), round(x)


pts = []
k = 0
for i in range(14):
    for j in range(22):
        lat, lon = 45.78 + i * 0.27 + (0.05 if j % 2 else -0.04) * (1 if (i + j) % 3 else -1), 16.15 + j * 0.31 + (0.06 if i % 2 else -0.05)
        px, py = project(lat, lon)
        if inside(px, py) and 45.75 < lat < 48.55:
            pts.append((lat, lon))
pts = pts[::2][:44]                                                   # ~44 jól elosztott pont
STATIONS = []
for n, (lat, lon) in enumerate(pts, 1):
    ey, ex = to_eov(lat, lon)
    STATIONS.append((f"DEMO-{n:02d}", f"Demó állomás {n:02d}", f"{ex}.000000", f"{ey}.000000"))
NO_DATA, STALE, SLOW = STATIONS[-1][0], STATIONS[3][0], STATIONS[7][0]   # nincs adata / két napja nem küldött / csak 6 óránként küld
IDS = [s[0] for s in STATIONS]
sidx = {sid: n for n, sid in enumerate(IDS)}


def wet(sid):          # állomásonkénti állandó "nedvesebb/szárazabb" jelleg (-1..1)
    return math.sin(sidx[sid] * 1.7 + 0.4)


def demo_value(sid, varid, when):
    if sid == NO_DATA:
        return None
    if sid == STALE and when >= datetime(2026, 11, 21, 14, 0):
        return None
    if sid == SLOW and when.hour % 6 != 0:
        return None
    doy = when.timetuple().tm_yday + when.hour / 24
    season = math.cos((doy - 200) / 365 * 2 * math.pi)                  # nyár +1, tél −1
    day_cycle = math.sin((when.hour - 9) / 24 * 2 * math.pi)
    w = wet(sid)
    lat_off = (sidx[sid] % 5 - 2) * 0.25
    if varid == 1:
        v = 10.5 + 12 * season + 3.2 * day_cycle + lat_off + 2.5 * math.sin(doy * 0.9)
    elif varid in (2, 3, 4, 5, 6, 7):
        d = (varid - 1) * 10
        v = 10.8 + 9 * season * math.exp(-d / 60) + 1.4 * day_cycle * math.exp(-d / 18) + lat_off
    elif varid in (8, 9, 10, 11, 12, 13):
        d = (varid - 7) * 12
        v = 29 + 5 * w - 4 * season * math.exp(-d / 90) + 2.0 * math.sin(doy * 0.35 + varid) + (varid - 8) * 0.9 + 0.6 * day_cycle * math.exp(-d / 12)
        v = max(6.0, min(48.0, v))
    elif varid == 14:
        v = 78 - 10 * season - 12 * day_cycle + 6 * math.sin(doy * 0.7)
        v = max(25.0, min(100.0, v))
    elif varid == 15:
        v = 0.0
        if math.sin(doy * 2.1 + sidx[sid]) > 0.82:
            v = round(0.2 + 1.8 * (math.sin(doy * 5.3 + sidx[sid]) + 1) / 2, 1)
        return f"{v:.1f}"
    else:
        return None
    return f"{v:.2f}"


def demo_daily(vid, d, sid=None):
    if sid == NO_DATA:
        return None
    doy = d.timetuple().tm_yday
    season = math.cos((doy - 200) / 365 * 2 * math.pi)
    w = wet(sid) if sid in sidx else 0.0
    idx = max(0.0, min(1.0, 0.52 + 0.30 * season - 0.18 * w + 0.07 * math.sin(doy * 0.21)))       # 0 = nincs aszály-jel, 1 = erős (a jelentés az OVF közlése szerint)
    if vid == 16:
        x = f"{idx:.5f}"
        return x[1:] if x.startswith("0.") else x
    scale = 35 if vid == 17 else 80
    return f"{-(idx * scale * 0.9) + 2.0 * math.sin(doy * 0.5):.3f}"


F.STATIONS = STATIONS
F.value_for = demo_value
F.daily_value = demo_daily
now_local = datetime(2026, 11, 23, 14, 0)

# ---- fő fájl és óránkénti fájl (90 napnyi óraadatból a napi átlagok/összegek is megvannak)
cl = F.FakeOvf(now_local=now_local, ids=IDS)
main, ora, errs = ovf.collect(cl, NOW, sleep=lambda s: None, hourly_days=90)
assert main is not None, errs
for obj, name in ((main, "demo-aszaly.json"), (ora, "demo-aszaly-oras.json")):
    obj["demo"] = True
    obj["source"] = "DEMO – szintetikus adat, nem valós mérés (az OVF Aszálymonitoring adatainak szerkezetét utánzó, kitalált értékek)"
    ovf.write_json(str(ROOT / name), obj)

# ---- országos múltbeli összesítés (2024-től, a demo ENTSO-E tárral azonos időszak)
hist, herr = ovf.history(F.FakeOvf(now_local=now_local, ids=IDS), NOW, HIST_FROM, sleep=lambda s: None)
assert hist is not None, herr
hist["demo"] = True
hist["source"] = "DEMO – szintetikus adat, nem valós mérés"
ovf.write_json(str(ROOT / "demo-aszaly-hist.json"), hist)
print(f"demo-aszaly: {main['quality']['stations_used']} állomás, {len(main['variables'])} paraméter | hibák {errs} | múlt {len(hist['series']['dates'])} nap | hibák {herr}")
print("jegyzetek:", main["quality"]["notes"])
