#!/usr/bin/env python3
"""Az átviteli hálózat és az európai térképalap előállítása a GFMap vetületében.

Kimenet (a gfmap-hu.js nézetablakával azonos koordináták, ezért a rétegek pontosan egymásra illenek):
  assets/gfgrid-hu.js  – a magyar nézetablakba eső vezetékek feszültségosztályonként (GFGridDataHU)
  assets/gfgrid-eu.js  – a nézetablakon kívüli vezetékek és az európai országhatárok (GFGridDataEU), késve töltődik

Források:
  - ha van --entsoe (scripts/extract_entsoe_pdf.py kimenete): az ENTSO-E „Interconnected Network of ENTSO-E 2024” térkép vezetékei egész Európában
    (a vonalak a térképen csomópontig érnek, a határokon átnyúlnak); ilyenkor az OSM csak a magyarországi 110–150 kV-os réteget és az alállomások
    nevét adja, az alállomásokat a legközelebbi ENTSO-E csomópontra illesztjük;
  - Magyarország vezetékei (>=110 kV) és alállomásai: © OpenStreetMap-közreműködők, ODbL 1.0 (scripts/fetch_osm_grid.py);
  - Magyarországon kívül: a PyPSA-Eur adattárban közölt, nem hivatalos ENTSO-E hálózati térkép-kivonat (GridKit, 2022. márc.),
    ahol a feszültség az ENTSO-E sávjainak alsó határa; a földrajzi pontosság korlátozott (a térkép a topológiai tisztaságot részesíti előnyben);
  - országhatárok: Natural Earth (közkincs), 1:10 millió.

Használat:
  python3 scripts/build_grid.py --ne ne_50m_admin_0_countries.geojson (--entsoe data-src/entsoe-grid.json | --kit lines.csv) [--osm data-src/osm-hu-grid.json] --out assets
"""
import argparse, csv, json, math, re, sys
from shapely.geometry import shape, box, LineString, MultiLineString, Polygon, MultiPolygon, Point
from shapely.ops import unary_union

R = 6371.0088
PHI1, PHI2, PHI0, LAM0 = map(math.radians, (46.0, 48.2, 47.1, 19.5))
N = math.log(math.cos(PHI1) / math.cos(PHI2)) / math.log(math.tan(math.pi / 4 + PHI2 / 2) / math.tan(math.pi / 4 + PHI1 / 2))
F = math.cos(PHI1) * math.tan(math.pi / 4 + PHI1 / 2) ** N / N
RHO0 = F / math.tan(math.pi / 4 + PHI0 / 2) ** N


def lcc(lon, lat):
    phi, lam = math.radians(lat), math.radians(lon)
    rho = F / math.tan(math.pi / 4 + phi / 2) ** N
    th = N * (lam - LAM0)
    return R * rho * math.sin(th), R * (RHO0 - rho * math.cos(th))


def load_view(js):
    s = open(js, encoding="utf-8").read()
    d = json.loads(s[s.index("{"):s.rindex("}") + 1])
    return d["w"], d["h"], d["ox"], d["oy"], d["s"]


CLASSES = ["750", "400", "330", "220", "110"]      # megjelenítési osztályok, nagyobb feszültség elöl
LABEL_HU = {"AL": "Albánia", "AT": "Ausztria", "BA": "Bosznia", "BE": "Belgium", "BG": "Bulgária", "BY": "Belarusz", "CH": "Svájc", "CZ": "Csehország", "DE": "Németország",
            "DK": "Dánia", "EE": "Észtország", "ES": "Spanyolország", "FI": "Finnország", "FR": "Franciaország", "GB": "Egyesült Királyság", "GR": "Görögország", "HR": "Horvátország",
            "HU": "Magyarország", "IE": "Írország", "IS": "Izland", "IT": "Olaszország", "LT": "Litvánia", "LU": "Luxemburg", "LV": "Lettország", "MD": "Moldova", "ME": "Montenegró",
            "MK": "Észak-Macedónia", "NL": "Hollandia", "NO": "Norvégia", "PL": "Lengyelország", "PT": "Portugália", "RO": "Románia", "RS": "Szerbia", "RU": "Oroszország",
            "SE": "Svédország", "SI": "Szlovénia", "SK": "Szlovákia", "TR": "Törökország", "UA": "Ukrajna", "XK": "Koszovó", "CY": "Ciprus", "MT": "Málta"}


