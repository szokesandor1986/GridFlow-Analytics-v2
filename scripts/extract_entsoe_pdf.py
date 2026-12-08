#!/usr/bin/env python3
"""A vezetékek kiolvasása az ENTSO-E „Interconnected Network of ENTSO-E 2024” vektoros PDF-térképéből.

A PDF (Esri ArcGIS Pro) a vezetékeket rövid, egyenes szakaszokként tartalmazza, színenként egy-egy feszültségszinttel.
Ez a szkript
  1. a poppler `pdftocairo -svg` kimenetéből kigyűjti a vonalszakaszokat (a hatásos transzformációval együtt),
  2. a fok-hálózat feliratainak (pdftotext -bbox) helyéből legkisebb négyzetek módszerével illeszt egy Lambert-féle kúpvetületet
     (a maradék a tesztfájlokon kb. 0,6 pont, azaz < 1 km), és a pont-koordinátákat visszaszámolja hossz./szél. fokra,
  3. a szakaszokat csomópontok mentén vonalakká fűzi, a jelölő „tüskéket” (többáramkörös jelzés) és a szaggatott
     (építés alatti, ill. kétáramkörös jelölő) rajzelemeket kihagyja,
  4. kiírja: data-src/entsoe-grid.json  {"source", "lines": [{"k": osztály, "v": feszültségfelirat, "p": [[hossz., szél.], …]}]}

Szín → feszültség (a térkép jelmagyarázata szerint): kék 750 kV, bíbor 500 kV, piros 380–400 kV, narancs 300–330 kV,
zöld 220 kV, fekete 132–150 kV. Az egyenáramú (rózsaszín) vezetékeket nem vesszük át.

Használat:
  python3 scripts/extract_entsoe_pdf.py ENTSOE_Grid_Map.pdf [--out data-src/entsoe-grid.json]
Szükséges: poppler-utils (pdftocairo, pdftotext), numpy, scipy, shapely.
"""
import argparse, collections, json, math, os, re, subprocess, sys, tempfile
import numpy as np
from scipy.optimize import least_squares, brentq
from scipy.spatial import cKDTree
from shapely.geometry import LineString

COLORS = {            # (r, g, b) -> (osztály, felirat)
    (0, 77, 168): ("750", "750"),
    (184, 18, 69): ("750", "500"),
    (255, 0, 0): ("400", "380–400"),
    (255, 166, 0): ("330", "300–330"),
    (56, 168, 0): ("220", "220"),
    (0, 0, 0): ("110", "132–150"),
}
SNAP = 0.15            # pont: két végpont ennél közelebb ugyanaz a csomópont
MIN_COMPONENT = 3.5    # pont: ennél rövidebb különálló darab jelölő tüske, nem vezeték
SIMPLIFY = 0.2         # pont (kb. 0,28 km)


def run(cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)


def parse_svg(path):
    s = open(path, encoding="utf-8").read()
    segs = []
    for m in re.finditer(r"<path ([^>]*?)/?>", s):
        a = m.group(1)
        st = re.search(r'stroke="rgb\(([^)]*)\)"', a)
        if not st or 'fill="none"' not in a or "stroke-dasharray" in a:
            continue
        col = tuple(int(round(float(x.strip("% ")) * 2.55)) for x in st.group(1).split(","))
        if col not in COLORS:
            continue
        d = re.search(r' d="([^"]+)"', a).group(1)
        tr = re.search(r'transform="matrix\(([^)]*)\)"', a)
        M = [float(x) for x in tr.group(1).split(",")] if tr else [1, 0, 0, 1, 0, 0]
        toks = re.findall(r"[ML]|-?[\d.]+(?:e-?\d+)?", d)
        subs, cur, i = [], [], 0
        while i < len(toks):
            if toks[i] == "M":
                if cur:
                    subs.append(cur)
                cur = []
                i += 1
            elif toks[i] == "L":
                i += 1
            else:
                x, y = float(toks[i]), float(toks[i + 1])
                i += 2
                cur.append((M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]))
        if cur:
            subs.append(cur)
        for sub in subs:
            for p, q in zip(sub, sub[1:]):
                segs.append((col, p, q))
    return segs


def lcc_px(lon, lat, p):
    lon0, n, k, px0, py0 = p[:5]
    rho = 1 / math.tan(math.pi / 4 + math.radians(lat) / 2) ** n
    th = n * math.radians(lon - lon0)
    return px0 + k * rho * math.sin(th), py0 + k * rho * math.cos(th)


def px_lcc(x, y, p):
    lon0, n, k, px0, py0 = p[:5]
    X, Y = (x - px0) / k, (y - py0) / k
    rho, th = math.hypot(X, Y), math.atan2(X, Y)
    return lon0 + math.degrees(th / n), math.degrees(2 * (math.atan(rho ** (-1 / n)) - math.pi / 4))


