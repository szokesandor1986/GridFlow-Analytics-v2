"""Kitalált ENTSO-E kliens a forgó tömeg (inertia.py) teszteléséhez és a DEMO adathoz. NEM valós mérés.

A FakeHistoryClient termelési modelljét zónánként átméretezi, és az nett=False hívásra a valódi entsoe-py alakját adja:
(típus, fajta) oszlopok, a szivattyús-tározós víznek külön „Actual Consumption” oszlopa van. A típusok finomabbak, mint a
collector.GROUPS csoportjai (lignit és kőszén, átfolyásos/tározós/szivattyús víz, tengeri szél).
"""
import numpy as np
import pandas as pd
from entsoe.exceptions import NoMatchingDataError

from fake_client import BUD, lh
from fake_history_client import FakeHistoryClient

# zóna: (méretezés, atomerőmű MW, szénarány, tározós víz, szivattyú, tengeri szél, szél-szorzó)
PROFILE = {
    "HU": (1.0, 1900, 0.4, 0, 0, 0, 1.0), "AT": (1.3, 0, 0.0, 450, 320, 0, 2.0), "SK": (0.6, 1800, 0.3, 80, 0, 0, 0.2), "RO": (1.5, 1300, 1.2, 250, 0, 0, 6.0),
    "RS": (0.9, 0, 2.5, 400, 0, 0, 1.0), "HR": (0.5, 0, 0.0, 200, 0, 0, 2.5), "SI": (0.3, 700, 0.4, 20, 0, 0, 0.0), "UA": (1.4, 0, 1.0, 0, 0, 0, 1.0),
    "DE_LU": (11.0, 0, 5.0, 300, 2500, 900, 24.0), "CZ": (1.7, 3900, 2.0, 60, 100, 0, 0.3), "FR": (9.0, 38000, 0.2, 5500, 1500, 0, 12.0),
    "IT": (5.0, 0, 1.0, 2500, 400, 0, 5.0), "PL": (3.2, 0, 9.0, 40, 250, 0, 12.0), "ES": (4.5, 5500, 0.6, 2200, 900, 0, 20.0),
    "NL": (2.5, 480, 0.8, 0, 0, 800, 6.0), "BE": (1.8, 3500, 0.0, 0, 800, 600, 4.0), "CH": (1.2, 2400, 0.0, 2500, 700, 0, 0.1),
    "PT": (1.5, 0, 0.3, 700, 200, 0, 5.0), "GR": (0.9, 0, 1.0, 400, 0, 0, 3.0), "BG": (0.8, 1900, 2.0, 100, 150, 0, 1.5),
    "FI": (1.4, 3200, 0.3, 0, 0, 0, 6.0), "SE_1": (0.4, 0, 0.0, 3400, 0, 0, 2.0), "SE_2": (0.9, 0, 0.0, 4400, 0, 0, 5.0),
    "SE_3": (2.0, 6800, 0.1, 1200, 0, 0, 3.0), "SE_4": (0.6, 0, 0.0, 200, 0, 0, 3.0), "NO_1": (0.9, 0, 0.0, 1800, 0, 0, 0.5),
    "NO_2": (1.1, 0, 0.0, 6000, 0, 0, 1.5), "NO_3": (0.6, 0, 0.0, 2800, 0, 0, 1.5), "NO_4": (0.5, 0, 0.0, 3000, 0, 0, 1.5),
    "NO_5": (0.5, 0, 0.0, 3500, 0, 0, 0.1), "DK_2": (0.4, 0, 0.1, 0, 0, 100, 0.8), "DK_1": (0.6, 0, 0.3, 0, 0, 500, 3.0),
}


class FineClient(FakeHistoryClient):
    """A zónák az országos HU-modellből méretezve; az ismeretlen zónák 1,0-s méretezést kapnak. A `nodata` zónákra NoMatchingDataError."""

    def __init__(self, now, nodata=()):
        super().__init__(now)
        self.nodata = set(nodata)

    def query_generation(self, zone, start, end, nett=False, **kw):
        if zone in self.nodata:
            raise NoMatchingDataError
        base = super().query_generation("HU", start, end, nett=nett, **kw)
        sc, nuc, coal, res, pump, offs, wnd = PROFILE.get(zone, (1.0, 0, 0.5, 0, 0, 0, 1.0))
        idx = base.index
        h = lh(idx.tz_convert("UTC"))
        cols = {}
        cols["Fossil Gas"] = base["Fossil Gas"] * sc
        cols["Solar"] = base["Solar"] * sc
        if nuc:
            cols["Nuclear"] = 0 * base["Solar"] + nuc
        if coal:
            lig = base["Fossil Brown coal/Lignite"] * coal
            cols["Fossil Brown coal/Lignite"] = lig * 0.7
            cols["Fossil Hard coal"] = lig * 0.3
        if wnd:
            cols["Wind Onshore"] = base["Wind Onshore"] * wnd
        if offs:
            cols["Wind Offshore"] = base["Wind Onshore"] * offs / 100.0
        cols["Biomass"] = base["Biomass"] * sc
        cols["Waste"] = base["Waste"] * sc
        cols["Hydro Run-of-river and poundage"] = base["Hydro Run-of-river and poundage"] * sc * 3
        if res:
            cols["Hydro Water Reservoir"] = res * (0.5 + 0.5 * np.exp(-((h - 19) ** 2) / 20.0)) * (1 + 0 * base["Solar"])
        cols["Other"] = base["Other"] * sc
        out = pd.DataFrame(cols, index=idx).clip(lower=0)
        if nett:
            return out
        if pump:
            turb = pump * np.exp(-((h - 19) ** 2) / 6.0)              # turbinaüzem este
            cons = pump * 0.9 * np.exp(-((h - 13) ** 2) / 8.0)        # szivattyúzás délben
            out["Hydro Pumped Storage"] = pd.Series(turb, index=idx)
            out[("Hydro Pumped Storage", "Actual Consumption")] = pd.Series(cons, index=idx)
        out.columns = pd.MultiIndex.from_tuples([c if isinstance(c, tuple) else (c, "Actual Aggregated") for c in out.columns])
        return out
