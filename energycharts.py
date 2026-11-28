#!/usr/bin/env python3
"""Magyarországi beépített teljesítmény az Energy-Charts API-ból (Fraunhofer ISE). Kimenet: installed-hu.json.

Forrás: GET /v2/installed_power?country=hu&time_step=monthly (tartalék: v1, majd éves lépés). Kulcs nem kell.
Licenc: CC BY 4.0, forrásmegjelölés: energy-charts.info (az oldalon szerepel). Korlát: 2 kérés/perc, ezért egy futás
legfeljebb 2-3 kérést küld, és a 429-es válasz Retry-After fejlécét tiszteletben tartja.

Szabályok: a termelési típusok neve és a mértékegység úgy marad, ahogy a válasz közli (nem találunk ki értéket);
a hiányzó érték null, nem nulla. Az API szerint az időbélyeg az időszakot jelöli, az érték a végén érvényes
beépített teljesítmény. Az ENTSO-E értékeivel való összevetést az oldal végzi, csak egyértelműen megfeleltethető típusokra.

Futtatás:  python energycharts.py --out installed-hu.json
"""
import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone

from freq import Http, Throttle

BASE = "https://api.energy-charts.info"
COUNTRY = "hu"
SOURCE = "Energy-Charts (Fraunhofer ISE), /installed_power"
LICENSE = "CC BY 4.0, energy-charts.info"


def period_label(v, step):
    """Időbélyeg vagy v1 időcímke -> 'YYYY-MM' (havi) vagy 'YYYY' (éves); felismerhetetlen -> None."""
    s = str(v).strip()
    if not s:
        return None
    if len(s) >= 4 and s[:4].isdigit() and (len(s) == 4 or s[4] in "-T"):
        return s[:4] if step == "yearly" or len(s) == 4 else s[:7]
    if len(s) == 7 and s[2] == "." and s[:2].isdigit() and s[3:].isdigit():       # 'MM.YYYY'
        return s[3:] + "-" + s[:2]
    if s.isdigit() and len(s) in (10, 13):                                         # unix másodperc / ezredmásodperc
        sec = int(s) / (1000 if len(s) == 13 else 1)
        return datetime.fromtimestamp(sec, tz=timezone.utc).strftime("%Y" if step == "yearly" else "%Y-%m")
    return None


def parse(js, step):
    """Válasz -> {unit, resolution, periods, series: [{id, name, values}]}. Érti a v2 borítékot és a v1 oszlopos alakot."""
    unit, res = js.get("unit"), js.get("resolution")
    if isinstance(js.get("data"), list) and js["data"] and isinstance(js["data"][0], dict) and "timestamp" in js["data"][0]:
        meta = {s.get("id"): s for s in js.get("series") or [] if isinstance(s, dict)}
        periods, cols = [], {}
        for rec in js["data"]:
            p = period_label(rec.get("timestamp"), step)
            if p is None:
                continue
            periods.append(p)
            for k, v in (rec.get("values") or {}).items():
                cols.setdefault(k, {})[p] = v
        series = []
        for k, d in cols.items():
            m = meta.get(k) or {}
            series.append({"id": str(k), "name": str(m.get("name") or k), "values": [num(d.get(p)) for p in periods]})
            unit = unit or m.get("unit")
        return {"unit": unit, "resolution": res, "periods": periods, "series": series}
    if isinstance(js.get("production_types"), list) and isinstance(js.get("time"), list):
        raw = [period_label(t, step) for t in js["time"]]
        keep = [i for i, p in enumerate(raw) if p is not None]
        periods = [raw[i] for i in keep]
        series = []
        for pt in js["production_types"]:
            d = pt.get("data") or []
            series.append({"id": str(pt.get("name")), "name": str(pt.get("name")), "values": [num(d[i]) if i < len(d) else None for i in keep]})
        return {"unit": unit or js.get("unit"), "resolution": res, "periods": periods, "series": series}
    return {"unit": unit, "resolution": res, "periods": [], "series": []}


def num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f and abs(f) != float("inf") else None


def usable(series):
    """Csak az a sorozat marad, amelyiknek van értéke; az üres (csupa null) kimarad, nem lesz nullává."""
    return [s for s in series if any(v is not None for v in s["values"])]


def fetch(http, throttle, step, errors, sleep=time.sleep):
    """Egy időlépés lekérése v2-vel, hiba esetén v1-gyel. Eredmény: parse() kimenete vagy None."""
    for path in ("/v2/installed_power", "/installed_power"):
        for attempt in range(2):
            throttle.wait()
            try:
                js = http.get(BASE + path, params={"country": COUNTRY, "time_step": step, "installation_decommission": "false"})
            except Exception as e:                       # noqa: BLE001
                code = getattr(e, "status_code", None)
                errors.append(f"{path} ({step}): {e}")
                if code == 429 and attempt == 0:
                    sleep(min(120, getattr(e, "retry_after", None) or 60))
                    continue
                break
            r = parse(js, step)
            r["series"] = usable(r["series"])
            if r["periods"] and r["series"]:
                r["endpoint"] = path
                r["license_field"] = js.get("license")
                return r
            errors.append(f"{path} ({step}): üres válasz")
            break
    return None


def collect(http, now=None, throttle=None, sleep=time.sleep):
    now = now or datetime.now(timezone.utc)
    throttle = throttle or Throttle()
    errors = []
    step = "monthly"
    r = fetch(http, throttle, step, errors, sleep)
    if r is None:
        step = "yearly"
        r = fetch(http, throttle, step, errors, sleep)
    out = {"schema": 1, "generated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "source": SOURCE, "license": LICENSE, "country": "HU",
           "time_step": step if r else None, "unit": r["unit"] if r else None, "resolution": r["resolution"] if r else None,
           "periods": r["periods"] if r else [], "series": r["series"] if r else [], "errors": errors,
           "notes": ["Az időbélyeg az időszakot jelöli, az érték a végén érvényes beépített teljesítmény (Energy-Charts)."]}
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default="installed-hu.json")
    args = ap.parse_args()
    out = collect(Http())
    if not out["series"]:
        for e in out["errors"]:
            print("  -", e)
        sys.exit("Nem érkezett beépítettteljesítmény-adat; az installed-hu.json nem íródik felül.")
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"Kész: {args.out} | típusok: {len(out['series'])} | időszakok: {len(out['periods'])} ({out['time_step']}) | egység: {out['unit']}")
    for e in out["errors"]:
        print("  -", e)


if __name__ == "__main__":
    main()
