"""Kitalált demo-installed.json (csak a ?demo=1 módhoz): az energycharts.py kimenetének alakja, GW egységgel.  Futtatás: python -I tests/make_demo_installed.py"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
periods = [f"{y}-{m:02d}" for y in (2024, 2025, 2026) for m in range(1, 13)][:23]
n = len(periods)
def lin(a, b):
    return [round(a + (b - a) * i / (n - 1), 3) for i in range(n)]
series = [("solar", "Solar", lin(5.6, 9.1)), ("nuclear", "Nuclear", [2.0] * n), ("gas", "Fossil gas", lin(2.9, 2.9)),
          ("wind", "Wind onshore", [0.33] * n), ("coal", "Fossil brown coal/lignite", lin(0.8, 0.7)), ("hydro", "Hydro Run-of-River", [0.06] * n)]
out = {"schema": 1, "demo": True, "generated_utc": "2026-11-23T13:00:00Z", "source": "Energy-Charts (Fraunhofer ISE), /installed_power (kitalált demo adat)",
       "license": "CC BY 4.0, energy-charts.info", "country": "HU", "time_step": "monthly", "unit": "GW", "resolution": "P1M", "periods": periods,
       "series": [{"id": i, "name": nm, "values": v} for i, nm, v in series], "errors": [], "notes": ["Kitalált demo adat."]}
(ROOT / "demo-installed.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("demo-installed.json kész")
