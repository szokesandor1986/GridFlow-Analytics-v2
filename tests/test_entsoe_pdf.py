#!/usr/bin/env python3
"""scripts/extract_entsoe_pdf.py: a vetület oda-vissza számolása és a színek szerinti feszültségbesorolás (a PDF nélkül)."""
import importlib.util, math, os, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    spec = importlib.util.spec_from_file_location("ex", os.path.join(root, "scripts", "extract_entsoe_pdf.py"))
    ex = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ex)
except ImportError as e:      # scipy / shapely nélkül (pl. a közzétételi gépen) a teszt kihagyja magát
    print("kihagyva (hiányzó csomag: %s)" % e)
    sys.exit(0)

n_ok = 0
fail = 0


def ok(c, msg):
    global n_ok, fail
    n_ok += 1
    if c:
        print("  ok  ", msg)
    else:
        fail += 1
        print("  HIBA", msg)


p = [10.0, 0.7746, 7917.0, 1343.0, -1875.0]
for name, lon, lat in [("Budapest", 19.04, 47.5), ("Párizs", 2.35, 48.86), ("Helsinki", 24.94, 60.17), ("Madrid", -3.7, 40.4)]:
    x, y = ex.lcc_px(lon, lat, p)
    lo, la = ex.px_lcc(x, y, p)
    ok(abs(lo - lon) < 1e-6 and abs(la - lat) < 1e-6, "%s: a vetítés és a visszavetítés egyezik" % name)
x1, _ = ex.lcc_px(10.0, 50, p)
x2, _ = ex.lcc_px(10.0, 60, p)
ok(abs(x1 - p[3]) < 1e-6 and abs(x2 - p[3]) < 1e-6, "a középmeridián függőleges")
_, ya = ex.lcc_px(10.0, 40, p)
_, yb = ex.lcc_px(10.0, 60, p)
ok(ya > yb, "északabbra kisebb y (a kép teteje felé)")
ok({v[0] for v in ex.COLORS.values()} == {"750", "400", "330", "220", "110"}, "az öt megjelenített osztály mind szerepel")
ok(ex.COLORS[(255, 0, 0)] == ("400", "380–400") and ex.COLORS[(56, 168, 0)][0] == "220", "piros = 380–400 kV, zöld = 220 kV")
ok((238, 129, 238) not in ex.COLORS, "az egyenáramú (rózsaszín) vezeték nincs a kigyűjtött színek között")
print("%d HIBA / %d" % (fail, n_ok) if fail else "%d ellenőrzés rendben." % n_ok)
sys.exit(1 if fail else 0)
