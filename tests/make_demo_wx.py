"""A demo-wx/ mappa előállítása (kitalált adat, NEM valós mérés): az Időjárás oldal összefüggés-ábráinak ?demo=1 előnézetéhez.
Az időjárás a demo-hist/ magyar termeléséből és fogyasztásából származik (zajjal), hogy az ábrákon látszódjon valami; a kapcsolat kitalált.
Futtatás:  python tests/make_demo_wx.py"""
import json
import math
import pathlib
import sys

import numpy as np
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import hist_store as hs  # noqa: E402
import wxhist as wx  # noqa: E402

OUT = ROOT / "demo-wx"


def main():
    rng = np.random.default_rng(20261128)
    for p in (OUT / "h").glob("*.json") if (OUT / "h").exists() else []:
        p.unlink()
    for year in (2026,):                      # a demo-hist/ óránkénti partíciója csak a folyó évre van
        g = json.load(open(ROOT / "demo-hist" / "h" / "HU" / str(year) / "generation.json", encoding="utf-8"))
        grid = hs.year_grid(year)
        n = len(grid)
        sol = np.array([np.nan if v is None else v for v in g["series"]["solar"]], dtype=float)
        win = np.array([np.nan if v is None else v for v in g["series"]["wind"]], dtype=float)
        ok = ~np.isnan(sol)
        solmax = np.nanmax(sol) or 1.0
        winmax = np.nanmax(win) or 1.0
        ghi = np.where(ok, np.clip(sol / solmax * 950 * (1 + rng.normal(0, 0.06, n)), 0, None), np.nan)
        f = np.clip(win / winmax, 0, 1)
        wind100 = np.where(~np.isnan(win), np.clip(2.0 + 11.0 * np.sqrt(f) + rng.normal(0, 0.9, n), 0, None), np.nan)
        doy = np.array([t.dayofyear for t in grid.tz_convert(hs.BUD)])
        hod = np.array([t.hour for t in grid.tz_convert(hs.BUD)])
        temp = 11 + 12 * np.sin(2 * math.pi * (doy - 110) / 365) + 4 * np.sin(2 * math.pi * (hod - 9) / 24) + rng.normal(0, 2.2, n)
        temp = np.where(ok, temp, np.nan)
        cloud = np.where(ok, np.clip(50 + rng.normal(0, 30, n), 0, 100), np.nan)
        df = pd.DataFrame({"temp": temp, "wind100": wind100, "ghi": ghi, "cloud": cloud}, index=grid)
        wx.save_part(str(OUT), year, df)
    man = wx.build_manifest(str(OUT))
    man["demo"] = True
    hs.write_if_changed(str(OUT / "manifest.json"), man)
    print("demo-wx:", man["years"], man["last"])


if __name__ == "__main__":
    main()
