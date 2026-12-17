#!/usr/bin/env python3
"""Előretekintés és tartalékok: az ENTSO-E Transparency Platform azon adatai, amiket a fő gyűjtő (collector.py) nem kér le.
Kimenet: outlook.json (a v3 „Előretekintés és tartalékok” blokkja ezt olvassa; a kulcsok a v3 demo-outlook.json szerkezetét követik).

Lekérdezések (mind Magyarország, HU):
  generation_forecast  A71/A01   másnapi összes termelési előrejelzés (MW, óránként)
  load_week/month/year A65/A31–A33  heti, havi, éves fogyasztás-előrejelzés: legkisebb és legnagyobb (MW)
  margin               A70/A33   éves tartaléktöbblet-előrejelzés (MW)   – az entsoe-py 1.0.0-nak nincs ilyen metódusa, nyers kérés
  reserve_fcr/afrr/mfrr A81/B95  lekötött tartalék: mennyiség (MW) és ár, irányonként (FCR A52, aFRR A51, mFRR A47)
  balancing_state      A86/B33   aktuális egyensúlyi állapot: negyedórás átlag (az entsoe-py előjelével, lásd balancing_rows)

Elvek (a projekt adatszabályai):
  * ami nincs, az hiányzik (a kulcs kimarad vagy null), soha nem 0;
  * egy modul hibája nem viszi magával a többit; a hibák az "errors" listában vannak, a token nélkül;
  * ha egy modul most nem érkezett, de az előző fájlban friss (HOLD_HOURS-nál fiatalabb) van, az marad, és a "held" mező jelzi;
  * ha semmi sem érkezett, az előző fájl érintetlen marad.
Ellenőrzés: tests/test_outlook.py kitalált klienssel (a valós válaszok szerkezete szerint). Valós ENTSO-E hívással EZ A KÓD MÉG NEM FUTOTT:
az első éles futás után a status-mezőből (modules, errors) derül ki, mely lekérdezések működnek.
"""
import argparse
import json
import math
import os
import re
import sys
from datetime import datetime, timezone

import pandas as pd

from collector import Batch, EntsoeStopped, GroupClient, exc_text, write_json

HOME = "HU"
BUD = "Europe/Budapest"
HOLD_HOURS = 48
PRODUCTS = (("reserve_fcr", "A52"), ("reserve_afrr", "A51"), ("reserve_mfrr", "A47"))
AGREEMENTS = ("A01", "A02")          # napi, majd heti szerződéstípus (az első, amelyikre van adat)
DIRECTIONS = {"Up": "up", "Down": "down", "Symmetric": "symmetric"}


# ---------------------------------------------------------------- kis segédek
def z(ts):
    """Időpont -> '2026-11-22T23:00Z' (UTC, másodperc nélkül, mint a v3 demóban)."""
    t = pd.Timestamp(ts)
    t = t.tz_localize("UTC") if t.tzinfo is None else t.tz_convert("UTC")
    return t.strftime("%Y-%m-%dT%H:%MZ")


def num(x, nd=2):
    """Véges szám vagy None (NaN és hiány nem lesz 0)."""
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return round(v, nd) if math.isfinite(v) else None


def as_series(obj):
    """Series vagy DataFrame -> egyetlen Series (több oszlopnál összeg, hiányt nem nullázva)."""
    if isinstance(obj, pd.DataFrame):
        return obj.apply(pd.to_numeric, errors="coerce").sum(axis=1, min_count=1)
    return pd.to_numeric(obj, errors="coerce")


def hourly(s):
    return s.tz_convert("UTC").resample("h").mean()


def iso_period(idx):
    """Az időpontok közti tipikus lépés -> ISO 8601 időtartam (P1D, P7D, PT1H…). A nyári/téli időszámítás 23/25 órás napja is P1D."""
    if len(idx) < 2:
        return None
    days = float(pd.Series(idx.tz_convert("UTC")).diff().dropna().median() / pd.Timedelta(days=1))
    if days >= 27:
        return "P1M"
    if days >= 6.5:
        return f"P{int(round(days))}D"
    if days >= 0.9:
        return f"P{int(round(days))}D"
    mins = int(round(days * 1440))
    return f"PT{mins // 60}H" if mins % 60 == 0 else f"PT{mins}M"


