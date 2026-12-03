#!/usr/bin/env python3
"""REMIT bennfentes információk (UMM) a HUPX Inside Information Platformról. Kimenet: hupx.json.

Forrás: HUPX IIP, GET https://iip.hupx.hu/api/v1/umm (Authorization: Bearer <kulcs>).
A kulcs a HUPX_KEY környezeti változóból jön (GitHub Secret). Kulcs nélkül a program csendben kilép,
hiba esetén sem bukik el a workflow (a Mérnöki nézet kártyája ilyenkor egyszerűen nem jelenik meg).

Itt a villamosenergia-kiesések (ELECTRICITY, ACTIVE állapot) kellenek: a legutóbbi 7 nap óta és a következő
45 napban érvényes események. Az oldalon a forrás: HUPX IIP (REMIT).

Futtatás:  python hupx.py --out hupx.json
"""
import argparse
import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone

BASE = "https://iip.hupx.hu/api"
MAX_PAGES = 60
OPEN_END = "0001-01-01"


class Http:
    """get(url, params, headers) -> JSON; hibára kivétel status_code attribútummal."""

    def get(self, url, params=None, headers=None, timeout=60):
        import requests
        r = requests.get(url, params=params, headers=headers, timeout=timeout)
        if r.status_code >= 400:
            err = RuntimeError(f"HTTP {r.status_code}")
            err.status_code = r.status_code
            raise err
        return r.json()


def parse_dt(s):
    if not s or s.startswith(OPEN_END):
        return None
    return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(timezone.utc)


def iso(d):
    return d.strftime("%Y-%m-%dT%H:%M:%SZ") if d else None


def cap_now(intervals, now):
    """Az aktuális (különben a következő, különben az utolsó) kapacitásintervallum: (kieső, elérhető)."""
    iv = []
    for c in intervals or []:
        a, b = parse_dt(c.get("intervalStart")), parse_dt(c.get("intervalStop"))
        if a:
            iv.append((a, b, c))
    iv.sort(key=lambda x: x[0])
    cur = next((c for a, b, c in iv if a <= now and (b is None or now < b)), None)
    if cur is None:
        cur = next((c for a, b, c in iv if a > now), None)
    if cur is None and iv:
        cur = iv[-1][2]
    if not cur:
        return None, None
    return cur.get("unavailableCapacity"), cur.get("availableCapacity")


def planned_flag(v):
    """A közölt típus kis- és nagybetűtől függetlenül: True (tervezett), False (nem tervezett), None (nincs vagy ismeretlen).
    A HUPX-nál előfordul a "PLANNED" is, ezért nem szabad pontos egyezést nézni; az ismeretlen típus nem lehet "nem tervezett"."""
    t = str(v or "").strip().lower()
    if t == "planned":
        return True
    if t == "unplanned":
        return False
    return None


def plan_rank(p):
    """Rendezés: előbb a nem tervezett, aztán a tervezett, a végén a nem közölt típus."""
    return 0 if p is False else 1 if p is True else 2


