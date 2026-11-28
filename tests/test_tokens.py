#!/usr/bin/env python3
"""A v3 vizuális nyelv tokenjeinek tesztje (böngésző nélkül): sorozatszínek, színpad, kontraszt, minőség-osztályok, mozgás.

Futtatás:  python -I tests/test_tokens.py
A sorozatszínek a dataviz-validátorral ellenőrzött lépések (világos: CVD ΔE 9,1 / sötét 8,4 a szomszédos pároknál);
a fizikai halmozási sorrend szomszédos zöld–piros párja figyelmeztetést kap (7,2 / 7,1), ezért ott másodlagos jelölés kötelező (jelmagyarázat, rés, címke).
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSS = open(os.path.join(ROOT, "assets/gf.css"), encoding="utf-8").read()
JS = open(os.path.join(ROOT, "assets/gfquality.js"), encoding="utf-8").read()
FAIL = []


def check(ok, msg):
    print(("  ok   " if ok else "  HIBA ") + msg)
    if not ok:
        FAIL.append(msg)


def block(selector_start):
    """Egy szabályblokk deklarációi a megadott kezdetű szelektortól a záró } -ig."""
    i = CSS.index(selector_start)
    j = CSS.index("{", i)
    depth, k = 0, j
    while True:
        if CSS[k] == "{":
            depth += 1
        elif CSS[k] == "}":
            depth -= 1
            if depth == 0:
                break
        k += 1
    return dict(re.findall(r"(--[\w-]+)\s*:\s*([^;}]+?)\s*(?=;|\})", CSS[j + 1:k]))


light = block(':root{color-scheme:light dark;') if ':root{color-scheme:light dark;' in CSS else block(":root{color-scheme:light dark")
dark = block(':root[data-theme="dark"]{')
stage = block("\n.stage{")
alias = block(":root,.stage{")

SER_LIGHT = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"]
SER_DARK = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#0ca30c", "#9085e9", "#e66767"]


def lum(h):
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def cr(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


print("[sorozatszínek]")
check([light["--c%d" % i] for i in range(1, 9)] == SER_LIGHT, "világos: --c1…--c8 a validált sorozat, rögzített sorrendben")
check([dark["--c%d" % i] for i in range(1, 9)] == SER_DARK, "sötét: --c1…--c8 a validált sötét lépések")
check([stage["--c%d" % i] for i in range(1, 9)] == SER_DARK, "színpad: a sorozatszínek a sötét lépések")

print("[erőforrás-típusok]")
want = {"--s-nuclear": "var(--c7)", "--s-coal": "var(--c8)", "--s-bio": "var(--c6)", "--s-hydro": "var(--c1)",
        "--s-gas": "var(--c2)", "--s-wind": "var(--c3)", "--s-solar": "var(--c4)", "--s-other": "var(--c5)"}
check(alias == want, "a nyolc erőforrás-típus aliasa a megállapodott sorozatszínre mutat %s" % ({k: v for k, v in alias.items() if want.get(k) != v}))
check(len(set(alias.values())) == 8, "minden típusnak külön színe van")
check("--turq" not in " ".join(alias.values()) and "--bgreen" not in " ".join(alias.values()), "a türkiz és a márkazöld nem adatsorozat-szín")
# fizikai halmozási sorrend (alulról): atom, szén, biomassza, víz, gáz, szél, nap, egyéb
order = ["--s-nuclear", "--s-coal", "--s-bio", "--s-hydro", "--s-gas", "--s-wind", "--s-solar", "--s-other"]
check(all(o in alias for o in order), "a halmozási sorrend mind a nyolc típust tartalmazza")

print("[színpad]")
for k in ("--page", "--surface", "--ink", "--ink2", "--muted", "--grid", "--neutral", "--link", "--turq", "--focus"):
    check(stage.get(k) == dark.get(k), "színpad %s = sötét téma (%s)" % (k, stage.get(k)))
check("color-scheme:dark" in CSS[CSS.index("\n.stage{"):CSS.index("\n.stage{") + 700], "a színpad color-scheme értéke dark")

print("[kontraszt]")
for name, t in (("világos", light), ("sötét", dark), ("színpad", stage)):
    for ink in ("--ink", "--ink2", "--muted"):
        for bg in ("--page", "--surface"):
            c = cr(t[ink], t[bg])
            check(c >= 4.5, "%s: %s a %s felületen %.1f:1 (≥4,5)" % (name, ink, bg, c))
for i in range(1, 9):
    c = cr(dark["--c%d" % i], dark["--surface"])
    check(c >= 3.0, "sötét felületen --c%d %.1f:1 (≥3)" % (i, c))
below = sorted(i for i in range(1, 9) if cr(light["--c%d" % i], light["--surface"]) < 3.0)
check(below == [3, 4, 5], "világos felületen pontosan a c3 (aqua/szél), c4 (sárga/nap), c5 (magenta/egyéb) van 3:1 alatt – ezeknél címke és táblázat kötelező (%s)" % below)
check(cr(stage["--turq"], stage["--surface"]) >= 3.0, "a türkiz a színpadon legalább 3:1")

print("[minőség-osztályok]")
for q in ("measured", "calculated", "estimated", "forecast", "missing"):
    check((".gq-%s" % q) in CSS, "gf.css: .gq-%s osztály" % q)
check(re.search(r"\.gq-calculated \.sw\{[^}]*repeating-linear-gradient\(45deg", CSS) is not None, "a számított jelölő 45°-os vonalkázás")
check(re.search(r"\.gq-forecast\{border-style:dashed", CSS) is not None, "az előrejelzett címke szaggatott keretű")
check(re.search(r"\.gq-estimated\{border-style:dotted", CSS) is not None, "a becsült címke pontozott keretű")
for w in ("MÉRT", "SZÁMÍTOTT", "BECSÜLT", "ELŐREJELZETT", "NINCS ADAT"):
    check(('"%s"' % w) in JS, "gfquality.js: a %s szó megvan" % w)
page = open(os.path.join(ROOT, "stilus.html"), encoding="utf-8").read()
for w in ("MÉRT", "SZÁMÍTOTT", "BECSÜLT", "ELŐREJELZETT", "NINCS ADAT"):
    check(w in page, "stilus.html: a %s szó a táblázatban is szerepel (JavaScript nélkül is)" % w)
check(not re.search(r"(^|\n)\.q[{:-]", CSS) and ".q-final" not in CSS, "a régi .q címkeszabályok megszűntek (egy nyelv van: .gq)")
check(".tagfuel{" in CSS and ".gqrev{" in CSS and "a.gq{" in CSS, "az erőmű-üzemanyag címke, a revíziós szó és a hivatkozásként használt .gq stílusa megvan")

print("[mozgás]")
check("@keyframes gf-flow" in CSS and "@keyframes gf-draw" in CSS, "a folyó nyíl és a kirajzolás animációja megvan")
m = re.search(r"@media \(prefers-reduced-motion:reduce\)\{([^@]*)\}", CSS[CSS.index("gf-flow"):])
check(m is not None and ".flow" in m.group(1) and "animation:none" in m.group(1), "csökkentett mozgásnál a folyó nyíl és a kirajzolás áll")
check(".offscreen .flow" in CSS and "animation-play-state:paused" in CSS, "a képernyőn kívüli elem animációja szünetel")
check("--dur-draw:600ms" in CSS and "--dur-count:1700ms" in CSS, "az időtartam-tokenek a megállapodottak (600 ms, 1700 ms)")

print("[skálák]")
for k, v in {"--sp-1": "4px", "--sp-8": "72px", "--fs-xs": "12px", "--fs-hero": "44px", "--r-card": "14px"}.items():
    check(re.search(re.escape(k) + r":" + re.escape(v), CSS) is not None, "%s = %s" % (k, v))
sp = [int(re.search(r"--sp-%d:(\d+)px" % i, CSS).group(1)) for i in range(1, 9)]
check(sp == [4, 8, 12, 16, 24, 32, 48, 72], "a térköz-skála 4 px alapú: %s" % sp)

print("\n%s" % ("MINDEN OK" if not FAIL else "%d HIBA:\n  - " % len(FAIL) + "\n  - ".join(FAIL)))
sys.exit(1 if FAIL else 0)