# ---------------------------------------------------------------- modulok: nyers válasz -> v3 szerkezet
def generation_forecast_obj(obj):
    s = hourly(as_series(obj)).dropna()
    if s.empty:
        return None
    return {"ts": [z(t) for t in s.index], "mw": [num(v, 1) for v in s]}


def load_rows(df):
    """A65/A31–A33: 'Min Forecasted Load' és 'Max Forecasted Load' oszlop (entsoe-py parse_loads). A hiányzó érték None."""
    if df is None or len(df) == 0:
        return None
    lo = pd.to_numeric(df.get("Min Forecasted Load"), errors="coerce") if "Min Forecasted Load" in df else None
    hi = pd.to_numeric(df.get("Max Forecasted Load"), errors="coerce") if "Max Forecasted Load" in df else None
    idx = df.index
    res = iso_period(idx)
    rows = []
    for i, t in enumerate(idx):
        mn = num(lo.iloc[i], 0) if lo is not None else None
        mx = num(hi.iloc[i], 0) if hi is not None else None
        if mn is None and mx is None:
            continue
        rows.append({"start": z(t), "res": res, "min": mn, "max": mx})
    return rows or None


def _xml_texts(content):
    if content[:2] == b"PK":
        import io
        import zipfile
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            return [zf.read(n).decode("utf-8", "replace") for n in zf.namelist() if n.lower().endswith(".xml")]
    return [content.decode("utf-8", "replace")]


def margin_obj(content):
    """A70/A33 (éves tartaléktöbblet-előrejelzés): az első idősor első pontja. Szerkezet: Period/timeInterval/start és Point/quantity."""
    for text in _xml_texts(content):
        m_start = re.search(r"<(?:\w+:)?timeInterval>\s*<(?:\w+:)?start>([^<]+)</", text)
        m_q = re.search(r"<(?:\w+:)?Point>.*?<(?:\w+:)?quantity>([^<]+)</", text, re.S)
        if m_start and m_q:
            mw = num(m_q.group(1), 0)
            if mw is not None:
                return {"start": z(m_start.group(1).strip()), "mw": mw}
    return None


def currency_of(content):
    cur = {c.upper() for t in _xml_texts(content) for c in re.findall(r"<(?:\w+:)?currency_Unit\.name>\s*([A-Za-z]{3})\s*<", t)}
    return cur.pop() if len(cur) == 1 else None


def reserve_obj(content, tz=BUD):
    """A81/B95 ZIP -> {currency, rows:[{ts, dir, mw, price}]}, óránkénti átlaggal. A mennyiség és az ár ugyanabból a dokumentumból jön."""
    from entsoe.parsers import parse_contracted_reserve_zip
    q = parse_contracted_reserve_zip(content, tz, "quantity")
    p = parse_contracted_reserve_zip(content, tz, "procurement_price.amount")
    q.columns = q.columns.droplevel()
    p.columns = p.columns.droplevel()
    rows = []
    for name, d in DIRECTIONS.items():
        qs = hourly(pd.to_numeric(q[name], errors="coerce")) if name in q.columns else None
        ps = hourly(pd.to_numeric(p[name], errors="coerce")) if name in p.columns else None
        if qs is None and ps is None:
            continue
        idx = (qs.index if qs is not None else ps.index).union(ps.index if ps is not None else qs.index)
        for t in idx:
            mw = num(qs.get(t), 1) if qs is not None else None
            pr = num(ps.get(t), 2) if ps is not None else None
            if mw is None and pr is None:
                continue
            rows.append({"ts": z(t), "dir": d, "mw": mw, "price": pr})
    rows.sort(key=lambda r: (r["ts"], r["dir"]))
    if not rows:
        return None
    return {"currency": currency_of(content), "rows": rows}


