#!/usr/bin/env python3
"""Adatfrissesség-napló: dist/status.json.

Megmutatja, hogy az egyes adatkörök utolsó értéke mikorra vonatkozik és mennyivel régebbi a mostani időnél,
valamint a gyűjtés legutóbbi kísérletének eredményét (engineer-status.json). Így megkülönböztethető,
hogy a FORRÁS (ENTSO-E) késik – a fájl friss, de az utolsó adatóra régi –, vagy a GYŰJTÉS (a fájl maga régi).
A "log" az utolsó 72 futás tömör bejegyzése (az előző élő status.json-ból folytatódik, nincs commit).

Csak a már összegyűjtött fájlokat olvassa, hálózatot nem használ, kulcsot nem kezel.
Futtatás:  python status.py --dir dist
"""
import argparse
import json
import os
from datetime import datetime, timedelta, timezone

LOG_MAX = 72


def parse(s):
    if not s:
        return None
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return None


def iso(d):
    return d.strftime("%Y-%m-%dT%H:%M:%SZ") if d else None


def load(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def last_hour(ts, arrays):
    """A legkésőbbi óra, amelyre bármelyik tömbnek van (nem null) értéke. Hiányzó érték nem nulla."""
    best = None
    for a in arrays:
        if not isinstance(a, list):
            continue
        for i in range(min(len(a), len(ts)) - 1, -1, -1):
            if a[i] is not None:
                t = parse(ts[i])
                if t and (best is None or t > best):
                    best = t
                break
    return best


def entry(last, now, span_h, ref=None):
    """span_h: ennyi órát fed le az utolsó érték (óránkénti adatnál 1, pillanatértéknél 0).
    lag_h: az utolsó adat vége óta eltelt idő MOST; lag_at_collection_h: ugyanez a gyűjtés (ref, a fájl generálási ideje) pillanatában,
    vagyis a FORRÁS késése, a gyűjtés csúszásától függetlenül."""
    if last is None:
        return {"last_ts": None, "lag_h": None, "lag_at_collection_h": None}
    end = last + timedelta(hours=span_h)
    f = lambda t: round(max(0.0, (t - end).total_seconds() / 3600), 2)   # noqa: E731  (a még le nem zárult vagy jövőbeli óra késése 0)
    return {"last_ts": iso(last), "lag_h": f(now), "lag_at_collection_h": f(ref) if ref else None}


def build(dist, now, event=None, prev=None):
    E = load(os.path.join(dist, "engineer.json")) or {}
    D = load(os.path.join(dist, "data.json")) or {}
    F = load(os.path.join(dist, "frequency.json")) or {}
    X = load(os.path.join(dist, "hupx.json")) or {}
    S = load(os.path.join(dist, "engineer-status.json"))
    ets = E.get("hourly_ts") or []
    gen = list((E.get("generation") or {}).values())
    load_a = [(E.get("load") or {}).get("actual")]
    flows = [v.get("phys_net") for v in (E.get("flows") or {}).values() if isinstance(v, dict)]
    imb = [(E.get("imbalance") or {}).get(k) for k in ("long", "short")]
    eg, dg, fg = parse(E.get("generated_utc")), parse(D.get("generated_utc")), parse(F.get("generated_utc"))
    src = {
        "generation": entry(last_hour(ets, gen), now, 1, eg),
        "load": entry(last_hour(ets, load_a), now, 1, eg),
        "flows_physical": entry(last_hour(ets, flows), now, 1, eg),
        "imbalance": entry(last_hour(ets, imb), now, 1, eg),
    }
    hu = ((D.get("prices") or {}).get("zones") or {}).get("HU")
    src["price_da_hu"] = entry(last_hour(((D.get("prices") or {}).get("ts")) or [], [hu]), now, 0, dg)
    m = F.get("minute") or {}
    t0, step, mean = parse(m.get("t0")), m.get("step"), m.get("mean")
    fl = None
    if t0 and step and isinstance(mean, list):
        for i in range(len(mean) - 1, -1, -1):
            if mean[i] is not None:
                fl = t0 + timedelta(seconds=i * step)
                break
    src["frequency"] = entry(fl, now, 0, fg)
    files = {
        "engineer": iso(parse(E.get("generated_utc"))),
        "data": iso(parse(D.get("generated_utc"))),
        "frequency": iso(parse(F.get("generated_utc"))),
        "hupx": iso(parse(X.get("generated_utc"))),
    }
    age = lambda t: None if t is None else round(max(0.0, (now - t).total_seconds() / 3600), 2)   # noqa: E731
    file_age = {"engineer": age(eg), "data": age(dg), "frequency": age(fg), "hupx": age(parse(X.get("generated_utc")))}
    collector = None
    if isinstance(S, dict):
        collector = {"attempt_utc": iso(parse(S.get("generated_utc"))), "ok": S.get("ok"), "reason": S.get("reason"), "errors": (S.get("errors") or [])[:10]}
    log = [x for x in ((prev or {}).get("log") or []) if isinstance(x, dict) and x.get("t")]
    log.append({"t": iso(now), "event": event, "engineer_file": files["engineer"],
                "generation_last": src["generation"]["last_ts"], "generation_lag_h": src["generation"]["lag_h"], "generation_lag_at_collection_h": src["generation"]["lag_at_collection_h"], "engineer_age_h": file_age["engineer"],
                "load_last": src["load"]["last_ts"], "frequency_last": src["frequency"]["last_ts"]})
    seen, out = set(), []
    for x in reversed(log):          # azonos időbélyeg csak egyszer
        if x["t"] not in seen:
            seen.add(x["t"])
            out.append(x)
    log = list(reversed(out))[-LOG_MAX:]
    return {"generated_utc": iso(now), "event": event, "files_generated_utc": files, "file_age_h": file_age, "sources": src, "collector": collector, "log": log,
            "note": "lag_at_collection_h: az utolsó közölt adat vége és a fájl generálása között eltelt órák (óránkénti adatnál az óra végétől, frekvenciánál az időponttól) – a FORRÁS késése. file_age_h: a fájl kora most – a GYŰJTÉS csúszása. lag_h: az adat kora most (a kettő összege)."}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="dist")
    ap.add_argument("--event", default=os.environ.get("GITHUB_EVENT_NAME"))
    a = ap.parse_args()
    path = os.path.join(a.dir, "status.json")
    obj = build(a.dir, datetime.now(timezone.utc), a.event, load(path))
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    s = obj["sources"]
    print("status.json:", {k: v["lag_h"] for k, v in s.items()})


if __name__ == "__main__":
    main()
