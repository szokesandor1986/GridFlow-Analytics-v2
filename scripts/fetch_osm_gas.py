#!/usr/bin/env python3
"""A magyarországi (és a határ menti) földgáz-szállítóvezetékek az OpenStreetMapból (Overpass API) – egyszeri / ritka letöltés.

Kimenet: data-src/osm-gas.json: a nagy átmérőjű / nagy nyomású / szállítói üzemeltetésű gázvezetékek egyszerűsített vonalai,
valamint a névvel rendelkező gáz-létesítmények (kompresszorállomás, tároló, átadóállomás).
A GitHub Actions futtatja (osm-gas.yml); a feldolgozást (vetítés, rétegek) a scripts/build_gas.py végzi.

Adatforrás: © OpenStreetMap-közreműködők, ODbL 1.0 (https://www.openstreetmap.org/copyright).
Csak a szabványos könyvtárat használja."""
import argparse, json, math, os, re, sys, time, urllib.parse, urllib.request

MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
UA = "GridFlow-Analytics/2 (https://github.com/szokesandor1986/GridFlow-Analytics-v2; static map build)"
BBOX = "45.2,15.6,49.4,23.4"      # dél, nyugat, észak, kelet: Magyarország és a közvetlen környezete

Q_PIPES = """[out:json][timeout:240];
way["man_made"="pipeline"]["substance"="gas"](%s);
out geom tags;""" % BBOX
Q_SITES = """[out:json][timeout:180];
(
  nwr["man_made"="pipeline"]["substance"="gas"]["type"!="pipeline"]["location"!="underground"]["name"](%(b)s);
  nwr["industrial"~"gas|gas_storage|compressor"](%(b)s);
  nwr["man_made"~"^(compressor_station|gas_compressor|storage_tank)$"]["content"~"gas",i](%(b)s);
  nwr["name"~"kompresszor|gáztároló|gáztározó|FGSZ|MMBF|MFGT|Gas Connect|Eustream|Transgaz",i](%(b)s);
);
out center tags;""" % {"b": BBOX}

# szállító (átviteli) üzemeltetők: a vonal akkor is bekerül, ha nincs átmérő/nyomás adat
OPERATORS = re.compile(r"FGSZ|Eustream|Gas Connect|Transgaz|Plinacro|Srbijagas|Plinovodi|Ukrtransgaz|Bulgartransgaz|Moldovatransgaz|Magyar Gáz Tranzit|MGT|Trans Austria|TAG|Net4Gas", re.I)


def query(q, tries=4):
    last = None
    for k in range(tries):
        for url in MIRRORS:
            try:
                req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=300) as r:
                    return json.load(r)
            except Exception as e:      # noqa: BLE001 – a következő tükörre lépünk
                last = e
                print("Overpass hiba (%s): %s" % (url, e), file=sys.stderr)
                time.sleep(5 + 10 * k)
    raise SystemExit("Az Overpass nem érhető el: %s" % last)


def num(s):
    m = re.search(r"\d+(?:[.,]\d+)?", str(s or ""))
    return float(m.group(0).replace(",", ".")) if m else None


def dp(pts, tol):
    """Douglas–Peucker (fok-egységben)."""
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
    ap.add_argument("--out", default="data-src/osm-gas.json")
    a = ap.parse_args()
    lines, sites = [], []
    seen_ops = {}
    for e in query(Q_PIPES).get("elements", []):
        g = e.get("geometry") or []
        t = e.get("tags", {})
        if len(g) < 2:
            continue
        dia, pr, op = num(t.get("diameter")), num(t.get("pressure")), t.get("operator", "") or ""
        if t.get("location") in ("underwater",) and not OPERATORS.search(op):
            pass
        seen_ops[op] = seen_ops.get(op, 0) + 1
        big = (dia or 0) >= 400 or (pr or 0) >= 40 or bool(OPERATORS.search(op))
        if not big:
            continue
        pts = dp([(p["lon"], p["lat"]) for p in g], 0.002)       # ~200 m
        lines.append({"d": dia, "p": pr, "o": op[:40], "u": t.get("construction") is not None or t.get("proposed") is not None or t.get("disused") is not None,
                      "n": (t.get("name") or "")[:50], "l": [[round(x, 3), round(y, 3)] for x, y in pts]})
    for e in query(Q_SITES).get("elements", []):
        t = e.get("tags", {})
        c = e.get("center") or e
        if "lat" not in c or not t.get("name"):
            continue
        sites.append({"n": t.get("name")[:60], "x": round(c["lon"], 4), "y": round(c["lat"], 4), "k": t.get("industrial") or t.get("man_made") or "", "o": (t.get("operator") or "")[:40]})
    out = {"source": "© OpenStreetMap-közreműködők, ODbL 1.0", "fetched": time.strftime("%Y-%m-%d", time.gmtime()), "bbox": BBOX, "lines": lines, "sites": sites,
           "operators": sorted(seen_ops.items(), key=lambda kv: -kv[1])[:30]}
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("vezeték: %d, létesítmény: %d, méret: %d bájt" % (len(lines), len(sites), os.path.getsize(a.out)))
    print("üzemeltetők:", out["operators"][:12])
    if not lines:
        raise SystemExit("Nincs vezeték a válaszban.")


if __name__ == "__main__":
    main()