def balancing_rows(obj):
    """A86/B33: az entsoe-py által adott (−1 × eltérési mennyiség) sor negyedórás átlaga. Az irányjelölés az előjelből jön
    (pozitív: 'up', negatív: 'down'; az mw az abszolút érték), n = a negyedórába eső közölt pontok száma."""
    s = as_series(obj).tz_convert("UTC")
    g = s.resample("15min")
    mean, cnt = g.mean(), g.count()
    rows = []
    for t, v in mean.items():
        if pd.isna(v) or cnt[t] == 0:
            continue
        rows.append({"ts": z(t), "dir": "up" if v >= 0 else "down", "mw": num(abs(v), 2), "n": int(cnt[t])})
    return {"rows": rows} if rows else None


# ---------------------------------------------------------------- gyűjtés
def _raw(client, params, start, end):
    """Nyers ENTSO-E kérés ugyanazzal a fékkel és leállítással, mint a query_* hívások (GroupClient): 429 vagy sok egymás utáni
    kiszolgálóhiba után a futás további kérései kimaradnak, így a gyűjtő nem terheli tovább a kiszolgálót."""
    guard = client if isinstance(client, GroupClient) else None
    if guard:
        if guard.stopped:
            raise EntsoeStopped(guard.stopped)
        if guard._throttle:
            guard._throttle.wait()
    try:
        return client._base_request(params=params, start=start, end=end)
    except Exception as exc:  # noqa: BLE001
        if guard:
            guard._note_failure(exc)
        raise


def _area():
    from entsoe.mappings import lookup_area
    return lookup_area(HOME)


def _fetch_reserve(client, process_type, start, end):
    """Napi, majd heti szerződéstípus: az első, amelyik ad adatot. Egy kérés egy dokumentumot (ZIP) ad, abból minden kiolvasható."""
    last = None
    for agr in AGREEMENTS:
        params = {"documentType": "A81", "businessType": "B95", "processType": process_type, "controlArea_Domain": _area().code,
                  "type_MarketAgreement.Type": agr, "offset": 0}
        try:
            content = _raw(client, params, start, end).content
            obj = reserve_obj(content)
        except Exception as exc:  # noqa: BLE001
            if exc.__class__.__name__ in ("NoMatchingDataError", "InvalidBusinessParameterError"):
                last = exc
                continue
            raise
        if obj:
            obj["agreement"] = agr
            return obj
    raise last or LookupError("nincs adat")


def collect_outlook(client, now=None, budget_s=120, workers=4):
    now = now or pd.Timestamp.now(tz="UTC")
    today = now.tz_convert(BUD).normalize()
    year0 = pd.Timestamp(year=today.year, month=1, day=1, tz=BUD)
    B = Batch(budget_s, workers=workers)
    area = _area()

    B.add("termelési előrejelzés (A71)", lambda: client.query_generation_forecast(HOME, start=today - pd.Timedelta(days=1), end=today + pd.Timedelta(days=3)))
    for key, pt, days in (("load_week", "A31", 8), ("load_month", "A32", 36)):
        B.add(f"fogyasztás-előrejelzés {pt}", lambda pt=pt, days=days: client.query_load_forecast(HOME, start=today, end=today + pd.Timedelta(days=days), process_type=pt))
    B.add("fogyasztás-előrejelzés A33", lambda: client.query_load_forecast(HOME, start=year0, end=year0 + pd.DateOffset(years=1), process_type="A33"))
    B.add("tartaléktöbblet (A70)", lambda: _raw(client, {"documentType": "A70", "processType": "A33", "outBiddingZone_Domain": area.code},
                                                 year0, year0 + pd.DateOffset(years=1)).content)
    for key, pt in PRODUCTS:
        B.add(f"lekötött tartalék {pt}", lambda pt=pt: _fetch_reserve(client, pt, today - pd.Timedelta(days=1), today + pd.Timedelta(days=2)))
    B.add("egyensúlyi állapot (A86)", lambda: client.query_current_balancing_state(HOME, start=now.floor("h") - pd.Timedelta(hours=24), end=now.ceil("h")))

    data, shaped = {}, {}

    def put(key, label, fn):
        raw = B.get(label)
        if raw is None:
            return
        try:
            v = fn(raw)
        except Exception as exc:  # noqa: BLE001
            B.errors.append(f"{label}: feldolgozási hiba ({exc.__class__.__name__}: {exc_text(exc, 160)})")
            return
        if v:
            data[key] = v
        else:
            B.missing.append(label)

    put("generation_forecast", "termelési előrejelzés (A71)", generation_forecast_obj)
    put("load_week", "fogyasztás-előrejelzés A31", load_rows)
    put("load_month", "fogyasztás-előrejelzés A32", load_rows)
    put("load_year", "fogyasztás-előrejelzés A33", load_rows)
    put("margin", "tartaléktöbblet (A70)", margin_obj)
    for key, pt in PRODUCTS:
        put(key, f"lekötött tartalék {pt}", lambda obj: obj)
    put("balancing_state", "egyensúlyi állapot (A86)", balancing_rows)
    B.close()

    modules = {k: (k in data) for k in ("generation_forecast", "load_week", "load_month", "load_year", "margin", "reserve_fcr", "reserve_afrr", "reserve_mfrr", "balancing_state")}
    errors = B.errors + [f"nincs közölt adat: {m}" for m in B.missing] + B.notes()
    if getattr(client, "stopped", None):
        errors.append(str(client.stopped))
    return {"generated_utc": z(now), "errors": errors, "modules": modules, "data": data}


