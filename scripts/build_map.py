"""A hazai térképalap (assets/gfmap-hu.js) előállítása a Natural Earth (közkincs) adataiból.

Forrás: https://github.com/nvkelso/natural-earth-vector (geojson/*.geojson), 1:10 millió.
Vetület: gömbi Lambert-féle kúpvetület (két alapszélesség), ugyanaz a képlet fut a böngészőben (GFMap.project), így az
erőművek koordinátái pontosan a térképre kerülnek. Kimenet: SVG-útvonalak egy 1000 egység széles nézetablakban.

Futtatás:  python3 scripts/build_map.py <geojson-könyvtár> <kimenet.js>
"""
import json
import math
import sys
from shapely.geometry import shape, box, LineString, MultiLineString, Polygon, MultiPolygon
from shapely.ops import unary_union

SRC = sys.argv[1] if len(sys.argv) > 1 else "."
OUT = sys.argv[2] if len(sys.argv) > 2 else "gfmap-hu.js"

# --- vetület: gömbi LCC, alapszélességek 46° és 48,2°, középpont 19,5° / 47,1°
R = 6371.0088  # km
PHI1, PHI2, PHI0, LAM0 = map(math.radians, (46.0, 48.2, 47.1, 19.5))
N = math.log(math.cos(PHI1) / math.cos(PHI2)) / math.log(math.tan(math.pi / 4 + PHI2 / 2) / math.tan(math.pi / 4 + PHI1 / 2))
F = math.cos(PHI1) * math.tan(math.pi / 4 + PHI1 / 2) ** N / N
RHO0 = F / math.tan(math.pi / 4 + PHI0 / 2) ** N


def lcc(lon, lat):
    phi, lam = math.radians(lat), math.radians(lon)
    rho = F / math.tan(math.pi / 4 + phi / 2) ** N
    th = N * (lam - LAM0)
    return R * rho * math.sin(th), R * (RHO0 - rho * math.cos(th))   # km, y észak felé nő


def load(name):
    return json.load(open("%s/%s.geojson" % (SRC, name), encoding="utf-8"))["features"]


def prj(geom):
    """Földrajzi koordináták (lon, lat) -> vetített km, shapely-geometriaként."""
    def pt(c):
        return lcc(c[0], c[1])
    t = geom["type"]
    cs = geom["coordinates"]
    if t == "Polygon":
        return Polygon([pt(c) for c in cs[0]], [[pt(c) for c in h] for h in cs[1:]])
    if t == "MultiPolygon":
        return MultiPolygon([Polygon([pt(c) for c in p[0]], [[pt(c) for c in h] for h in p[1:]]) for p in cs])
    if t == "LineString":
        return LineString([pt(c) for c in cs])
    if t == "MultiLineString":
        return MultiLineString([[pt(c) for c in l] for l in cs])
    raise ValueError(t)


# --- nézetablak: Magyarország határolókerete + margó
hu_feat = [f for f in load("ne_10m_admin_0_countries") if f["properties"].get("ISO_A2") == "HU" or f["properties"].get("ADM0_A3") == "HUN"][0]
hu = prj(hu_feat["geometry"])
x0, y0, x1, y1 = hu.bounds
W = 1000.0
MARG = 0.075
span_x = (x1 - x0) * (1 + 2 * MARG)
S = W / span_x            # egység / km
OX = x0 - (x1 - x0) * MARG
H = round((y1 - y0) * (1 + 2 * MARG) * S)
OY = y1 + (y1 - y0) * MARG   # a felső él (észak)
FRAME = box(OX, OY - H / S, OX + W / S, OY)   # km-ben, a vágáshoz


def to_view(x, y):
    return (x - OX) * S, (OY - y) * S


def fmt(v):
    s = ("%.1f" % v).rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def path(geom, close=True):
    out = []

    def ring(coords, closed):
        pts = [to_view(x, y) for x, y in coords]
        if len(pts) < 2:
            return
        out.append("M" + " ".join("%s %s" % (fmt(a), fmt(b)) for a, b in pts[:1]) + "L" + " ".join("%s %s" % (fmt(a), fmt(b)) for a, b in pts[1:]) + ("Z" if closed else ""))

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


def clip_simplify(g, tol_km):
    g = g.intersection(FRAME)
    return g.simplify(tol_km, preserve_topology=True)


