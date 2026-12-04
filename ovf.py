#!/usr/bin/env python3
"""OVF Aszálymonitoring: talaj-, csapadék- és aszályadatok az Országos Vízügyi Főigazgatóság nyilvános API-járól.
Kimenet: aszaly.json (állomások, legutóbbi értékek, napi értékek), aszaly-oras.json (óránkénti, utolsó napok), és külön
futtatásra aszaly-hist.json (országos napi összesítés 2010-től).

Forrás: Országos Vízügyi Főigazgatóság (OVF) – Operatív Vízhiány Értékelő és Előrejelző Rendszer, Aszálymonitoring API
  https://aszalymonitoring.vizugy.hu/api.php  (POST, "view" paraméter: getvariables, getstations, getmeas)
Felhasználás: az OVF írásos tájékoztatása (2026-12-03) szerint az adatok az eredeti tartalom módosítása nélkül, a forrás megjelölésével
  közölhetők; saját feldolgozás, számítás, becslés megengedett, de egyértelműen jelölni kell, hogy az nem az OVF eredeti adata, és hogy
  annak tartalmáért az OVF nem felel. A nyers adat kereskedelmi továbbadása tilos.

A 2026-12-03-i élő válaszokból (nem a 2022-es leírásból) ismert tények, amikre a kód épül:
  * a válasz {"entries": [...]} burkolatú, a leírásban szereplő sima tömb helyett;
  * statid megadásakor az entries egyetlen elem, amely számkulcsos objektum ({"0": {value, date}, "1": ...}); statid nélkül az entries
    állomásonként egy tömb, a pontokban "statid" is van;
  * az érték szöveg ("33.5", ".62000", ".0") vagy null; a null hiányzó adat, nem nulla;
  * az óraadat ideje "ÉÉÉÉ-HH-NN óó:pp:mm.ezred" helyi (Europe/Budapest) idő, régi adatnál nem mindig egész óra; a napi adat ideje
    nulla nélküli "ÉÉÉÉ-H-N" ("2026-12-3");
  * az eovx az EOV északi (X), az eovy a keleti (Y) koordináta;
  * a getstations és az adatok állomáslistája nem teljesen azonos (van adat nélküli és van ismeretlen azonosítójú állomás).

Futtatás:  python ovf.py --out aszaly.json [--prev előző.json --max-age-min 150] [--force]
           python ovf.py --history --out aszaly-hist.json --from-year 2010
"""
import argparse
import json
import math
import os
import sys
import time
import unicodedata
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

# HTTP-fejléc csak latin-1 karaktert tartalmazhat (a requests ezt ellenőrzi): ékezet nélküli ASCII marad.
USER_AGENT = "GridFlow-Analytics/2 (aszalymonitoring adatgyujtes)"
BASE = "https://aszalymonitoring.vizugy.hu/api.php"
SOURCE = "Országos Vízügyi Főigazgatóság (OVF) – Operatív Vízhiány Értékelő és Előrejelző Rendszer, Aszálymonitoring API"
SOURCE_URL = "https://aszalymonitoring.vizugy.hu/"
TZ = ZoneInfo("Europe/Budapest")
SCHEMA = 1
HOURLY_DAYS = 4            # óraadat: ennyi nap (a késve érkező, utólag feltöltött órák miatt több nap, mint 72 óra)
HOURLY_KEEP_DAYS = 3       # az aszaly-oras.json ennyi napot tart meg
DAILY_DAYS = 90            # napi adat: ennyi nap
MIN_DAY_COVERAGE = 18      # óraadatból napi átlag/összeg csak legalább ennyi értékes órából (a nap 24 órájából)
PAUSE_S = 0.4              # a kérések között (udvarias használat)
QUALITY_NOTE = ("Az OVF közlése szerint az adatsorok egy része még nem feldolgozott, ezért a közzétett adatok tájékoztató jellegűek; "
                "hivatalos eljáráshoz az OVF feldolgozott és ellenőrzött adatsora kérhető.")
DERIVED_NOTE = ("A napi átlag/összeg és az országos összesítés saját számítás, nem az OVF által szolgáltatott eredeti adat; "
                "ezek tartalmáért, pontosságáért és felhasználásáért az OVF nem vállal felelősséget.")

