"""Kitalált ENTSO-E kliens az outlook.py teszteléséhez. NEM valós mérés.
A visszaadott objektumok alakja az entsoe-py 1.0.0 kimenetét követi: a pandas-metódusok idő-indexű Series/DataFrame-et adnak
(Europe/Budapest), a nyers kérések (_base_request) ZIP-et (A81) vagy XML-t (A70) – ezeket az entsoe-py valódi elemzője dolgozza fel."""
import io
import zipfile
from types import SimpleNamespace

import numpy as np
import pandas as pd
from entsoe.exceptions import NoMatchingDataError

BUD = "Europe/Budapest"


def a81_xml(direction, start, hours, qty, price, currency="EUR", agreement="A01", res="PT60M"):
    pts = "".join(f"<Point><position>{i + 1}</position><quantity>{qty(i)}</quantity><procurement_Price.amount>{price(i)}</procurement_Price.amount></Point>"
                  for i in range(hours))
    end = (pd.Timestamp(start) + pd.Timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%MZ")
    return ('<?xml version="1.0" encoding="UTF-8"?><Reserve_MarketDocument xmlns="urn:iec62325.351:tc57wg16:451-6:reservemarketdocument:3:0">'
            "<mRID>x</mRID><revisionNumber>1</revisionNumber><type>A81</type>"
            f"<TimeSeries><mRID>1</mRID><businessType>B95</businessType><type_MarketAgreement.Type>{agreement}</type_MarketAgreement.Type>"
            f"<curveType>A01</curveType><flowDirection.direction>{direction}</flowDirection.direction><currency_Unit.name>{currency}</currency_Unit.name>"
            "<quantity_Measure_Unit.name>MAW</quantity_Measure_Unit.name><price_Measure_Unit.name>MAW</price_Measure_Unit.name>"
            f"<Period><timeInterval><start>{pd.Timestamp(start).strftime('%Y-%m-%dT%H:%MZ')}</start><end>{end}</end></timeInterval>"
            f"<resolution>{res}</resolution>{pts}</Period></TimeSeries></Reserve_MarketDocument>")


def zip_of(*docs):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for i, d in enumerate(docs):
            z.writestr(f"doc{i}.xml", d)
    return buf.getvalue()


def a70_xml(start, mw):
    return ('<?xml version="1.0" encoding="UTF-8"?><Forecast_MarketDocument xmlns="urn:iec62325.351:tc57wg16:451-6:forecastmarketdocument:3:0">'
            "<type>A70</type><TimeSeries><mRID>1</mRID><businessType>A91</businessType><quantity_Measure_Unit.name>MAW</quantity_Measure_Unit.name>"
            f"<Period><timeInterval><start>{start}</start><end>2027-01-01T00:00Z</end></timeInterval><resolution>P1Y</resolution>"
            f"<Point><position>1</position><quantity>{mw}</quantity></Point></Period></TimeSeries></Forecast_MarketDocument>")


class FakeOutlook:
    """off: kulcsok, amikre NoMatchingDataError jön; fail: kulcsok, amikre ReadTimeout (a kérés neve szerint)."""

    def __init__(self, off=(), fail=(), currency="EUR", daily_only_weekly=False, limited=()):
        self.limited = set(limited)
        self.off, self.fail, self.currency, self.weekly = set(off), set(fail), currency, daily_only_weekly
        self.calls = []

    def _gate(self, key):
        self.calls.append(key)
        if key in self.limited:
            exc = RuntimeError("429 Too Many Requests")
            exc.response = SimpleNamespace(status_code=429)
            raise exc
        if key in self.fail:
            raise TimeoutError("Read timed out")
        if key in self.off:
            raise NoMatchingDataError

    def query_generation_forecast(self, zone, start, end, process_type="A01", nett=False):
        self._gate("gen")
        idx = pd.date_range(start, end, freq="h", tz=BUD, inclusive="left")
        s = pd.Series(3300 + 900 * np.sin(np.arange(len(idx)) / 4.0), index=idx)
        s.iloc[5] = np.nan                       # hiányzó óra: nem lehet 0
        return s

    def query_load_forecast(self, zone, start, end, process_type="A01"):
        self._gate("load" + process_type)
        step = {"A31": "D", "A32": "7D", "A33": "7D"}[process_type]
        idx = pd.date_range(start, end, freq=step, tz=BUD, inclusive="left")
        return pd.DataFrame({"Min Forecasted Load": 4300.0 + np.arange(len(idx)), "Max Forecasted Load": 6200.0 + np.arange(len(idx))}, index=idx)

    def query_current_balancing_state(self, zone, start, end):
        self._gate("bal")
        idx = pd.date_range(pd.Timestamp(start).tz_convert(BUD), pd.Timestamp(end).tz_convert(BUD), freq="min", inclusive="left")
        v = 60 * np.sin(np.arange(len(idx)) / 40.0)
        s = pd.Series(v, index=idx, name="Imbalance Volume")
        s.iloc[:7] = np.nan                      # a negyedóra eleje hiányos
        return s

    def _base_request(self, params, start, end):
        doc = params["documentType"]
        if doc == "A70":
            self._gate("margin")
            return SimpleNamespace(content=a70_xml(pd.Timestamp(start).tz_convert("UTC").strftime("%Y-%m-%dT%H:%MZ"), 720).encode())
        assert doc == "A81" and params["businessType"] == "B95" and params["controlArea_Domain"], params
        key = {"A52": "fcr", "A51": "afrr", "A47": "mfrr"}[params["processType"]]
        self._gate(key)
        agr = params["type_MarketAgreement.Type"]
        if self.weekly and agr == "A01":
            raise NoMatchingDataError
        t0 = pd.Timestamp(start).tz_convert("UTC")
        base = {"fcr": 34, "afrr": 254, "mfrr": 414}[key]
        dirs = ("A01", "A02")
        docs = [a81_xml(d, t0, 48, lambda i, b=base, d=d: b + i * 0.2 - (12 if d == "A02" else 0), lambda i, d=d: round(16.25 + i * 0.05 - (4 if d == "A02" else 0), 2), self.currency, agr) for d in dirs]
        return SimpleNamespace(content=zip_of(*docs))
