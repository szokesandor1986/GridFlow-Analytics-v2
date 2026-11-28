"""Forgó tömeg (rendszer-tehetetlenség) becslése az ENTSO-E termelési adatokból – számítási réteg.

Módszer (az ENTSO-E „Inertia and RoCoF” rendszerjelentésének 5.2.3.1 pontja, „offline” becslés):
  a termelési típusonként közölt óránkénti teljesítményből (P_i) a szinkrongépek mozgási energiája
      E(t) = Σ_i H_i · S_i(t),     S_i(t) = P_i(t) / LF_i
  ahol H_i a típus tipikus tehetetlenségi állandója [s], LF_i a tipikus terhelési tényező (P/S), S_i az üzemelő gépek látszólagos
  teljesítménye [MVA]. Ugyanez a jelentés képletével: H_sys = Σ H_i·w_i/LF_i, E_sys = H_sys·S_tot. Az inverteres termelés (nap, szél) H-ja nulla.
  Egység: MW · s = MWs; GWs-ban adjuk meg (1 GWs = 1000 MWs).

Mit NEM tartalmaz (a becslés ezért alsó becslés, és mindig BECSÜLT):
  - a terhelés (motorok, szivattyúk) forgó tömegét;
  - az ENTSO-E-n nem közölt (kis, elosztói) szinkrongépeket;
  - a szivattyúzó üzemben dolgozó szivattyús-tározós gépeket (csak a turbinaüzemű termelés számít).
A H és LF értékek típusátlagok, nem egységenkénti mérések; az ENTSO-E maga is bizonytalanságot jelez, számszerű tartományt nem ad.
Az érzékenységi sáv (SENS) a mi paraméteres forgatókönyvünk, nem konfidencia-intervallum.

Az idő minden tárolt sorozatban UTC, szabályos órás rácson; a hiányzó érték null (NaN), soha nem nulla.
"""
import math

import numpy as np
import pandas as pd

import hist_store as hs

SOURCE = "ENTSO-E, Inertia and RoCoF (RG-CE rendszerjelentés), 5.2.3.1 „offline” becslés, 1. táblázat"

# ENTSO-E termelési típus: (H [s], LF [-], osztály). Az osztályok a collector.GROUPS csoportjaival egyeznek.
TYPES = {
    "Nuclear": (5.9, 0.96, "nuclear"),
    "Fossil Brown coal/Lignite": (3.8, 0.81, "coal"),
    "Fossil Peat": (3.8, 0.59, "coal"),
    "Fossil Hard coal": (4.2, 0.70, "coal"),
    "Fossil Oil shale": (4.3, 0.40, "coal"),
    "Fossil Gas": (4.2, 0.60, "gas"),
    "Fossil Coal-derived gas": (4.2, 0.54, "gas"),
    "Hydro Run-of-river and poundage": (2.7, 0.61, "hydro"),
    "Hydro Water Reservoir": (3.7, 0.56, "hydro"),
    "Hydro Pumped Storage": (3.5, 0.46, "hydro"),
    "Biomass": (3.3, 0.70, "bio"),
    "Waste": (3.8, 0.28, "bio"),
    "Fossil Oil": (4.3, 0.40, "other"),
    "Other renewable": (3.5, 0.50, "other"),
    "Geothermal": (3.5, 0.83, "other"),
    "Other": (3.8, 0.56, "other"),
    "Marine": (3.8, 0.50, "other"),
}
INVERTER = ("Solar", "Wind Onshore", "Wind Offshore")          # H = 0 (az ENTSO-E táblázatban is)
CLASSES = ("nuclear", "coal", "gas", "hydro", "bio", "other")
REF_INCIDENT_MW = 3000.0           # a CE szinkronzóna referencia-kiesése (SO GL 153. cikk; az ENTSO-E jelentés is ezt tekinti dimenzionáló eseménynek)
F0 = 50.0
SENS = 0.10                        # alapértelmezett érzékenység: minden H 10 %-kal kisebb/nagyobb és minden LF 10 %-kal nagyobb/kisebb
MIN_SHARE = 0.8                    # az óra érvényes, ha a zóna jelentett típusainak legalább ennyi része megvan
MIN_TYPE_COV = 0.5                 # „jelentett típus”: a lekért időszak óráinak legalább felében van értéke


def band(e, sens=SENS):
    """Érzékenységi forgatókönyv: (alsó, felső) = E·(1−s)/(1+s), E·(1+s)/(1−s). Minden típusra azonos szorzó, ez PARAMÉTERES forgatókönyv."""
    return e * (1 - sens) / (1 + sens), e * (1 + sens) / (1 - sens)


def rocof(e_gws, dp_mw=REF_INCIDENT_MW, f0=F0):
    """Kezdeti (csillapítatlan) frekvenciaváltozási sebesség [Hz/s]: ΔP·f0 / (2·E). A terhelés önszabályozása és a gyors szabályozás
    nincs benne, ezért a tényleges kezdeti érték ennél kisebb lehet; a kezdeti meredekséget adja, nem a mélypontot."""
    if e_gws is None or not (e_gws > 0):
        return None
    return (dp_mw / 1000.0) * f0 / (2.0 * e_gws)


