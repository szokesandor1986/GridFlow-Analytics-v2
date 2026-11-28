"""Az időjárási múlt-adattár (wxhist.py) tesztje kitalált klienssel, hálózat nélkül.

Ellenőrzi: a kérés paraméterei (GMT, unixtime, m/s, 100 m-es szél), az országos átlag szabálya (legalább 4 hely), a hiányzó érték null (nem nulla),
a budapesti évhatár és a szökőév, az átfedő futások összefésülése, a determinisztikus fájl (újraíráskor nem változik), a manifest, a hibás hely kezelése.
Futtatás:  python -I tests/test_wxhist.py
"""
import json
import os
import shutil
import sys
import tempfile
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import wxhist as wx  # noqa: E402
import hist_store as hs  # noqa: E402

FAIL = []


def check(ok, msg):
    print(("  ok   " if ok else "  HIBA ") + msg)
    if not ok:
        FAIL.append(msg)


class Fake:
    """Kitalált Open-Meteo: a hely sorszámától függő, ismert értékek. fail: ezek a helyek hibát adnak; nulls: ezek a helyek minden értéke null."""

    def __init__(self, fail=(), nulls=()):
        self.fail, self.nulls, self.calls = set(fail), set(nulls), []

    def get(self, url, params=None, timeout=0):
        self.calls.append((url, dict(params)))
        i = [p[4] for p in wx.places()].index(params["latitude"])
        if i in self.fail:
            raise RuntimeError("HTTP 500: kitalált hiba")
        a = datetime.fromisoformat(params["start_date"]).replace(tzinfo=timezone.utc)
        b = datetime.fromisoformat(params["end_date"]).replace(tzinfo=timezone.utc)
        t0, t1 = int(a.timestamp()), int(b.timestamp()) + 86400
        times = list(range(t0, t1, 3600))
        v = (lambda base: [None] * len(times)) if i in self.nulls else (lambda base: [base + i for _ in times])
        return {"hourly": {"time": times, "temperature_2m": v(10.0), "wind_speed_100m": v(5.0), "shortwave_radiation": v(100.0), "cloud_cover": v(50.0)}}


def main():
    tmp = tempfile.mkdtemp()
    root = os.path.join(tmp, "wx")
    now = datetime(2026, 11, 28, 12, tzinfo=timezone.utc)
    try:
        print("[kérés]")
        f = Fake()
        r = wx.run(f, root, years=[2024], now=now)
        url, p = f.calls[0]
        check(url.startswith("https://archive-api.open-meteo.com/"), "az archív API-t hívja")
        check(p["timezone"] == "GMT" and p["timeformat"] == "unixtime" and p["wind_speed_unit"] == "ms", "GMT idő, unix időbélyeg, m/s")
        check("wind_speed_100m" in p["hourly"] and "wind_speed_120m" not in p["hourly"], "100 m-es szél (a 120 m az archívban nincs)")
        check(len(f.calls) == 6, "a hat magyar helyet kéri (%d kérés)" % len(f.calls))
        print("[partíció]")
        d = json.load(open(os.path.join(root, "h", "2024.json"), encoding="utf-8"))
        check(d["n"] == 8784 and len(d["series"]["temp"]) == 8784, "2024 szökőév: 8784 óra")
        check(d["t0"] == int(hs.year_bounds(2024)[0].timestamp()), "a rács a budapesti naptári év elején kezdődik")
        check(abs(d["series"]["temp"][0] - 12.5) < 0.06, "az országos érték a hat hely egyszerű átlaga (%s)" % d["series"]["temp"][0])
        check(d["quality"] == "estimated" and d["units"]["wind100"] == "m/s", "a minőség becsült (modell-újraelemzés), a mértékegység m/s")
        check(r["years"] == [2024], "a manifest egy évet tartalmaz")
        print("[hiányzó adat]")
        root2 = os.path.join(tmp, "wx2")
        f2 = Fake(fail={0, 1}, nulls=set())
        r2 = wx.run(f2, root2, years=[2024], now=now)
        d2 = json.load(open(os.path.join(root2, "h", "2024.json"), encoding="utf-8"))
        check(len(r2["errors"]) == 2 and d2["series"]["temp"][0] is not None, "két hibás hely mellett 4 helyből még számol (%d hiba)" % len(r2["errors"]))
        root3 = os.path.join(tmp, "wx3")
        r3 = wx.run(Fake(fail={0, 1, 2}), root3, years=[2024], now=now)
        check(not os.path.exists(os.path.join(root3, "h", "2024.json")), "három hibás helynél (3 < 4 hely) nem ír partíciót: null, nem nulla")
        check(len(r3["errors"]) == 3, "a hibák felsorolva")
        root4 = os.path.join(tmp, "wx4")
        wx.run(Fake(nulls={0, 1, 2}), root4, years=[2024], now=now)
        check(not os.path.exists(os.path.join(root4, "h", "2024.json")), "a null értékek nem lesznek nullává")
        print("[összefésülés és determinizmus]")
        before = open(os.path.join(root, "h", "2024.json"), "rb").read()
        wx.run(Fake(), root, years=[2024], now=now)
        check(open(os.path.join(root, "h", "2024.json"), "rb").read() == before, "azonos adatnál a fájl bájtra azonos (nincs időbélyeg)")
        r5 = wx.run(Fake(), root, update_days=20, now=now)
        check(r5["errors"] == [] and r5["years"] == [2024, 2026], "a frissítés lefut, hibátlanul (%s)" % r5["years"])
        wx.run(Fake(), root, years=[2025], now=now)
        d25 = json.load(open(os.path.join(root, "h", "2025.json"), encoding="utf-8"))
        check(d25["n"] == 8760, "2025: 8760 óra")
        man = json.load(open(os.path.join(root, "manifest.json"), encoding="utf-8"))
        check(man["years"] == [2024, 2025, 2026] and set(man["files"]) == {"h/2024.json", "h/2025.json", "h/2026.json"}, "a manifest az éveket és a hasheket tartalmazza")
        check(man["quality"] == "estimated" and "CC BY 4.0" in man["license"] and man["min_places"] == 4, "a manifest rögzíti a minőséget, a licencet és az átlagolás szabályát")
        check(man["cov"]["2024"]["temp"] == 1.0, "teljes lefedettség 1,0")
        print("[a folyó év vége]")
        root6 = os.path.join(tmp, "wx6")
        wx.run(Fake(), root6, years=[2026], now=now)
        d26 = json.load(open(os.path.join(root6, "h", "2026.json"), encoding="utf-8"))
        n_valid = sum(1 for v in d26["series"]["temp"] if v is not None)
        last_ok = d26["t0"] + (max(i for i, v in enumerate(d26["series"]["temp"]) if v is not None)) * 3600
        check(datetime.fromtimestamp(last_ok, timezone.utc).date().isoformat() == "2026-11-27", "az utolsó érvényes óra a tegnapi napon van (%s)" % datetime.fromtimestamp(last_ok, timezone.utc).isoformat())
        check(n_valid < d26["n"], "a jövő órái null, nem nulla")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print("\n%s" % ("MINDEN OK" if not FAIL else "%d HIBA" % len(FAIL)))
    sys.exit(1 if FAIL else 0)


main()
