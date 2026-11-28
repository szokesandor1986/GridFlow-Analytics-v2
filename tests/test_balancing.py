"""Kiegyenlítő energia (Stresszradar) adatréteg: balancing.py + backfill bekötés, kitalált kliensel, hálózat nélkül.
Futtatás:  python -I tests/test_balancing.py"""
import pathlib
import shutil
import sys
import tempfile

import numpy as np
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
import backfill as bf  # noqa: E402
import balancing as bal  # noqa: E402
import hist_store as hs  # noqa: E402
from fake_history_client import FakeHistoryClient  # noqa: E402

NOW = pd.Timestamp("2026-11-20 12:20", tz="UTC")
TMP = pathlib.Path(tempfile.mkdtemp(prefix="bal-test-"))
CHECKS = 0


def check(cond, msg):
    global CHECKS
    CHECKS += 1
    assert cond, msg


def test_parsers():
    idx = pd.date_range("2026-06-01", periods=8, freq="15min", tz="UTC")
    p = bal.imbalance_prices(pd.DataFrame({"Long": [1, 2, 3, 4, 5, 6, 7, 8.0], "Short": 10.0}, index=idx))
    check(list(p.columns) == ["long", "short"], "long/short oszlopok")
    one = bal.imbalance_prices(pd.DataFrame({"Imbalance Price": 5.0}, index=idx))
    check(list(one.columns) == ["long"], "egyetlen ár oszlop")
    cols = pd.MultiIndex.from_tuples([("Up", 1, "Offered"), ("Up", 1, "Activated"), ("Up", 2, "Activated"), ("Down", 3, "Offered")])
    b = bal.bids(pd.DataFrame(np.ones((8, 4)), index=idx, columns=cols))
    check(set(b.columns) == {"up", "up_offered", "down_offered"}, f"irányok {list(b.columns)}")
    check(b["up"].iloc[0] == 2.0, "két termékidősor aktivált teljesítménye összeadódik")
    check(bal.bids(None) is None and bal.act_prices(pd.DataFrame()) is None, "üres bemenet -> None")


def test_collect():
    root = TMP / "hist"
    c = FakeHistoryClient(NOW)
    s = pd.Timestamp("2026-10-01", tz=hs.BUD)
    e = pd.Timestamp("2026-10-15", tz=hs.BUD)
    rep, B = bf.collect(c, ["HU"], [("t", s, e)], NOW, str(root), workers=4, budget_s=600)
    check(rep[0]["err"] == 0, "nincs hiba")
    for cat in hs.BAL_CATS:
        df = hs.load_partition(str(root), "HU", 2026, cat)
        check(df is not None and len(df) > 0, f"{cat} tárolva")
        check(set(df.columns) <= set(hs.CATS[cat]["series"]), f"{cat} oszlopai ismertek: {list(df.columns)}")
        check(df.notna().any().any(), f"{cat} van érték")
    d = hs.load_partition(str(root), "HU", 2026, "bal_afrr")
    check(d["up"].min() >= 0 and "up_offered" in d.columns, "aFRR aktivált/ajánlott")
    # nem HU zóna nem kap kiegyenlítő energia kategóriát
    rep2, _ = bf.collect(c, ["AT"], [("t", s, e)], NOW, str(root), workers=4, budget_s=600)
    check(hs.load_partition(str(root), "AT", 2026, "imb_price") is None, "csak HU")
    check(hs.cat_zones("imb_price") == ["HU"], "cat_zones")


def main():
    try:
        test_parsers()
        test_collect()
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    print(f"test_balancing: {CHECKS} ellenőrzés OK")


if __name__ == "__main__":
    main()
