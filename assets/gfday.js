/* GridFlow – „A nap alakja”: a főoldali napi nézet számításai (tiszta függvények, Node-ban tesztelhetők).

   Bemenet: engineer.json (E) és data.json (D); a nap a budapesti helyi dátum szerint értendő (23, 24 vagy 25 órás nap).
   Szabályok:
   - hiányzó érték nem nulla: ahol egy tag hiányzik, az eredmény is hiányzik (null);
   - nettó terhelés NL = fogyasztás − szélerőművi − naperőművi termelés. Ahol mindhárom mért, az érték SZÁMÍTOTT; ahol a mért adat még nincs meg, de
     a fogyasztás- és nap/szél-előrejelzés igen, az érték ELŐREJELZETT (külön jelölve); egyébként hiányzik;
   - a háztartási méretű kiserőművek (HMKE) termelése a TSO-adatokban valószínűleg nem vagy csak részben látszik, ezért NL a valóságosnál magasabb lehet;
   - az esti rámpa a nettó terhelés legnagyobb háromórás emelkedése 14:00 és 22:00 (helyi idő) között, óránkénti átlagokból. */
(function (root) {
  "use strict";
  var TZ = "Europe/Budapest", H = 3600000;
  var GROUPS = ["nuclear", "gas", "coal", "solar", "wind", "bio", "hydro", "other"];
  var MIN_GROUPS = 5;           // ennyi csoportnál kevesebb jelentett típusból nem rajzolunk halmozott termelést (részleges közlés)
  var isNum = function (v) { return typeof v === "number" && isFinite(v); };

  var fDate = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  var fHour = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" });
  function localDate(iso) { return fDate.format(new Date(iso)); }
  function localHour(iso) { return parseInt(fHour.format(new Date(iso)), 10); }

  // A megadott időbélyeg-lista (UTC, óránkénti) azon indexei, amelyek a helyi nap órái.
  function dayIndices(ts, day) {
    var out = [];
    for (var i = 0; i < ts.length; i++) if (localDate(ts[i]) === day) out.push(i);
    return out;
  }
  // A listában előforduló helyi napok (növekvő sorrendben) és óraszámuk.
  function days(ts) {
    var m = {}, order = [];
    ts.forEach(function (t) { var d = localDate(t); if (!(d in m)) { m[d] = 0; order.push(d); } m[d]++; });
    return order.map(function (d) { return { day: d, hours: m[d] }; });
  }

  function pick(arr, idx) { return idx.map(function (i) { return arr && isNum(arr[i]) ? arr[i] : null; }); }
  function isoAdd(iso, ms) { return new Date(+new Date(iso) + ms).toISOString().replace(".000Z", "Z"); }

  // Óránkénti átlagár a negyedórás (vagy óránkénti) rácsból: csak akkor, ha mind a négy negyedóra megvan.
  function hourlyPrice(D, hourTs) {
    var P = D && D.prices && D.prices.zones && D.prices.zones.HU, T = D && D.prices && D.prices.ts;
    if (!P || !T) return hourTs.map(function () { return null; });
    // Detect the cadence across the series, including slots without a price.
    var slots = new Map(), quarterFrom = null;
    T.forEach(function (ts, i) {
      var t = Date.parse(ts);
      if (!Number.isFinite(t)) return;
      if (t % H && (quarterFrom == null || t < quarterFrom)) quarterFrom = t;
      slots.set(t, slots.has(t) ? null : P[i]);
    });
    var boundary = quarterFrom == null ? null : localDate(new Date(quarterFrom).toISOString());
    return hourTs.map(function (ts) {
      var t = Date.parse(ts), sum = 0, count = boundary && localDate(ts) >= boundary ? 4 : 1;
      if (!Number.isFinite(t) || t % H) return null;
      for (var j = 0; j < count; j++) {
        var v = slots.get(t + j * H / 4);
        if (!isNum(v)) return null;
        sum += v;
      }
      return sum / count;
    });
  }

  function netImportHourly(D, hourTs) {
    if (!D || !D.hourly_ts || !D.net_import_mw) return hourTs.map(function () { return null; });
    var m = {};
    for (var i = 0; i < D.hourly_ts.length; i++) m[D.hourly_ts[i]] = D.complete && D.complete[i] === false ? null : D.net_import_mw[i];
    return hourTs.map(function (t) { return isNum(m[t]) ? m[t] : null; });
  }

  // Egy helyi nap modellje. Az E.hourly_ts a közös óránkénti idősor.
  function build(E, D, day) {
    var idx = dayIndices(E.hourly_ts, day), ts = idx.map(function (i) { return E.hourly_ts[i]; });
    var m = { day: day, n: idx.length, ts: ts, hour: ts.map(localHour) };
    m.load = { actual: pick(E.load && E.load.actual, idx), forecast: pick(E.load && E.load.forecast, idx) };
    m.gen = {};
    GROUPS.forEach(function (g) { m.gen[g] = pick(E.generation && E.generation[g], idx); });
    m.genOk = ts.map(function (_, k) { return GROUPS.filter(function (g) { return m.gen[g][k] !== null; }).length >= MIN_GROUPS; });
    m.genTotal = ts.map(function (_, k) {
      if (!m.genOk[k]) return null;
      var s = 0; GROUPS.forEach(function (g) { if (m.gen[g][k] !== null) s += m.gen[g][k]; }); return s;
    });
    m.fc = { solar: pick(E.solar_wind_forecast && E.solar_wind_forecast.solar, idx), wind: pick(E.solar_wind_forecast && E.solar_wind_forecast.wind, idx) };
    m.nl = { values: [], src: [] };
    ts.forEach(function (_, k) {
      var L = m.load.actual[k], W = m.gen.wind[k], S = m.gen.solar[k];
      if (L !== null && W !== null && S !== null) { m.nl.values.push(L - W - S); m.nl.src.push("measured"); return; }
      var Lf = m.load.forecast[k], Wf = m.fc.wind[k], Sf = m.fc.solar[k];
      if (Lf !== null && Wf !== null && Sf !== null) { m.nl.values.push(Lf - Wf - Sf); m.nl.src.push("forecast"); return; }
      m.nl.values.push(null); m.nl.src.push(null);
    });
    m.price = hourlyPrice(D, ts);
    m.netImport = netImportHourly(D, ts);
    m.ramp = eveningRamp(m);
    return m;
  }

  // Esti rámpa: a legnagyobb háromórás emelkedés (MW) a 14:00–22:00 helyi időablakban. Csak pontosan 3 órányi távolságú, megvan mindkét végpont.
  function eveningRamp(m) {
    var best = null, maxH = null, quality = "calculated";
    for (var s = 0; s < m.n; s++) {
      if (m.hour[s] < 14 || m.hour[s] > 19) continue;
      var e = s + 3;
      if (e >= m.n || m.hour[e] > 22 || +new Date(m.ts[e]) - +new Date(m.ts[s]) !== 3 * H) continue;
      var a = m.nl.values[s], b = m.nl.values[e];
      var valid = true;
      for (var j = s; j <= e; j++) {
        if (!isNum(m.nl.values[j]) || Date.parse(m.ts[j]) !== Date.parse(m.ts[s]) + (j - s) * H) valid = false;
      }
      if (!valid) continue;
      var d = b - a, q = m.nl.src.slice(s, e + 1).includes("forecast") ? "forecast" : "calculated";
      if (best === null || d > best.delta) best = { from: s, to: e, delta: d, avg: d / 3, quality: q };
    }
    if (!best) return null;
    for (var i = 0; i < m.n - 1; i++) {                                 // legnagyobb egyórás emelkedés ugyanabban az ablakban
      if (m.hour[i] < 14 || m.hour[i + 1] > 22) continue;
      var x = m.nl.values[i], y = m.nl.values[i + 1];
      if (Date.parse(m.ts[i + 1]) - Date.parse(m.ts[i]) === H && isNum(x) && isNum(y) && (maxH === null || y - x > maxH)) maxH = y - x;
    }
    best.maxHourly = maxH;
    return best;
  }

  // Mértékletes tengelyléptékek.
  function niceTicks(lo, hi, count) {
    if (!(hi > lo)) hi = lo + 1;
    var raw = (hi - lo) / Math.max(1, count || 5), p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
    var a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, t = [];
    for (var v = a; v <= b + step / 2; v += step) t.push(Math.round(v * 1e6) / 1e6);
    return t;
  }

  function maxOf(a) { var m = null; a.forEach(function (v) { if (v !== null && (m === null || v > m)) m = v; }); return m; }
  function minOf(a) { var m = null; a.forEach(function (v) { if (v !== null && (m === null || v < m)) m = v; }); return m; }
  function idxOf(a, val) { for (var i = 0; i < a.length; i++) if (a[i] === val) return i; return -1; }

  // A napelemek legnagyobb részaránya a jelentett termelésben (órákra, csak ahol a halmozott termelés érvényes).
  function solarPeak(m) {
    var best = null;
    for (var k = 0; k < m.n; k++) {
      if (!GROUPS.every(function(g){return isNum(m.gen[g][k]);}) || !(m.genTotal[k] > 0)) continue;
      var sh = 100 * m.gen.solar[k] / m.genTotal[k];
      if (best === null || sh > best.pct) best = { pct: sh, k: k };
    }
    return best;
  }

  // A nettó import irányváltásai a napon belül (mért, teljes órák).
  function flips(m) {
    var out = [], prev = null;
    for (var k = 0; k < m.n; k++) {
      var v = m.netImport[k];
      if (!isNum(v) || (k && m.ts && Date.parse(m.ts[k]) - Date.parse(m.ts[k - 1]) !== H)) prev = null;
      if (!isNum(v) || v === 0) continue;
      var s = v > 0 ? 1 : -1;
      if (prev !== null && s !== prev) out.push({ k: k, toImport: s > 0 });
      prev = s;
    }
    return out;
  }

  // „A nap megfigyelése”: szabályalapú, adatból; ha egy szabály sem teljesül, nincs megfigyelés (nincs töltelék).
  // models: a rendelkezésre álló helyi napok modelljei időrendben; ti: a megjelenített nap indexe; completeDays: a teljes (≥23 órás, mért) napok modelljei az összevetéshez.
  var MIN_REF_DAYS = 5;
  function observation(models, ti) {
    var m = models[ti]; if (!m) return null;
    var neg = [];
    m.price.forEach(function (p, k) { if (p !== null && p < 0) neg.push(k); });
    if (neg.length) {
      var mn = minOf(m.price);
      return { id: "negativ-ar", quality: "measured", count: neg.length, first: m.hour[neg[0]], last: m.hour[neg[neg.length - 1]] + 1, min: mn, minHour: m.hour[idxOf(m.price, mn)] };
    }
    var ref = models.filter(function (x, i) { return i !== ti && x.n >= 23 && x.nl.src.every(function (s) { return s === "measured"; }) && x.ramp; });
    if (m.ramp && ref.length >= MIN_REF_DAYS) {
      var rv = ref.map(function (x) { return x.ramp.delta; });
      if (m.ramp.delta > maxOf(rv)) return { id: "rampa-max", quality: m.ramp.quality, delta: m.ramp.delta, avg: m.ramp.avg, from: m.hour[m.ramp.from], to: m.hour[m.ramp.to], n: ref.length };
    }
    var sp = solarPeak(m), sref = ref.map(solarPeak).filter(function (x) { return x; });
    if (sp && sref.length >= MIN_REF_DAYS && sp.pct > maxOf(sref.map(function (x) { return x.pct; }))) {
      return { id: "nap-reszarany", quality: "calculated", pct: sp.pct, hour: m.hour[sp.k], n: sref.length };
    }
    var fl = flips(m);
    if (fl.length) return { id: "import-irany", quality: "calculated", hour: m.hour[fl[0].k], toImport: fl[0].toImport, count: fl.length };
    return null;
  }

  // Integrate only unique, valid one-hour slots; never extrapolate missing hours.
  function energySummary(m) {
    var counts = new Map();
    m.ts.forEach(function(t){var k=Date.parse(t);counts.set(k,(counts.get(k)||0)+1);});
    var out={load:{mwh:0,n:0},solar:{mwh:0,n:0},wind:{mwh:0,n:0},netImport:{mwh:0,n:0},netExport:{mwh:0,n:0},negativePrice:{n:0,valid:0}};
    m.ts.forEach(function(t,i){
      var k=Date.parse(t);if(!Number.isFinite(k)||k%H||counts.get(k)!==1)return;
      [["load",m.load.actual[i]],["solar",m.gen.solar[i]],["wind",m.gen.wind[i]]].forEach(function(p){if(isNum(p[1])){out[p[0]].mwh+=p[1];out[p[0]].n++;}});
      var v=m.netImport[i];if(isNum(v)){out.netImport.mwh+=Math.max(v,0);out.netExport.mwh+=Math.max(-v,0);out.netImport.n++;out.netExport.n++;}
      var p=m.price[i];if(isNum(p)){out.negativePrice.valid++;if(p<0)out.negativePrice.n++;}
    });
    Object.keys(out).forEach(function(k){if("mwh" in out[k]&&!out[k].n)out[k].mwh=null;});
    return out;
  }

  // Per-technology energy and common-hour mix. Partial totals are never extrapolated.
  function generationSummary(m) {
    var counts=new Map(), by={}, common=0, total=0, peak=null, low=null, loadN=0;
    GROUPS.forEach(function(g){by[g]={mwh:0,n:0,commonMwh:0,share:null};});
    m.ts.forEach(function(t){var k=Date.parse(t);counts.set(k,(counts.get(k)||0)+1);});
    m.ts.forEach(function(t,i){
      var k=Date.parse(t);if(!Number.isFinite(k)||k%H||counts.get(k)!==1)return;
      var l=m.load.actual[i];
      if(isNum(l)){loadN++;if(!peak||l>peak.mw)peak={mw:l,ts:t};if(!low||l<low.mw)low={mw:l,ts:t};}
      var all=GROUPS.every(function(g){return isNum(m.gen[g][i])&&m.gen[g][i]>=0;});
      if(all)common++;
      GROUPS.forEach(function(g){
        var v=m.gen[g][i],s=by[g];if(isNum(v)){s.mwh+=v;s.n++;}
        if(all){s.commonMwh+=v;total+=v;}
      });
    });
    GROUPS.forEach(function(g){var s=by[g];if(!s.n)s.mwh=null;if(!common)s.commonMwh=null;if(total>0)s.share=100*s.commonMwh/total;});
    return {by:by,commonHours:common,commonTotal:common?total:null,peak:peak,low:low,loadHours:loadN};
  }

  root.GFDay = {
    generationSummary: generationSummary, energySummary: energySummary, GROUPS: GROUPS, localDate: localDate, localHour: localHour, dayIndices: dayIndices, days: days, hourlyPrice: hourlyPrice, netImportHourly: netImportHourly,
    build: build, eveningRamp: eveningRamp, niceTicks: niceTicks, solarPeak: solarPeak, flips: flips, observation: observation, MIN_REF_DAYS: MIN_REF_DAYS,
    minOf: minOf, maxOf: maxOf
  };
})(typeof window !== "undefined" ? window : this);
