#!/usr/bin/env python3
"""JAO Publication Tool (Core flow-based): első, felderítő változat. Kimenet: jao_probe.json.

A JAO API-leírása a válasz mezőit nem sorolja fel, ezért ez a program még nem készít oldalt: egy órányi
finalComputation, netPos és maxExchanges mintát kér le (Take=5), és elmenti a mezőneveket, a sorok számát és
néhány mintasort. Ebből építjük meg a kiesés/terhelés (CNEC) fület a valódi szerkezetre.

Betartott szabályok (JAO útmutató): egyszerre egy kérés, gzip, a rejected/messages mezők ellenőrzése, 429-nél várakozás,
rövid időszak (1 óra), kevés kérés. Kulcs nincs.

Futtatás:  python jao.py --out jao_probe.json

Éles gyűjtés (--core): az oldal "Korlátozó hálózati elemek" része. Három kérés óránként legfeljebb egyszer: netPos (a Core zónák nettó pozíciója,
előző napi + következő napi órák), maxExchanges (a magyar határok legnagyobb kétoldalú cseréje) és egyetlen óra finalComputation-je
(minden korlátozó hálózati elem, CNEC). A finalComputation egy órája kb. 19 000 sor (35 MB), ebből csak a "presolved" (a végleges
tartományt ténylegesen meghatározó) sorok maradnak. A gyűjtő nem ír felül egy meglévő fájlt, ha a CNEC-rész nem érkezett meg.

    python jao.py --core --out jao_core.json --prev jao_core.json
"""
import argparse
import json
import sys
import time
from datetime import datetime, timedelta, timezone

BASE = "https://publicationtool.jao.eu/core/api"
DATASETS = ("finalComputation", "netPos", "maxExchanges")
CORE_HUBS = ("AT", "BE", "CZ", "DE", "FR", "HR", "HU", "NL", "PL", "RO", "SI", "SK")
HU_NEIGHBOURS = ("AT", "HR", "RO", "SI", "SK")
CNEC_KEEP = ("tso", "cneName", "cneEic", "substationFrom", "substationTo", "elementType", "fmaxType", "hubFrom", "hubTo", "direction",
             "contName", "contTso", "u", "imax", "fmax", "frm", "fcore", "fref", "fall", "fuaf", "amr", "cva", "iva", "fltn", "ram",
             "minRamFactor", "justification")


class Http:
    def get(self, url, params=None, headers=None, timeout=120):
        import requests
        r = requests.get(url, params=params, headers=dict({"Accept-Encoding": "gzip"}, **(headers or {})), timeout=timeout)
        if r.status_code >= 400:
            err = RuntimeError(f"HTTP {r.status_code}")
            err.status_code = r.status_code
            try:
                err.retry_after = int(r.headers.get("Retry-After", ""))
            except ValueError:
                err.retry_after = None
            raise err
        return r.json()


def fmt(d):
    return d.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def get(http, url, params, errors, sleep=time.sleep):
    for attempt in range(3):
        try:
            return http.get(url, params=params)
        except Exception as e:
            st = getattr(e, "status_code", None)
            if st in (400, 404):
                errors.append(f"{url.rsplit('/', 1)[-1]}: {e} (nem próbálom újra)")
                return None
            if attempt == 2:
                errors.append(f"{url.rsplit('/', 1)[-1]}: {e}")
                return None
            ra = getattr(e, "retry_after", None)
            sleep(min(ra if ra else 5 * (attempt + 1) * (3 if st == 429 else 1), 90))
    return None


