"""Kitalált Fingrid-kliens a tesztekhez és a DEMO adathoz. NEM valós mérés.
Ugyanazt a get_json(path, params) felületet adja, mint a fingrid.Http; a válasz lehet lapozott objektum vagy egyszerű lista."""
import numpy as np
import pandas as pd


def ref_value(ts):
    """Kitalált északi kinetikus energia (GWs): 120–280 között, napi és hetes ingadozással."""
    t = np.asarray((ts - pd.Timestamp("2015-01-01", tz="UTC")) / pd.Timedelta(hours=1), dtype=float)
    return 200 + 55 * np.sin(t / 61.0) + 25 * np.sin(t / 7.3)


class FakeFingrid:
    def __init__(self, mode="paged", page_cap=None, fail_after=None, holes=()):
        self.mode, self.page_cap, self.fail_after = mode, page_cap, fail_after
        self.holes = set(holes)                  # kihagyott negyedórák (pd.Timestamp)
        self.calls = []

    def get_json(self, path, params):
        self.calls.append((path, dict(params)))
        if self.fail_after is not None and len(self.calls) > self.fail_after:
            raise RuntimeError("kitalált hiba")
        assert path == "/datasets/260/data", path
        s, e = pd.Timestamp(params["startTime"]), pd.Timestamp(params["endTime"])
        idx = pd.date_range(s, e, freq="15min", inclusive="left")
        idx = idx[[t not in self.holes for t in idx]]
        rows = [{"datasetId": 260, "startTime": t.strftime("%Y-%m-%dT%H:%M:%S.000Z"), "endTime": (t + pd.Timedelta(minutes=15)).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
                 "value": round(float(v), 1)} for t, v in zip(idx, ref_value(idx))]
        if self.mode == "list":
            return rows
        size = min(int(params.get("pageSize", 20000)), self.page_cap or 10**9)
        page = int(params.get("page", 1))
        last = max(1, -(-len(rows) // size))
        return {"data": rows[(page - 1) * size: page * size],
                "pagination": {"total": len(rows), "lastPage": last, "currentPage": page, "perPage": size, "nextPage": page + 1 if page < last else None}}
