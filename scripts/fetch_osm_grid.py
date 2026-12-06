#!/usr/bin/env python3
"""Magyarország átviteli hálózata az OpenStreetMapból (Overpass API) – egyszeri / ritka letöltés.

Kimenet: egy kis JSON (data-src/osm-hu-grid.json) a >=110 kV-os távvezetékekkel és alállomásokkal.
A GitHub Actions futtatja (osm-grid.yml); a feldolgozást (vetítés, egyesítés az ENTSO-E vázzal) a scripts/build_grid.py végzi.

Adatforrás: © OpenStreetMap-közreműködők, ODbL 1.0 (https://www.openstreetmap.org/copyright).
Csak a szabványos könyvtárat használja."""
import argparse, json, math, sys, time, urllib.parse, urllib.request

MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
UA = "GridFlow-Analytics/2 (https://github.com/szokesandor1986/GridFlow-Analytics-v2; static map build)"

Q_LINES = """[out:json][timeout:180];
area["ISO3166-1"="HU"][admin_level=2]->.a;
way["power"="line"]["voltage"~"^[1-9][0-9]{5}"](area.a);
out geom tags;"""
Q_SUBS = """[out:json][timeout:120];
area["ISO3166-1"="HU"][admin_level=2]->.a;
nwr["power"="substation"]["voltage"~"^[1-9][0-9]{5}"](area.a);
out center tags;"""


def query(q, tries=4):
    last = None
    for k in range(tries):
        for url in MIRRORS:
            try:
                req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=240) as r:
                    return json.load(r)
            except Exception as e:      # noqa: BLE001 – a következő tükörre lépünk
                last = e
                print("Overpass hiba (%s): %s" % (url, e), file=sys.stderr)
                time.sleep(5 + 10 * k)
    raise SystemExit("Az Overpass nem érhető el: %s" % last)


def kv_list(tag):
    out = []
    for p in str(tag or "").replace(",", ";").split(";"):
        p = p.strip()
        if p.isdigit():
            out.append(int(p) / 1000.0)
    return out


def dp(pts, tol):
    """Douglas–Peucker (fok-egységben, kis területen elég jó)."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]; bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy) or 1e-12
        m, mi = -1.0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * (px - ax) - dx * (py - ay)) / L
            if d > m:
                m, mi = d, i
        if m > tol and mi > 0:
            keep[mi] = True; stack.append((a, mi)); stack.append((mi, b))
    return [p for p, k in zip(pts, keep) if k]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data-src/osm-hu-grid.json")
    a = ap.parse_args()
    lines, subs = [], []
    for e in query(Q_LINES).get("elements", []):
        g = e.get("geometry") or []
        t = e.get("tags", {})
        vs = kv_list(t.get("voltage"))
        if len(g) < 2 or not vs or max(vs) < 110:
            continue
        pts = dp([(p["lon"], p["lat"]) for p in g], 0.0006)      # ~50 m
        lines.append({"v": max(vs), "vs": sorted(set(vs), reverse=True), "c": t.get("circuits"), "u": t.get("construction") is not None or t.get("proposed") is not None,
                      "p": [[round(x, 4), round(y, 4)] for x, y in pts]})
    for e in query(Q_SUBS).get("elements", []):
        t = e.get("tags", {})
        vs = kv_list(t.get("voltage"))
        c = e.get("center") or e
        if not vs or "lat" not in c:
            continue
        subs.append({"v": max(vs), "n": t.get("name", ""), "x": round(c["lon"], 4), "y": round(c["lat"], 4)})
    out = {"source": "© OpenStreetMap-közreműködők, ODbL 1.0", "fetched": time.strftime("%Y-%m-%d", time.gmtime()), "lines": lines, "subs": subs}
    import os
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("vonal: %d, alállomás: %d, méret: %d bájt" % (len(lines), len(subs), os.path.getsize(a.out)))
    if not lines:
        raise SystemExit("Nincs vonal a válaszban.")


if __name__ == "__main__":
    main()
