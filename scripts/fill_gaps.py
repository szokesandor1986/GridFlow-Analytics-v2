#!/usr/bin/env python3
"""Hiányzó mérnöki adatsorok pótlása az engineer.json-ban (csak a v3 előnézet építésekor, hálózati kérés nélkül).

Ha az ENTSO-E a gyűjtéskor egyes adatkörökre nem válaszol, a gyűjtő a sikeres részekből is új fájlt ír, és a többi adatkör eltűnik
az oldalról. Ez a lépés a teljesen hiányzó adatsorokat pótolja, időbélyeg szerint illesztve, két forrásból, ebben a sorrendben:
  1. az éppen közzétett (előző) engineer.json,
  2. a v2 data ágán tárolt mért óránkénti adattár (hist/h/HU/<év>/): fogyasztás, fogyasztási előrejelzés, termelés.
Csak korábban közölt érték kerül be, a saját órájára; ami egyik forrásban sincs meg, az hiányzik marad (hiányzó nem nulla).
Amit pótolt, azt a `filled` mezőben adatkörönként feljegyzi (forrás, az utolsó pótolt óra), hogy a felület kiírhassa.

Használat: python3 fill_gaps.py --engineer dist/engineer.json [--prev prev/engineer.json] [--hist stored/hist]
"""
import argparse
import datetime as dt
import json
import os
import sys
import tempfile

# adatsor-útvonal -> adatkör (a modules kulcsa)
SERIES = {("load", "actual"): "load", ("load", "forecast"): "load"}
SERIES.update({("generation", k): "generation" for k in ("nuclear", "gas", "coal", "solar", "wind", "bio", "hydro", "other")})
SERIES.update({("solar_wind_forecast", k): "solar_wind_forecast" for k in ("solar", "wind")})
SERIES.update({("imbalance", k): "imbalance" for k in ("long", "short", "volume")})
SERIES.update({("balancing", k): "balancing" for k in (
    "afrr_up", "afrr_up_offered", "afrr_down", "afrr_down_offered", "afrr_price_up", "afrr_price_down")})
FLOW_FIELDS = {"phys_net": "flows", "sched_net": "sched", "sched_da_net": "sched", "ntc_in": "ntc", "ntc_out": "ntc"}
# pillanatnyi listák: csak friss előző fájlból vehetők át
FRESH_LISTS = ("outages_gen", "outages_tx")
FRESH_HOURS = 24


def parse_ts(s):
    return dt.datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp()


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def has_values(a):
    return isinstance(a, list) and any(is_num(x) for x in a)


def load_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def get(doc, path):
    for k in path:
        if not isinstance(doc, dict):
            return None
        doc = doc.get(k)
    return doc


def put(doc, path, value):
    for k in path[:-1]:
        if not isinstance(doc.get(k), dict):
            doc[k] = {}
        doc = doc[k]
    doc[path[-1]] = value