# ------------------------------------------------------------------ területek (tagság, törzszónák)
# since: a szinkronzónához csatlakozás napja (UTC); előtte a zóna nem tagja a területnek. core: a területi összeg érvényességéhez kell.
CE_MEMBERS = {z: {"core": True, "since": None} for z in (
    "HU", "AT", "SK", "RO", "RS", "HR", "SI", "DE_LU", "CZ", "BE", "BG", "FR", "GR", "IT", "NL", "PL", "PT", "ES", "CH", "DK_1")}
CE_MEMBERS.update({z: {"core": False, "since": None} for z in ("AL", "BA", "ME", "MK", "XK")})
CE_MEMBERS.update({z: {"core": False, "since": "2022-03-16"} for z in ("UA", "MD")})                 # Ukrajna és Moldova: 2022. március 16.
CE_MEMBERS.update({z: {"core": False, "since": "2025-02-09"} for z in ("EE", "LV", "LT")})          # a balti államok: 2025. február 9.
NORD_MEMBERS = {z: {"core": True, "since": None} for z in hs.NORD_CODES}
AREAS = {"CE": CE_MEMBERS, "NORD": NORD_MEMBERS}
SYNC_NOTE = {
    "CE": "A tagság időben változik: Ukrajna és Moldova 2022. március 16-tól, Észtország, Lettország és Litvánia 2025. február 9-től számít. "
          "Törökország nincs benne (nincs közlése az ENTSO-E adatai között). Az olasz országos adat Szardíniát is tartalmazza, amely egyenáramú kapcsolaton csatlakozik.",
    "NORD": "Finnország, Svédország (SE1–SE4), Norvégia (NO1–NO5) és Kelet-Dánia (DK2).",
}


def _since(spec):
    return pd.Timestamp(spec["since"], tz="UTC") if spec.get("since") else None


# ------------------------------------------------------------------ számítás egy zónára
def fine_hourly(raw):
    """ENTSO-E termelési tábla (nett=False; egyszintű vagy (típus, fajta) oszlopok) -> típusonként egy oszlop, órás átlag (MW), UTC.
    A fogyasztási (szivattyúzási) oszlopokat kihagyja."""
    if raw is None:
        return None
    df = raw.to_frame() if isinstance(raw, pd.Series) else raw
    cols = {}
    for c in df.columns:
        name, kind = (c[0], c[-1]) if isinstance(c, tuple) else (c, "Actual Aggregated")
        if "consumption" in str(kind).lower():
            continue
        s = hs.to_hourly_utc(df[c]).iloc[:, 0]
        name = str(name)
        cols[name] = s if name not in cols else cols[name].add(s, fill_value=0)
    return pd.DataFrame(cols).sort_index() if cols else None


def compute(fh, min_share=MIN_SHARE, min_type_cov=MIN_TYPE_COV):
    """fh: óránkénti UTC DataFrame (típusnevek oszlopokban, MW) -> (inertia, inv_gen, info).
    inertia: osztályonkénti mozgási energia és összeg (GWs); inv_gen: inverteres és összes közölt termelés (MW); csak érvényes órákra.
    Érvényes az óra, ha a zóna jelentett típusainak (ahol a lekért időszak óráinak ≥ 50 %-ában van érték) legalább 80 %-ának van értéke.
    Az ismeretlen típus nem kerül az E-be, de az összes közölt termelésben benne van; az info["unknown"] felsorolja."""
    if fh is None or fh.empty:
        return None, None, {"unknown": [], "reported": [], "valid_hours": 0}
    g = fh.clip(lower=0)
    reported = [c for c in g.columns if g[c].notna().mean() >= min_type_cov]
    if reported:
        present = g[reported].notna().sum(axis=1)
        valid = present >= math.ceil(min_share * len(reported))
    else:
        valid = pd.Series(False, index=g.index)
    out = {}
    for cls in CLASSES:
        parts = [g[t] * (TYPES[t][0] / TYPES[t][1]) / 1000.0 for t in g.columns if t in TYPES and TYPES[t][2] == cls]
        if parts:
            out[cls] = pd.concat(parts, axis=1).sum(axis=1, min_count=1)
    ine = pd.DataFrame(out, index=g.index)
    if ine.empty:
        return None, None, {"unknown": [], "reported": reported, "valid_hours": 0}
    ine["total"] = ine[list(out)].sum(axis=1, min_count=1)
    ine = ine.where(valid)
    inv_cols = [c for c in g.columns if c in INVERTER]
    inv = g[inv_cols].sum(axis=1, min_count=1) if inv_cols else pd.Series(np.nan, index=g.index)
    gen = g.sum(axis=1, min_count=1)
    ig = pd.DataFrame({"inv": inv.where(valid), "gen": gen.where(valid)}, index=g.index)
    unknown = sorted(c for c in g.columns if c not in TYPES and c not in INVERTER)
    return ine, ig, {"unknown": unknown, "reported": reported, "valid_hours": int(valid.sum())}


