/* GridFlow – Forgó tömeg (rendszer-tehetetlenség): számítási réteg (tiszta függvények, Node-ban tesztelhetők).
   Bemenet: a hist/ tár partíciói és összesítői (inertia, inv_gen, ce_zones, inertia_ref); a becslést az inertia.py készíti
   (E = Σ H·P/LF, ENTSO-E „Inertia and RoCoF”). Itt csak az olvasás, a sávok, a RoCoF és az összehasonlítás van.
   Szabályok: a hiányzó érték null, sosem nulla; minden érték BECSÜLT; az érzékenységi sáv paraméteres forgatókönyv, nem konfidencia-intervallum;
   a RoCoF kezdeti, csillapítatlan érték; a terület összege nem az, amit a rendszerüzemeltetők mérnek. */
(function (root) {
  "use strict";
  var REF_INCIDENT_MW = 3000;      // a CE szinkronzóna referencia-kiesése (SO GL 153. cikk)
  var F0 = 50;
  var SENS = 0.10;                 // alapértelmezett érzékenység (minden H −/+ 10 %, minden LF +/− 10 %)
  var SENS_MAX = 0.30;
  var NORD_TYPICAL = [120, 280];   // GWs, Fingrid: „typically varies between 120 GWs and 280 GWs”
  var RELIEF = { survived: 0.5, unmanageable: 1.0 };   // Hz/s; az ENTSO-E jelentés két küszöbe (nem a mi határértékünk)
  var CLASSES = ["nuclear", "coal", "gas", "hydro", "bio", "other"];
  var LABELS = { nuclear: "Atomerőmű", coal: "Szén", gas: "Földgáz", hydro: "Víz", bio: "Biomassza és hulladék", other: "Egyéb", total: "Összesen" };
  var isNum = function (v) { return typeof v === "number" && isFinite(v); };

  // Érzékenységi sáv: ugyanaz a képlet, mint az inertia.py band() függvénye: E·(1−s)/(1+s) … E·(1+s)/(1−s).
  function clampSens(s) { return isNum(s) ? Math.min(SENS_MAX, Math.max(0, s)) : SENS; }
  function band(e, s) {
    if (!isNum(e)) return null;
    s = clampSens(s);
    return [e * (1 - s) / (1 + s), e * (1 + s) / (1 - s)];
  }
  function bandSeries(vals, s) {
    var lo = [], hi = [];
    vals.forEach(function (v) { var b = band(v, s); lo.push(b ? b[0] : null); hi.push(b ? b[1] : null); });
    return { lo: lo, hi: hi };
  }

  // Kezdeti frekvenciaváltozási sebesség [Hz/s]: ΔP·f0 / (2·E). E GWs-ban, ΔP MW-ban.
  function rocof(e, dp, f0) {
    if (!isNum(e) || e <= 0) return null;
    dp = isNum(dp) ? dp : REF_INCIDENT_MW; f0 = isNum(f0) ? f0 : F0;
    return (dp / 1000) * f0 / (2 * e);
  }
  // A RoCoF az ENTSO-E jelentés két küszöbéhez képest: "alatta" (0,5 Hz/s alatt), "köztes", "felette" (1 Hz/s fölött).
  function reliefZone(r) {
    if (!isNum(r)) return null;
    return r < RELIEF.survived ? "alatta" : r <= RELIEF.unmanageable ? "köztes" : "felette";
  }
  // Az az E (GWs), amelynél a RoCoF éppen a küszöb: E = ΔP·f0 / (2·küszöb).
  function eAtRocof(thr, dp, f0) {
    if (!isNum(thr) || thr <= 0) return null;
    dp = isNum(dp) ? dp : REF_INCIDENT_MW; f0 = isNum(f0) ? f0 : F0;
    return (dp / 1000) * f0 / (2 * thr);
  }

  function share(num, den) { return isNum(num) && isNum(den) && den > 0 ? 100 * num / den : null; }
  function shareSeries(num, den) { return num.map(function (v, i) { return share(v, den[i]); }); }

  // ------------------------------------------------------------ partíciók (UTC, szabályos rács)
  function range(p, from, to) {
    var i0 = Math.max(0, Math.ceil((from - p.t0) / p.step)), i1 = Math.min(p.n, Math.ceil((to - p.t0) / p.step));
    return i1 > i0 ? [i0, i1] : [0, 0];
  }
  function column(p, id, i0, i1) {
    var s = p && p.series && p.series[id], out = [];
    for (var i = i0; i < i1; i++) out.push(s && isNum(s[i]) ? s[i] : null);
    return out;
  }
  function epochs(p, i0, i1) { var t = []; for (var i = i0; i < i1; i++) t.push(p.t0 + i * p.step); return t; }
  function lastValid(p, id) {
    var s = p && p.series && p.series[id]; if (!s) return null;
    for (var i = Math.min(s.length, p.n) - 1; i >= 0; i--) if (isNum(s[i])) return { i: i, t: p.t0 + i * p.step, v: s[i] };
    return null;
  }

  function stats(vals) {
    var n = 0, sum = 0, mn = Infinity, mx = -Infinity, imin = -1, imax = -1;
    vals.forEach(function (v, i) { if (!isNum(v)) return; n++; sum += v; if (v < mn) { mn = v; imin = i; } if (v > mx) { mx = v; imax = i; } });
    return n ? { n: n, mean: sum / n, min: mn, max: mx, imin: imin, imax: imax } : { n: 0, mean: null, min: null, max: null, imin: -1, imax: -1 };
  }
  function quantile(sorted, p) {
    var n = sorted.length; if (!n) return null; if (n === 1) return sorted[0];
    var h = (n - 1) * p, lo = Math.floor(h), hi = Math.ceil(h);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
  }
  function pearson(x, y) {
    var n = x.length; if (n < 3) return null;
    var mx = 0, my = 0, i; for (i = 0; i < n; i++) { mx += x[i]; my += y[i]; } mx /= n; my /= n;
    var sxx = 0, syy = 0, sxy = 0; for (i = 0; i < n; i++) { var a = x[i] - mx, b = y[i] - my; sxx += a * a; syy += b * b; sxy += a * b; }
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
  }

  // Összevetés a rendszerüzemeltető becslésével (Fingrid): csak ahol mindkét érték érvényes és a referencia pozitív.
  // Eredmény: n, medián és kvartilis arány (a mi becslésünk / referencia), korreláció, az alatta lévő párok aránya, és a jellemző sávban lévő referencia-értékek aránya.
  function compare(est, ref, typical) {
    var e = [], r = [], rat = [], below = 0, i;
    var n = Math.min(est.length, ref.length);
    for (i = 0; i < n; i++) if (isNum(est[i]) && isNum(ref[i]) && ref[i] > 0) { e.push(est[i]); r.push(ref[i]); rat.push(est[i] / ref[i]); if (est[i] < ref[i]) below++; }
    var s = rat.slice().sort(function (a, b) { return a - b; });
    var t = typical || NORD_TYPICAL, inb = 0;
    r.forEach(function (v) { if (v >= t[0] && v <= t[1]) inb++; });
    return { n: e.length, ratioMed: quantile(s, 0.5), ratioQ1: quantile(s, 0.25), ratioQ3: quantile(s, 0.75), corr: pearson(e, r),
             belowShare: e.length ? below / e.length : null, refInTypical: e.length ? inb / e.length : null };
  }
  // A becslés helyzete a jellemző sávhoz képest (a referencia nélküli, helyettesítő ellenőrzés): sáv alatt / sávban / sáv fölött.
  function typicalPosition(vals, typical) {
    var t = typical || NORD_TYPICAL, o = { n: 0, below: 0, within: 0, above: 0 };
    vals.forEach(function (v) { if (!isNum(v)) return; o.n++; if (v < t[0]) o.below++; else if (v > t[1]) o.above++; else o.within++; });
    return o;
  }

  // Zónák hozzájárulása: [{code, name, v}] -> csökkenő sorrend, részarány az összegből (az érvényes értékek összegéhez képest); a hiányzó zóna külön listában.
  function zoneRows(rows) {
    var have = rows.filter(function (r) { return isNum(r.v); }).sort(function (a, b) { return b.v - a.v; });
    var miss = rows.filter(function (r) { return !isNum(r.v); });
    var tot = have.reduce(function (s, r) { return s + r.v; }, 0);
    return { rows: have.map(function (r) { return { code: r.code, name: r.name, v: r.v, share: tot > 0 ? 100 * r.v / tot : null }; }), missing: miss, total: have.length ? tot : null };
  }

  root.GFInertia = { REF_INCIDENT_MW: REF_INCIDENT_MW, F0: F0, SENS: SENS, SENS_MAX: SENS_MAX, NORD_TYPICAL: NORD_TYPICAL, RELIEF: RELIEF, CLASSES: CLASSES, LABELS: LABELS,
    clampSens: clampSens, band: band, bandSeries: bandSeries, rocof: rocof, reliefZone: reliefZone, eAtRocof: eAtRocof, share: share, shareSeries: shareSeries,
    range: range, column: column, epochs: epochs, lastValid: lastValid, stats: stats, quantile: quantile, pearson: pearson, compare: compare,
    typicalPosition: typicalPosition, zoneRows: zoneRows };
  if (typeof module !== "undefined" && module.exports) module.exports = root.GFInertia;
})(typeof window !== "undefined" ? window : this);