data = {"w": 1000, "h": H, "lcc": {"R": R, "phi1": 46.0, "phi2": 48.2, "phi0": 47.1, "lam0": 19.5}, "ox": OX, "oy": OY, "s": S}

# --- szomszéd országok (ISO kód -> útvonal), Magyarország külön, finomabb egyszerűsítéssel
want = {"AT": "Ausztria", "SK": "Szlovákia", "UA": "Ukrajna", "RO": "Románia", "RS": "Szerbia", "HR": "Horvátország", "SI": "Szlovénia", "CZ": "Csehország", "PL": "Lengyelország", "BA": "Bosznia", "ME": "Montenegró", "BG": "Bulgária", "MD": "Moldova", "DE": "Németország", "IT": "Olaszország", "XK": "Koszovó", "MK": "Észak-Macedónia", "HU": "Magyarország"}
countries = {}
for f in load("ne_10m_admin_0_countries"):
    p = f["properties"]
    iso = p.get("ISO_A2") if p.get("ISO_A2") not in (None, "-99") else p.get("ISO_A2_EH")
    if iso in want and iso != "HU":
        g = prj(f["geometry"])
        if not g.intersects(FRAME):
            continue
        g = clip_simplify(g, 0.45)
        if not g.is_empty:
            c = g.representative_point()
            vx, vy = to_view(c.x, c.y)
            countries[iso] = {"name": want[iso], "d": path(g), "lx": round(vx, 1), "ly": round(vy, 1)}
data["countries"] = countries
hu_s = hu.simplify(0.18, preserve_topology=True)
data["hu"] = path(hu_s)

# --- megyék: a Natural Earth a megyei jogú városokat külön egységként adja, ezeket a környező megyéhez olvasztjuk
COUNTY = {"Bács-Kiskun": "Bács-Kiskun", "Baranya": "Baranya", "Békés": "Békés", "Borsod-Abaúj-Zemplén": "Borsod-Abaúj-Zemplén", "Budapest": "Budapest", "Csongrád": "Csongrád-Csanád", "Fejér": "Fejér",
          "Gyor-Moson-Sopron": "Győr-Moson-Sopron", "Hajdú-Bihar": "Hajdú-Bihar", "Heves": "Heves", "Jász-Nagykun-Szolnok": "Jász-Nagykun-Szolnok", "Komárom-Esztergom": "Komárom-Esztergom", "Nógrád": "Nógrád",
          "Pest": "Pest", "Somogy": "Somogy", "Szabolcs-Szatmár-Bereg": "Szabolcs-Szatmár-Bereg", "Tolna": "Tolna", "Vas": "Vas", "Veszprém": "Veszprém", "Zala": "Zala"}
ents = []
for f in load("ne_10m_admin_1_states_provinces"):
    p = f["properties"]
    if p.get("iso_a2") == "HU" or p.get("adm0_a3") == "HUN":
        ents.append((p.get("name"), prj(f["geometry"])))
base = {}
for nm, g in ents:
    if nm in COUNTY and (COUNTY[nm] not in base or g.area > base[COUNTY[nm]].area):
        base[COUNTY[nm]] = g
used = set(id(g) for g in base.values())
for nm, g in ents:
    if id(g) in used:
        continue
    best, ba = None, 0.0
    for cn, cg in base.items():
        a = g.buffer(1.0).intersection(cg.buffer(1.0)).area
        if a > ba:
            best, ba = cn, a
    if best:
        base[best] = unary_union([base[best], g]).buffer(0.6).buffer(-0.6)
counties = []
for cn, g in sorted(base.items()):
    g = g.simplify(0.2, preserve_topology=True)
    c = g.representative_point()
    vx, vy = to_view(c.x, c.y)
    counties.append({"name": cn, "d": path(g), "lx": round(vx, 1), "ly": round(vy, 1)})
data["counties"] = counties

# --- folyók és tavak
FRAME_BIG = FRAME