def probe(http, now=None, sleep=time.sleep):
    now = now or datetime.now(timezone.utc)
    start = (now - timedelta(days=1)).replace(hour=12, minute=0, second=0, microsecond=0)
    end = start + timedelta(hours=1)
    out, errors = {}, []
    for ds in DATASETS:
        js = get(http, f"{BASE}/data/{ds}", {"FromUtc": fmt(start), "ToUtc": fmt(end), "Take": 5}, errors, sleep)
        sleep(1)
        if js is None:
            continue
        rows = js.get("data") if isinstance(js, dict) else js
        info = {"top_keys": sorted(js.keys()) if isinstance(js, dict) else None, "rejected": js.get("rejected") if isinstance(js, dict) else None,
                "messages": js.get("messages") if isinstance(js, dict) else None, "totalRows": js.get("totalRows") if isinstance(js, dict) else None,
                "lastModifiedOn": js.get("lastModifiedOn") if isinstance(js, dict) else None}
        rows = rows if isinstance(rows, list) else []
        info["fields"] = sorted({k for r in rows if isinstance(r, dict) for k in r})
        info["sample"] = rows[:3]
        out[ds] = info
        if info["rejected"]:
            errors.append(f"{ds}: a JAO elutasította a kérést: {info['messages']}")
    mon = get(http, f"{BASE}/system/monitoring", {"FromUtc": fmt(start - timedelta(days=1)), "ToUtc": fmt(end)}, errors, sleep)
    return {"generated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "from": fmt(start), "to": fmt(end), "datasets": out,
            "monitoring": (mon[:12] if isinstance(mon, list) else mon), "errors": errors}


# ---------------------------------------------------------------------------------------------------------------------------
# Éles gyűjtés (--core)

def hour_start(d):
    return d.replace(minute=0, second=0, microsecond=0)


def iso(d):
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


def num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def rows_of(js):
    rows = js.get("data") if isinstance(js, dict) else js
    return rows if isinstance(rows, list) else []


def netpos_series(rows):
    """Óránkénti nettó pozíció a fő Core zónákra: {"hours": [ISO...], "hubs": {"HU": [MW|None...]}} (+: export, −: import).
    A JAO netPos adata 15 perces; az óra értéke az óra negyedóráinak átlaga (óránkénti adatnál maga az érték)."""
    by_hour = {}
    for r in rows:
        if isinstance(r, dict) and isinstance(r.get("dateTimeUtc"), str) and len(r["dateTimeUtc"]) >= 13:
            by_hour.setdefault(r["dateTimeUtc"][:13] + ":00:00Z", []).append(r)
    hours = sorted(by_hour)
    def avg(rs, h):
        v = [num(r.get("hub_" + h)) for r in rs]
        v = [x for x in v if x is not None]
        return round(sum(v) / len(v), 1) if v else None
    return {"hours": hours, "hubs": {h: [avg(by_hour[k], h) for k in hours] for h in CORE_HUBS}}


def bex_for_hu(rows, mtu):
    """A magyar határok legnagyobb kétoldalú cseréje az adott órára: {"AT>HU": MW, "HU>AT": MW, ...}."""
    row = next((r for r in rows if isinstance(r, dict) and r.get("dateTimeUtc") == mtu), None) or (rows[0] if rows else None)
    if not row:
        return None
    out = {}
    for n in HU_NEIGHBOURS:
        for a, b in ((n, "HU"), ("HU", n)):
            v = num(row.get(f"border_{a}_{b}"))
            if v is not None:
                out[f"{a}>{b}"] = v
    return out


def cnec_rows(rows):
    """Csak a végleges tartományt meghatározó (presolved) sorok, a szükséges mezőkkel és a főbb zónák PTDF-jével."""
    out = []
    for r in rows:
        if not isinstance(r, dict) or not r.get("presolved"):
            continue
        item = {k: r.get(k) for k in CNEC_KEEP}
        item["ptdf"] = {h: (round(r["ptdf_" + h], 4) if num(r.get("ptdf_" + h)) is not None else None) for h in CORE_HUBS}
        out.append(item)
    return out


def fetch_netpos(http, h0, errors, sleep=time.sleep):
    """A Core zónák nettó pozíciója az előző és a következő napra (óránkénti átlag), vagy None. A netPos 15 perces (48 óra = 192 sor);
    a JAO 400-zal válaszol, ha a ToUtc túl messze van előre, ezért szűkülő ablakkal próbáljuk."""
    npj, nerr = None, []
    for ahead in (24, 12, 1):
        nerr = []
        npj = get(http, f"{BASE}/data/netPos", {"FromUtc": fmt(h0 - timedelta(hours=24)), "ToUtc": fmt(h0 + timedelta(hours=ahead)), "Take": 400}, nerr, sleep)
        sleep(1)
        if npj is not None:
            nerr = []
            break
    errors.extend(nerr)
    if npj is None or (isinstance(npj, dict) and npj.get("rejected")):
        return None
    return netpos_series(rows_of(npj))


