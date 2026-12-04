"""Kitalált OVF Aszálymonitoring kliens, a valódi (2026-12-03-i) válaszok szerkezetét követve:
{"entries": [...]} burkolat; getmeas statid nélkül állomásonként egy tömb (a pontokban statid), statid-dal egyetlen számkulcsos objektum;
az érték szöveg vagy null; az óra helyi idő "ÉÉÉÉ-HH-NN óó:pp:mm.ezred"; a napi dátum nulla nélküli "ÉÉÉÉ-H-N"."""
from datetime import date, datetime, timedelta

VARS = [
    (1, "Levegőhőmérséklet", None, "°C", "hourly", 0), (2, "Talajhőmérséklet", "10 cm", "°C", "hourly", 0),
    (3, "Talajhőmérséklet", "20 cm", "°C", "hourly", 0), (4, "Talajhőmérséklet", "30 cm", "°C", "hourly", 0),
    (5, "Talajhőmérséklet", "45 cm", "°C", "hourly", 0), (6, "Talajhőmérséklet", "60 cm", "°C", "hourly", 0),
    (7, "Talajhőmérséklet", "75 cm", "°C", "hourly", 0), (8, "Talajnedvesség", "10 cm", "V/V %", "hourly", 0),
    (9, "Talajnedvesség", "20 cm", "V/V %", "hourly", 0), (10, "Talajnedvesség", "30 cm", "V/V %", "hourly", 0),
    (11, "Talajnedvesség", "45 cm", "V/V %", "hourly", 0), (12, "Talajnedvesség", "60 cm", "V/V %", "hourly", 0),
    (13, "Talajnedvesség", "75 cm", "V/V %", "hourly", 0), (15, "Csapadek60", None, "mm", "hourly", 0),
    (14, "Relatív páratartalom", None, "%", "hourly", 0), (16, "Aszályindex", None, "", "daily", 1),
    (17, "Vízhiány", "35 cm", "mm", "daily", 1), (18, "Vízhiány", "80 cm", "mm", "daily", 1),
]
ST_A, ST_B, ST_C, ST_BAD, ST_UNKNOWN = "AAAA-1", "BBBB-2", "CCCC-3", "DDDD-4", "ZZZZ-9"
STATIONS = [  # (id, név, eovx = északi, eovy = keleti)
    (ST_A, "Ádánd", "170073.000000", "584904.000000"), (ST_B, "Gyula", "140397.000000", "813782.000000"),
    (ST_C, "Adatnélküli", "200000.000000", "650000.000000"), (ST_BAD, "Rossz koordináta", "0.000000", "0.000000"),
]


def value_for(sid, varid, when):
    """Kitalált érték: A állomás mindent óránként közöl (minden 7. órát null), B csak 6 óránként, C-nek nincs adata."""
    h = when.hour + 24 * when.toordinal()
    if sid == ST_C:
        return None
    if sid == ST_B and when.hour % 6 != 0:
        return None
    if sid == ST_A and h % 7 == 3 and varid not in (1,):
        return None
    base = {1: -2.0, 14: 85.0, 15: 0.1}.get(varid, 20.0 + varid)
    return f"{base + (h % 5) / 10:.1f}"


def daily_value(vid, d, sid=None):
    """Napi érték a valódi formátumban: az aszályindex nulla nélküli tört (".62000"), a vízhiány negatív szám."""
    if vid == 16:
        x = f"{0.5 + (d.day % 10) / 100:.5f}"
        return x[1:] if x.startswith("0.") else x
    return f"{-(d.day % 10) - 0.5:.3f}"


class FakeOvf:
    def __init__(self, now_local=datetime(2026, 12, 3, 21, 0), drop_varids=(), extra_var=False, fail=None, error_all=False, hourly_start_hour=0, ids=None):
        self.now_local, self.calls, self.fail, self.error_all = now_local, [], fail or {}, error_all
        self.vars = [v for v in VARS if v[0] not in drop_varids]
        self.extra_var = extra_var
        self.hourly_start_hour = hourly_start_hour
        self.ids = ids                                    # a statid nélküli lekérés állomásai (alapértelmezés: A, B, C és az ismeretlen)

    def post(self, view, params=None, timeout=90):
        params = dict(params or {})
        self.calls.append((view, params))
        if self.error_all:
            return {"error": "Not valid request"}
        key = (view, params.get("varid"))
        if self.fail.get(key, 0) > 0:
            self.fail[key] -= 1
            e = RuntimeError("HTTP 500"); e.status_code = 500; raise e
        if view == "getvariables":
            ent = []
            for vid, name, level, unit, freq, comp in self.vars:
                d = {"name": name, "unit": unit, "minfreq": freq, "computed": comp, "varid": vid}
                if level:
                    d["level"] = level
                ent.append(d)
            if self.extra_var:
                ent.append({"name": "Valami új paraméter", "unit": "x", "minfreq": "hourly", "computed": 0, "varid": 99})
            return {"entries": ent}
        if view == "getstations":
            return {"entries": [{"statid": i, "name": n, "eovx": x, "eovy": y} for i, n, x, y in STATIONS]}
        if view == "getmeas":
            vid = int(params["varid"])
            f = date.fromisoformat(params["fromdate"]) if "fromdate" in params else self.now_local.date() - timedelta(days=7)
            t = date.fromisoformat(params["todate"]) if "todate" in params else self.now_local.date()
            ids = [params["statid"]] if "statid" in params else (self.ids or [ST_A, ST_B, ST_C, ST_UNKNOWN])
            freq = next(v[4] for v in VARS if v[0] == vid)
            per = []
            for sid in ids:
                pts = []
                if freq == "daily":
                    d = f
                    while d <= t:
                        if sid != ST_C and not (sid == ST_A and d.day == 7):          # A állomás minden hónap 7. napja hiányzik a sorból (nincs null, nincs sor)
                            val = None if (sid == ST_B and d.day % 5 == 0) else daily_value(vid, d, sid)
                            pts.append({"date": f"{d.year}-{d.month}-{d.day}", "value": val})
                        d += timedelta(days=1)
                else:
                    cur = datetime(f.year, f.month, f.day, 0)
                    end = min(datetime(t.year, t.month, t.day, 23), self.now_local)
                    while cur <= end:
                        pts.append({"date": cur.strftime("%Y-%m-%d %H:%M:%S.000"), "value": value_for(sid, vid, cur)})
                        cur += timedelta(hours=1)
                if "statid" in params:
                    per.append({str(i): p for i, p in enumerate(pts)})             # valódi: számkulcsos objektum
                else:
                    per.append([dict(p, statid=sid) for p in pts])                  # valódi: állomásonként tömb, statid-dal
            return {"entries": per}
        return {"error": "Not valid request"}
