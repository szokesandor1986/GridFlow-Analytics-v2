/* GridFlow – OVF Aszálymonitoring: számítási réteg (tiszta függvények, Node-ban tesztelhetők).
   Bemenet: az ovf.py kimenete (aszaly.json, aszaly-oras.json, aszaly-hist.json) és az ENTSO-E napi tár (hist/d/HU/*.json).
   Szabályok: a hiányzó érték null, sosem nulla (a null nem kerül átlagba, összegbe, korrelációba); a napi összeg csak elegendő lefedettségből számolódik;
   minden itt számolt érték SAJÁT SZÁMÍTÁS (nem az OVF eredeti adata); az összefüggés nem bizonyított ok (ezt a megjelenítés ki is mondja). */
(function (root) {
  "use strict";
  var MIN_PAIRS = 30;          // korrelációhoz legalább ennyi közös nap kell
  var MIN_HIST_HOURS = 20;     // az ENTSO-E napi érték legalább ennyi érvényes órából áll
  var isNum = function (v) { return typeof v === "number" && isFinite(v); };
  var TZ = "Europe/Budapest";

  // ------------------------------------------------------------------ idő
  var fMonth = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, month: "numeric" });
  // Nyári időszak (április–szeptember): az OVF telemetriája ilyenkor 2, télen 6 óránként küld adatot.
  function isSummer(d) { var m = +fMonth.format(d instanceof Date ? d : new Date(d)); return m >= 4 && m <= 9; }
  // Ennyi óra késés még a rendes működés része: a küldési időköz + legalább 1 óra a megjelenésig + 1 óra tartalék.
  function normalLagH(d) { return isSummer(d) ? 4 : 8; }

  // Állomás frissessége a viszonyítási időhöz (a gyűjtés ideje; ha nincs, a mostani idő) képest.
  // fresh: a rendes késésen belül; late: a rendesnél régebbi, de legfeljebb 24 órás; old: 24 óránál régebbi; none: nincs mérés.
  function freshness(st, refMs, d) {
    var t = st && st.last_hour_utc ? Date.parse(st.last_hour_utc) : NaN;
    if (!isFinite(t)) return { state: "none", ageH: null };
    var age = Math.max(0, (refMs - t) / 36e5), lim = normalLagH(d == null ? refMs : d);
    return { state: age <= lim ? "fresh" : age <= 24 ? "late" : "old", ageH: age, limitH: lim };
  }
  var FRESH_TXT = { fresh: "friss", late: "késik", old: "régi", none: "nincs adat" };

  // ------------------------------------------------------------------ paraméterek
  // A paraméterek az aszaly.json variables listájából jönnek (nem beégetve): a csoportosítás a kulcs előtagja szerint történik.
  function varMap(main) { var m = {}; ((main && main.variables) || []).forEach(function (v) { m[v.key] = v; }); return m; }
  function groups(main) {
    var g = { moist: [], temp: [], air: null, rh: null, precip: null, drought: null, deficit: [], other: [] };
    ((main && main.variables) || []).forEach(function (v) {
      if (/^soil_moist_/.test(v.key)) g.moist.push(v);
      else if (/^soil_temp_/.test(v.key)) g.temp.push(v);
      else if (v.key === "air_temp") g.air = v;
      else if (v.key === "rh") g.rh = v;
      else if (v.key === "precip") g.precip = v;
      else if (v.key === "drought_index") g.drought = v;
      else if (/^deficit_/.test(v.key)) g.deficit.push(v);
      else g.other.push(v);
    });
    var byLevel = function (a, b) { return (a.level_cm || 0) - (b.level_cm || 0); };
    g.moist.sort(byLevel); g.temp.sort(byLevel); g.deficit.sort(byLevel);
    return g;
  }
  function unitOf(v) { return v && v.unit ? v.unit : ""; }

  // ------------------------------------------------------------------ állomások, legutóbbi értékek
  function latest(main, key, idx) {
    var a = main && main.latest && main.latest[key], e = a ? a[idx] : null;
    if (!e || !isNum(e[1])) return null;
    return { t: e[0], v: e[1] };
  }
  // Egy állomás összes paramétere: sorok a megjelenítéshez (a hiányzó érték has=false, nem nulla).
  function stationRows(main, idx) {
    return ((main && main.variables) || []).map(function (v) {
      var l = latest(main, v.key, idx);
      return { key: v.key, label: v.label, varid: v.varid, unit: unitOf(v), kind: v.kind, minfreq: v.minfreq, has: !!l, value: l ? l.v : null, t: l ? l.t : null };
    });
  }
  // Értéktartomány az állomásokon (a színskálához): csak a tényleges értékek.
  function range(main, key) {
    var a = (main && main.latest && main.latest[key]) || [], lo = null, hi = null, n = 0;
    a.forEach(function (e) { if (e && isNum(e[1])) { n++; if (lo == null || e[1] < lo) lo = e[1]; if (hi == null || e[1] > hi) hi = e[1]; } });
    return { lo: lo, hi: hi, n: n };
  }
  // Érték -> színkészlet-index (0..n-1) a [lo, hi] tartományban; egyforma érték a középső sávba esik.
  function bucket(v, lo, hi, n) {
    if (!isNum(v) || lo == null || hi == null) return null;
    if (hi <= lo) return Math.floor(n / 2);
    return Math.max(0, Math.min(n - 1, Math.floor((v - lo) / (hi - lo) * n)));
  }
  // Rangsor az állomások legutóbbi értéke szerint (növekvő vagy csökkenő); a hiányzó értékű állomás kimarad.
  function rank(main, key, desc) {
    var out = [];
    ((main && main.stations) || []).forEach(function (s) { var l = latest(main, key, s.i); if (l) out.push({ i: s.i, name: s.name, id: s.id, v: l.v, t: l.t }); });
    out.sort(function (a, b) { return desc ? b.v - a.v : a.v - b.v; });
    return out;
  }

  // ------------------------------------------------------------------ idősorok
  function dailySeries(main, key, idx) {
    var d = main && main.daily, col = d && d[key];
    if (!col) return null;
    return { dates: d.dates.slice(), values: col.map(function (row) { var v = row[idx]; return isNum(v) ? v : null; }) };
  }
  // Az utolsó n nap (a sor végéről), a hiányzó nap null marad.
  function lastN(series, n) {
    if (!series) return null;
    var k = Math.max(0, series.dates.length - n);
    return { dates: series.dates.slice(k), values: series.values.slice(k) };
  }
  // Óránkénti sor: [[epoch_perc, érték], ...] -> {t:[ms], values:[érték]}; a hiányzó óra nincs a sorban (a görbe megszakad a rácson).
  function hourlySeries(ora, key, idx) {
    var s = ora && ora.series && ora.series[key], a = s ? s[String(idx)] : null;
    if (!a) return null;
    return { t: a.map(function (p) { return p[0] * 60000; }), values: a.map(function (p) { return isNum(p[1]) ? p[1] : null; }) };
  }
  // Összeg az utolsó n napra: csak akkor, ha a napok legalább minShare része ismert (a hiányzó nap nem nulla, és nem pótoljuk).
  function windowSum(series, n, minShare) {
    var s = lastN(series, n); if (!s) return null;
    var known = s.values.filter(isNum), share = minShare == null ? 0.8 : minShare;
    if (!known.length || known.length < Math.ceil(s.values.length * share)) return { sum: null, known: known.length, of: s.values.length };
    return { sum: known.reduce(function (a, b) { return a + b; }, 0), known: known.length, of: s.values.length };
  }
  function pct(sorted, p) {
    var n = sorted.length; if (!n) return null; if (n === 1) return sorted[0];
    var h = (n - 1) * p, lo = Math.floor(h), hi = Math.ceil(h);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
  }
  // Országos napi összesítés az állomásokról (saját számítás): átlag, medián, 10. és 90. percentilis, állomásszám. minN alatt nincs érték.
  function nationalDaily(main, key, minN) {
    var d = main && main.daily, col = d && d[key]; if (!col) return null;
    var need = minN == null ? 3 : minN;
    var out = { dates: d.dates.slice(), n: [], mean: [], median: [], p10: [], p90: [] };
    col.forEach(function (row) {
      var v = row.filter(isNum).sort(function (a, b) { return a - b; });
      out.n.push(v.length);
      if (v.length < need) { out.mean.push(null); out.median.push(null); out.p10.push(null); out.p90.push(null); return; }
      out.mean.push(v.reduce(function (a, b) { return a + b; }, 0) / v.length); out.median.push(pct(v, 0.5)); out.p10.push(pct(v, 0.1)); out.p90.push(pct(v, 0.9));
    });
    return out;
  }
  // Az aszaly-hist.json egy kulcsának sora (országos összesítés 2010-től).
  function histSeries(hist, key) {
    var s = hist && hist.series, k = s && s[key]; if (!k) return null;
    return { dates: s.dates, n: k.n, mean: k.mean, median: k.median, p10: k.p10, p90: k.p90 };
  }

  // ------------------------------------------------------------------ statisztika
  // Pearson-korreláció páros adatokon; n < minN vagy nulla szórás esetén r = null.
  function pearson(xs, ys, minN) {
    var px = [], py = [];
    for (var i = 0; i < Math.min(xs.length, ys.length); i++) if (isNum(xs[i]) && isNum(ys[i])) { px.push(xs[i]); py.push(ys[i]); }
    var n = px.length, need = minN == null ? MIN_PAIRS : minN;
    if (n < need) return { r: null, n: n };
    var mx = px.reduce(function (a, b) { return a + b; }, 0) / n, my = py.reduce(function (a, b) { return a + b; }, 0) / n, sxy = 0, sxx = 0, syy = 0;
    for (var j = 0; j < n; j++) { var dx = px[j] - mx, dy = py[j] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    if (sxx <= 0 || syy <= 0) return { r: null, n: n };
    return { r: sxy / Math.sqrt(sxx * syy), n: n };
  }
  // Évszak-korrekció: a naptári hónap átlagának levonása (a hónap átlagát a sor saját, ismert értékeiből számoljuk; egy hónapnak legalább minPerMonth értéke kell).
  function removeMonthMean(days, values, minPerMonth) {
    var sum = {}, cnt = {}, need = minPerMonth == null ? 20 : minPerMonth;
    days.forEach(function (d, i) { if (!isNum(values[i])) return; var m = d.slice(5, 7); sum[m] = (sum[m] || 0) + values[i]; cnt[m] = (cnt[m] || 0) + 1; });
    return values.map(function (v, i) { var m = days[i].slice(5, 7); return isNum(v) && cnt[m] >= need ? v - sum[m] / cnt[m] : null; });
  }
  // Közös napok két napi sorból: [{day, x, y}], csak ahol mindkét oldal érvényes.
  function joinDaily(daysA, valsA, daysB, valsB) {
    var mb = {}; daysB.forEach(function (d, i) { if (isNum(valsB[i])) mb[d] = valsB[i]; });
    var out = [];
    daysA.forEach(function (d, i) { if (isNum(valsA[i]) && mb[d] !== undefined) out.push({ day: d, x: valsA[i], y: mb[d] }); });
    return out;
  }
  // Az ENTSO-E napi tár egy sorozata ({keys, h, series:{id:{avg,n}}}) -> {days, values}: csak legalább MIN_HIST_HOURS érvényes órás nap.
  function histDaily(part, id) {
    var s = part && part.series && part.series[id]; if (!s || !s.avg) return null;
    var days = [], vals = [];
    part.keys.forEach(function (k, i) {
      var n = s.n ? s.n[i] : (part.h ? part.h[i] : null), v = s.avg[i];
      days.push(k); vals.push(isNum(v) && (n == null || n >= MIN_HIST_HOURS) ? v : null);
    });
    return { days: days, values: vals };
  }
  function cover(days, values) { var f = null, l = null, n = 0; values.forEach(function (v, i) { if (isNum(v)) { n++; if (f == null) f = days[i]; l = days[i]; } }); return { first: f, last: l, n: n }; }

  // Extrém napok összevetése: a küszöböt elérő napok és a többi nap mediánja (n-nel). dir: "ge" (>=) vagy "le" (<=).
  function extremeDays(temps, values, thr, dir) {
    var hit = [], rest = [];
    for (var i = 0; i < Math.min(temps.length, values.length); i++) {
      if (!isNum(temps[i]) || !isNum(values[i])) continue;
      ((dir === "le" ? temps[i] <= thr : temps[i] >= thr) ? hit : rest).push(values[i]);
    }
    hit.sort(function (a, b) { return a - b; }); rest.sort(function (a, b) { return a - b; });
    return { n: hit.length, nRest: rest.length, median: pct(hit, 0.5), medianRest: pct(rest, 0.5), max: hit.length ? hit[hit.length - 1] : null };
  }

  var api = {
    MIN_PAIRS: MIN_PAIRS, isSummer: isSummer, normalLagH: normalLagH, freshness: freshness, FRESH_TXT: FRESH_TXT, varMap: varMap, groups: groups, unitOf: unitOf,
    latest: latest, stationRows: stationRows, range: range, bucket: bucket, rank: rank, dailySeries: dailySeries, lastN: lastN, hourlySeries: hourlySeries, windowSum: windowSum,
    percentile: pct, nationalDaily: nationalDaily, histSeries: histSeries, pearson: pearson, removeMonthMean: removeMonthMean, joinDaily: joinDaily, histDaily: histDaily,
    cover: cover, extremeDays: extremeDays
  };
  root.GFOvf = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : this);
