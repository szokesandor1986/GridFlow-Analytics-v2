"""Kiegyenlítő energia (Stresszradar) – a hosszú távú adattár kategóriái a magyar ajánlati zónára.

Forrás (ENTSO-E Transparency Platform, a collector.py ugyanezeket a lekérdezéseket használja az aktuális ablakra):
  17.1.F  aktivált szabályozási energia ára (aFRR: A96, mFRR: A97)
  17.1.G  eltérési (kiegyenlítő energia) árak, 17.1.H az eltérés mennyisége
  12.3.E  aggregált szabályozási energia ajánlatok (aFRR: A51, mFRR: A47): irányonként ajánlott és aktivált teljesítmény
Nem találunk ki értéket: ami nem szerepel a közlésben, az hiányzik (NaN), nem nulla. Az óránkénti érték a negyedórás értékek átlaga.
Az eltérés mennyiségének mértékegysége (MW) az első éles futáson ellenőrizendő.

Tárolt kategóriák (csak HU): imb_price, imb_volume, bal_afrr, bal_mfrr, bal_price (lásd hist_store.CATS).
"""
import numpy as np
import pandas as pd

import hist_store as hs

ZONE = "HU"


def _num(s):
    return pd.to_numeric(s, errors="coerce")


def imbalance_prices(df):
    """Eltérési ár: a „long” és „short” oszlop (ha csak egy oszlop van, az az egységes ár: 'long' néven)."""
    if df is None or len(df) == 0:
        return None
    if isinstance(df, pd.Series):
        df = df.to_frame("Long")
    cols = {str(c).lower(): c for c in df.columns}
    lc = next((v for k, v in cols.items() if "long" in k), None)
    sc = next((v for k, v in cols.items() if "short" in k), None)
    out = {}
    if lc is not None:
        out["long"] = _num(df[lc])
    if sc is not None:
        out["short"] = _num(df[sc])
    if not out:
        out["long"] = _num(df.iloc[:, 0])
    return pd.DataFrame(out)


def imbalance_volume(obj):
    if obj is None or len(obj) == 0:
        return None
    s = obj.iloc[:, 0] if isinstance(obj, pd.DataFrame) else obj
    return pd.DataFrame({"volume": _num(s)})


def bids(df):
    """12.3.E: (irány, termékidősor, 'Offered'|'Activated') oszlopokból irányonként összeg; több termékidősor teljesítménye összeadódik."""
    if df is None or len(df) == 0:
        return None
    out = {}
    for d in ("Up", "Down"):
        for what, name in (("Activated", ""), ("Offered", "_offered")):
            cols = [c for c in df.columns if isinstance(c, tuple) and c[0] == d and str(c[-1]) == what]
            if cols:
                out[d.lower() + name] = df[cols].apply(pd.to_numeric, errors="coerce").sum(axis=1, min_count=1)
    return pd.DataFrame(out) if out else None


def act_prices(df):
    """17.1.F: 'Up' és 'Down' oszlop."""
    if df is None or len(df) == 0:
        return None
    out = {d.lower(): _num(df[d]) for d in ("Up", "Down") if d in df.columns}
    return pd.DataFrame(out) if out else None


def frames(raw):
    """raw: {imb_price, imb_volume, afrr_bids, mfrr_bids, afrr_price, mfrr_price} nyers lekérdezés-eredmények (vagy None).
    Eredmény: {kategória: óránkénti UTC DataFrame}. Üres kategória nem szerepel."""
    out = {}
    out["imb_price"] = imbalance_prices(raw.get("imb_price"))
    out["imb_volume"] = imbalance_volume(raw.get("imb_volume"))
    for tag in ("afrr", "mfrr"):
        out["bal_" + tag] = bids(raw.get(tag + "_bids"))
    pr = {}
    for tag in ("afrr", "mfrr"):
        p = act_prices(raw.get(tag + "_price"))
        if p is not None:
            for c in p.columns:
                pr[f"{tag}_{c}"] = p[c]
    out["bal_price"] = pd.DataFrame(pr) if pr else None
    res = {}
    for cat, df in out.items():
        if df is None or df.empty:
            continue
        h = hs.to_hourly_utc(df)
        if h is not None and h.notna().any().any():
            res[cat] = h
    return res


def store(root, frames_by_cat, save):
    """save(root, zone, cat, df) -> módosult fájlok (a backfill.store). Visszaadja a módosult fájlok számát."""
    n = 0
    for cat, df in frames_by_cat.items():
        n += save(root, ZONE, cat, df)
    return n
