/* GridFlow – Stresszradar: számítási réteg (tiszta függvények, Node-ban tesztelhetők).
   Bemenet: a hist/ tár napi összesítői (d szint: avg/min/max), HU, 2024-től (imb_price, imb_volume, bal_afrr, bal_mfrr, bal_price).
   Szabályok: NINCS összetett index és nincsenek kitalált súlyok; minden mutató külön, a saját napi történetéhez mért percentilissel.
   A hiányzó érték null, sosem nulla. A percentilis leíró (a mai nap hol áll a korábbi napokhoz képest), nem előrejelzés és nem ok.
   A sáv-küszöbök (80. és 95. percentilis) a megjelenítés jelölései, nem műszaki határértékek. */
(function (root) {
  "use strict";
  var MIN_DAYS = 30;                       // ennyi korábbi nap kell, hogy percentilist mutassunk
  var ELEV = 80, HIGH = 95;                // jelölési küszöbök (percentilis)
  var isNum = function (v) { return typeof v === "number" && isFinite(v); };

  // Mutatók: id, cat, series, stat (a napi szint melyik értéke), dir: "high" (a magas érték a feszesebb), "low" (az alacsony a feszesebb), abs (előjel nélküli csúcs)
  var INDICATORS = [
    { id: "imb_short_avg", group: "Eltérési ár", label: "Hiány-oldali eltérési ár, napi átlag", cat: "imb_price", series: "short", stat: "avg", dir: "high", unit: "€/MWh", dec: 0, help: "Amikor a rendszer hiányban van, ennyit fizet, aki a menetrendjénél kevesebbet termelt vagy többet fogyasztott." },
    { id: "imb_short_max", group: "Eltérési ár", label: "Hiány-oldali eltérési ár, napi csúcs", cat: "imb_price", series: "short", stat: "max", dir: "high", unit: "€/MWh", dec: 0, help: "A nap legmagasabb negyedórás eltérési ára." },
    { id: "imb_long_min", group: "Eltérési ár", label: "Többlet-oldali eltérési ár, napi minimum", cat: "imb_price", series: "long", stat: "min", dir: "low", unit: "€/MWh", dec: 0, help: "A nap legalacsonyabb (akár negatív) ára többlet esetén; minél alacsonyabb, annál nagyobb a többlet." },
    { id: "imb_vol_peak", group: "Eltérés", label: "Rendszer-eltérés, napi csúcs (előjel nélkül)", cat: "imb_volume", series: "volume", stat: "absmax", dir: "high", unit: "MW", dec: 0, help: "A nap legnagyobb negyedórás eltérése, irány nélkül. A mértékegység az első éles futáson ellenőrzendő." },
    { id: "afrr_up", group: "aFRR", label: "aFRR felfelé aktivált teljesítmény, napi átlag", cat: "bal_afrr", series: "up", stat: "avg", dir: "high", unit: "MW", dec: 0, help: "Automatikus frekvenciaszabályozás: mennyit kellett felfelé (többlet villamos energia a rendszerbe) aktiválni." },
    { id: "afrr_down", group: "aFRR", label: "aFRR lefelé aktivált teljesítmény, napi átlag", cat: "bal_afrr", series: "down", stat: "avg", dir: "high", unit: "MW", dec: 0, help: "Mennyit kellett lefelé aktiválni." },
    { id: "afrr_up_off", group: "aFRR", label: "aFRR felfelé ajánlott teljesítmény, napi átlag", cat: "bal_afrr", series: "up_offered", stat: "avg", dir: "low", unit: "MW", dec: 0, help: "A rendelkezésre álló felfelé tartalék ajánlata; az alacsony ajánlat szűkebb tartalékot jelent." },
    { id: "mfrr_up", group: "mFRR", label: "mFRR felfelé aktivált teljesítmény, napi átlag", cat: "bal_mfrr", series: "up", stat: "avg", dir: "high", unit: "MW", dec: 0, help: "Kézi frekvenciaszabályozás: felfelé aktivált teljesítmény." },
    { id: "mfrr_down", group: "mFRR", label: "mFRR lefelé aktivált teljesítmény, napi átlag", cat: "bal_mfrr", series: "down", stat: "avg", dir: "high", unit: "MW", dec: 0, help: "Lefelé aktivált teljesítmény." },
    { id: "mfrr_up_off", group: "mFRR", label: "mFRR felfelé ajánlott teljesítmény, napi átlag", cat: "bal_mfrr", series: "up_offered", stat: "avg", dir: "low", unit: "MW", dec: 0, help: "A rendelkezésre álló felfelé ajánlat; az alacsony ajánlat szűkebb tartalékot jelent." },
    { id: "afrr_up_price", group: "Aktivált energia ára", label: "aFRR felfelé aktivált energia ára, napi csúcs", cat: "bal_price", series: "afrr_up", stat: "max", dir: "high", unit: "€/MWh", dec: 0, help: "A felfelé aktivált aFRR energia legmagasabb ára a napon." },
    { id: "mfrr_up_price", group: "Aktivált energia ára", label: "mFRR felfelé aktivált energia ára, napi csúcs", cat: "bal_price", series: "mfrr_up", stat: "max", dir: "high", unit: "€/MWh", dec: 0, help: "A felfelé aktivált mFRR energia legmagasabb ára a napon." }
  ];

  // Percentilis (0–100): a korábbi értékek hányad része kisebb, a egyezők fele számít (középrang). Üres vagy kevés minta -> null.
  function percentile(hist, x) {
    if (!isNum(x)) return null;
    var h = (hist || []).filter(isNum);
    if (h.length < MIN_DAYS) return null;
    var lt = 0, eq = 0;
    h.forEach(function (v) { if (v < x) lt++; else if (v === x) eq++; });
    return 100 * (lt + eq / 2) / h.length;
  }
  // Szélsőség-irányú pontszám: "high": a percentilis; "low": 100 − percentilis (alacsony érték = feszesebb); "abs" mint "high".
  function stressScore(p, dir) { return p == null ? null : dir === "low" ? 100 - p : p; }
  function stateOf(score) {
    if (score == null) return "nincs adat";
    return score >= HIGH ? "kiugró" : score >= ELEV ? "emelkedett" : "szokásos";
  }
  function quantile(hist, q) {
    var h = (hist || []).filter(isNum).sort(function (a, b) { return a - b; });
    if (!h.length) return null;
    var pos = (h.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return h[lo] + (h[hi] - h[lo]) * (pos - lo);
  }

  // Egy mutató napi értéksora a lekérdezett d szintből: q = {avg:{series:[..]}, min:{..}, max:{..}} (GFHist.query eredmények) vagy közvetlen tömb.
  function dailyValues(ind, q) {
    var get = function (stat) { var r = q && q[stat]; return r && r.series && r.series[ind.series] ? r.series[ind.series] : null; };
    if (ind.stat === "absmax") {
      var mx = get("max"), mn = get("min");
      if (!mx && !mn) return null;
      var n = (mx || mn).length, out = [];
      for (var i = 0; i < n; i++) {
        var a = mx && isNum(mx[i]) ? Math.abs(mx[i]) : null, b = mn && isNum(mn[i]) ? Math.abs(mn[i]) : null;
        out.push(a == null ? b : b == null ? a : Math.max(a, b));
      }
      return out;
    }
    return get(ind.stat);
  }

  // Egy mutató értékelése az idx-edik napra: a viszonyítás az idx előtti napok (a vizsgált nap nem szerepel a saját történetében).
  function evaluate(ind, vals, idx) {
    if (!vals || !vals.length) return { state: "nincs adat", value: null, p: null, score: null, n: 0 };
    if (idx == null) { idx = vals.length - 1; while (idx >= 0 && !isNum(vals[idx])) idx--; }
    var x = idx >= 0 ? vals[idx] : null;
    if (!isNum(x)) return { state: "nincs adat", value: null, p: null, score: null, n: 0, idx: idx };
    var hist = vals.slice(0, idx).filter(isNum), p = percentile(hist, x), sc = stressScore(p, ind.dir);
    return { idx: idx, value: x, p: p, score: sc, state: stateOf(sc), n: hist.length, p50: quantile(hist, 0.5), p80: quantile(hist, ELEV / 100), p95: quantile(hist, HIGH / 100), min: hist.length ? Math.min.apply(null, hist) : null, max: hist.length ? Math.max.apply(null, hist) : null };
  }

  // Napi percentilis-sor (mozgó, csak a korábbi napokhoz) – az idősor-ábrához; csak ahol van elég előzmény.
  function percentileSeries(vals, dir) {
    var out = [];
    for (var i = 0; i < vals.length; i++) {
      var p = isNum(vals[i]) ? percentile(vals.slice(0, i), vals[i]) : null;
      out.push(stressScore(p, dir));
    }
    return out;
  }

  var api = { INDICATORS: INDICATORS, MIN_DAYS: MIN_DAYS, ELEV: ELEV, HIGH: HIGH, percentile: percentile, stressScore: stressScore, stateOf: stateOf, quantile: quantile, dailyValues: dailyValues, evaluate: evaluate, percentileSeries: percentileSeries };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.GFStress = api;
})(typeof window !== "undefined" ? window : globalThis);
