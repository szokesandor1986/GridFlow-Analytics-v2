#!/usr/bin/env python3
"""Rácsos időjárási adat az Időjárás térképekhez (szél, csapadék, napsugárzás, felhőzet, hőmérséklet). Kimenet: wxgrid.json.

Forrás: Open-Meteo Forecast API (https://open-meteo.com/), kulcs nélkül. Egy szabályos szélesség-hosszúság rács (kb. 45 km-es lépés)
óránkénti értékei: az elmúlt nap (a modellek legutóbbi elemzései) és a következő három nap előrejelzése, UTC idővel.
A térkép a rácspontok közt kétvonalas (bilineáris) interpolációval számol, a szélrészecskék is ebből mozognak.

Tömör formátum (a fájl kicsi maradjon): minden változó egész számokra skálázva, időlépésenként egy lista a rácspontokról
(sorfolytonos, északról délre, nyugatról keletre: index = sor * nx + oszlop). A skála a vars.<név>.scale mezőben van (érték = szám / skála).

Licenc: az adat CC BY 4.0, forrásmegjelölés: Open-Meteo.com (az oldalon szerepel). Az ingyenes API csak NEM KERESKEDELMI célra használható.

Futtatás:  python wxgrid.py --out wxgrid.json
Hiba esetén a meglévő wxgrid.json változatlan marad (a futás nem akasztja meg a közzétételt)."""
import argparse
import json
import math
import os
import sys
from datetime import datetime, timezone

API = "https://api.open-meteo.com/v1/forecast"
# név -> (egység, skála): az érték = egész / skála
VARS = {
    "temperature_2m": ("°C", 10),
    "wind_speed_10m": ("m/s", 10),
    "wind_direction_10m": ("°", 1),
    "wind_speed_120m": ("m/s", 10),
    "precipitation": ("mm/óra", 10),
    "shortwave_radiation": ("W/m²", 1),
    "cloud_cover": ("%", 1),
}
# a rács: Magyarország és a környező országok (a szél- és csapadékmező a határokon túl is látszik)
LAT0, LAT1, DLAT = 49.0, 45.4, 0.4          # északról délre
LON0, LON1, DLON = 15.6, 23.4, 0.6          # nyugatról keletre
NY = int(round((LAT0 - LAT1) / DLAT)) + 1
NX = int(round((LON1 - LON0) / DLON)) + 1


def grid_points():
    """[(lat, lon)] sorfolytonosan: index = sor * NX + oszlop."""
    return [(round(LAT0 - r * DLAT, 3), round(LON0 + c * DLON, 3)) for r in range(NY) for c in range(NX)]


class Http:
    """get(url, params) -> kiértékelt JSON; hibára kivétel."""

    def get(self, url, params=None, timeout=90):
        import requests
        r = requests.get(url, params=params, timeout=timeout, headers={"User-Agent": "GridFlow-Analytics (nem kereskedelmi)"})
        if r.status_code >= 400:
            raise RuntimeError(f"HTTP {r.status_code}: {r.text[:160]}")
        return r.json()


def _iso(t):
    if isinstance(t, (int, float)):
        return datetime.fromtimestamp(int(t), tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    d = datetime.fromisoformat(str(t).replace("Z", "+00:00"))
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fetch(http, pts=None, past_days=1, forecast_days=3):
    pts = pts or grid_points()
    params = {
        "latitude": ",".join(f"{p[0]:.2f}" for p in pts),
        "longitude": ",".join(f"{p[1]:.2f}" for p in pts),
        "hourly": ",".join(VARS),
        "past_days": past_days,
        "forecast_days": forecast_days,
        "timezone": "UTC",
        "timeformat": "unixtime",
        "wind_speed_unit": "ms",
    }
    js = http.get(API, params)
    if isinstance(js, dict) and js.get("error"):
        raise RuntimeError(str(js.get("reason", "ismeretlen hiba")))
    items = js if isinstance(js, list) else [js]
    if len(items) != len(pts):
        raise RuntimeError(f"{len(pts)} pontból {len(items)} válasz érkezett")
    return items


def _q(v, scale):
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return int(round(f * scale))


def build(items, pts=None, now=None):
    pts = pts or grid_points()
    now = now or datetime.now(timezone.utc)
    ts = [_iso(t) for t in items[0]["hourly"]["time"]]
    errors, ok = [], [True] * len(items)
    for i, it in enumerate(items):
        if [_iso(t) for t in (it.get("hourly") or {}).get("time", [])] != ts:
            errors.append(f"pont {i}: eltérő időrács")
            ok[i] = False
    if sum(ok) < 0.9 * len(items):
        raise RuntimeError("a rácspontok több mint 10%-a hibás: " + "; ".join(errors[:3]))
    data = {}
    for k, (_u, sc) in VARS.items():
        rows = []
        for ti in range(len(ts)):
            row = []
            for it, good in zip(items, ok):
                arr = (it.get("hourly") or {}).get(k) if good else None
                row.append(_q(arr[ti], sc) if arr is not None and ti < len(arr) else None)
            rows.append(row)
        data[k] = rows
    return {
        "schema": 1,
        "generated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "Open-Meteo.com",
        "license": "CC BY 4.0 (nem kereskedelmi használat)",
        "demo": False,
        "grid": {"lat0": LAT0, "lon0": LON0, "dlat": DLAT, "dlon": DLON, "ny": NY, "nx": NX},
        "ts": ts,
        "vars": {k: {"unit": u, "scale": sc} for k, (u, sc) in VARS.items()},
        "data": data,
        "errors": errors,
    }


def collect(http, now=None, past_days=1, forecast_days=3):
    pts = grid_points()
    return build(fetch(http, pts, past_days, forecast_days), pts, now)


def main(argv=None, http=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="wxgrid.json")
    a = ap.parse_args(argv)
    try:
        doc = collect(http or Http())
    except Exception as e:      # noqa: BLE001 – a közzététel ne álljon meg
        print("Rácsos időjárás: hiba, a meglévő fájl marad:", e, file=sys.stderr)
        return 0
    tmp = a.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, a.out)
    print("wxgrid.json: %d pont, %d óra, %d bájt" % (NY * NX, len(doc["ts"]), os.path.getsize(a.out)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