# a felirat helye (hossz., szél.) ott, ahol az ábrázolt alak reprezentatív pontja ütközne a szomszédéval vagy rossz helyre esne
LABEL_LL = {"GB": (-0.3, 53.9), "IE": (-8.3, 53.3), "NO": (9.5, 61.3), "SE": (16.0, 62.3), "FI": (26.5, 63.8), "FR": (2.6, 46.9), "RU": (40.0, 57.0), "GR": (22.0, 39.3), "DK": (9.4, 56.1),
            "TR": (33.5, 39.2), "IS": (-19.0, 64.9)}
SKIP_LABEL = {"LU", "MT", "CY", "XK", "ME", "MK", "AL", "BA", "SI"}      # túl kicsi az Európa-nézetben (a magyar nézetben a szomszédok külön címkét kapnak)


def cls_of(kv):
    if kv >= 450:
        return "750"
    if kv >= 340:
        return "400"
    if kv >= 270:
        return "330"
    if kv >= 190:
        return "220"
    return "110"


def fmt(v):
    s = ("%.1f" % v).rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def to_path(geom, view, closed=False):
    W, H, OX, OY, S = view
    out = []

    def ring(coords, c):
        pts = [((x - OX) * S, (OY - y) * S) for x, y in coords]
        if len(pts) < 2:
            return
        out.append("M" + " ".join("%s %s" % (fmt(a), fmt(b)) for a, b in pts[:1]) + "L" + " ".join("%s %s" % (fmt(a), fmt(b)) for a, b in pts[1:]) + ("Z" if c else ""))

    def walk(g):
        if g.is_empty:
            return
        t = g.geom_type
        if t == "Polygon":
            ring(g.exterior.coords, True)
            for h in g.interiors:
                ring(h.coords, True)
        elif t == "LineString":
            ring(g.coords, False)
        elif t.startswith("Multi") or t == "GeometryCollection":
            for p in g.geoms:
                walk(p)
    walk(geom)
    return "".join(out)


def prj_geom(geom):
    def pt(c):
        return lcc(c[0], c[1])
    t = geom["type"]
    cs = geom["coordinates"]
    if t == "Polygon":
        return Polygon([pt(c) for c in cs[0]], [[pt(c) for c in h] for h in cs[1:]])
    if t == "MultiPolygon":
        return MultiPolygon([Polygon([pt(c) for c in p[0]], [[pt(c) for c in h] for h in p[1:]]) for p in cs])
    raise ValueError(t)


def read_kit(path):
    rows = []
    with open(path, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f, quotechar="'"):
            if r.get("under_construction") in ("t", "True", "true"):
                continue
            try:
                kv = float(r["voltage"])
            except (TypeError, ValueError):
                continue
            m = re.search(r"LINESTRING\(([^)]*)\)", r.get("geometry") or "")
            if not m:
                continue
            pts = []
            for pair in m.group(1).split(","):
                a = pair.split()
                if len(a) >= 2:
                    pts.append((float(a[0]), float(a[1])))      # lon lat
            if len(pts) >= 2:
                rows.append((kv, pts, r.get("underground") in ("t", "True", "true"), r.get("circuits")))
    return rows


