#!/usr/bin/env python3
"""A földgáz-vezetékréteg előállítása: data-src/osm-gas.json -> assets/gfgrid-gas.js (kompakt, kerekített koordináták).

Az OSM-adatban az üzemeltető neve sokféleképpen szerepel (FGSZ, FGSZ ZRt, FGSZ Földgázszállító Zrt.), ezért osztályokba soroljuk:
  hu   a magyar átviteli rendszerüzemeltető (FGSZ) vezetékei
  tso  a szomszédos országok átviteli üzemeltetői (Gas Connect Austria, TAG, Eustream, Transgaz, Plinacro, Plinovodi, Ukrtransgaz, ...)
  dist egyéb (elosztó, ipari, ismeretlen üzemeltető)
A létesítményeket (kompresszorállomás, tároló) a nevük alapján soroljuk be; a fáklya, LPG, légsűrítő kimarad.
Futtatás: python3 scripts/build_gas.py   (a tesztek a kimenetet is ellenőrzik: tests/test_gasbuild.py)"""
import json, math, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "data-src", "osm-gas.json")
OUT = os.path.join(ROOT, "assets", "gfgrid-gas.js")

HU = re.compile(r"FGSZ|Földgázszállító|Foldgazszallito", re.I)
TSO = re.compile(r"Gas ?Connect|Trans Austria|\bTAG\b|Eustream|Transgaz|Plinacro|Plinovodi|Srbijagas|Укртрансгаз|Ukrtransgaz|Bulgartransgaz|GAZ-SYS|Net4Gas|Moldovatransgaz", re.I)
SHORT = [(HU, "FGSZ"), (re.compile(r"Gas ?Connect", re.I), "Gas Connect Austria"), (re.compile(r"Trans Austria|\bTAG\b", re.I), "TAG"), (re.compile(r"Eustream", re.I), "Eustream"),
         (re.compile(r"Transgaz", re.I), "Transgaz"), (re.compile(r"Plinacro", re.I), "Plinacro"), (re.compile(r"Plinovodi", re.I), "Plinovodi"),
         (re.compile(r"Укртрансгаз|Ukrtransgaz", re.I), "Ukrtransgaz"), (re.compile(r"Wiener Netze", re.I), "Wiener Netze"), (re.compile(r"Netz ?N(ö|O|iederösterreich)|Netz Niederösterreich", re.I), "Netz NÖ"),
         (re.compile(r"Netz Burgenland", re.I), "Netz Burgenland"), (re.compile(r"\bEVN\b", re.I), "EVN"), (re.compile(r"\bOMV\b", re.I), "OMV"), (re.compile(r"\bMOL\b", re.I), "MOL")]
SKIP_SITE = re.compile(r"fáklya|LPG|Légsűrítő|Luft|Druckluft|air compressor|MedFour|Gemenc kompresszor", re.I)
COMP = re.compile(r"kompresszor|Verdichter|compressor|kompresor", re.I)
STOR = re.compile(r"tároló|tározó|Speicher|storage|gasometer|gázómű|MMBF|MFGT", re.I)


def cls(op):
    op = op or ""
    return "hu" if HU.search(op) else "tso" if TSO.search(op) else "dist"


def short(op):
    for rx, s in SHORT:
        if rx.search(op or ""):
            return s
    return (op or "")[:40]


def km(l):
    t = 0.0
    for a, b in zip(l, l[1:]):
        la = math.radians((a[1] + b[1]) / 2)
        t += math.hypot((b[0] - a[0]) * 111.32 * math.cos(la), (b[1] - a[1]) * 110.57)
    return t


def r3(p):
    return [round(p[0], 3), round(p[1], 3)]


def build(d):
    lines = []
    for x in d.get("lines", []):
        l = [r3(p) for p in x.get("l", [])]
        dedup = [p for i, p in enumerate(l) if i == 0 or p != l[i - 1]]
        if len(dedup) < 2:
            continue
        o = {"c": cls(x.get("o")), "l": dedup}
        if x.get("o"):
            o["o"] = short(x["o"])
        if x.get("d"):
            o["d"] = int(x["d"])
        if x.get("p"):
            o["p"] = x["p"] if x["p"] != int(x["p"]) else int(x["p"])
        if x.get("n"):
            o["n"] = x["n"][:60]
        lines.append(o)
    lines.sort(key=lambda o: ("hu", "tso", "dist").index(o["c"]) * -1)   # a magyar vezeték kerül legfelülre rajzoláskor
    sites = []
    for s in d.get("sites", []):
        n = s.get("n") or ""
        if SKIP_SITE.search(n) or s.get("x") is None:
            continue
        k = "comp" if COMP.search(n) else "stor" if STOR.search(n) else None
        if not k:
            continue
        sites.append({"n": n[:60], "k": k, "o": short(s.get("o") or n), "x": round(s["x"], 3), "y": round(s["y"], 3)})
    km_by = {}
    for o in lines:
        km_by[o["c"]] = km_by.get(o["c"], 0) + km(o["l"])
    return {"src": d.get("source", ""), "fetched": d.get("fetched", ""), "bbox": d.get("bbox", ""), "lines": lines, "sites": sites, "km": {k: round(v) for k, v in km_by.items()}}


def main():
    d = json.load(open(SRC, encoding="utf-8"))
    g = build(d)
    js = "/* GridFlow: földgázvezetékek az OpenStreetMapból (ODbL 1.0). Előállítja: scripts/build_gas.py. Ne szerkeszd kézzel. */\nwindow.GFGasPipes=" + json.dumps(g, ensure_ascii=False, separators=(",", ":")) + ";\n"
    open(OUT, "w", encoding="utf-8").write(js)
    print("%s: %d vezeték, %d létesítmény, %.0f KB; km: %s" % (OUT, len(g["lines"]), len(g["sites"]), len(js.encode()) / 1024, g["km"]))


if __name__ == "__main__":
    sys.exit(main())