def num_or_none(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f else None


def convert(it, now):
    """Egy UMM-verzió -> az oldal kiesés-formátuma. None, ha nem használható."""
    m = it.get("message") or {}
    ev, cap = m.get("event") or {}, m.get("capacity") or {}
    start, stop = parse_dt(ev.get("eventStart")), parse_dt(ev.get("eventStop"))
    if not start:
        return None
    unit = (cap.get("unitMeasure") or "MW").upper().replace("MAW", "MW")
    if unit != "MW":
        return None
    un, av = cap_now(cap.get("capacityIntervals"), now)
    nom = cap.get("installedCapacity")
    if av is None and un is not None and nom is not None:
        av = max(0.0, nom - un)
    asset = m.get("affectedAsset") or {}
    parts = m.get("marketParticipants") or []
    return {
        "thread": it.get("threadKey"), "title": m.get("title"),
        "name": asset.get("name") or m.get("title") or "?", "eic": asset.get("eic"),
        "participant": parts[0].get("name") if parts else None,
        "type": m.get("fuelType"), "event_type": ev.get("eventType"),
        "start": iso(start), "end": iso(stop), "open_end": stop is None,
        "planned": planned_flag(m.get("unavailabilityType")),
        "nominal_mw": nom, "avail_mw": av, "unavail_mw": un,
        "reason": m.get("unavailabilityReason"), "reason_hu": m.get("unavailabilityReasonHun"),
        "published": it.get("publishedAt"), "first_published": it.get("firstPublishedAt"),
        "version": it.get("versionNo"),
    }


def convert_gas(it, now):
    """Egy gáz-UMM verzió (tároló-, betáplálási stb. kiesés) -> az oldal formátuma. A mennyiséget és a mértékegységet úgy
    adjuk tovább, ahogy a HUPX közli (MCM/D, GWH): nem váltunk át és nem számolunk hozzá. None, ha az időszak nem ismert."""
    m = it.get("message") or {}
    ev, cap = m.get("event") or {}, m.get("capacity") or {}
    start, stop = parse_dt(ev.get("eventStart")), parse_dt(ev.get("eventStop"))
    if not start:
        return None
    un, nom, av = num_or_none(cap.get("unavailableCapacity")), num_or_none(cap.get("installedCapacity")), num_or_none(cap.get("availableCapacity"))
    if un is None and av is None:
        un_i, av_i = cap_now(cap.get("capacityIntervals"), now)
        un, av = num_or_none(un_i), num_or_none(av_i)
    asset = m.get("affectedAsset") or {}
    parts = m.get("marketParticipants") or []
    unit = str(cap.get("unitMeasure") or "").strip()
    return {
        "thread": it.get("threadKey"), "title": m.get("title"),
        "name": asset.get("name") or it.get("facilityName") or m.get("title") or "?", "facility": it.get("facilityName"),
        "eic": asset.get("eic"), "participant": parts[0].get("name") if parts else None,
        "event_type": ev.get("eventType"), "direction": str(m.get("direction") or "")[:40] or None,
        "start": iso(start), "end": iso(stop), "open_end": stop is None,
        "planned": planned_flag(m.get("unavailabilityType")), "unit": unit or None,
        "installed": nom, "unavailable": un, "available": av,
        "reason": m.get("unavailabilityReason"), "reason_hu": m.get("unavailabilityReasonHun"),
        "published": it.get("publishedAt"), "first_published": it.get("firstPublishedAt"), "version": it.get("versionNo"),
    }


def fetch_page(http, url, params, headers, errors, sleep=time.sleep):
    for attempt in range(3):
        try:
            return http.get(url, params=params, headers=headers)
        except Exception as e:
            st = getattr(e, "status_code", None)
            if st in (400, 401, 403, 422):
                errors.append(f"HUPX IIP: {e} (kulcs vagy paraméter hiba, nem próbálom újra)")
                return None
            if attempt == 2:
                errors.append(f"HUPX IIP: {e}")
                return None
            sleep(3 * (attempt + 1))
    return None


def fetch_all(http, key, filt, errors, sleep=time.sleep):
    """Az összes oldal egy szűrőre. A HUPX legfeljebb 1 lekérdezést enged másodpercenként, ezért az oldalak között vár.
    Visszaad: (elemek, oldalak száma)."""
    headers = {"Authorization": f"Bearer {key}"}
    items, cursor, pages = [], None, 0
    while pages < MAX_PAGES:
        params = dict(filt)
        if cursor:
            params["cursor"] = cursor
        js = fetch_page(http, f"{BASE}/v1/umm", params, headers, errors, sleep)
        if js is None:
            break
        pages += 1
        items += js.get("items") or []
        cursor = js.get("nextCursor")
        if not cursor:
            break
        sleep(1.1)   # a HUPX legfeljebb 1 lekérdezést enged másodpercenként (írásos válasz, 2026-12-03)
    else:
        errors.append(f"HUPX IIP: {MAX_PAGES} oldal után megszakítva")
    return items, pages


def latest_versions(items, conv, now):
    seen, out = set(), []
    for it in items:
        k = it.get("threadKey")
        if k in seen:
            continue
        seen.add(k)
        o = conv(it, now)
        if o:
            out.append(o)
    return out


def collect(http, key, now=None, sleep=time.sleep):
    now = now or datetime.now(timezone.utc)
    win = {"status": "ACTIVE", "limit": 500,
           "eventFrom": (now - timedelta(days=7)).strftime("%Y-%m-%d"),
           "eventTo": (now + timedelta(days=45)).strftime("%Y-%m-%d")}
    errors = []
    items, pages = fetch_all(http, key, dict(win, energyTypes="ELECTRICITY"), errors, sleep)
    out = latest_versions(items, convert, now)
    out.sort(key=lambda o: (plan_rank(o["planned"]), o["start"]))
    res = {"generated_utc": iso(now), "source": "HUPX Inside Information Platform (REMIT)", "pages": pages,
           "count": len(out), "items": out, "gas": None, "gas_pages": 0, "errors": errors}
    if pages == 0:        # a villamosenergia-lekérés nem sikerült (kulcs vagy hiba): a gázra sem próbálkozunk
        return res
    sleep(1.1)
    gerr = []
    gitems, gpages = fetch_all(http, key, dict(win, energyTypes="GAS"), gerr, sleep)
    errors += [e.replace("HUPX IIP:", "HUPX IIP (gáz):", 1) for e in gerr]
    if gpages:            # a gázlista csak sikeres lekérésnél készül: a hiányt ([] = nincs közlés) nem keverjük a hibával (None)
        g = latest_versions(gitems, convert_gas, now)
        g.sort(key=lambda o: (plan_rank(o["planned"]), o["start"]))
        res["gas"], res["gas_pages"] = g, gpages
    return res


PROBE_PAGES = 4          # kategóriánként legfeljebb ennyi oldal (a felderítéshez a szerkezet kell, nem a teljes adat)
COUNT_FIELDS = (("category",), ("message", "event", "eventType"), ("message", "event", "eventStatus"),
                ("message", "unavailabilityType"), ("message", "fuelType"), ("message", "capacity", "unitMeasure"))


def dig(d, path):
    for k in path:
        d = d.get(k) if isinstance(d, dict) else None
    return d


def key_paths(d, prefix="", depth=3, out=None):
    """A JSON kulcsútjai (legfeljebb 3 mélységig), értékek nélkül."""
    out = set() if out is None else out
    if isinstance(d, dict) and depth > 0:
        for k, v in d.items():
            out.add(prefix + k)
            key_paths(v, prefix + k + ".", depth - 1, out)
    elif isinstance(d, list) and d and depth > 0:
        key_paths(d[0], prefix + "[].", depth - 1, out)
    return out


def probe(http, key, now=None, sleep=time.sleep):
    """Felderítő próba a nem villamosenergia-közlésekhez (pl. gáz): csak a szerkezetet és a darabszámokat rögzíti
    (mezőnevek, kategóriák, típusok, mértékegységek), nevet, címet vagy résztvevőt nem. Ebből építjük meg később a valódi
    feldolgozót. Szűrő nélkül és gázra kérdez; a HUPX korlátja 1 lekérdezés/másodperc, ezt betartja."""
    now = now or datetime.now(timezone.utc)
    headers = {"Authorization": f"Bearer {key}"}
    base = {"status": "ACTIVE", "limit": 200,
            "eventFrom": (now - timedelta(days=7)).strftime("%Y-%m-%d"),
            "eventTo": (now + timedelta(days=45)).strftime("%Y-%m-%d")}
    errors, out = [], {}
    for label, extra in (("szűrő nélkül", {}), ("GAS", {"energyTypes": "GAS"})):
        items, cursor, pages = [], None, 0
        while pages < PROBE_PAGES:
            params = dict(base, **extra)
            if cursor:
                params["cursor"] = cursor
            js = fetch_page(http, f"{BASE}/v1/umm", params, headers, errors, sleep)
            if js is None:
                break
            pages += 1
            items += js.get("items") or []
            cursor = js.get("nextCursor")
            if not cursor:
                break
            sleep(1.1)
        sleep(1.1)
        counts = {}
        for path in COUNT_FIELDS:
            c = {}
            for it in items:
                v = dig(it, path)
                if isinstance(v, str) and len(v) <= 80:
                    c[v] = c.get(v, 0) + 1
            if c:
                counts[".".join(path)] = dict(sorted(c.items(), key=lambda kv: -kv[1])[:15])
        pubs = sorted(it.get("publishedAt") for it in items if it.get("publishedAt"))
        out[label] = {"filter": extra, "pages": pages, "more_pages": bool(cursor), "items": len(items),
                      "fields": sorted(set().union(*[key_paths(it) for it in items])) if items else [],
                      "counts": counts, "published_first": pubs[0] if pubs else None, "published_last": pubs[-1] if pubs else None,
                      "with_asset_name": sum(1 for it in items if dig(it, ("message", "affectedAsset", "name"))),
                      "with_capacity": sum(1 for it in items if dig(it, ("message", "capacity", "capacityIntervals")))}
    return {"generated_utc": iso(now), "source": "HUPX Inside Information Platform (REMIT), csak szerkezeti összesítés",
            "datasets": out, "errors": errors}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="hupx.json")
    ap.add_argument("--probe", action="store_true", help="felderítő próba (gáz és szűrő nélküli szerkezet) a hupx_probe.json-ba")
    args = ap.parse_args()
    key = os.environ.get("HUPX_KEY", "").strip()
    if not key:
        print("HUPX_KEY nincs megadva, a HUPX-gyűjtés kimarad.")
        return 0
    if args.probe:
        res = probe(Http(), key)
        for e in res["errors"]:
            print("HUPX HIBA:", e)
        for label, i in res["datasets"].items():
            print(f"HUPX próba [{label}]: {i['items']} tétel, {i['pages']} oldal | kategóriák: {i['counts'].get('category')} | mezők: {len(i['fields'])}")
        if not any(i["items"] for i in res["datasets"].values()) and res["errors"]:
            print("HUPX próba: nem sikerült adatot kérni, a fájl nem készül el.")
            return 0
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
        print("HUPX próba kész ->", args.out)
        return 0
    res = collect(Http(), key)
    for e in res["errors"]:
        print("HIBA:", e)
    if res["pages"] == 0:
        print("HUPX: nem sikerült adatot kérni, a hupx.json nem készül el.")
        return 0
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    print(f"HUPX: {res['count']} villamosenergia-kiesés ({res['pages']} oldal), gázközlés: {'nincs adat' if res['gas'] is None else len(res['gas'])} -> {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
