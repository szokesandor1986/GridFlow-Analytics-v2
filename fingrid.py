#!/usr/bin/env python3
"""Fingrid referencia: az északi szinkronrendszer mozgási energiája (Fingrid Open Data, 260. adatkészlet, GWs, 15 perc, CC BY 4.0).

A GridFlow az ENTSO-E adataiból becsli az északi terület (NORD) forgó tömegét ugyanazzal a módszerrel, mint a kontinentális zónáét;
ez a letöltő hozza az északi rendszerüzemeltetők saját becslését, hogy a módszer életszerűsége ellenőrizhető legyen.
A Fingrid értéke a rendszerüzemeltetők becslése (modell- és generátor-telemetria alapján), nem mérés, ezért a minőségi címke „becsült”.

A kulcs csak a FINGRID_KEY környezeti változóból olvasható, az x-api-key fejlécben megy, fájlba vagy kimenetre nem kerül.
Kulcs nélkül a futás nem tölt le semmit és 0 kóddal lép ki (a referencia ilyenkor nincs meg, az oldal ezt kiírja).

Használat:
    export FINGRID_KEY=...
    python fingrid.py --root hist --from-year 2019          # visszatöltés (az adatkészlet 2015-től él)
    python fingrid.py --root hist --update-days 14          # napi frissítés
    python aggregate.py --root hist                         # feldolgozás (napi/heti/havi/éves összesítők)

Korlátok (Fingrid): kulcsonként 10 000 kérés naponta és 2 másodpercenként 1 kérés. A végpont-útvonal és a lapozás a Fingrid fejlesztői
portáljának leírása szerinti; a tolerancia kedvéért a válasz lehet egy lista vagy egy {"data": [...], "pagination": {...}} objektum.
"""
import argparse
import os
import sys
import time

import numpy as np
import pandas as pd

import hist_store as hs

BASE = "https://data.fingrid.fi/api"
DATASET = 260
ZONE, CAT = "NORD", "inertia_ref"
MIN_GAP_S = 2.1                  # a Fingrid: 2 másodpercenként 1 kérés
WINDOW_DAYS = 30
PAGE_SIZE = 20000
MIN_QUARTERS = 3                 # az óra érvényes, ha a négy negyedórából legalább ennyi megvan
TYPICAL_BAND = (120.0, 280.0)    # GWs; a Fingrid: „typically varies between 120 GWs and 280 GWs”
TYPICAL_SRC = "https://www.fingrid.fi/en/electricity-market-information/InertiaofNordicpowersystem/"