def snap_subs(subs, nodes, tol=10.0):
    """Az OSM-alállomásokat a legközelebbi ENTSO-E vezetékcsomópontra húzza (tol km-en belül); ami nem illeszthető, kimarad,
    az azonos csomópontra esők összevonódnak (a legnagyobb feszültségosztály és az első név marad)."""
    from scipy.spatial import cKDTree
    import numpy as np
    pts = np.array(nodes)
    tree = cKDTree(pts)
    order = {c: i for i, c in enumerate(CLASSES)}
    out = {}
    for x, y, c, n in subs:
        d, i = tree.query((x, y))
        if d > tol:
            continue
        key = (round(float(pts[i][0]), 2), round(float(pts[i][1]), 2))
        if key in out:
            o = out[key]
            if order[c] < order[o[2]]:
                out[key] = (o[0], o[1], c, o[3] or n)
            elif not o[3] and n:
                out[key] = (o[0], o[1], o[2], n)
        else:
            out[key] = (key[0], key[1], c, n)
    print("alállomás illesztve:", len(out), "/", len(subs), file=sys.stderr)
    return list(out.values())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ne", required=True)
    ap.add_argument("--kit")
    ap.add_argument("--entsoe")
    ap.add_argument("--osm")
    ap.add_argument("--hu-js", default="assets/gfmap-hu.js")
    ap.add_argument("--out", default="assets")
    a = ap.parse_args()
    view = load_view(a.hu_js)
    W, H, OX, OY, S = view
    FRAME = box(OX, OY - H / S, OX + W / S, OY)
    # a nézetablak egy kis környezete: a kinti vezeték, ami a keretbe nyúlik, ne vágódjon el kopáran
    FRAME_IN = FRAME

    # --- országok
    ne = json.load(open(a.ne, encoding="utf-8"))["features"]
    ctr = {}
    hu_poly = None
    EUR = box(lcc(-26, 33)[0], lcc(-26, 33)[1], 1, 1)       # csak a durva vágókeret kell, lent pontosítjuk
    xs = [lcc(lo, la) for lo in (-26, 46) for la in (33, 72)]
    EUR = box(min(p[0] for p in xs) - 400, min(p[1] for p in xs) - 400, max(p[0] for p in xs) + 400, max(p[1] for p in xs) + 400)
    for f in ne:
        p = f["properties"]
        iso = p.get("ISO_A2") if p.get("ISO_A2") not in (None, "-99") else p.get("ISO_A2_EH")
        if iso in (None, "-99"):
            iso = {"France": "FR", "Norway": "NO"}.get(p.get("NAME"))
        if not iso or iso in ("GL", "SJ", "FO", "AQ"):
            continue
        g = f["geometry"]
        lons = [c[0] for poly in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]) for c in poly[0]]
        lats = [c[1] for poly in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]) for c in poly[0]]
        if max(lons) < -26 or min(lons) > 47 or max(lats) < 33 or min(lats) > 72.5:
            continue
        pg = prj_geom(g)
        if iso == "HU":
            hu_poly = pg
        ctr[iso] = pg
    if hu_poly is None:
        sys.exit("Nincs HU a Natural Earth fájlban.")

    countries = {}
    for iso, pg in ctr.items():
        near = pg.intersects(FRAME.buffer(40))
        pg = pg.intersection(EUR).simplify(0.45 if (near or iso == "HU") else 2.5, preserve_topology=True)     # a magyar keret környékén finomabb, mint a távoli országok
        if pg.is_empty:
            continue
        big = max(pg.geoms, key=lambda q: q.area) if pg.geom_type == "MultiPolygon" else pg
        c = big.representative_point()
        if iso in LABEL_LL:
            cx, cy = lcc(*LABEL_LL[iso]); c = Point(cx, cy)
        vx, vy = (c.x - OX) * S, (OY - c.y) * S
        countries[iso] = {"n": LABEL_HU.get(iso, iso), "d": to_path(pg, view, True), "lx": round(vx, 1), "ly": round(vy, 1)}
        if iso in SKIP_LABEL or iso not in LABEL_HU:
            countries[iso].pop("lx"); countries[iso].pop("ly")

    # --- vezetékek: (osztály, vetített km pontsor)
    lines = []        # [(cls, [(x,y)...], source)]
    hu_buf = hu_poly.buffer(6.0)
    n_kit = 0
    if not a.kit and not a.entsoe:
        sys.exit("Kell --entsoe vagy --kit.")
    ent_nodes = []
    if a.entsoe:
        eo = json.load(open(a.entsoe, encoding="utf-8"))
        for L in eo["lines"]:
            pr = [lcc(lo, la) for lo, la in L["p"]]
            if len(pr) < 2:
                continue
            if L["k"] == "110" and a.osm and hu_buf.contains(LineString(pr).interpolate(0.5, normalized=True)):
                continue      # a magyarországi 110–150 kV-ot az OSM adja (az ENTSO-E térkép nem rajzolja)
            lines.append((L["k"], pr, "entsoe", {"v": L["v"], "c": None}))
            n_kit += 1
            if L["k"] != "110":
                ent_nodes.extend(pr)
    for kv, pts, ug, circ in (read_kit(a.kit) if a.kit and not a.entsoe else []):
        pr = [lcc(lo, la) for lo, la in pts]
        ls = LineString(pr)
        if a.osm and hu_buf.contains(ls.interpolate(0.5, normalized=True)):
            continue      # a magyarországi szakaszt az OSM adja
        lines.append((cls_of(kv), pr, "kit", {"v": "%d" % round(kv), "c": circ}))
        n_kit += 1
    subs = []
    if a.osm:
        o = json.load(open(a.osm, encoding="utf-8"))
        for L in o["lines"]:
            if L.get("u"):
                continue
            pr = [lcc(lo, la) for lo, la in L["p"]]
            if a.entsoe and cls_of(L["v"]) != "110":
                continue
            if len(pr) >= 2:
                lab = "/".join(str(int(round(x))) for x in (L.get("vs") or [L["v"]]))
                lines.append((cls_of(L["v"]), pr, "osm", {"v": lab, "c": L.get("c")}))
        for s in o.get("subs", []):
            if s["v"] >= 220:
                x, y = lcc(s["x"], s["y"])
                subs.append((x, y, cls_of(s["v"]), s.get("n", "")))
        if a.entsoe and ent_nodes:
            subs = snap_subs(subs, ent_nodes)
    print("kit:", n_kit, "összes:", len(lines), "alállomás:", len(subs), file=sys.stderr)

    def collect(clip, tol):
        by = {c: [] for c in CLASSES}
        for c, pr, src, _m in lines:
            g = LineString(pr)
            g = g.intersection(clip) if clip is not None else g
            if g.is_empty:
                continue
            g = g.simplify(tol, preserve_topology=False)
            by[c].append(g)
        out = []
        for c in CLASSES:
            if by[c]:
                out.append({"k": c, "d": to_path(MultiLineString([x for g in by[c] for x in (g.geoms if g.geom_type.startswith("Multi") else [g]) if g.geom_type == "LineString"]), view)})
        return out

    inside = collect(FRAME_IN, 0.12)
    # kívül: a keret kiegészítője (a vezeték a határnál elvágva, hogy ne legyen kettős rajz)
    outside_clip = EUR.difference(FRAME_IN)
    outside = collect(outside_clip, 0.5)

    # vezetékenkénti adat a mutatóhoz (hover): osztály, névleges feszültség, áramkörök, forrás, ország, hossz (km), útvonal
    def country_of(pt):
        for iso, pg in ctr.items():
            b = pg.bounds
            if b[0] <= pt.x <= b[2] and b[1] <= pt.y <= b[3] and pg.contains(pt):
                return iso
        return None
    hov = []
    for c, pr, src, m in lines:
        g = LineString(pr).intersection(FRAME_IN)
        if g.is_empty:
            continue
        parts = [x for x in (g.geoms if g.geom_type.startswith("Multi") else [g]) if x.geom_type == "LineString"]
        if not parts:
            continue
        km = sum(x.length for x in parts)
        if km < 1.5:
            continue
        gs = MultiLineString([x.simplify(0.15, preserve_topology=False) for x in parts])
        mid = LineString(pr).interpolate(0.5, normalized=True)
        circ = None
        try:
            circ = int(float(m.get("c"))) if m.get("c") not in (None, "") else None
        except (TypeError, ValueError):
            circ = None
        hov.append({"k": c, "v": m["v"], "c": circ, "s": src, "o": country_of(mid), "l": round(km, 1), "d": to_path(gs, view)})
    print("hover-vonalak:", len(hov), file=sys.stderr)
    hu_lv = {"src": ("ENTSO-E 2024-es hálózati térkép (a rajzból kiolvasott vonalvezetés); a magyarországi 110–150 kV és az alállomások neve: © OpenStreetMap-közreműködők (ODbL)" if a.entsoe
                      else "Magyarország: © OpenStreetMap-közreműködők (ODbL); külföld: nem hivatalos ENTSO-E térkép-kivonat (GridKit, 2022)"), "levels": inside, "lines": hov,
             "subs": [[round((x - OX) * S, 1), round((OY - y) * S, 1), c, n] for x, y, c, n in subs if FRAME.contains(Point(x, y))]}
    eu = {"countries": countries, "levels": outside}
    with open("%s/gfgrid-hu.js" % a.out, "w", encoding="utf-8") as f:
        f.write("/* GridFlow: a magyar nézetablakba eső átviteli hálózat. Előállítja: scripts/build_grid.py. Ne szerkeszd kézzel. */\nwindow.GFGridDataHU=" + json.dumps(hu_lv, ensure_ascii=False, separators=(",", ":")) + ";\n")
    with open("%s/gfgrid-eu.js" % a.out, "w", encoding="utf-8") as f:
        f.write("/* GridFlow: az európai országhatárok (Natural Earth, közkincs) és a nézetablakon kívüli átviteli hálózat. Előállítja: scripts/build_grid.py. Ne szerkeszd kézzel. */\nwindow.GFGridDataEU=" + json.dumps(eu, ensure_ascii=False, separators=(",", ":")) + ";\n")
    import os
    for n in ("gfgrid-hu.js", "gfgrid-eu.js"):
        print(n, os.path.getsize("%s/%s" % (a.out, n)), "bájt")


if __name__ == "__main__":
    main()
