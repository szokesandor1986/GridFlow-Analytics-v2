#!/usr/bin/env python3
"""Szintetikus (demó) rácsos időjárás: demo-wxgrid.json. Nem valós mérés vagy előrejelzés; csak a térkép működését mutatja.
Egy nyugat felől keletre vonuló, ciklonszerű rendszer: forgó szélmező, mögötte csapadéksáv, felhőzet, napi menetű sugárzás és hőmérséklet."""
import json
import math
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import wxgrid  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))


def solar_elev(lat, lon, t):
    """Egyszerű napmagasság (fok) novemberi deklinációval."""
    doy = t.timetuple().tm_yday
    decl = math.radians(-23.44 * math.cos(math.radians(360 / 365 * (doy + 10))))
    h = (t.hour + t.minute / 60 + lon / 15 - 12) * 15
    la = math.radians(lat)
    s = math.sin(la) * math.sin(decl) + math.cos(la) * math.cos(decl) * math.cos(math.radians(h))
    return math.degrees(math.asin(max(-1, min(1, s))))


def main():
    now = datetime(2026, 11, 23, 12, 0, tzinfo=timezone.utc)
    t0 = now - timedelta(hours=24)
    ts = [t0 + timedelta(hours=i) for i in range(96)]
    pts = wxgrid.grid_points()
    data = {k: [] for k in wxgrid.VARS}
    for i, t in enumerate(ts):
        # a ciklon középpontja: nyugatról keletre halad, kissé északra
        cx = 12.0 + 0.32 * i
        cy = 48.4 - 0.012 * i
        rows = {k: [] for k in wxgrid.VARS}
        for lat, lon in pts:
            dx, dy = (lon - cx) * 0.68, (lat - cy)
            r = math.hypot(dx, dy) + 1e-6
            # ciklon: az óramutatóval ellentétes forgás + nyugati alapáramlás
            ang = math.atan2(dy, dx)
            sp = 3.5 + 11 * math.exp(-((r - 2.2) ** 2) / 3.0)
            u = -math.sin(ang) * sp * 0.9 + 4.0
            v = math.cos(ang) * sp * 0.9 + 0.6 * math.sin(lon * 0.7 + i * 0.05)
            speed = math.hypot(u, v)
            direction = (math.degrees(math.atan2(-u, -v)) + 360) % 360        # honnan fúj (meteorológiai)
            front = math.exp(-((dx + 0.6) ** 2 + (dy * 0.9) ** 2) / 1.1)      # a front a középponttól keletre
            band = math.exp(-(((lon - cx) * 0.68 - 0.9 - 0.35 * (lat - 47)) ** 2) / 0.25) * math.exp(-((lat - cy + 2.2) ** 2) / 9)
            precip = max(0.0, 5.5 * band + 1.2 * front - 0.4)
            cloud = max(0, min(100, 18 + 70 * front + 60 * band + 14 * math.sin(lat * 3 + i * 0.1)))
            elev = solar_elev(lat, lon, t)
            clear = max(0.0, 1050 * math.sin(math.radians(max(elev, 0))) ** 1.15)
            rad = clear * (1 - 0.78 * (cloud / 100) ** 2.2)
            temp = 5.5 - (lat - 47) * 1.1 + 3.2 * math.sin(math.radians((t.hour + lon / 15 - 9) * 15)) - 0.02 * cloud - 0.6 * (speed - 6) / 6
            rows["temperature_2m"].append(round(temp * 10))
            rows["wind_speed_10m"].append(round(speed * 10 * 0.62))
            rows["wind_direction_10m"].append(round(direction) % 360)
            rows["wind_speed_120m"].append(round(speed * 10 * 1.05))
            rows["precipitation"].append(round(precip * 10))
            rows["shortwave_radiation"].append(round(rad))
            rows["cloud_cover"].append(round(cloud))
        for k in wxgrid.VARS:
            data[k].append(rows[k])
    doc = {
        "schema": 1,
        "generated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "DEMO – szintetikus adat, nem valós időjárás",
        "license": "CC BY 4.0 (nem kereskedelmi használat)",
        "demo": True,
        "grid": {"lat0": wxgrid.LAT0, "lon0": wxgrid.LON0, "dlat": wxgrid.DLAT, "dlon": wxgrid.DLON, "ny": wxgrid.NY, "nx": wxgrid.NX},
        "ts": [t.strftime("%Y-%m-%dT%H:%M:%SZ") for t in ts],
        "vars": {k: {"unit": u, "scale": sc} for k, (u, sc) in wxgrid.VARS.items()},
        "data": data,
        "errors": [],
    }
    out = os.path.join(HERE, "..", "demo-wxgrid.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    print("demo-wxgrid.json:", os.path.getsize(out), "bájt")


if __name__ == "__main__":
    main()