def merge_prev(new, prev, now, hold_hours=HOLD_HOURS):
    """Ami most nem érkezett, de az előző fájlban elég friss, az marad (egy hibás futás ne törölje a jó adatot). A "held" jelzi, mi és mikori."""
    if not prev or not isinstance(prev.get("data"), dict):
        return new
    try:
        age_h = (now - pd.Timestamp(prev["generated_utc"]).tz_convert("UTC")).total_seconds() / 3600
    except Exception:  # noqa: BLE001
        return new
    if age_h < 0 or age_h > hold_hours:
        return new
    held = {}
    for k, v in prev["data"].items():
        if k not in new["data"] and v:
            new["data"][k] = v
            new["modules"][k] = False
            held[k] = prev["generated_utc"]
    if held:
        new["held"] = held
    return new


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default="outlook.json")
    ap.add_argument("--prev", default=None, help="az előző outlook.json (a hibás modul helyett az marad, ha 48 óránál fiatalabb)")
    ap.add_argument("--max-age-min", type=int, default=0, help="ha az előző fájl ennél frissebb, nincs új lekérés (0: mindig kérdez)")
    ap.add_argument("--budget", type=int, default=120)
    args = ap.parse_args()

    now = pd.Timestamp.now(tz="UTC")
    prev = None
    if args.prev and os.path.exists(args.prev):
        try:
            with open(args.prev, encoding="utf-8") as f:
                prev = json.load(f)
        except Exception:  # noqa: BLE001
            prev = None
    if prev and args.max_age_min:
        try:
            if (now - pd.Timestamp(prev["generated_utc"]).tz_convert("UTC")).total_seconds() < args.max_age_min * 60:
                print("Az előző outlook.json elég friss; nincs új lekérés.")
                return
        except Exception:  # noqa: BLE001
            pass

    token = os.environ.get("ENTSOE_TOKEN", "").strip()
    if not token:
        sys.exit("Hiányzik az ENTSOE_TOKEN környezeti változó.")
    from entsoe import EntsoePandasClient
    # Kímélő mód, mint a fő gyűjtőnél: percenként legfeljebb 20 kérés, 429-re vagy 4 egymás utáni kiszolgálóhibára leáll a futás.
    client = GroupClient(EntsoePandasClient(api_key=token, retry_count=2, retry_delay=5, timeout=45), per_minute=20, fail_limit=4)

    res = collect_outlook(client, now=now, budget_s=args.budget)
    got = [k for k, v in res["modules"].items() if v]
    print(f"Modulok adattal: {got} | hiányzik: {[k for k, v in res['modules'].items() if not v]}")
    for e in res["errors"]:
        print("  -", e)
    if not got:
        if prev:
            print("FIGYELEM: semmi sem érkezett; az előző outlook.json érintetlen marad.")
            return
        sys.exit("Semmi sem érkezett, és előző fájl sincs: az outlook.json nem készül el.")
    res = merge_prev(res, prev, now)
    write_json(args.out, res)
    print(f"Kész: {args.out}" + (f" | előző fájlból maradt: {sorted(res.get('held', {}))}" if res.get("held") else ""))


if __name__ == "__main__":
    main()
