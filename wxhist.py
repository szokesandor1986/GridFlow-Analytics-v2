#!/usr/bin/env python3
"""Időjárási múlt-adattár az Időjárás–energia összefüggésekhez. Kimenet: wx/ mappa.

Forrás: Open-Meteo Historical Weather API (https://archive-api.open-meteo.com/v1/archive), kulcs nélkül.
  Az adat modell-újraelemzés (ERA5-alapú; a "models" paramétert nem adjuk meg, az alapértelmezett "best match" érvényes),
  NEM mérés: a címkéje ezért BECSÜLT, nem MÉRT. Felbontása kb. 10-25 km, 5 napos késéssel frissül.
  Az archív API 100 m-es szelet ad (a 120 m-es csak az előrejelzésben van), ezért a szél itt végig 100 m-es.
Licenc: CC BY 4.0, "Weather data by Open-Meteo.com"; az ERA5-höz: "Generated using Copernicus Climate Change Service information".
  Az ingyenes használat csak NEM KERESKEDELMI célra jogosít fel (üzleti felhasználáshoz az Open-Meteo előfizetése kell).

Országos érték = a hat magyar hely (weather.PLACES, csoport "hu") egyszerű átlaga, legalább MIN_PLACES helyből. Ez közelítés:
a szélerőművek és a napelemparkok tényleges helyei nincsenek benne (az erőmű-nyilvántartásban szélerőmű még nincs), a hőmérséklet nincs
népességgel súlyozva. A hiányzó érték null, soha nem nulla.

Elrendezés:  wx/manifest.json   a tár indexe (évek, lefedettség, fájlonkénti hash)
             wx/h/{ÉV}.json     óránkénti partíció (UTC rács; az év a budapesti naptári év), mint a hist/h/ partíciók

Futtatás:  python wxhist.py --root wx --from-year 2019         visszatöltés (a hiányzó évek + a folyó év)
           python wxhist.py --root wx --update-days 20         frissítés: az utolsó 20 nap (az újraelemzés utólag javul)
"""
import argparse
import hashlib
import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

import hist_store as hs
import weather

API = "https://archive-api.open-meteo.com/v1/archive"
SCHEMA = 1
MIN_PLACES = 4                                   # egy órát legalább ennyi helyből számolunk
VARS = {"temperature_2m": "temp", "wind_speed_100m": "wind100", "shortwave_radiation": "ghi", "cloud_cover": "cloud"}
UNITS = {"temp": "°C", "wind100": "m/s", "ghi": "W/m²", "cloud": "%"}
LABELS = {"temp": "Hőmérséklet (2 m)", "wind100": "Szélsebesség (100 m)", "ghi": "Globális sugárzás", "cloud": "Felhőzet"}
SOURCE = "Open-Meteo Historical Weather API (ERA5-alapú újraelemzés), a hat magyar hely átlaga"
LICENSE = "CC BY 4.0 – Weather data by Open-Meteo.com; Generated using Copernicus Climate Change Service information; nem kereskedelmi használat"
DELAY_DAYS = 5                                   # az ERA5 kb. ennyit késik


def places():
    return [p for p in weather.PLACES if p[3] == "hu"]


def fetch_place(http, place, start, end):
    """Egy hely óránkénti idősorai [start, end] (YYYY-MM-DD, UTC napok) között -> DataFrame (UTC index, oszlopok: temp, wind100, ghi, cloud)."""
    params = {"latitude": place[4], "longitude": place[5], "start_date": start, "end_date": end,
              "hourly": ",".join(VARS), "timezone": "GMT", "timeformat": "unixtime", "wind_speed_unit": "ms"}
    js = http.get(API, params)
    h = js.get("hourly") or {}
    t = h.get("time")
    if not t:
        raise RuntimeError("az Open-Meteo válaszában nincs hourly.time")
    idx = pd.to_datetime(pd.Series(t, dtype="int64"), unit="s", utc=True)
    cols = {}
    for api_name, name in VARS.items():
        v = h.get(api_name)
        cols[name] = pd.to_numeric(pd.Series(v if v is not None else [None] * len(t)), errors="coerce").to_numpy(dtype=float)
    return pd.DataFrame(cols, index=pd.DatetimeIndex(idx))


def national(frames):
    """A helyek óránkénti egyszerű átlaga; ahol kevesebb mint MIN_PLACES hely ad értéket, ott null."""
    if not frames:
        return None
    out = {}
    for name in VARS.values():
        m = pd.concat([f[name].rename(i) for i, f in enumerate(frames)], axis=1)
        mean = m.mean(axis=1, skipna=True)
        mean[m.notna().sum(axis=1) < MIN_PLACES] = np.nan
        out[name] = mean
    return pd.DataFrame(out)


def fetch_range(http, start, end, sleep=0.0, log=print):
    """Az összes magyar hely lekérése [start, end] napokra, országos átlaggal. Egy hely hibája nem állítja meg a futást."""
    frames, errors = [], []
    for p in places():
        try:
            frames.append(fetch_place(http, p, start, end))
        except Exception as e:  # noqa: BLE001 - a hibát naplózzuk, a többi helyet folytatjuk
            errors.append("%s: %s" % (p[0], str(e)[:140]))
            log("  hiba (%s): %s" % (p[0], str(e)[:140]))
        if sleep:
            time.sleep(sleep)
    return national(frames), errors


def part_path(root, year):
    return os.path.join(root, "h", "%d.json" % year)