def collect(http, now=None, prev=None, sleep=time.sleep):
    """Visszaad: (eredmény | None, hibák). None: nincs mit felülírni (a CNEC-rész nem érkezett meg, vagy a meglévő fájl friss)."""
    now = now or datetime.now(timezone.utc)
    errors = []
    h0 = hour_start(now)
    if prev and prev.get("mtu") == iso(h0) and prev.get("cnec"):
        if prev.get("net_pos"):
            return None, ["a meglévő fájl már erre az órára vonatkozik, nem kérdezek újra"]
        # a CNEC-rész megvan, csak a nettó pozíció hiányzik: a nagy finalComputation-t nem kérjük le újra
        net = fetch_netpos(http, h0, errors, sleep)
        if not net or not net.get("hours"):
            return None, errors
        res = dict(prev); res["net_pos"] = net; res["generated_utc"] = now.strftime("%Y-%m-%dT%H:%M:%SZ"); res["errors"] = errors
        return res, errors
    net = fetch_netpos(http, h0, errors, sleep)
    fc, mtu, last_mod, total = None, None, None, None
    for back in range(0, 4):
        h = h0 - timedelta(hours=back)
        js = get(http, f"{BASE}/data/finalComputation", {"FromUtc": fmt(h), "ToUtc": fmt(h + timedelta(hours=1)), "Take": 30000}, errors, sleep)
        sleep(1)
        if js is None:
            continue
        if isinstance(js, dict) and js.get("rejected"):
            errors.append(f"finalComputation: a JAO elutasította a kérést: {js.get('messages')}")
            continue
        rows = rows_of(js)
        if rows:
            fc, mtu = rows, iso(h)
            last_mod, total = js.get("lastModifiedOn") if isinstance(js, dict) else None, js.get("totalRows") if isinstance(js, dict) else len(rows)
            break
    if not fc:
        errors.append("finalComputation: nincs adat az utolsó 4 órára")
        return None, errors
    hm = datetime.strptime(mtu, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    bxj = get(http, f"{BASE}/data/maxExchanges", {"FromUtc": fmt(hm), "ToUtc": fmt(hm + timedelta(hours=1)), "Take": 5}, errors, sleep)
    cn = cnec_rows(fc)
    mav = [r for r in fc if r.get("tso") == "MAVIR"]
    res = {"generated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "mtu": mtu, "last_modified": last_mod,
           "source": "JAO Publication Tool, Core flow-based (finalComputation, netPos, maxExchanges)",
           "counts": {"total": total, "presolved": len(cn), "mavir": len(mav), "mavir_presolved": sum(1 for r in mav if r.get("presolved"))},
           "net_pos": net, "bex": bex_for_hu(rows_of(bxj), mtu) if bxj is not None else None, "cnec": cn, "errors": errors}
    return res, errors


def main_core(args):
    import os
    prev = None
    if args.prev and os.path.exists(args.prev):
        try:
            with open(args.prev, encoding="utf-8") as f:
                prev = json.load(f)
        except Exception as e:
            print("JAO: a korábbi fájl nem olvasható:", e)
    res, errors = collect(Http(), prev=prev)
    for e in errors:
        print("JAO:", e)
    if res is None:
        print("JAO Core: nem írom felül ->", args.out)
        return 0
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    print(f"JAO Core kész: {res['mtu']} | CNEC: {res['counts']} | -> {args.out}")
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="jao_probe.json")
    ap.add_argument("--core", action="store_true", help="éles gyűjtés: korlátozó elemek, nettó pozíciók, MaxBex")
    ap.add_argument("--prev", default=None, help="a korábbi --core kimenet (ha ugyanarra az órára vonatkozik, nem kérdez újra)")
    args = ap.parse_args()
    if args.core:
        return main_core(args)
    res = probe(Http())
    for e in res["errors"]:
        print("JAO HIBA:", e)
    for ds, i in res["datasets"].items():
        print(f"JAO {ds}: mezők = {i['fields']} | sorok = {i['totalRows']} | rejected = {i['rejected']}")
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    print("JAO próba kész ->", args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
