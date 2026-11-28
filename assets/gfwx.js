/* GridFlow – Időjárás–energia összefüggések: számítási réteg (tiszta függvények, Node-ban tesztelhetők) + egyszerű SZÁMÍTOTT sávmedián-ábra.
   Bemenet: az ENTSO-E óránkénti partíciók (hist/h/HU/ÉV/*.json) és az időjárási múlt-adattár partíciója (wx/h/ÉV.json). Mindkettő ugyanazon a
   rácson van (UTC, a budapesti naptári év, óránként), ezért az óránkénti párosítás index szerinti.
   Szabályok: a hiányzó érték null, sosem nulla; egy pár csak akkor számít, ha mindkét oldala érvényes; a sáv csak legalább MIN_N pontból áll;
   a sávmedián SZÁMÍTOTT, az időjárás BECSÜLT (modell-újraelemzés), az ENTSO-E adat MÉRT. Az összefüggés nem bizonyított ok. */
(function (root) {
  "use strict";
  var MIN_N = 30;           // egy sáv ennél kevesebb pontból nem kap mediánt (a pontok látszanak, a görbe megszakad)
  var MIN_DAY_HOURS = 20;   // egy napi pár legalább ennyi érvényes órából áll
  var isNum = function (v) { return typeof v === "number" && isFinite(v); };

  // Lineáris interpolációjú kvantilis (7-es típus) rendezett tömbre.
  function quantile(sorted, p) {
    var n = sorted.length; if (!n) return null; if (n === 1) return sorted[0];
    var h = (n - 1) * p, lo = Math.floor(h), hi = Math.ceil(h);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
  }

  // Óránkénti párok: x és y is érvényes, és a szűrő (opcionális) igen. Visszaad: [{i,x,y}].
  function pairs(xa, ya, keep) {
    var out = [], n = Math.min(xa.length, ya.length);
    for (var i = 0; i < n; i++) {
      var x = xa[i], y = ya[i];
      if (!isNum(x) || !isNum(y)) continue;
      if (keep && !keep(i, x, y)) continue;
      out.push({ i: i, x: x, y: y });
    }
    return out;
  }

  // Sávok [lo, hi) szerint: medián, első és harmadik kvartilis, darabszám. Kevés pontnál a statisztikák null.
  function bins(points, edges, minN) {
    minN = minN == null ? MIN_N : minN;
    var out = [];
    for (var b = 0; b + 1 < edges.length; b++) out.push({ lo: edges[b], hi: edges[b + 1], x: (edges[b] + edges[b + 1]) / 2, n: 0, med: null, q1: null, q3: null, ys: [] });
    points.forEach(function (p) {
      var k = -1;
      for (var b = 0; b < out.length; b++) {
        if (p.x >= out[b].lo && (p.x < out[b].hi || (b === out.length - 1 && p.x <= out[b].hi))) { k = b; break; }
      }
      if (k >= 0) out[k].ys.push(p.y);
    });
    out.forEach(function (o) {
      o.n = o.ys.length;
      if (o.n >= minN) { o.ys.sort(function (a, b) { return a - b; }); o.med = quantile(o.ys, 0.5); o.q1 = quantile(o.ys, 0.25); o.q3 = quantile(o.ys, 0.75); }
      delete o.ys;
    });
    return out;
  }

  // Napi párok (helyi nap): a nap átlaga, ha legalább MIN_DAY_HOURS órában mindkét érték érvényes. days[i]: a helyi nap kulcsa az i. órához.
  function daily(xa, ya, days) {
    var acc = {}, order = [];
    var n = Math.min(xa.length, ya.length, days.length);
    for (var i = 0; i < n; i++) {
      if (!isNum(xa[i]) || !isNum(ya[i])) continue;
      var d = days[i], a = acc[d];
      if (!a) { a = acc[d] = { day: d, sx: 0, sy: 0, n: 0 }; order.push(d); }
      a.sx += xa[i]; a.sy += ya[i]; a.n++;
    }
    return order.filter(function (d) { return acc[d].n >= MIN_DAY_HOURS; }).map(function (d) { return { day: d, x: acc[d].sx / acc[d].n, y: acc[d].sy / acc[d].n, n: acc[d].n }; });
  }

  // Hétköznap / hétvége a naptári nap kulcsából („ÉÉÉÉ-HH-NN”). A munkaszüneti napokat nem külön kezeljük (ezt az ábra ki is mondja).
  function isWeekend(day) { var w = new Date(day + "T12:00:00Z").getUTCDay(); return w === 0 || w === 6; }

  // Egy éves, azonos rácsú partícióból oszlop; hiányzó oszlop vagy fájl esetén null.
  function col(part, key) { return part && part.series && part.series[key] ? part.series[key] : null; }
  function sameGrid(a, b) { return !!a && !!b && a.t0 === b.t0 && a.n === b.n && a.step === b.step; }

  // A három összefüggés kiszámítása egy évre. hist: {gen, load} partíciók, wx: időjárási partíció, days: a helyi nap kulcsa óránként.
  // Visszaad: {solar, wind, temp, notes[]}, ahol a hiányzó bemenet miatt nem számítható összefüggés null (és a notes megmondja, miért).
  function relations(hist, wx, days) {
    var out = { solar: null, wind: null, temp: null, notes: [] };
    var gen = hist && hist.gen, load = hist && hist.load;
    if (!wx) { out.notes.push("Az időjárási múlt-adattár erre az évre nem érhető el."); return out; }
    if (gen && !sameGrid(gen, wx)) { out.notes.push("Az ENTSO-E és az időjárási partíció rácsa nem azonos, a termelési összefüggések nem számíthatók."); gen = null; }
    if (load && !sameGrid(load, wx)) { out.notes.push("A fogyasztási és az időjárási partíció rácsa nem azonos, a hőmérsékleti összefüggés nem számítható."); load = null; }
    var ghi = col(wx, "ghi"), w100 = col(wx, "wind100"), tmp = col(wx, "temp");
    var sol = col(gen, "solar"), win = col(gen, "wind"), ld = col(load, "load");
    if (ghi && sol) {
      var ps = pairs(ghi, sol, function (i, x) { return x > 0; });          // csak ahol süt a nap: éjjel a nulla sugárzás nem tartalmaz információt
      out.solar = { points: ps, bins: bins(ps, range(0, 1000, 50)), nAll: ps.length };
    }
    if (w100 && win) { var pw = pairs(w100, win); out.wind = { points: pw, bins: bins(pw, range(0, 16, 1)), nAll: pw.length }; }
    if (tmp && ld && days) {
      var dd = daily(tmp, ld, days), wk = dd.filter(function (p) { return !isWeekend(p.day); }), we = dd.filter(function (p) { return isWeekend(p.day); });
      out.temp = { workday: { points: wk, bins: bins(wk, range(-10, 32, 2), 8) }, weekend: { points: we, bins: bins(we, range(-10, 32, 2), 4) }, nAll: dd.length };
    }
    return out;
  }
  function range(a, b, s) { var r = []; for (var v = a; v <= b + 1e-9; v += s) r.push(Math.round(v * 1e6) / 1e6); return r; }

  // Évválasztó: azok az évek, amelyekben legalább minHours órányi érvényes pár van (a kevés adatú év nem ajánlott alapnak).
  function usableYears(parts, minHours) {
    return Object.keys(parts).map(Number).filter(function (y) { return parts[y] && parts[y].hours >= minHours; }).sort();
  }

  root.GFWx = { MIN_N: MIN_N, MIN_DAY_HOURS: MIN_DAY_HOURS, quantile: quantile, pairs: pairs, bins: bins, daily: daily, isWeekend: isWeekend, relations: relations, range: range, sameGrid: sameGrid, usableYears: usableYears };
  if (typeof module !== "undefined" && module.exports) module.exports = root.GFWx;
})(typeof window !== "undefined" ? window : this);