def fit_projection(bbox_html):
    s = open(bbox_html, encoding="utf-8").read()
    lab = []
    for a, b, c, d, t in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', s):
        m = re.fullmatch(r"(\d+)°([NEWS]?)", t)
        if not m:
            continue
        a, b, c, d = map(float, (a, b, c, d))
        cx, cy = (a + c) / 2, (b + d) / 2
        edge = "top" if cy < 40 else "bottom" if cy > 3250 else "left" if cx < 40 else "right"
        v = int(m.group(1))
        lab.append(("lat" if m.group(2) == "N" else "lon", -v if m.group(2) == "W" else v, edge, cx, cy))

    def res(p, L):
        e = {"top": p[5], "bottom": p[6], "left": p[7], "right": p[8]}
        out = []
        for kind, val, edge, cx, cy in L:
            horiz = edge in ("top", "bottom")
            t = e[edge]
            try:
                if kind == "lon":
                    f = (lambda lat: lcc_px(val, lat, p)[1 if horiz else 0] - t)
                    q = lcc_px(val, brentq(f, 10, 89), p)
                else:
                    f = (lambda lon: lcc_px(lon, val, p)[1 if horiz else 0] - t)
                    q = lcc_px(brentq(f, -60, 100), val, p)
                out.append(q[0] - cx if horiz else q[1] - cy)
            except ValueError:
                out.append(1e3)
        return out
    best = None
    for n0 in (0.7, 0.8):
        for k0 in (4000, 7000):
            p0 = [10, n0, k0, 1336, 1900 - k0, 21, 3271, 12, 3503]
            try:
                r = least_squares(lambda p: res(p, lab), p0, x_scale=[1, .1, 100, 10, 100, 5, 5, 5, 5], max_nfev=200)
            except Exception:
                continue
            good = [l for l, x in zip(lab, r.fun) if abs(x) < 50]
            r = least_squares(lambda p: res(p, good), r.x, x_scale=[1, .1, 100, 10, 100, 5, 5, 5, 5], max_nfev=300)
            rms = math.sqrt(np.mean(np.square(r.fun)))
            if best is None or rms < best[0]:
                best = (rms, r.x, len(good))
    return best


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("--out", default="data-src/entsoe-grid.json")
    a = ap.parse_args()
    tmp = tempfile.mkdtemp()
    svg, bb = os.path.join(tmp, "m.svg"), os.path.join(tmp, "b.html")
    run(["pdftocairo", "-svg", a.pdf, svg])
    run(["pdftotext", "-bbox", a.pdf, bb])
    rms, p, nlab = fit_projection(bb)
    print("vetület: n=%.4f, közép=%.3f°K, illesztési hiba %.2f pont (%d felirat)" % (p[1], p[0], rms, nlab), file=sys.stderr)
    if rms > 3:
        sys.exit("A vetület illesztése nem elég pontos (%.1f pont) – a PDF szerkezete megváltozott?" % rms)
    segs = parse_svg(svg)
    print("szakasz:", len(segs), file=sys.stderr)

    # csomópontok: közeli végpontok összevonása
    pts = np.array([q for _c, pq, qq in segs for q in (pq, qq)])
    tree = cKDTree(pts)
    parent = list(range(len(pts)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for i, j in tree.query_pairs(SNAP):
        ri, rj = find(i), find(j)
        if ri != rj:
            parent[ri] = rj
    node_of = [find(i) for i in range(len(pts))]
    pos = collections.defaultdict(list)
    for i, r in enumerate(node_of):
        pos[r].append(pts[i])
    npos = {r: np.mean(v, axis=0) for r, v in pos.items()}

    edges = {}
    for si, (c, _p, _q) in enumerate(segs):
        u, v = node_of[2 * si], node_of[2 * si + 1]
        if u != v:
            edges.setdefault(frozenset((u, v)), c)
    adj = collections.defaultdict(dict)
    for e, c in edges.items():
        u, v = tuple(e)
        adj[u][v] = c
        adj[v][u] = c

    # összefüggő darabok; a rövidek (jelölő tüskék) kimaradnak
    seen, keep = set(), set()
    for s0 in adj:
        if s0 in seen:
            continue
        comp, stack = [], [s0]
        seen.add(s0)
        while stack:
            u = stack.pop()
            comp.append(u)
            for v in adj[u]:
                if v not in seen:
                    seen.add(v)
                    stack.append(v)
        length = sum(np.linalg.norm(npos[u] - npos[v]) for u in comp for v in adj[u]) / 2
        if length >= MIN_COMPONENT:
            keep.update(comp)

    # láncok: a fokszám ≠ 2 csomópontokból (és a színváltásnál) indulnak
    used = set()
    chains = []

    def walk(u, v):
        c = adj[u][v]
        path = [u, v]
        used.add(frozenset((u, v)))
        while True:
            nxt = [w for w in adj[v] if w != path[-2] and adj[v][w] == c and frozenset((v, w)) not in used]
            if len(adj[v]) != 2 or len(nxt) != 1:
                break
            used.add(frozenset((v, nxt[0])))
            path.append(nxt[0])
            v = nxt[0]
        return c, path
    for u in sorted(keep):
        if len(adj[u]) == 2 and len(set(adj[u].values())) == 1:
            continue
        for v in adj[u]:
            if frozenset((u, v)) not in used:
                chains.append(walk(u, v))
    for u in sorted(keep):          # zárt hurkok
        for v in adj[u]:
            if frozenset((u, v)) not in used:
                chains.append(walk(u, v))

    lines = []
    for c, path in chains:
        ls = LineString([tuple(npos[n]) for n in path]).simplify(SIMPLIFY, preserve_topology=False)
        cls, label = COLORS[c]
        ll = [px_lcc(x, y, p) for x, y in ls.coords]
        lines.append({"k": cls, "v": label, "p": [[round(lo, 4), round(la, 4)] for lo, la in ll]})
    cnt = collections.Counter(l["k"] for l in lines)
    print("vonal:", len(lines), dict(cnt), file=sys.stderr)
    out = {"source": "ENTSO-E, Interconnected Network of ENTSO-E 2024 (vektoros PDF-térkép); a vonalvezetés a térkép rajzából kiolvasott, nem hivatalos adatállomány",
           "lines": lines}
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(a.out, os.path.getsize(a.out), "bájt", file=sys.stderr)


if __name__ == "__main__":
    main()