class Http:
    """Vékony HTTP-kliens: x-api-key fejléc, kérések közti szünet, újrapróbálás átmeneti hibánál. A kulcsot sosem írja ki."""

    def __init__(self, key, sleep=MIN_GAP_S, retries=4):
        import requests
        self._r = requests
        self._key, self.sleep, self.retries = key, sleep, retries
        self._last = 0.0

    def get_json(self, path, params):
        for attempt in range(1, self.retries + 1):
            wait = self.sleep - (time.monotonic() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.monotonic()
            try:
                r = self._r.get(BASE + path, params=params, headers={"x-api-key": self._key, "Accept": "application/json"}, timeout=60)
            except self._r.RequestException as e:
                err = e.__class__.__name__
            else:
                if r.status_code == 200:
                    return r.json()
                if r.status_code in (401, 403):
                    raise PermissionError(f"HTTP {r.status_code}: érvénytelen vagy hiányzó Fingrid API-kulcs")
                err = f"HTTP {r.status_code}"
                if r.status_code == 429:
                    time.sleep(10 * attempt)
            if attempt == self.retries:
                raise RuntimeError(f"a Fingrid lekérdezés nem sikerült ({err})")
            time.sleep(3 * attempt)


def _rows(js):
    """A válasz soraira és a következő oldal jelzésére (lista vagy {"data", "pagination"} alak)."""
    if isinstance(js, list):
        return js, None
    data = js.get("data", [])
    pg = js.get("pagination") or {}
    nxt = pg.get("nextPage")
    if nxt is None and pg.get("lastPage") and pg.get("currentPage") is not None and pg["currentPage"] < pg["lastPage"]:
        nxt = pg["currentPage"] + 1
    return data, nxt


def fetch_window(http, start, end):
    """Egy időablak negyedórás értékei: Series (UTC, a negyedóra kezdete). Lapoz, amíg a válasz jelzi vagy tele van az oldal."""
    out, page = [], 1
    while page <= 50:
        js = http.get_json(f"/datasets/{DATASET}/data", {
            "startTime": start.strftime("%Y-%m-%dT%H:%M:%SZ"), "endTime": end.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "format": "json", "pageSize": PAGE_SIZE, "page": page, "sortBy": "startTime", "sortOrder": "asc", "locale": "en"})
        rows, nxt = _rows(js)
        out.extend(rows)
        if nxt:
            page = int(nxt)
        elif isinstance(js, list) and len(rows) >= PAGE_SIZE:
            page += 1
        else:
            break
    if not out:
        return pd.Series(dtype=float)
    idx = pd.to_datetime([r["startTime"] for r in out], utc=True)
    s = pd.Series([r.get("value") for r in out], index=idx, dtype=float)
    return s[~s.index.duplicated(keep="last")].sort_index()


def hourly(q):
    """Negyedórás -> órás átlag (UTC); az óra csak akkor érvényes, ha legalább 3 negyedórája megvan (hiány = NaN, nem nulla)."""
    if q is None or len(q) == 0:
        return None
    h = q.resample("h")
    out = h.mean().where(h.count() >= MIN_QUARTERS)
    return out if out.notna().any() else None


def store(root, h):
    """Az órás sorozat mentése évenként (a NORD zóna inertia_ref kategóriája). Visszaadja a módosult fájlok számát."""
    if h is None or h.empty:
        return 0
    n = 0
    for y in sorted({int(v) for v in h.index.tz_convert(hs.BUD).year}):
        s, e = hs.year_bounds(y)
        part = h[(h.index >= s) & (h.index < e)]
        n += bool(hs.save_partition(root, ZONE, y, CAT, part.to_frame("ref")))
    return n


def windows(start, end):
    t = start
    while t < end:
        e = min(t + pd.Timedelta(days=WINDOW_DAYS), end)
        yield t, e
        t = e


def run(http, root, ranges, log=print):
    """ranges: [(start, end)] UTC. Ablakonként tölt és ír (egy ablak hibája nem állítja le a többit). Visszaadja (módosult fájl, hibás ablak)."""
    files, bad = 0, 0
    for s, e in ranges:
        for a, b in windows(s, e):
            try:
                files += store(root, hourly(fetch_window(http, a, b)))
            except PermissionError:
                raise
            except Exception as ex:  # noqa: BLE001
                bad += 1
                log(f"  {a:%Y-%m-%d}–{b:%Y-%m-%d}: {ex}")
    return files, bad


def plan_ranges(a, now):
    if a.update_days:
        end = now.ceil("h")
        return [((end - pd.Timedelta(days=a.update_days)).floor("D"), end)]
    years = [int(x) for x in a.years.replace(" ", "").split(",") if x] if a.years else list(range(a.from_year, now.year + 1))
    return [(max(pd.Timestamp(f"{y}-01-01", tz="UTC"), pd.Timestamp("2015-03-27", tz="UTC")), min(pd.Timestamp(f"{y + 1}-01-01", tz="UTC"), now.ceil("h")))
            for y in sorted(years)]


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--root", default="hist")
    p.add_argument("--from-year", type=int, default=2019)
    p.add_argument("--years", help="ezek az évek, vesszővel elválasztva")
    p.add_argument("--update-days", type=int, help="napi frissítés: az utolsó N nap")
    a = p.parse_args()
    key = os.environ.get("FINGRID_KEY", "").strip()
    if not key:
        print("A FINGRID_KEY nincs beállítva: a Fingrid referencia letöltése kimarad (a NORD becslés ellenőrzése nélküle nem fut).")
        return
    now = pd.Timestamp.now(tz="UTC")
    os.makedirs(a.root, exist_ok=True)
    t0 = time.monotonic()
    try:
        files, bad = run(Http(key), a.root, plan_ranges(a, now))
    except PermissionError as e:
        sys.exit(str(e))
    print(f"Kész: módosult fájl: {files}, hibás ablak: {bad} | {time.monotonic() - t0:.0f} s")
    if files == 0 and bad:
        sys.exit("A Fingrid letöltés egyetlen ablakban sem sikerült.")


if __name__ == "__main__":
    main()