# A kért paraméterek: (kulcs, névminta, szint cm, napi összesítés)
WANTED = (
    ("air_temp", "levegohomerseklet", None, "mean"),
    ("rh", "relativ paratartalom", None, "mean"),
    ("precip", "csapadek60", None, "sum"),
    ("drought_index", "aszalyindex", None, None),
    ("deficit_35", "vizhiany", 35, None),
    ("deficit_80", "vizhiany", 80, None),
) + tuple((f"soil_temp_{d}", "talajhomerseklet", d, "mean") for d in (10, 20, 30, 45, 60, 75)) \
  + tuple((f"soil_moist_{d}", "talajnedvesseg", d, "mean") for d in (10, 20, 30, 45, 60, 75))
LABELS = {
    "air_temp": "Levegőhőmérséklet", "rh": "Relatív páratartalom", "precip": "Csapadék (Csapadek60)", "drought_index": "Aszályindex",
    "deficit_35": "Vízhiány 35 cm", "deficit_80": "Vízhiány 80 cm",
    **{f"soil_temp_{d}": f"Talajhőmérséklet {d} cm" for d in (10, 20, 30, 45, 60, 75)},
    **{f"soil_moist_{d}": f"Talajnedvesség {d} cm" for d in (10, 20, 30, 45, 60, 75)},
}


# ------------------------------------------------------------------ HTTP
class ApiError(Exception):
    def __init__(self, msg, status_code=None):
        super().__init__(msg)
        self.status_code = status_code


class Http:
    """post(view, params) -> JSON; hibára ApiError."""

    def post(self, view, params=None, timeout=90):
        import requests
        data = {"view": view}
        data.update(params or {})
        r = requests.post(BASE, data=data, timeout=timeout, headers={"User-Agent": USER_AGENT})
        if r.status_code >= 400:
            raise ApiError(f"HTTP {r.status_code}", r.status_code)
        try:
            return r.json()
        except ValueError:
            raise ApiError("a válasz nem JSON")


def call(http, view, params, errors, sleep=time.sleep, tries=3):
    """Egy kérés átmeneti hiba esetén megismételve. None, ha nem sikerült (a hibát az errors listába írja)."""
    label = view + (" " + ",".join(f"{k}={v}" for k, v in params.items() if k != "statid") if params else "")
    for attempt in range(tries):
        try:
            js = http.post(view, params)
        except Exception as e:  # noqa: BLE001
            st = getattr(e, "status_code", None)
            if st in (400, 401, 403, 404, 422) or attempt == tries - 1:
                errors.append(f"OVF {label}: {e}")
                return None
            sleep(3 * (attempt + 1))
            continue
        if isinstance(js, dict) and js.get("error") and "entries" not in js:
            errors.append(f"OVF {label}: az API hibát jelzett ({js.get('error')})")
            return None
        return js
    return None


# ------------------------------------------------------------------ elemzés
def norm(s):
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return " ".join(s.split())


def parse_value(v):
    """Közölt érték -> float vagy None. A null, az üres és a nem szám hiányzó adat, nem nulla."""
    if v is None:
        return None
    try:
        f = float(str(v).strip().replace(",", "."))
    except ValueError:
        return None
    return f if f == f and abs(f) != float("inf") else None


def points(js):
    """A getmeas válaszának pontjai: [(statid|None, dátumszöveg, érték)] mindkét ismert elrendezésben."""
    ent = js.get("entries") if isinstance(js, dict) else js
    out = []

    def add(p):
        if isinstance(p, dict) and "date" in p:
            out.append((p.get("statid"), str(p["date"]), p.get("value")))

    for e in ent or []:
        if isinstance(e, list):
            for p in e:
                add(p)
        elif isinstance(e, dict):
            if "date" in e:
                add(e)
            else:
                for p in e.values():
                    add(p)
    return out


