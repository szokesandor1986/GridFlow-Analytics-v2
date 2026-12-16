"""A Fingrid-referencia letöltő (fingrid.py) tesztje kitalált klienssel, hálózat nélkül.
Futtatás:  python -I tests/test_fingrid.py"""
import pathlib
import shutil
import subprocess
import sys
import tempfile

import numpy as np
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
import fingrid as fg  # noqa: E402
import hist_store as hs  # noqa: E402
from fake_fingrid_client import FakeFingrid, ref_value  # noqa: E402

TMP = pathlib.Path(tempfile.mkdtemp(prefix="fingrid-test-"))
CHECKS = 0
T = lambda s: pd.Timestamp(s, tz="UTC")


def check(cond, msg):
    global CHECKS
    CHECKS += 1
    assert cond, msg


def test_fetch_and_hourly():
    c = FakeFingrid("paged", page_cap=100)                                       # kis oldalméret: lapozás kell
    q = fg.fetch_window(c, T("2026-03-01"), T("2026-03-04"))
    check(len(q) == 3 * 96 and q.index[0] == T("2026-03-01") and q.index.is_monotonic_increasing, len(q))
    check(len(c.calls) == 3 and [x[1]["page"] for x in c.calls] == [1, 2, 3], [x[1]["page"] for x in c.calls])
    check(c.calls[0][1]["startTime"] == "2026-03-01T00:00:00Z" and c.calls[0][1]["sortBy"] == "startTime", c.calls[0][1])
    l = fg.fetch_window(FakeFingrid("list"), T("2026-03-01"), T("2026-03-02"))
    check(len(l) == 96 and np.allclose(l.values, np.round(ref_value(l.index), 1)), "egyszerű lista válasz")
    h = fg.hourly(q)
    check(len(h) == 72 and abs(h.iloc[0] - q.iloc[:4].mean()) < 1e-9 and str(h.index.tz) == "UTC", "órás átlag")
    print("1. letöltés, lapozás (lista és objektum alak), órás átlag rendben")


def test_holes():
    holes = [T("2026-03-01 03:15"), T("2026-03-01 04:00"), T("2026-03-01 04:15"), T("2026-03-01 04:30")]
    h = fg.hourly(fg.fetch_window(FakeFingrid("paged", holes=holes), T("2026-03-01"), T("2026-03-02")))
    check(not np.isnan(h[T("2026-03-01 03:00")]), "3 negyedóra elég (≥ 3 / 4)")
    check(np.isnan(h[T("2026-03-01 04:00")]), "csak 1 negyedóra: az óra hiányzó (NaN), nem nulla és nem részátlag")
    check(fg.hourly(pd.Series(dtype=float)) is None and fg.hourly(None) is None, "üres válasz")
    print("2. hiányzó negyedórák: ≥ 3 kell az órához, hiány = NaN")


def test_store_and_run():
    root = TMP / "h"
    c = FakeFingrid("paged")
    files, bad = fg.run(c, str(root), [(T("2025-12-20"), T("2026-01-20"))])
    check(bad == 0 and files >= 2, (files, bad))                                # két naptári (budapesti) év, ablakonként írva
    a = hs.load_partition(str(root), "NORD", 2025, fg.CAT)
    b = hs.load_partition(str(root), "NORD", 2026, fg.CAT)
    check(a["ref"].notna().sum() > 0 and b["ref"].notna().sum() > 0, "két év partíciója")
    j = hs.read_json(str(root / "h" / "NORD" / "2026" / "inertia_ref.json"))
    check(j["unit"] == "GWs" and j["quality"] == "estimated" and j["n"] == 8760 and "Fingrid" in j["source"], "fejléc: GWs, becsült, forrás")
    # idempotens
    f2, _ = fg.run(FakeFingrid("paged"), str(root), [(T("2025-12-20"), T("2026-01-20"))])
    check(f2 == 0, "az újrafuttatás nem módosít")
    # a hiba egy ablakban nem állítja le a többit; a korábbi érték megmarad
    c2 = FakeFingrid("paged", fail_after=1)
    logs = []
    f3, bad3 = fg.run(c2, str(TMP / "h2"), [(T("2026-02-01"), T("2026-04-15"))], log=logs.append)
    check(bad3 >= 1 and f3 >= 1 and logs, f"részleges siker: {f3} fájl, {bad3} hibás ablak")
    print("3. mentés évenként, idempotencia, részleges hiba rendben")


def test_ranges_and_keyless():
    now = T("2026-11-28 10:20")

    class A:
        update_days, years, from_year = 14, None, 2019
    r = fg.plan_ranges(A, now)
    check(len(r) == 1 and r[0][1] == T("2026-11-28 11:00") and r[0][0] == T("2026-11-14"), r)

    class B:
        update_days, years, from_year = None, None, 2019
    rr = fg.plan_ranges(B, now)
    check(rr[0][0] == T("2019-01-01") and rr[-1][1] == T("2026-11-28 11:00") and len(rr) == 8, rr)

    class C:
        update_days, years, from_year = None, "2015", 2019
    check(fg.plan_ranges(C, now)[0][0] == T("2015-03-27"), "az adatkészlet 2015. március 27-én indul")
    # kulcs nélkül: kilép 0 kóddal, semmit nem tölt le, és nem ír fájlt
    env = {"PATH": "/usr/bin:/bin"}
    r = subprocess.run([sys.executable, str(ROOT / "fingrid.py"), "--root", str(TMP / "nokey")], capture_output=True, encoding="utf-8", env={**env, "PYTHONIOENCODING": "utf-8"}, cwd=str(ROOT))
    check(r.returncode == 0 and "FINGRID_KEY" in r.stdout and not (TMP / "nokey").exists(), (r.returncode, r.stdout, r.stderr))
    check(abs(fg.TYPICAL_BAND[0] - 120) < 1e-9 and fg.TYPICAL_BAND[1] == 280, "a Fingrid által közölt jellemző sáv")
    print("4. időszak-tervezés; kulcs nélkül 0 kóddal kilép és nem ír")


def test_no_secret_leak():
    src = (ROOT / "fingrid.py").read_text(encoding="utf-8")
    check("print(key" not in src and "print(self._key" not in src and 'f"{key' not in src, "a kulcsot nem írjuk ki")
    print("5. a kulcs nem kerül kimenetre")


def main():
    try:
        test_fetch_and_hourly()
        test_holes()
        test_store_and_run()
        test_ranges_and_keyless()
        test_no_secret_leak()
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    print(f"MINDEN OK: {CHECKS} ellenőrzés")


if __name__ == "__main__":
    main()
