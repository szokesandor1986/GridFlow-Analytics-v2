"""A gyűjtő hibaüzenetei és az aktivált szabályozási energia (17.1.E) tartaléklekérése, hálózat nélkül.
Futtatás: python -I tests/test_collector_errors.py"""
import os
import sys

import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import collector  # noqa: E402

N = 0


def check(c, m):
    global N
    assert c, m
    N += 1
    print("  ok  ", m)


class Resp:
    def __init__(self, status, text="", content=b""):
        self.status_code, self.text, self.content = status, text, content


class HttpErr(Exception):
    def __init__(self, msg, status, text=""):
        super().__init__(msg)
        self.response = Resp(status, text)


# --- exc_text
url = "400 Client Error: Bad Request for url: https://web-api.tp.entsoe.eu/api?documentType=A83&controlArea_Domain=10YHU-MAVIR----U&businessType=A96&securityToken=SECRET123&periodStart=202612010000"
body = '<Acknowledgement_MarketDocument><Reason><code>999</code><text>Missing mandatory parameter: processType</text></Reason></Acknowledgement_MarketDocument>'
t = collector.exc_text(HttpErr(url, 400, body))
check("SECRET123" not in t and "securityToken=***" in t, "a token nem kerül a hibaüzenetbe")
check("businessType=A96" in t and "periodStart" in t, "a kérés paraméterei látszanak (korábban 140 karakternél elvesztek)")
check("web-api.tp.entsoe.eu" not in t, "a hosszú URL-alap kimarad")
check("ENTSO-E: Missing mandatory parameter: processType" in t, "az ENTSO-E válaszának oka bekerül")
check(len(collector.exc_text(HttpErr("x" * 2000, 500))) <= 320, "a hosszú üzenet korlátozott")
check(collector.exc_text(ValueError("üres")) == "üres", "válasz nélküli hibánál az üzenet változatlan")

# --- query_activated_energy
S, E = pd.Timestamp("2026-12-01", tz="UTC"), pd.Timestamp("2026-12-02", tz="UTC")
calls = []


class C400:
    def query_activated_balancing_energy(self, zone, start, end, business_type):
        calls.append(("lib", business_type))
        raise HttpErr("400", 400)

    def _base_request(self, params, start, end):
        calls.append(("raw", params))
        return Resp(200, content=b"<xml/>")


orig = collector._parse_contracted
collector._parse_contracted = lambda content, tz, label: pd.DataFrame({"Up": [1.0, 2.0]}, index=pd.date_range("2026-12-01 00:00", periods=2, freq="h", tz="UTC"))
try:
    df = collector.query_activated_energy(C400(), "HU", "A96", S, E)
    check([c[0] for c in calls] == ["lib", "raw"], "400 esetén egyszer megismétli a kérést nyersen")
    p = calls[1][1]
    check(p["documentType"] == "A83" and p["processType"] == "A16" and p["businessType"] == "A96" and p["controlArea_Domain"] == "10YHU-MAVIR----U", "a tartalék kérés paraméterei: A83, A16, A96, MAVIR-terület")
    check(len(df) == 2, "a tartalék válasz feldolgozva érkezik vissza")

    class C500(C400):
        def query_activated_balancing_energy(self, zone, start, end, business_type):
            raise HttpErr("500", 500)
    calls.clear()
    try:
        collector.query_activated_energy(C500(), "HU", "A96", S, E)
        check(False, "500-nál kivételnek kell jönnie")
    except HttpErr:
        check(calls == [], "nem 400-as hibánál nincs tartalék kérés, a hiba továbbmegy")

    class COk(C400):
        def query_activated_balancing_energy(self, zone, start, end, business_type):
            calls.append(("lib", business_type))
            return pd.DataFrame({"Up": [3.0]})
    calls.clear()
    check(len(collector.query_activated_energy(COk(), "HU", "A97", S, E)) == 1 and [c[0] for c in calls] == ["lib"], "sikeres első kérésnél nincs tartalék kérés")

    class CNoRaw:
        def query_activated_balancing_energy(self, zone, start, end, business_type):
            raise HttpErr("400", 400)
    try:
        collector.query_activated_energy(CNoRaw(), "HU", "A96", S, E)
        check(False, "nyers kérés nélküli kliensnél a hibának tovább kell mennie")
    except HttpErr:
        check(True, "nyers kérés nélküli kliensnél (teszt) a hiba változatlanul továbbmegy")
finally:
    collector._parse_contracted = orig
print("\ntest_collector_errors: %d ellenőrzés OK" % N)
