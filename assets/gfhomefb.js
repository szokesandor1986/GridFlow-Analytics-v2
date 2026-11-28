/* Főoldali tartalék: ha az engineer.json hiányzik, nem friss vagy nem tartalmaz fogyasztást/termelést, az utolsó napok óránkénti
   adata a historikus tárból (hist/) olvasható. Ez mért ENTSO-E adat, csak a tár frissítése késleltet. Nem találunk ki értéket:
   ami a tárban sincs, az null marad (hiányzó ≠ nulla). */
(function (root) {
  "use strict";
  var GROUPS = ["nuclear", "gas", "coal", "solar", "wind", "bio", "hydro", "other"];
  var iso = function (s) { return new Date(s * 1000).toISOString().replace(".000Z", "Z"); };
  function lastIdx(arr, ok) { for (var i = (arr || []).length - 1; i >= 0; i--) if (ok(i)) return i; return -1; }

  // Használható-e az E (engineer.json) a főoldalhoz? maxAgeH: a legutóbbi fogyasztási óra legfeljebb ennyi órás lehet.
  function usable(E, nowMs, maxAgeH) {
    if (!E || !E.hourly_ts || !E.load || !E.load.actual) return false;
    var li = lastIdx(E.load.actual, function (i) { return E.load.actual[i] != null; });
    if (li < 0) return false;
    var gi = lastIdx(E.hourly_ts, function (i) { return GROUPS.filter(function (g) { return E.generation && E.generation[g] && E.generation[g][i] != null; }).length >= 5; });
    if (gi < 0) return false;
    return nowMs - Date.parse(E.hourly_ts[li]) <= maxAgeH * 36e5;
  }

  // Az utolsó `days` helyi nap HU adata a hist/-ből. Eredmény: {E, D, last} vagy null, ha a tár nem érhető el.
  function fromHist(o) {
    var H = root.GFHist, G = root.GFDay;
    if (!H || !G) return Promise.resolve(null);
    var nowMs = o.nowMs, days = o.days || 4;
    return H.init({ root: o.root || "hist/" }).then(function (info) {
      if (!info || info.mode !== "hist" || !H.avail("HU", "load")) return null;
      var a = H.avail("HU", "load"), nowDay = G.localDate(new Date(nowMs).toISOString()),
        lastDay = a && a.last ? G.localDate(iso(a.last)) : nowDay, to = lastDay < nowDay ? lastDay : nowDay, from = H.addDays(to, -(days - 1));   // a tár utolsó napja, ha az régebbi, mint a mai
      var q = function (cat, ids) {
        if (!H.avail("HU", cat)) return Promise.resolve(null);
        return H.query({ zone: "HU", cat: cat, res: "h", from: from, to: to, series: ids, stat: "avg" }).catch(function () { return null; });
      };
      return Promise.all([q("load", ["load"]), q("load_forecast", ["load_forecast"]), q("generation", null), q("price_da", ["price"]), q("net_import", ["net"])]).then(function (r) {
        var ld = r[0], lf = r[1], gn = r[2], pr = r[3], ni = r[4];
        if (!ld || !ld.keys.length) return null;
        var keys = ld.keys.slice(), idxOf = {};
        keys.forEach(function (k, i) { idxOf[k] = i; });
        var align = function (res, id) {
          var out = keys.map(function () { return null; });
          if (!res || !res.series[id]) return out;
          res.keys.forEach(function (k, i) { if (k in idxOf) out[idxOf[k]] = res.series[id][i] == null ? null : res.series[id][i]; });
          return out;
        };
        var E = { hourly_ts: keys.map(iso), load: { actual: align(ld, "load"), forecast: align(lf, "load_forecast") }, generation: {}, generated_utc: iso(ld.last || keys[keys.length - 1]), demo: false, fromHist: true };
        GROUPS.forEach(function (g) { E.generation[g] = align(gn, g); });
        var D = null;
        if (pr || ni) {
          D = { hourly_ts: E.hourly_ts.slice(), net_import_mw: align(ni, "net"), prices: { ts: E.hourly_ts.slice(), zones: { HU: align(pr, "price") } }, generated_utc: E.generated_utc, fromHist: true };
          var lc = lastIdx(D.net_import_mw, function (i) { return D.net_import_mw[i] != null; });
          D.last_complete_ts = lc >= 0 ? D.hourly_ts[lc] : null;
        }
        return { E: E, D: D, last: ld.last };
      });
    }, function () { return null; });
  }

  // Szöveges korjelzés: a „nem friss” érték soha nem látszik aktuálisnak.
  function ageHours(isoTs, nowMs) { return isoTs ? (nowMs - Date.parse(isoTs)) / 36e5 : null; }
  function ageText(h) {
    if (h == null || h < 2) return "";
    if (h < 48) return Math.round(h) + " órával ezelőtti";
    return Math.round(h / 24) + " napja nem frissült";
  }
  root.GFHomeFb = { usable: usable, fromHist: fromHist, ageHours: ageHours, ageText: ageText, GROUPS: GROUPS };
})(typeof window !== "undefined" ? window : globalThis);
