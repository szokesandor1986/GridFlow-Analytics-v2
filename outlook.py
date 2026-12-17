#!/usr/bin/env python3
"""Előretekintés és tartalékok (outlook.json) az ENTSO-E REST API-ból.

Adatkörök: másnapi termelési előrejelzés (14.1.C), heti/havi/éves fogyasztás-előrejelzés (6.1.C-E),
éves tartaléktöbblet (8.1), lekötött kiegyenlítő tartalékok (17.1.B&C), a rendszer pillanatnyi egyensúlya (12.3.A).

Csak a szabványos könyvtárat használja. A kulcs a SECURITY_TOKEN fejlécben megy, naplóba és fájlba nem kerül.
Hiányzó adat nem nulla: a hiányzó adatkör kimarad, az oka az "errors" kulcsba kerül.
"""
import argparse
import datetime as dt
import io
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

API = "https://web-api.tp.entsoe.eu/api"
HU = "10YHU-MAVIR----U"
UTC = dt.timezone.utc
STEPS = {"PT1M": dt.timedelta(minutes=1), "PT15M": dt.timedelta(minutes=15), "PT30M": dt.timedelta(minutes=30),
         "PT60M": dt.timedelta(hours=1), "P1D": dt.timedelta(days=1), "P7D": dt.timedelta(days=7)}
DIRECTIONS = {"A01": "up", "A02": "down", "A03": "symmetric"}


class NoData(Exception):
    pass


def _name(el):
    return el.tag.rsplit("}", 1)[-1]


def _kids(el, name):
    return [c for c in el if _name(c) == name]


def _text(el, path):
    """Az első, a helyi neveken végigkövetett útvonal szövege, vagy None."""
    for part in path.split("/"):
        found = _kids(el, part)
        if not found:
            return None
        el = found[0]
    return (el.text or "").strip() or None


def _time(s):
    return dt.datetime.strptime(s, "%Y-%m-%dT%H:%MZ").replace(tzinfo=UTC)


def iso(t):
    return t.strftime("%Y-%m-%dT%H:%MZ")


def xml_documents(content):
    """Egy válasz XML-dokumentumai; a tömörített (zip) választ kibontja."""
    if content[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(content)) as z:
            return [z.read(n) for n in z.namelist() if n.lower().endswith(".xml")]
    return [content]


def parse_series(content):
    """TimeSeries-ek listája: {"meta": {...}, "points": [(idő, felbontás, {mező: érték})]}."""
    out = []
    for doc in xml_documents(content):
        root = ET.fromstring(doc)
        if _name(root).startswith("Acknowledgement"):
            reason = _text(root, "Reason/text") or "ismeretlen ok"
            if "No matching data" in reason:
                raise NoData(reason)
            raise RuntimeError(reason)
        for ts in _kids(root, "TimeSeries"):
            meta = {_name(c): (c.text or "").strip() for c in ts if not len(c)}
            curve = meta.get("curveType")
            points = []
            for period in _kids(ts, "Period"):
                res = _text(period, "resolution")
                start = _time(_text(period, "timeInterval/start"))
                end = _time(_text(period, "timeInterval/end"))
                values = {}
                for p in _kids(period, "Point"):
                    pos = int(_text(p, "position"))
                    values[pos] = {_name(c): float(c.text) for c in p
                                   if _name(c) != "position" and not len(c) and _is_number(c.text)}
                if res == "P1Y":
                    if 1 in values:
                        points.append((start, res, values[1]))
                    continue
                step = STEPS.get(res)
                if step is None:
                    raise RuntimeError("ismeretlen felbontás: %s" % res)
                count = int(round((end - start) / step))
                last = None
                for pos in range(1, count + 1):
                    if pos in values:
                        last = values[pos]
                    elif curve != "A03":          # csak A03 görbénél ismétlődik az előző érték
                        continue
                    if last is not None:
                        points.append((start + (pos - 1) * step, res, last))
            out.append({"meta": meta, "points": points})
    if not out:
        raise NoData("nincs idősor")
    return out


def _is_number(s):
    try:
        float(s)
        return True
    except (TypeError, ValueError):
        return False


def generation_forecast(series):
    """A termelés sorozata az inBiddingZone_Domain jelű; a fogyasztási (outBiddingZone) sorozat kimarad."""
    values = {}
    for s in series:
        if "outBiddingZone_Domain.mRID" in s["meta"]:
            continue
        for t, _, v in s["points"]:
            if "quantity" in v:
                values[t] = v["quantity"]
    if not values:
        raise NoData("nincs termelési sorozat")
    keys = sorted(values)
    return {"ts": [iso(t) for t in keys], "mw": [values[t] for t in keys]}


def load_outlook(series):
    """A60 = legkisebb, A61 = legnagyobb várható terhelés."""
    rows = {}
    for s in series:
        key = {"A60": "min", "A61": "max"}.get(s["meta"].get("businessType"))
        if not key:
            continue
        for t, res, v in s["points"]:
            if "quantity" in v:
                rows.setdefault((t, res), {})[key] = v["quantity"]
    if not rows:
        raise NoData("nincs min/max sorozat")
    return [{"start": iso(t), "res": res, "min": r.get("min"), "max": r.get("max")}
            for (t, res), r in sorted(rows.items())]