def load_part(root, year):
    d = hs.read_json(part_path(root, year))
    if not d or "series" not in d:
        return None
    grid = hs.year_grid(year)
    if d.get("n") != len(grid):
        return None
    return pd.DataFrame({k: pd.Series([np.nan if x is None else x for x in v], index=grid) for k, v in d["series"].items()})


def save_part(root, year, df):
    """Egy év mentése. Az új, nem hiányzó érték felülírja a régit (az újraelemzés utólag javul), a hiányzó nem törli a meglévőt."""
    if df is None or df.empty or not df.notna().any().any():
        return False
    grid = hs.year_grid(year)
    new = df.reindex(grid)
    old = load_part(root, year)
    if old is not None:
        new = new.combine_first(old)
    new = new.loc[:, new.notna().any()]
    nd = {"temp": 1, "wind100": 2, "ghi": 0, "cloud": 0}
    ser = {}
    for c in new.columns:
        ser[c] = [None if (v != v) else round(float(v), nd.get(c, 1)) for v in new[c].to_numpy()]
    obj = {"schema": SCHEMA, "year": year, "t0": int(grid[0].timestamp()), "step": 3600, "n": len(grid),
           "units": {c: UNITS[c] for c in ser}, "source": SOURCE, "quality": "estimated", "series": ser}
    return hs.write_if_changed(part_path(root, year), obj)


def build_manifest(root):
    files, years, cov, first, last = {}, [], {}, None, None
    hdir = os.path.join(root, "h")
    for fn in sorted(os.listdir(hdir)) if os.path.isdir(hdir) else []:
        if not fn.endswith(".json"):
            continue
        y = int(fn[:-5])
        d = hs.read_json(os.path.join(hdir, fn))
        if not d:
            continue
        years.append(y)
        files["h/" + fn] = hs.file_hash(os.path.join(hdir, fn))
        n = d["n"]
        cov[str(y)] = {k: round(sum(1 for v in a if v is not None) / n, 3) for k, a in d["series"].items()}
        for a in d["series"].values():
            idx = [i for i, v in enumerate(a) if v is not None]
            if idx:
                t_first, t_last = d["t0"] + idx[0] * 3600, d["t0"] + idx[-1] * 3600
                first = t_first if first is None else min(first, t_first)
                last = t_last if last is None else max(last, t_last)
    man = {"schema": SCHEMA, "years": years, "cov": cov, "first": first, "last": last, "vars": {k: {"label": LABELS[k], "unit": UNITS[k]} for k in UNITS},
           "places": [p[0] for p in places()], "min_places": MIN_PLACES, "source": SOURCE, "license": LICENSE, "quality": "estimated", "files": files}
    hs.write_if_changed(os.path.join(root, "manifest.json"), man)
    return man


def run(http, root, years=None, update_days=None, now=None, sleep=0.0, log=print):
    now = now or datetime.now(timezone.utc)
    end_day = (now - timedelta(days=1)).date()                 # a tegnapi napig kérünk; a legfrissebb napok még null értékek lehetnek
    errors, wrote = [], 0
    if update_days:
        ranges = [(end_day - timedelta(days=update_days), end_day)]
    else:
        ranges = []
        for y in years:
            s, e = hs.year_bounds(y)
            a, b = (s - pd.Timedelta(days=1)).date(), (e + pd.Timedelta(days=1)).date()
            if a > end_day:
                continue
            ranges.append((a, min(b, end_day)))
    for a, b in ranges:
        log("lekérés: %s – %s" % (a, b))
        df, errs = fetch_range(http, a.isoformat(), b.isoformat(), sleep, log)
        errors += errs
        if df is None:
            continue
        for y in sorted({(t.tz_convert(hs.BUD)).year for t in df.index}):
            if years and y not in years:          # a kért tartomány szélén átlógó szomszéd év nem kap csonka partíciót
                continue
            s, e = hs.year_bounds(y)
            if save_part(root, y, df[(df.index >= s) & (df.index < e)]):
                wrote += 1
    man = build_manifest(root)
    return {"wrote": wrote, "errors": errors, "years": man["years"], "last": man["last"]}


class Http:
    def get(self, url, params=None, timeout=90):
        import requests
        for attempt in range(3):
            r = requests.get(url, params=params, timeout=timeout, headers={"User-Agent": "GridFlow-Analytics (nem kereskedelmi)"})
            if r.status_code == 429 or r.status_code >= 500:
                time.sleep(8 * (attempt + 1))
                continue
            if r.status_code >= 400:
                raise RuntimeError("HTTP %d: %s" % (r.status_code, r.text[:160]))
            return r.json()
        raise RuntimeError("az Open-Meteo többszöri próbára sem válaszolt (HTTP %d)" % r.status_code)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default="wx")
    ap.add_argument("--from-year", type=int, default=2019)
    ap.add_argument("--years", help="ezek az évek, vesszővel elválasztva (alapértelmezés: --from-year-től a folyó évig)")
    ap.add_argument("--update-days", type=int, help="frissítés: az utolsó N nap (az évek helyett)")
    ap.add_argument("--sleep", type=float, default=1.0, help="másodperc két kérés között")
    a = ap.parse_args()
    now = datetime.now(timezone.utc)
    years = None
    if not a.update_days:
        years = [int(x) for x in a.years.split(",")] if a.years else list(range(a.from_year, now.year + 1))
    res = run(Http(), a.root, years, a.update_days, now, a.sleep)
    print(json.dumps(res, ensure_ascii=False))
    # hibára sem állunk meg: ami nem jött le, az üres marad, a meglévő adat változatlan
    return 0


if __name__ == "__main__":
    sys.exit(main())