def river_feats():
    keep = {"Danube": "Duna", "Donau": "Duna", "Tisa": "Tisza", "Tisza": "Tisza", "Drau": "Dráva", "Drava": "Dráva", "Mur": "Mura", "Mura": "Mura", "Sava": "Száva", "Sio": "Sió", "Rába": "Rába", "Raab": "Rába", "Mosoni-Duna": "Mosoni-Duna", "Soroksari Duna": "Soroksári-Duna",
            "Zala": "Zala", "Hornád": "Hornád", "Sajó": "Sajó", "Körös": "Körös", "Zagyva": "Zagyva", "Ipoly": "Ipoly", "Mures": "Maros", "Latorica": "Latorica", "Crișul Repede": "Sebes-Körös", "Kupa": "Kupa"}
    out = []
    for src, big in (("ne_10m_rivers_lake_centerlines", True), ("ne_10m_rivers_europe", False)):
        for f in load(src):
            if not f["geometry"]:
                continue
            p = f["properties"]
            nm = p.get("name_en") or p.get("name")
            if nm not in keep and p.get("name") not in keep:
                continue
            g = prj(f["geometry"])
            if not g.intersects(FRAME):
                continue
            g = g.intersection(FRAME)
            if g.is_empty:
                continue
            label = keep.get(nm) or keep.get(p.get("name"))
            major = label in ("Duna", "Tisza", "Dráva", "Mura", "Száva", "Maros")
            out.append((label, major, g.simplify(0.25, preserve_topology=True)))
    return out


rivers = {}
for label, major, g in river_feats():
    r = rivers.setdefault(label, {"name": label, "major": major, "parts": []})
    r["parts"].append(g)
data["rivers"] = []
for label, r in rivers.items():
    merged = unary_union(r["parts"])
    c = merged.representative_point()
    vx, vy = to_view(c.x, c.y)
    data["rivers"].append({"name": label, "major": r["major"], "d": path(merged)})

lakes = []
for src in ("ne_10m_lakes", "ne_10m_lakes_europe"):
    for f in load(src):
        if not f["geometry"]:
            continue
        g = prj(f["geometry"])
        if not g.intersects(FRAME):
            continue
        g = g.intersection(FRAME)
        if g.is_empty or g.area < 6:
            continue
        p = f["properties"]
        nm = {"Balaton": "Balaton", "Lake Balaton": "Balaton", "Tisza": "Tisza-tó", "Lake Tisza": "Tisza-tó", "Neusiedl": "Fertő", "Neusiedlersee": "Fertő"}.get(p.get("name_en") or p.get("name"), None)
        c = g.representative_point()
        vx, vy = to_view(c.x, c.y)
        lakes.append({"name": nm, "d": path(g.simplify(0.15, preserve_topology=True)), "lx": round(vx, 1), "ly": round(vy, 1)})
data["lakes"] = lakes

# --- városok (elhelyezkedés a térképen; a nagyobb településeknek felirat)
names_hu = {"Budapest": "Budapest", "Debrecen": "Debrecen", "Szeged": "Szeged", "Miskolc": "Miskolc", "Pécs": "Pécs", "Győr": "Győr", "Nyíregyháza": "Nyíregyháza", "Kecskemét": "Kecskemét", "Székesfehérvár": "Székesfehérvár", "Szombathely": "Szombathely", "Szolnok": "Szolnok", "Tatabánya": "Tatabánya", "Veszprém": "Veszprém", "Zalaegerszeg": "Zalaegerszeg", "Békéscsaba": "Békéscsaba", "Eger": "Eger", "Kaposvár": "Kaposvár", "Salgótarján": "Salgótarján", "Sopron": "Sopron", "Dunaújváros": "Dunaújváros"}
cities = []
for f in load("ne_10m_populated_places_simple"):
    p = f["properties"]
    nm = p.get("name")
    if nm in names_hu and p.get("adm0_a3") == "HUN":
        x, y = lcc(f["geometry"]["coordinates"][0], f["geometry"]["coordinates"][1])
        vx, vy = to_view(x, y)
        cities.append({"name": names_hu[nm], "x": round(vx, 1), "y": round(vy, 1), "cap": nm == "Budapest", "pop": p.get("pop_max")})
data["cities"] = cities

js = "/* GridFlow hazai térképalap. Forrás: Natural Earth (közkincs), 1:10 millió; előállítja: scripts/build_map.py. Ne szerkeszd kézzel. */\nwindow.GFMapData=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
open(OUT, "w", encoding="utf-8").write(js)
print("kész:", OUT, len(js), "bájt;", "nézetablak 1000 x", H, "; országok:", sorted(countries), "; folyók:", [r["name"] for r in data["rivers"]], "; tavak:", [l["name"] for l in lakes], "; városok:", len(cities), "; megyék:", len(counties))