def margin(series):
    for s in series:
        for t, _, v in s["points"]:
            if "quantity" in v:
                return {"start": iso(t), "mw": v["quantity"]}
    raise NoData("nincs érték")


def reserves(series):
    """Óránként és irányonként: összes lekötött MW és a mennyiséggel súlyozott átlagár."""
    acc, currency = {}, set()
    for s in series:
        direction = DIRECTIONS.get(s["meta"].get("flowDirection.direction"), "unknown")
        if s["meta"].get("currency_Unit.name"):
            currency.add(s["meta"]["currency_Unit.name"])
        for t, _, v in s["points"]:
            if "quantity" not in v:
                continue
            a = acc.setdefault((t, direction), [0.0, 0.0, 0.0])
            a[0] += v["quantity"]
            if "procurement_Price.amount" in v:
                a[1] += v["quantity"] * v["procurement_Price.amount"]
                a[2] += v["quantity"]
    if not acc:
        raise NoData("nincs mennyiség")
    if len(currency) > 1:
        raise RuntimeError("vegyes pénznem: %s" % ", ".join(sorted(currency)))
    return {"currency": next(iter(currency), None),
            "rows": [{"ts": iso(t), "dir": d, "mw": round(a[0], 3),
                      "price": round(a[1] / a[2], 2) if a[2] else None}
                     for (t, d), a in sorted(acc.items())]}


def balancing_state(series):
    """Percértékek negyedórás átlaga, irányonként, az ENTSO-E irányjelölésével."""
    acc = {}
    for s in series:
        direction = DIRECTIONS.get(s["meta"].get("flowDirection.direction"), "unknown")
        for t, _, v in s["points"]:
            if "quantity" in v:
                q = t.replace(minute=t.minute - t.minute % 15)
                acc.setdefault((q, direction), []).append(v["quantity"])
    if not acc:
        raise NoData("nincs érték")
    return {"rows": [{"ts": iso(t), "dir": d, "mw": round(sum(x) / len(x), 2), "n": len(x)}
                     for (t, d), x in sorted(acc.items())]}


def queries(now):
    day = now.replace(hour=0, minute=0, second=0, microsecond=0)

    def span(a, b):
        return {"periodStart": a.strftime("%Y%m%d%H00"), "periodEnd": b.strftime("%Y%m%d%H00")}

    hour = dt.timedelta(hours=1)
    short = span(day - dt.timedelta(days=3) - hour, day + dt.timedelta(days=2) - hour)
    past = span(day - dt.timedelta(days=2) - hour, day + dt.timedelta(days=1) - hour)
    year = span(dt.datetime(now.year - 1, 12, 31, 23, tzinfo=UTC), dt.datetime(now.year, 12, 31, 23, tzinfo=UTC))

    def load(process):
        return dict(documentType="A65", processType=process, outBiddingZone_Domain=HU, **year)

    def contracted(process):
        return dict(documentType="A81", businessType="B95", processType=process, controlArea_Domain=HU,
                    **{"Type_MarketAgreement.Type": "A01"}, **past)

    return [
        ("generation_forecast", generation_forecast, dict(documentType="A71", processType="A01", in_Domain=HU, **short)),
        ("load_week", load_outlook, load("A31")),
        ("load_month", load_outlook, load("A32")),
        ("load_year", load_outlook, load("A33")),
        ("margin", margin, dict(documentType="A70", processType="A33", outBiddingZone_Domain=HU, **year)),
        ("reserve_fcr", reserves, contracted("A52")),
        ("reserve_afrr", reserves, contracted("A51")),
        ("reserve_mfrr", reserves, contracted("A47")),
        ("balancing_state", balancing_state, dict(documentType="A86", businessType="B33", area_Domain=HU, **past)),
    ]


def http_get(token, params, timeout=45):
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(params), headers={"SECURITY_TOKEN": token})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        body = e.read()
        if b"Acknowledgement_MarketDocument" in body:
            return body
        raise RuntimeError("HTTP %d" % e.code)


def collect(fetch, now=None):
    now = now or dt.datetime.now(UTC)
    data, errors = {}, {}
    for key, parse, params in queries(now):
        try:
            data[key] = parse(parse_series(fetch(params)))
        except Exception as e:      # egy adatkör hibája nem állítja meg a többit
            errors[key] = re.sub(r"securityToken=[^&\s]+", "securityToken=***", "%s: %s" % (type(e).__name__, e))[:200]
    return {"generated_utc": iso(now), "data": data, "errors": errors}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default="outlook.json")
    args = ap.parse_args(argv)
    token = os.environ.get("ENTSOE_TOKEN", "").strip()
    if not token:
        sys.exit("Hiányzik az ENTSOE_TOKEN környezeti változó.")
    result = collect(lambda params: http_get(token, params))
    for key, why in result["errors"].items():
        print("  %s: %s" % (key, why))
    if not result["data"]:
        sys.exit("Egyetlen adatkör sem érkezett; a meglévő fájl nem íródik felül.")
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
    print("Kész: %s (%d adatkör)" % (args.out, len(result["data"])))


if __name__ == "__main__":
    main()