def parse_hour(s):
    """Helyi idő szöveg -> (UTC datetime, helyi datetime). Kétértelmű (őszi ismétlődő) órát az első előfordulásnak vesszük."""
    s = s.strip().replace("T", " ")
    for fmt in ("%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            loc = datetime.strptime(s, fmt)
            break
        except ValueError:
            loc = None
    if loc is None:
        return None
    aware = loc.replace(tzinfo=TZ, fold=0)
    return aware.astimezone(timezone.utc), aware


def parse_day(s):
    """"2026-12-3" -> "2026-12-03" (a napi adat arra a helyi napra vonatkozik). Érvénytelen: None."""
    try:
        y, m, d = (int(x) for x in s.strip().split(" ")[0].split("-"))
        return date(y, m, d).isoformat()
    except (ValueError, IndexError):
        return None


def iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if dt else None


def classify_variables(vars_):
    """A getvariables válaszból a kért paraméterek dinamikus azonosítása. Visszaad: (kulcs -> változó, jegyzetek)."""
    notes, found, used_ids = [], {}, set()
    items = [v for v in vars_ if isinstance(v, dict) and v.get("varid") is not None]
    for key, pat, lvl, agg in WANTED:
        hit = None
        for v in items:
            nm = norm(v.get("name"))
            lv = parse_value(norm(v.get("level")).replace("cm", "").strip()) if v.get("level") else None
            if pat in nm and (lvl is None or (lv is not None and int(lv) == lvl)) and (lvl is not None or not v.get("level")):
                hit = v
                break
        if hit is None:
            notes.append(f"A(z) „{LABELS[key]}” paraméter nincs a getvariables válaszában, kihagyva.")
            continue
        found[key] = {"varid": hit["varid"], "key": key, "name": hit.get("name"), "level_cm": lvl, "unit": (hit.get("unit") or "").strip() or None,
                      "minfreq": hit.get("minfreq"), "computed": int(hit.get("computed") or 0), "agg": agg}
        used_ids.add(hit["varid"])
    extra = [v for v in items if v["varid"] not in used_ids]
    return found, extra, notes


# ------------------------------------------------------------------ EOV -> WGS84
_A67, _F67 = 6378160.0, 1 / 298.2471674273                      # GRS67 (IUGG67)
_E2_67 = 2 * _F67 - _F67 ** 2
_A84, _F84 = 6378137.0, 1 / 298.257223563
_E2_84 = 2 * _F84 - _F84 ** 2
_PHI0 = math.radians(47 + 8 / 60 + 39.8174 / 3600)               # a vetület kezdőpontja (Gellért-hegy)
_LAM0 = math.radians(19 + 2 / 60 + 54.8584 / 3600)
_M0, _Y0, _X0 = 0.99993, 650000.0, 200000.0
# HD72 -> WGS84, hétparaméteres Helmert-transzformáció (pozícióvektor-konvenció)
_H = (52.684, -71.194, -13.975, math.radians(-0.312 / 3600), math.radians(-0.1063 / 3600), math.radians(-0.3729 / 3600), 1.0191e-6)


def _geo_to_xyz(phi, lam, a, e2, h=0.0):
    n = a / math.sqrt(1 - e2 * math.sin(phi) ** 2)
    return ((n + h) * math.cos(phi) * math.cos(lam), (n + h) * math.cos(phi) * math.sin(lam), (n * (1 - e2) + h) * math.sin(phi))


def _xyz_to_geo(x, y, z, a, e2):
    lam = math.atan2(y, x)
    p = math.hypot(x, y)
    phi = math.atan2(z, p * (1 - e2))
    for _ in range(8):
        n = a / math.sqrt(1 - e2 * math.sin(phi) ** 2)
        phi = math.atan2(z + e2 * n * math.sin(phi), p)
    return phi, lam


def eov_to_wgs84(eov_y, eov_x):
    """EOV (HD72) -> WGS84 szélesség, hosszúság (fok). eov_y: keleti, eov_x: északi koordináta (méter).
    Ferde tengelyű szögtartó hengervetület inverze Gauss-gömbön, majd hétparaméteres Helmert-transzformáció (pontosság néhány méter,
    a térképi megjelenítéshez bőven elég)."""
    e = math.sqrt(_E2_67)
    s0 = math.sin(_PHI0)
    alpha = math.sqrt(1 + _E2_67 / (1 - _E2_67) * math.cos(_PHI0) ** 4)
    r = _A67 * math.sqrt(1 - _E2_67) / (1 - _E2_67 * s0 ** 2)
    phis0 = math.asin(s0 / alpha)
    k = math.tan(math.pi / 4 + phis0 / 2) / (math.tan(math.pi / 4 + _PHI0 / 2) ** alpha * ((1 - e * s0) / (1 + e * s0)) ** (alpha * e / 2))
    lam_p = (eov_y - _Y0) / (_M0 * r)                            # az elforgatott gömbi rendszer koordinátái
    phi_p = 2 * math.atan(math.exp((eov_x - _X0) / (_M0 * r))) - math.pi / 2
    xp, yp, zp = math.cos(phi_p) * math.cos(lam_p), math.cos(phi_p) * math.sin(lam_p), math.sin(phi_p)
    cs, sn = math.cos(phis0), math.sin(phis0)                    # visszaforgatás az eredeti gömbi rendszerbe
    x, y, z = cs * xp - sn * zp, yp, sn * xp + cs * zp
    phis, lams = math.asin(max(-1.0, min(1.0, z))), math.atan2(y, x)
    lam = _LAM0 + lams / alpha
    target = math.tan(math.pi / 4 + phis / 2) / k                # a Gauss-gömbi szélességből az ellipszoidi (iteráció)
    phi = phis
    for _ in range(12):
        phi = 2 * math.atan((target / ((1 - e * math.sin(phi)) / (1 + e * math.sin(phi))) ** (alpha * e / 2)) ** (1 / alpha)) - math.pi / 2
    x, y, z = _geo_to_xyz(phi, lam, _A67, _E2_67)
    dx, dy, dz, rx, ry, rz, s = _H
    x2 = dx + (1 + s) * (x - rz * y + ry * z)
    y2 = dy + (1 + s) * (rz * x + y - rx * z)
    z2 = dz + (1 + s) * (-ry * x + rx * y + z)
    p2, l2 = _xyz_to_geo(x2, y2, z2, _A84, _E2_84)
    return math.degrees(p2), math.degrees(l2)


# ------------------------------------------------------------------ gyűjtés
def local_today(now):
    return now.astimezone(TZ).date()


def fetch_variable(http, varid, d_from, d_to, errors, sleep, chunk_days=10):
    """Egy paraméter az összes állomásra, explicit időszakkal (helyi dátumok), legfeljebb chunk_days naponként kérve (ésszerű válaszméret).
    Visszaad: {statid: [(dátumszöveg, érték)]} vagy None, ha egy szelet sem sikerült."""
    out, ok, d = {}, False, d_from
    while d <= d_to:
        end = min(d_to, d + timedelta(days=chunk_days - 1))
        js = call(http, "getmeas", {"varid": str(varid), "fromdate": d.isoformat(), "todate": end.isoformat()}, errors, sleep)
        if js is not None:
            ok = True
            for sid, dt, v in points(js):
                if sid is not None:
                    out.setdefault(sid, []).append((dt, v))
        d = end + timedelta(days=1)
        if d <= d_to:
            sleep(PAUSE_S)
    return out if ok else None


def daily_from_hours(rows, agg, today_local):
    """Óraadatból napi érték helyi napokra: {nap: érték}. Csak a lezárt napokra (a mai részleges nap kimarad) és legalább
    MIN_DAY_COVERAGE értékes órából; különben a nap hiányzik (nem nulla)."""
    per = {}
    for d, v in rows:
        t = parse_hour(d)
        f = parse_value(v)
        if t is None or f is None:
            continue
        per.setdefault((t[1].date(), t[1].hour), f)
    days = {}
    for (day, _h), f in per.items():
        days.setdefault(day, []).append(f)
    out = {}
    for day, vals in days.items():
        if day >= today_local or len(vals) < MIN_DAY_COVERAGE:
            continue
        out[day.isoformat()] = round(sum(vals) / len(vals), 3) if agg == "mean" else round(sum(vals), 3)
    return out


def merge_previous(daily, dates, stations, found, prev):
    """Az óraadatból számolt napi értékek átvétele az előző aszaly.json-ból (azonos állomásazonosító és nap alapján), hogy a 90 napos
    napi sor ne csak a most lekért néhány napból álljon. A friss lekérés ezeket felülírja, ha van új érték. Visszaad: átvett értékek száma."""
    if not prev or prev.get("schema") != SCHEMA:
        return 0
    try:
        pd = prev["daily"]
        pdates = {d: i for i, d in enumerate(pd["dates"])}
        pid = {s["id"]: s["i"] for s in prev["stations"]}
    except (KeyError, TypeError):
        return 0
    n = 0
    for key, v in found.items():
        if v["minfreq"] == "daily" or key not in pd:
            continue
        for di, day in enumerate(dates):
            pi = pdates.get(day)
            if pi is None:
                continue
            row = pd[key][pi]
            for st in stations:
                j = pid.get(st["id"])
                if j is not None and j < len(row) and row[j] is not None:
                    daily[key][di][st["i"]] = row[j]
                    n += 1
    return n


def collect(http, now=None, sleep=time.sleep, prev=None, hourly_days=HOURLY_DAYS):
    now = now or datetime.now(timezone.utc)
    errors, notes = [], []
    today = local_today(now)
    vj = call(http, "getvariables", {}, errors, sleep)
    sj = call(http, "getstations", {}, errors, sleep)
    if vj is None or sj is None:
        return None, None, errors
    sleep(PAUSE_S)
    ventries = vj.get("entries") if isinstance(vj, dict) else vj
    sentries = sj.get("entries") if isinstance(sj, dict) else sj
    found, extra, vnotes = classify_variables(ventries or [], )
    notes += vnotes
    stations, by_id, bad = [], {}, []
    for s in sentries or []:
        x, y = parse_value(s.get("eovx")), parse_value(s.get("eovy"))
        if not s.get("statid") or x is None or y is None:
            bad.append(str(s.get("name") or s.get("statid") or "?"))
            continue
        lat, lon = eov_to_wgs84(y, x)
        if not (45.5 < lat < 49.0 and 15.5 < lon < 23.5):
            bad.append(str(s.get("name")))
            continue
        st = {"i": len(stations), "id": s["statid"], "name": s.get("name"), "eov_x": x, "eov_y": y, "lat": round(lat, 5), "lon": round(lon, 5)}
        by_id[s["statid"]] = st
        stations.append(st)
    if bad:
        notes.append(f"{len(bad)} állomás koordinátája hiányzik vagy érvénytelen, kihagyva: {', '.join(bad[:8])}")
    hourly_from, daily_from = today - timedelta(days=hourly_days - 1), today - timedelta(days=DAILY_DAYS - 1)
    latest = {k: [None] * len(stations) for k in found}
    daily = {k: [[None] * len(stations) for _ in range(DAILY_DAYS)] for k in found}
    dates = [(daily_from + timedelta(days=i)).isoformat() for i in range(DAILY_DAYS)]
    didx = {d: i for i, d in enumerate(dates)}
    carried = merge_previous(daily, dates, stations, found, prev)      # az óraadatból számolt régebbi napi értékek az előző fájlból
    hourly = {}
    win_start_min = int((now - timedelta(days=HOURLY_KEEP_DAYS)).timestamp() // 60)
    unknown, per_var = set(), {}
    failed = []
    for key, v in found.items():
        is_daily = v["minfreq"] == "daily"
        rows = fetch_variable(http, v["varid"], daily_from if is_daily else hourly_from, today, errors, sleep)
        sleep(PAUSE_S)
        if rows is None:
            failed.append(LABELS[key])
            continue
        n_with = 0
        for sid, pts in rows.items():
            st = by_id.get(sid)
            if st is None:
                unknown.add(sid)
                continue
            i = st["i"]
            if is_daily:
                last = None
                for d, val in pts:
                    day, f = parse_day(d), parse_value(val)
                    if day is None or f is None:
                        continue
                    if day in didx:
                        daily[key][didx[day]][i] = f
                    if last is None or day > last[0]:
                        last = (day, f)
                if last:
                    latest[key][i] = [last[0], last[1]]
                    n_with += 1
            else:
                ser = []
                for d, val in pts:
                    t, f = parse_hour(d), parse_value(val)
                    if t is None or f is None:
                        continue
                    ser.append((t[0], f))
                ser.sort(key=lambda x: x[0])
                if ser:
                    n_with += 1
                    latest[key][i] = [iso(ser[-1][0]), ser[-1][1]]
                    keep = [[int(t.timestamp() // 60), f] for t, f in ser if int(t.timestamp() // 60) >= win_start_min]
                    if keep:
                        hourly.setdefault(key, {})[i] = keep
                for day, f in daily_from_hours(pts, v["agg"], today).items():
                    if day in didx:
                        daily[key][didx[day]][i] = f
        per_var[key] = {"stations_with_data": n_with}
    if failed:
        notes.append("Nem sikerült lekérni: " + ", ".join(failed) + ".")
    if unknown:
        notes.append(f"{len(unknown)} ismeretlen állomásazonosító az adatokban (nincs a getstations listában), kihagyva.")
    no_data = [s["name"] for s in stations if not any(latest[k][s["i"]] for k in latest)]
    if no_data:
        notes.append(f"{len(no_data)} állomásnak nincs adata a lekért időszakban: {', '.join(no_data[:8])}" + (" …" if len(no_data) > 8 else ""))
    if not any(per_var.values()) or not stations:
        errors.append("OVF: nem érkezett használható mérési adat.")
        return None, None, errors
    # utolsó óra állomásonként (a frissesség jelzéséhez)
    for st in stations:
        ts = [latest[k][st["i"]][0] for k in latest if latest[k][st["i"]] and found[k]["minfreq"] != "daily"]
        st["last_hour_utc"] = max(ts) if ts else None
        st["n_vars"] = sum(1 for k in latest if latest[k][st["i"]])
    meta = {
        "schema": SCHEMA, "generated_utc": iso(now), "source": SOURCE, "source_url": SOURCE_URL,
        "license_note": "Az adatok az OVF közlése szerint a forrás megjelölésével szabadon, módosítás nélkül közölhetők.",
        "quality_note": QUALITY_NOTE, "derived_note": DERIVED_NOTE, "timezone": "Europe/Budapest",
        "fetch": {"hourly_from": hourly_from.isoformat(), "daily_from": daily_from.isoformat(), "to": today.isoformat(), "carried_days_from_previous": carried,
                  "min_day_coverage_hours": MIN_DAY_COVERAGE},
    }
    variables = [{"key": k, "label": LABELS[k], **{x: v[x] for x in ("varid", "name", "level_cm", "unit", "minfreq", "computed")},
                  "kind": "számított" if v["computed"] else "mért", "daily_agg": v["agg"]} for k, v in found.items()]
    main = dict(meta, variables=variables, extra_variables=[{"varid": v.get("varid"), "name": v.get("name"), "level": v.get("level"), "unit": v.get("unit")} for v in extra],
                stations=stations, latest=latest, daily={"dates": dates, **{k: daily[k] for k in daily}},
                quality={"stations_listed": len(sentries or []), "stations_used": len(stations), "stations_without_data": no_data,
                         "unknown_station_ids": len(unknown), "per_variable": per_var, "notes": notes},
                errors=errors)
    ora = dict(meta, minutes_since_epoch=True, window_days=HOURLY_KEEP_DAYS, series={k: {str(i): s for i, s in v.items()} for k, v in hourly.items()})
    return main, ora, errors


# ------------------------------------------------------------------ cache
def fresh_enough(prev_path, now, max_age_min):
    """True, ha az előző fájl érvényes és fiatalabb a megadott kornál: ilyenkor nincs új lekérés."""
    try:
        with open(prev_path, encoding="utf-8") as f:
            p = json.load(f)
        if p.get("schema") != SCHEMA:
            return False
        gen = datetime.strptime(p["generated_utc"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except Exception:  # noqa: BLE001
        return False
    age = (now - gen).total_seconds() / 60
    return 0 <= age < max_age_min


# ------------------------------------------------------------------ múltbeli országos összesítés
def percentile(sorted_vals, p):
    if not sorted_vals:
        return None
    k = (len(sorted_vals) - 1) * p
    lo, hi = int(math.floor(k)), int(math.ceil(k))
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (k - lo)


HIST_KEYS = ("drought_index", "deficit_35", "deficit_80")


def history(http, now=None, from_year=2010, sleep=time.sleep):
    """Az országos napi összesítés a napi (aszályindex, vízhiány) paraméterekre, állomásonként lekérve, explicit időszakkal.
    Visszaad: (dict | None, hibák). Az összesítés saját számítás (átlag, medián, 10. és 90. percentilis, állomásszám)."""
    now = now or datetime.now(timezone.utc)
    errors, notes = [], []
    today = local_today(now)
    vj = call(http, "getvariables", {}, errors, sleep)
    sj = call(http, "getstations", {}, errors, sleep)
    if vj is None or sj is None:
        return None, errors
    found, _extra, vnotes = classify_variables((vj.get("entries") if isinstance(vj, dict) else vj) or [])
    notes += vnotes
    ids = [s["statid"] for s in ((sj.get("entries") if isinstance(sj, dict) else sj) or []) if s.get("statid")]
    d_from = date(from_year, 1, 1)
    per_day = {k: {} for k in HIST_KEYS if k in found}
    failed = 0
    for key in per_day:
        for sid in ids:
            js = call(http, "getmeas", {"statid": sid, "varid": str(found[key]["varid"]), "fromdate": d_from.isoformat(), "todate": today.isoformat()}, errors, sleep, tries=2)
            sleep(0.25)
            if js is None:
                failed += 1
                continue
            for _s, d, v in points(js):
                day, f = parse_day(d), parse_value(v)
                if day is not None and f is not None:
                    per_day[key].setdefault(day, []).append(f)
    if not any(per_day.values()):
        errors.append("OVF: nem érkezett múltbeli adat.")
        return None, errors
    if failed:
        notes.append(f"{failed} állomás–paraméter lekérés nem sikerült.")
    all_days = sorted({d for m in per_day.values() for d in m})
    out = {"dates": all_days}
    for key, m in per_day.items():
        rows = {"n": [], "mean": [], "median": [], "p10": [], "p90": []}
        for d in all_days:
            vals = sorted(m.get(d, []))
            rows["n"].append(len(vals))
            for name, fn in (("mean", lambda v: sum(v) / len(v)), ("median", lambda v: percentile(v, 0.5)), ("p10", lambda v: percentile(v, 0.1)), ("p90", lambda v: percentile(v, 0.9))):
                rows[name].append(round(fn(vals), 4) if vals else None)
        out[key] = rows
    return {"schema": SCHEMA, "generated_utc": iso(now), "source": SOURCE, "source_url": SOURCE_URL, "derived_note": DERIVED_NOTE, "quality_note": QUALITY_NOTE,
            "timezone": "Europe/Budapest", "from": d_from.isoformat(), "to": today.isoformat(), "stations_requested": len(ids),
            "variables": [{"key": k, "label": LABELS[k], "unit": found[k]["unit"], "kind": "számított" if found[k]["computed"] else "mért"} for k in per_day],
            "series": out, "notes": notes, "errors": errors}, errors


def write_json(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="aszaly.json")
    ap.add_argument("--out-hourly", default=None, help="az óránkénti fájl (alapértelmezés: az --out mellett aszaly-oras.json)")
    ap.add_argument("--prev", default=None, help="az előző aszaly.json; ha elég friss, nincs új lekérés")
    ap.add_argument("--max-age-min", type=int, default=150)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--backfill-days", type=int, default=None, help="egyszeri feltöltés: ennyi napnyi óraadat (a napi átlagok/összegek 90 napos sorához)")
    ap.add_argument("--history", action="store_true", help="országos napi összesítés (aszaly-hist.json) a múltra")
    ap.add_argument("--from-year", type=int, default=2010)
    args = ap.parse_args()
    now = datetime.now(timezone.utc)
    if args.history:
        res, errors = history(Http(), now, args.from_year)
        for e in errors:
            print("HIBA:", e)
        if res is None:
            print("OVF: a múltbeli összesítés nem készült el, a fájl nem íródik.")
            return 0
        write_json(args.out, res)
        print(f"OVF múlt: {len(res['series']['dates'])} nap -> {args.out}")
        return 0
    if args.prev and not args.force and fresh_enough(args.prev, now, args.max_age_min):
        print(f"OVF: az előző fájl {args.max_age_min} percnél frissebb, nincs új lekérés (cache).")
        return 0
    prev = None
    if args.prev and os.path.exists(args.prev):
        try:
            with open(args.prev, encoding="utf-8") as f:
                prev = json.load(f)
        except Exception:  # noqa: BLE001
            prev = None
    main_obj, ora, errors = collect(Http(), now, prev=prev, hourly_days=min(args.backfill_days or HOURLY_DAYS, DAILY_DAYS))
    for e in errors:
        print("HIBA:", e)
    if main_obj is None:
        print("OVF: nem sikerült adatot kérni, a fájlok nem készülnek el (az előző példány marad).")
        return 0
    out_h = args.out_hourly or os.path.join(os.path.dirname(os.path.abspath(args.out)), "aszaly-oras.json")
    write_json(args.out, main_obj)
    write_json(out_h, ora)
    q = main_obj["quality"]
    print(f"OVF: {q['stations_used']} állomás, {len(main_obj['variables'])} paraméter -> {args.out}, {out_h}")
    for n in q["notes"]:
        print("  megjegyzés:", n)
    return 0


if __name__ == "__main__":
    sys.exit(main())