class Filler:
    def __init__(self, cur, prev, hist_dir):
        self.cur = cur
        self.hours = [parse_ts(t) for t in cur["hourly_ts"]]
        self.prev = prev if isinstance(prev, dict) and not prev.get("demo") else None
        self.prev_idx = {}
        if self.prev and isinstance(self.prev.get("hourly_ts"), list):
            self.prev_idx = {parse_ts(t): i for i, t in enumerate(self.prev["hourly_ts"])}
        self.hist_dir = hist_dir
        self.hist_cache = {}
        self.filled = {}

    def note(self, module, source, ts):
        f = self.filled.setdefault(module, {"sources": [], "last": None})
        if source not in f["sources"]:
            f["sources"].append(source)
        if ts is not None:
            iso = dt.datetime.fromtimestamp(ts, dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            if f["last"] is None or iso > f["last"]:
                f["last"] = iso

    def from_prev(self, path):
        src = get(self.prev, path) if self.prev else None
        if not isinstance(src, list):
            return [None] * len(self.hours)
        out = []
        for t in self.hours:
            i = self.prev_idx.get(t)
            v = src[i] if i is not None and i < len(src) else None
            out.append(v if is_num(v) else None)
        return out

    def hist(self, year, cat):
        key = (year, cat)
        if key not in self.hist_cache:
            doc = load_json(os.path.join(self.hist_dir, "h", "HU", str(year), cat + ".json")) if self.hist_dir else None
            ok = isinstance(doc, dict) and is_num(doc.get("t0")) and is_num(doc.get("step")) and isinstance(doc.get("series"), dict)
            self.hist_cache[key] = doc if ok else None
        return self.hist_cache[key]

    def from_hist(self, cat, name, ts):
        # az évpartíció a budapesti naptári év; a határóra miatt a szomszéd évet is megnézzük
        y = dt.datetime.fromtimestamp(ts + 3600, dt.timezone.utc).year
        for year in (y, y - 1):
            doc = self.hist(year, cat)
            if not doc:
                continue
            a = doc["series"].get(name)
            off = ts - doc["t0"]
            if isinstance(a, list) and off >= 0 and off % doc["step"] == 0:
                i = int(off // doc["step"])
                if i < len(a) and is_num(a[i]):
                    return a[i]
        return None

    def series(self, path, module):
        if has_values(get(self.cur, path)):
            return
        out = self.from_prev(path)
        for i, v in enumerate(out):
            if v is not None:
                self.note(module, "previous", self.hours[i])
        hist_key = None
        if path == ("load", "actual"):
            hist_key = ("load", "load")
        elif path == ("load", "forecast"):
            hist_key = ("load_forecast", "load_forecast")
        elif path[0] == "generation":
            hist_key = ("generation", path[1])
        if hist_key:
            for i, t in enumerate(self.hours):
                if out[i] is None:
                    v = self.from_hist(hist_key[0], hist_key[1], t)
                    if v is not None:
                        out[i] = v
                        self.note(module, "archive", t)
        if has_values(out):
            put(self.cur, path, out)

    def run(self, now):
        for path, module in SERIES.items():
            self.series(path, module)
        zones = set(self.cur.get("flows") or {}) | set((self.prev or {}).get("flows") or {})
        for cc in sorted(zones):
            for field, module in FLOW_FIELDS.items():
                self.series(("flows", cc, field), module)
        if not self.prev:
            return
        for key, module in (("installed_mw", "generation"), ("unit_capacity", "unit_capacity"), ("finance", "finance")):
            if not self.cur.get(key) and self.prev.get(key):
                self.cur[key] = self.prev[key]
                self.note(module, "previous", None)
        if not self.cur.get("units") and self.prev.get("units"):
            units = []
            for u in self.prev["units"]:
                old = u.get("mw")
                if not isinstance(old, list):
                    continue
                mw = []
                for t in self.hours:
                    i = self.prev_idx.get(t)
                    mw.append(old[i] if i is not None and i < len(old) and is_num(old[i]) else None)
                if has_values(mw):
                    units.append(dict(u, mw=mw))
                    for i, v in enumerate(mw):
                        if v is not None:
                            self.note("units", "previous", self.hours[i])
            if units:
                self.cur["units"] = units
        try:
            fresh = now - parse_ts(self.prev["generated_utc"]) <= FRESH_HOURS * 3600
        except (KeyError, ValueError):
            fresh = False
        if fresh:
            mods = self.cur.get("modules") or {}
            for key in FRESH_LISTS:
                if not mods.get(key) and not self.cur.get(key) and self.prev.get(key):
                    self.cur[key] = self.prev[key]
                    self.note(key, "previous", None)


def fill(cur, prev=None, hist_dir=None, now=None):
    """Visszatér a pótolt adatkörök szótárával; a `cur` helyben módosul."""
    if not isinstance(cur, dict) or not isinstance(cur.get("hourly_ts"), list) or cur.get("demo"):
        return {}
    f = Filler(cur, prev, hist_dir)
    f.run(now if now is not None else dt.datetime.now(dt.timezone.utc).timestamp())
    if f.filled:
        mods = cur.get("modules")
        if isinstance(mods, dict):
            for k in f.filled:
                if k in mods:
                    mods[k] = True
        cur["filled"] = f.filled
    return f.filled


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--engineer", required=True)
    ap.add_argument("--prev")
    ap.add_argument("--hist")
    a = ap.parse_args(argv)
    cur = load_json(a.engineer)
    if cur is None:
        print("fill_gaps: az engineer.json nem olvasható, nincs teendő.")
        return 0
    filled = fill(cur, load_json(a.prev) if a.prev else None, a.hist)
    if not filled:
        print("fill_gaps: nem volt pótolandó adatsor.")
        return 0
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(os.path.abspath(a.engineer)), suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(cur, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, a.engineer)
    for k, v in sorted(filled.items()):
        print("fill_gaps: %-20s forrás: %-18s utolsó óra: %s" % (k, "+".join(v["sources"]), v["last"] or "-"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