# ------------------------------------------------------------------ tárolás (a hist/ tárba)
def store(root, zone, fh):
    """A nyers, finom típusbontású óránkénti termelésből kiszámolt kategóriák (inertia, inv_gen) mentése naptári évenként.
    Visszaadja (módosult fájlok száma, info). A származtatott partíció teljesen felülíródik azon az időszakon, amit a lekérés lefed
    (replace=False: a meglévő érték csak az új, nem hiányzó értékkel íródik felül; az ENTSO-E utólagos javítása így érvényesül)."""
    ine, ig, info = compute(fh)
    if ine is None:
        return 0, info
    n = 0
    years = sorted({int(y) for y in ine.index.tz_convert(hs.BUD).year})
    for y in years:
        s, e = hs.year_bounds(y)
        for cat, df in (("inertia", ine), ("inv_gen", ig)):
            part = df[(df.index >= s) & (df.index < e)]
            n += bool(hs.save_partition(root, zone, y, cat, part))
    return n, info


# ------------------------------------------------------------------ összevont területek
def derive_area(root, area, years=None, members=None):
    """Egy terület (CE, NORD) óránkénti partíciói a tagzónák partícióiból: inertia, inv_gen, ce_zones.
    Az óra érvényes, ha a törzszónák mindegyikének (amelyik az adott időpontban már tag) érvényes az értéke; a nem törzszónák hozzáadódnak,
    ha van adatuk. Hiányzó törzszóna = nincs érték (nem nulla). Visszaadja a módosult fájlok számát."""
    members = members or AREAS[area]
    ys = set()
    for z in members:
        for cat in ("inertia",):
            ys.update(hs.partition_years(root, z, cat))
    if years:
        ys &= {int(y) for y in years}
    n = 0
    for y in sorted(ys):
        grid = hs.year_grid(y)
        L = len(grid)
        acc = {c: np.zeros(L) for c in hs.INERTIA_CLASSES}
        inv, gen = np.zeros(L), np.zeros(L)
        n_all, n_core = np.zeros(L, dtype=int), np.zeros(L, dtype=int)
        core_ok = np.ones(L, dtype=bool)
        any_core = np.zeros(L, dtype=bool)
        inv_known = np.zeros(L, dtype=bool)
        for z, spec in members.items():
            since = _since(spec)
            is_member = np.ones(L, dtype=bool) if since is None else (grid >= since)
            e = hs.load_partition(root, z, y, "inertia")
            ig = hs.load_partition(root, z, y, "inv_gen")
            if e is None or "total" not in e:
                ok = np.zeros(L, dtype=bool)
            else:
                e = e.reindex(grid)
                ok = e["total"].notna().to_numpy() & is_member
                for c in hs.INERTIA_CLASSES:
                    if c in e:
                        acc[c] += np.where(ok, e[c].fillna(0).to_numpy(), 0.0)
            if ig is not None:
                ig = ig.reindex(grid)
                if "gen" in ig:
                    gen += np.where(ok, ig["gen"].fillna(0).to_numpy(), 0.0)
                if "inv" in ig:
                    v = ig["inv"].to_numpy()
                    inv += np.where(ok & ~np.isnan(v), np.nan_to_num(v), 0.0)
                    inv_known |= ok & ~np.isnan(v)
            n_all += ok.astype(int)
            if spec.get("core"):
                n_core += ok.astype(int)
                core_ok &= ok | ~is_member
                any_core |= is_member
        valid = core_ok & any_core
        idx = grid
        if not valid.any():
            continue                      # ebben az évben egyetlen érvényes órája sincs a területnek: nem írunk partíciót (nem lesz üres „zóna”)
        ine = pd.DataFrame({c: np.where(valid, acc[c], np.nan) for c in hs.INERTIA_CLASSES}, index=idx)
        ine = ine.loc[:, [c for c in ine.columns if ine[c].notna().any() and (c == "total" or (acc[c] > 0).any())]]
        ig_out = pd.DataFrame({"inv": np.where(valid & inv_known, inv, np.nan), "gen": np.where(valid, gen, np.nan)}, index=idx)
        cz = pd.DataFrame({"n_all": np.where(n_all > 0, n_all, np.nan), "n_core": np.where(any_core, n_core, np.nan)}, index=idx)
        for cat, df in (("inertia", ine), ("inv_gen", ig_out), ("ce_zones", cz)):
            n += bool(hs.save_partition(root, area, y, cat, df, replace=True))
    return n


def derive_areas(root, years=None, areas=None):
    n = 0
    for a, m in (areas or AREAS).items():
        n += derive_area(root, a, years, m)
    return n
