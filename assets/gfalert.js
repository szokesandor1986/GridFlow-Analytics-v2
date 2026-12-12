/* GridFlow – rendkívüli jelenségek észlelése (a Rendszerállapot szakasz tetején).
   Tiszta számítások, Node-ban tesztelhetők (tests/test_gfalert.js). Csak a meglévő adatfájlok mezőit használja:
   data.json (prices), engineer.json (outages_gen, imbalance, solar_wind_forecast, load, flows), frequency.json (minute), history.json (months),
   hupx.json (a HUPX Inside Information Platform REMIT-közlései: a nem tervezett kiesések forrása, mert az ENTSO-E kiesési adata a gyakorlatban csak tervezett tételt tartalmaz).
   A nettó import/export jelzése szándékosan nincs: a data.json csak kb. egy hétnyi órát tart, ebből a „szokatlan” nem állapítható meg megbízhatóan.
   Elvek: a küszöbök egy helyen vannak (A.CFG) és a Módszertanban le vannak írva; a hiányzó adat nem nulla („nincs adat”);
   a jelzés a mért vagy közölt értékre vonatkozik, az okokat csak együttjárásként mutatja („ugyanekkor látszik”), nem állít ok–okozatot;
   a történeti összevetés csak azt állítja, amit az adatsor tartalmaz (havi csúcs-óraárak 2019 óta). */
(function (root) {
  "use strict";
  var A = {};

  // Figyelési küszöbök. Ár: a havi csúcs-óraárak eloszlásához igazítva (2019. január – 2026. október, 94 teljes hónap: medián ≈ 290, 75. percentilis ≈ 460, 90. percentilis ≈ 700 €/MWh).
  // Negatív ár: a havi legalacsonyabb óraárak közül 94-ből 6 volt −100 €/MWh vagy alacsonyabb, az enyhén negatív ár tavasszal–nyáron havi több tíz órán át rendszeres.
  A.CFG = {
    price: { elevated: 300, high: 500, extreme: 800 },       // €/MWh, HU day-ahead (a nap legmagasabb értéke)
    negprice: { warn: -100, high: -300 },                      // €/MWh, HU day-ahead (a nap legalacsonyabb értéke); az enyhén negatív ár (néhány óra/hó) rendszeres, nem jelzés
    freq: { warn: 0.10, extreme: 0.20, staleHours: 6 },       // Hz eltérés 50 Hz-től, percátlag
    imb: { warn: 700, high: 1500 },                            // €/MWh eltérési ár az elmúlt 24 órában
    unplanned: { warn: 200, high: 500, staleHours: 6 },       // MW összes nem tervezett, azonosítható kiesés; a HUPX-fájl ennél régebbi állapotát nem használjuk
    net: { pct: 99, floorMw: 1500, minDays: 14 }               // nettó import/export a saját adatablak szélső 1 %-ában és legalább ekkora
  };
  A.LEVELS = { info: "Figyelem", high: "Magas", extreme: "Rendkívüli" };
  var RANK = { extreme: 3, high: 2, info: 1 };
  function english() { return root.GFI18n?.language === "en"; }
  function tr(hu, en) { return english() ? en : hu; }
  function locale() { return tr("hu-HU", "en-GB"); }
  var TZ = "Europe/Budapest";

  var dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  var hmFmt = new Intl.DateTimeFormat("hu-HU", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  function dayKey(ms) { return dayFmt.format(new Date(ms)); }
  function hm(ms) { return hmFmt.format(new Date(ms)); }
  function num(v) { return v != null && isFinite(v); }
  function nf(v, d) { return new Intl.NumberFormat(locale(), { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }).format(v); }
  A.dayKey = dayKey; A.hm = hm;

  var HU_MONTH = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];
  function monthName(k) { var m = /^(\d{4})-(\d{2})$/.exec(k || ""); if (m && english()) return new Intl.DateTimeFormat("en-GB", {month:"long",year:"numeric",timeZone:"UTC"}).format(Date.parse(k+"-01"));
    return m ? m[1] + ". " + HU_MONTH[+m[2] - 1] : String(k); }
  A.monthName = monthName;

  function nextDay(ms) {
    return new Date(Date.parse(dayKey(ms) + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
  }
  function dayWord(key, nowMs) {
    var today = dayKey(nowMs), tomorrow = nextDay(nowMs);
    return key === today ? tr("ma", "today") : key === tomorrow ? tr("holnap", "tomorrow") : key;
  }


  // ------------------------------------------------------------------ HUPX IIP (REMIT) kiesések
  var DT = new Intl.DateTimeFormat("hu-HU", { timeZone: TZ, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  function dt(ms) { return english() ? new Intl.DateTimeFormat(locale(), {timeZone:TZ,day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(ms) : DT.format(new Date(ms)); }
  function clip(t, n) { t = String(t == null ? "" : t).replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t; }

  // A hupx.json termelői kiesései a megadott pillanatban. state: "nodata" (nincs fájl), "stale" (túl régi), "ok".
  // Hiányzó MW-érték nem nulla: az ilyen közlést külön számoljuk (noMw), az összegbe nem kerül. Ugyanígy a nem közölt típusú
  // (tervezett / nem tervezett) közlés külön számláló (noType): se tervezettnek, se nem tervezettnek nem vesszük.
  A.hupxAt = function (X, atMs, nowMs, cfg) {
    var c = (cfg || A.CFG).unplanned;
    if (!X || !Array.isArray(X.items)) return { state: "nodata", items: [], up: 0, pl: 0, noMw: 0, noType: 0, unplanned: [], planned: [] };
    var gen = Date.parse(X.generated_utc);
    if (isFinite(gen) && nowMs - gen > c.staleHours * 3600e3) return { state: "stale", generatedMs: gen, items: [], up: 0, pl: 0, noMw: 0, noType: 0, unplanned: [], planned: [] };
    var out = { state: "ok", generatedMs: isFinite(gen) ? gen : null, items: [], up: 0, pl: 0, noMw: 0, noType: 0, unplanned: [], planned: [] };
    X.items.forEach(function (it) {
      if (!it || !/production|generation/i.test(String(it.event_type || ""))) return;          // csak termelői kiesés
      var st = Date.parse(it.start), en = it.open_end || !it.end ? Infinity : Date.parse(it.end);
      if (!isFinite(st) || st > atMs || !(en > atMs)) return;                                    // az adott pillanatban nem érvényes
      var d = num(it.unavail_mw) ? it.unavail_mw : (num(it.nominal_mw) && num(it.avail_mw) ? it.nominal_mw - it.avail_mw : null);
      if (!num(d) || d <= 0) { out.noMw++; return; }
      if (it.planned !== true && it.planned !== false) { out.noType++; return; }               // a típus (tervezett / nem tervezett) nincs közölve: nem találgatjuk
      var o = { name: it.name || it.title || tr("ismeretlen egység", "unknown unit"), participant: it.participant || "", d: d, planned: it.planned === true, startMs: st, endMs: en, reason: (english() ? it.reason || it.reason_hu : it.reason_hu || it.reason) || "" };
      out.items.push(o);
      if (o.planned) { out.pl += d; out.planned.push(o); } else { out.up += d; out.unplanned.push(o); }
    });
    out.unplanned.sort(function (a, b) { return b.d - a.d; });
    out.planned.sort(function (a, b) { return b.d - a.d; });
    return out;
  };

  // ------------------------------------------------------------------ ár
  // Napokra bontott ár: legmagasabb, legalacsonyabb, átlag, óránkénti átlag legnagyobb értéke, a küszöb feletti szakaszok.
  A.priceDays = function (D, nowMs, zone) {
    var P = D && D.prices && D.prices.zones && D.prices.zones[zone || "HU"], ts = D && D.prices && D.prices.ts;
    if (!P || !ts) return null;
    var today = dayKey(nowMs), tomorrow = nextDay(nowMs), days = {}, i, t;
    var quarterFrom = ts.reduce(function (from, v) {
      var at = Date.parse(v);
      return at % 3600e3 && at < from ? at : from;
    }, Infinity);
    var boundary = isFinite(quarterFrom) ? dayKey(quarterFrom) : null;
    for (i = 0; i < ts.length; i++) {
      t = Date.parse(ts[i]);
      if (!isFinite(t) || !num(P[i])) continue;
      var k = dayKey(t);
      if (k < today || k > tomorrow) continue;
      (days[k] = days[k] || { key: k, idx: [] }).idx.push(i);
    }
    var out = Object.keys(days).sort().map(function (k) {
      var step = boundary && k >= boundary ? 900e3 : 3600e3;
      var d = days[k], mx = -Infinity, mn = Infinity, s = 0, hours = {};
      d.idx.forEach(function (j) {
        var v = P[j], tt = Date.parse(ts[j]), hk = Math.floor(tt / 3600e3);
        if (v > mx) { mx = v; d.maxIdx = j; }
        if (v < mn) { mn = v; d.minIdx = j; }
        s += v;
        (hours[hk] = hours[hk] || []).push({time:tt,value:v});
      });
      var hMax = -Infinity, hKey = null;
      Object.keys(hours).forEach(function (h) {
        var a = hours[h], expected = 3600e3 / step;
        if (a.length !== expected || !a.every(function (v, i) { return v.time === +h * 3600e3 + i * step; })) return;
        var m = a.map(function (v) { return v.value; }).reduce(function (x, y) { return x + y; }, 0) / a.length;
        if (m > hMax) { hMax = m; hKey = +h; }
      });
      d.n = d.idx.length; d.max = mx; d.min = mn; d.avg = s / d.n; d.hourMax = hKey == null ? null : hMax; d.hourMaxMs = hKey == null ? null : hKey * 3600e3; d.step = step;
      d.maxMs = Date.parse(ts[d.maxIdx]);
      // a legmagasabb csúcs körüli szakasz: összefüggő pontok, amelyek legalább a küszöbértéken vannak (a „küszöb” a kijelzett szint: a csúcs 90 %-a)
      var lim = mx * 0.9, a0 = d.idx.indexOf(d.maxIdx), lo = a0, hi = a0;
      while (lo > 0 && P[d.idx[lo - 1]] >= lim && Date.parse(ts[d.idx[lo]]) - Date.parse(ts[d.idx[lo - 1]]) === step) lo--;
      while (hi < d.idx.length - 1 && P[d.idx[hi + 1]] >= lim && Date.parse(ts[d.idx[hi + 1]]) - Date.parse(ts[d.idx[hi]]) === step) hi++;
      d.peakFrom = Date.parse(ts[d.idx[lo]]); d.peakTo = Date.parse(ts[d.idx[hi]]) + step;
      return d;
    });
    return { days: out, step: boundary ? 900e3 : 3600e3, zone: zone || "HU" };
  };

  // Történeti összevetés: hány hónap csúcs-óraára volt magasabb 2019 óta (a folyamatban lévő, részleges hónap nélkül).
  A.histRank = function (H, hourlyMax) {
    var M = H && H.months;
    if (!M || !num(hourlyMax)) return null;
    var vals = [];
    Object.keys(M).sort().forEach(function (k) {
      var m = M[k];
      if (m && !m.partial && m.price && num(m.price.max)) vals.push([k, m.price.max]);
    });
    if (vals.length < 12) return null;
    var top = vals.reduce(function (a, b) { return b[1] > a[1] ? b : a; });
    return {
      total: vals.length, from: vals[0][0], to: vals[vals.length - 1][0],
      higher: vals.filter(function (v) { return v[1] > hourlyMax; }).length,
      atLeast: vals.filter(function (v) { return v[1] >= hourlyMax; }).length,
      topKey: top[0], topValue: top[1]
    };
  };

  function levelFor(v, c) { return v >= c.extreme ? "extreme" : v >= c.high ? "high" : v >= c.elevated ? "info" : null; }

  // „Ugyanekkor az adatokban” – együttjárás, nem ok.
  function priceFactsBase(day, o) {
    var D = o.D, E = o.E, facts = [], zones = (D.prices && D.prices.zones) || {};
    // 1) szomszédos zónák ugyanabban az időpontban
    var nb = [];
    Object.keys(zones).forEach(function (z) {
      if (z === "HU") return;
      var v = zones[z] && zones[z][day.maxIdx];
      if (num(v)) nb.push([z, v]);
    });
    if (nb.length >= 2) {
      var avg = nb.reduce(function (s, x) { return s + x[1]; }, 0) / nb.length;
      facts.push({
        id: "neighbours", label: tr("Szomszédos zónák ugyanebben az időpontban", "Neighbouring zones at the same time"),
        text: nb.map(function (x) { return x[0] + " " + nf(x[1], 0); }).join(" · ") + tr(" €/MWh; a HU ár ", " €/MWh. HU price difference: ") + (day.max >= avg ? "+" : "−") + nf(Math.abs(day.max - avg), 0) + tr(" €/MWh a szomszédos zónák átlagához képest. Az ár az összekapcsolt piacon alakul ki.", " €/MWh relative to the neighbouring zone average. Prices are set on the coupled market."),
        q: { kind: "measured", source: "ENTSO-E", time: hm(day.maxMs) }
      });
    } else facts.push({ id: "neighbours", label: tr("Szomszédos zónák ugyanebben az időpontban", "Neighbouring zones at the same time"), text: tr("nincs adat", "no data"), q: null });
    if (!E) return facts;
    // 2) bejelentett kiesések (a csúcs időpontjában érvényesek)
    if (root.GFCap && E.hourly_ts) {
      var T = root.GFCap.table(E, { nowMs: o.nowMs, atMs: day.maxMs });
      var nuc = T && T.rows.filter(function (r) { return r.group === "nuclear"; })[0];
      if (nuc && nuc.installed && nuc.available != null) {
        var share = 100 * nuc.available / nuc.installed;
        facts.push({
          id: "nuclear", label: tr("Atomenergia rendelkezésre állása", "Nuclear capacity available"),
          text: tr("rendelkezésre álló ", "available: ") + nf(nuc.available, 0) + tr(" MW a beépített ", " MW out of ") + nf(nuc.installed, 0) + tr(" MW-ból (", " MW installed (") + nf(share, 0) + tr(" %), bejelentett kiesés ", "%), reported reduction: ") + nf(nuc.unavailable, 0) + " MW" + (nuc.outages.length && nuc.outages.every(function (x) { return x.planned; }) ? tr(" (tervezett)", " (planned)") : "") + ".",
          q: { kind: "measured", source: "ENTSO-E", time: "" }
        });
      } else facts.push({ id: "nuclear", label: tr("Atomenergia rendelkezésre állása", "Nuclear capacity available"), text: tr("nincs adat", "no data"), q: null });
      if (T) {
        var up = 0, pl = 0;
        T.rows.forEach(function (r) { (r.outages || []).forEach(function (x) { if (x.planned) pl += x.d; else up += x.d; }); });
        facts.push({
          id: "outages", label: tr("Azonosítható bejelentett kiesés összesen", "Total reported unavailable capacity"),
          text: nf(pl + up, 0) + tr(" MW, ebből nem tervezett ", " MW, of which unplanned: ") + nf(up, 0) + tr(" MW (csak névvel azonosítható egységek).", " MW (identifiable units only)."),
          q: { kind: "measured", source: "ENTSO-E", time: "" }
        });
      }
    }
    // 3) nap- és szélerőművi előrejelzés a napra, az előző napokhoz mérve
    var swf = E.solar_wind_forecast, ets = E.hourly_ts;
    if (swf && swf.wind && swf.solar && ets) {
      var byDay = {};
      for (var i = 0; i < ets.length; i++) {
        if (!num(swf.wind[i]) || !num(swf.solar[i])) continue;
        var k = dayKey(Date.parse(ets[i]));
        (byDay[k] = byDay[k] || []).push(swf.wind[i] + swf.solar[i]);
      }
      var mean = function (a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; };
      var cur = byDay[day.key], prior = [];
      for (var b = 1; b <= 7; b++) {
        var pk = dayKey(Date.parse(day.key + "T12:00:00Z") - b * 864e5);
        if (byDay[pk] && byDay[pk].length >= 18) prior.push(mean(byDay[pk]));
      }
      if (cur && cur.length >= 18 && prior.length >= 3) {
        facts.push({
          id: "swforecast", label: tr("Magyar nap- és szélerőművi előrejelzés", "Hungarian solar and wind generation forecast"),
          text: tr("a napi átlag ", "daily average: ") + nf(mean(cur), 0) + tr(" MW, az előző ", " MW. Previous days: ") + prior.length + tr(" nap átlaga ", ", average: ") + nf(mean(prior), 0) + tr(" MW (csak a magyar termelés", " MW (Hungarian generation only") + (E.installed_mw && num(E.installed_mw.wind) ? tr("; a beépített szélerőmű-kapacitás ", ", installed wind capacity: ") + nf(E.installed_mw.wind, 0) + " MW" : "") + tr(", a regionális időjárás hatása nem látszik ebből).", ", regional weather effects cannot be inferred)."),
          q: { kind: "forecast", source: "ENTSO-E", time: "" }
        });
      } else facts.push({ id: "swforecast", label: tr("Magyar nap- és szélerőművi előrejelzés", "Hungarian solar and wind generation forecast"), text: tr("erre a napra még nincs adat", "no data yet for this day"), q: null });
    }
    // 4) day-ahead menetrend szerinti nettó import a csúcsórában
    if (E.flows && ets) {
      var hi = -1, tt = Math.floor(day.maxMs / 3600e3) * 3600e3;
      for (var h = 0; h < ets.length; h++) if (Date.parse(ets[h]) === tt) { hi = h; break; }
      var sums = [], cnt = [];
      for (var q = 0; q < ets.length; q++) {
        var s = 0, c = 0;
        Object.keys(E.flows).forEach(function (cc) { var a = E.flows[cc].sched_da_net; if (a && num(a[q])) { s += a[q]; c++; } });
        sums.push(s); cnt.push(c);
      }
      var minC = 6;
      if (hi >= 0 && cnt[hi] >= minC) {
        var mxs = -Infinity;
        for (var r = 0; r < sums.length; r++) if (cnt[r] === cnt[hi] && sums[r] > mxs) mxs = sums[r];
        facts.push({
          id: "daNet", label: tr("Day-ahead menetrend szerinti nettó import a csúcsórában", "Scheduled day-ahead net imports at the price peak"),
          text: nf(sums[hi], 0) + " MW (" + cnt[hi] + tr("/7 határ, azonos lefedettségű órák maximuma: ", "/7 borders, maximum with the same border count: ") + nf(mxs, 0) + tr(" MW). Az NTC nem ismert, telítődés nem állapítható meg.", " MW). NTC is unavailable, so congestion cannot be inferred."),
          q: { kind: "measured", source: "ENTSO-E", time: "" }
        });
      } else facts.push({ id: "daNet", label: tr("Day-ahead menetrend szerinti nettó import a csúcsórában", "Scheduled day-ahead net imports at the price peak"), text: tr("erre az órára nincs adat", "no data for this hour"), q: null });
    }
    return facts;
  }


  // A HUPX-közlések szerinti kiesések a csúcs időpontjában (együttjárás, nem ok).
  function hupxFact(day, o) {
    var lab = tr("Kiesések a HUPX közlései szerint a csúcs idején", "HUPX outage notices at the price peak"), H = A.hupxAt(o.X, day.maxMs, o.nowMs, o.cfg);
    if (H.state !== "ok") return { id: "hupxOutages", label: lab, text: H.state === "stale" ? tr("nincs friss adat (a HUPX-közlések utolsó frissítése régebbi, mint ", "no recent data (HUPX update older than ") + o.cfg.unplanned.staleHours + tr(" óra)", " hours)") : tr("nincs adat (a HUPX-közlések nem érhetők el)", "no data (HUPX notices unavailable)"), q: null };
    var top = H.items.slice().sort(function (a, b) { return b.d - a.d; }).slice(0, 3).map(function (x) { return x.name + " " + nf(x.d, 0) + " MW" + (x.planned ? "" : tr(" (nem tervezett)", " (unplanned)")); });
    return {
      id: "hupxOutages", label: lab,
      text: tr("nem tervezett ", "unplanned: ") + nf(H.up, 0) + tr(" MW, tervezett ", " MW, planned: ") + nf(H.pl, 0) + tr(" MW, összesen ", " MW, total: ") + H.items.length + tr(" közlés", " notices") + (top.length ? tr("; a legnagyobbak: ", ". Largest: ") + top.join(", ") : "") +
        (H.noMw ? ". " + H.noMw + tr(" közlésnél nincs MW-érték, ezeket nem számoltuk be", " notices excluded due to missing MW values") : "") + (H.noType ? ". " + H.noType + tr(" közlésnél nincs megadva, hogy tervezett-e, ezeket nem számoltuk be", " notices excluded due to unknown outage type") : "") + tr(". Az ENTSO-E kiesési adatával nem párosítható egységenként, ezért az összegeket nem adjuk össze.", ". Units cannot be matched with ENTSO-E outages, so the two totals are kept separate."),
      q: { kind: "measured", source: "HUPX IIP (REMIT)", time: "" }
    };
  }
  function priceFacts(day, o) {
    var facts = priceFactsBase(day, o), i = -1;
    facts.forEach(function (f, k) { if (f.id === "outages") i = k; });
    var hf = hupxFact(day, o);
    if (i >= 0) facts.splice(i + 1, 0, hf); else facts.push(hf);
    return facts;
  }

  function priceAlerts(o, checks) {
    var R = A.priceDays(o.D, o.nowMs, "HU"), c = o.cfg.price, alerts = [];
    if (!R || !R.days.length) {
      checks.push({ id: "price", label: tr("Day-ahead ár, HU (ma és holnap)", "HU day-ahead price (today and tomorrow)"), rule: "≥ " + c.elevated + " / " + c.high + " / " + c.extreme + " €/MWh", state: "nodata", now: tr("nincs adat", "no data") });
      return alerts;
    }
    var best = null;
    R.days.forEach(function (d) { if (!best || d.max > best.max) best = d; });
    var hasTomorrow = R.days.some(function (d) { return d.key === nextDay(o.nowMs); });
    R.days.forEach(function (d) {
      var lvl = levelFor(d.max, c);
      if (!lvl) return;
      var rank = A.histRank(o.H, d.hourMax), dw = dayWord(d.key, o.nowMs), res = d.step < 3600e3 ? " (" + (d.step / 60e3) + tr(" perces)", " min)") : "";
      var summary = tr("A legmagasabb ár", "Peak price") + res + " " + nf(d.max, 2) + " €/MWh, " + hm(d.peakFrom) + "–" + hm(d.peakTo) + tr(" körül. A közölt árak átlaga ", " Budapest time. Mean of reported prices: ") + nf(d.avg, 0) + tr(", a legalacsonyabb ", ", minimum: ") + nf(d.min, 0) + " €/MWh.";
      var hist = null;
      if (rank) {
        hist = english() ? "Hourly mean: " + nf(d.hourMax, 0) + " €/MWh. Of " + rank.total + " complete months since " + monthName(rank.from) + ", " + rank.higher + " had a higher hourly peak (maximum: " + nf(rank.topValue, 0) + " €/MWh in " + monthName(rank.topKey) + ")." :
          "Óránkénti átlagban " + nf(d.hourMax, 0) + " €/MWh. A " + monthName(rank.from) + " óta eltelt " + rank.total + " teljes hónap csúcs-óraára közül " +
          (rank.higher === 0 ? "egyik sem volt ennél magasabb" : rank.higher + " volt ennél magasabb") + " (a legmagasabb: " + nf(rank.topValue, 0) + " €/MWh, " + monthName(rank.topKey) + ").";
      }
      alerts.push({
        id: "price:" + d.key, kind: "price", level: lvl, rank: RANK[lvl],
        title: (lvl === "extreme" ? tr("Rendkívül magas", "Extremely high") : lvl === "high" ? tr("Magas", "High") : tr("Emelkedett", "Elevated")) + tr(" day-ahead ár ", " day-ahead price ") + dw,
        when: dw + (dw === d.key ? "" : " (" + d.key + ")") + ", " + hm(d.peakFrom) + "–" + hm(d.peakTo),
        value: d.max, unit: "€/MWh", summary: summary, history: hist, histData: rank,
        facts: priceFacts(d, o),
        chart: { ts: R.days.reduce(function (a, x) { return a.concat(x.idx.map(function (j) { return o.D.prices.ts[j]; })); }, []), values: R.days.reduce(function (a, x) { return a.concat(x.idx.map(function (j) { return o.D.prices.zones.HU[j]; })); }, []), thresholds: [c.elevated, c.high, c.extreme] },
        q: { kind: "measured", source: "ENTSO-E", time: "" },
        note: tr("A másnapi ár az aukció eredménye (közölt), nem előrejelzés. A HUPX és az ENTSO-E ugyanazt az SDAC-eredményt közli.", "Tomorrow’s price is a published auction result. HUPX and ENTSO-E report the same SDAC result."),
        link: "#piac"
      });
    });
    var cn = o.cfg.negprice, neg = null;
    R.days.forEach(function (d) { if (d.min <= cn.warn && (!neg || d.min < neg.min)) neg = d; });
    var worstMin = R.days.reduce(function (a, d) { return !a || d.min < a.min ? d : a; }, null);
    checks.push({
      id: "price", label: tr("Day-ahead ár, HU (ma és holnap)", "HU day-ahead price (today and tomorrow)"), rule: tr("legmagasabb ≥ ", "maximum ≥ ") + c.elevated + " / " + c.high + " / " + c.extreme + tr(" €/MWh; legalacsonyabb ≤ ", " €/MWh, minimum ≤ ") + nf(cn.warn, 0) + " / " + nf(cn.high, 0) + " €/MWh",
      state: alerts.length || neg ? "alert" : "ok",
      now: tr("legmagasabb ", "maximum ") + nf(best.max, 0) + " €/MWh (" + dayWord(best.key, o.nowMs) + " " + hm(best.maxMs) + tr("), legalacsonyabb ", "), minimum ") + nf(worstMin.min, 0) + " €/MWh (" + dayWord(worstMin.key, o.nowMs) + " " + hm(Date.parse(o.D.prices.ts[worstMin.minIdx])) + ")" + (hasTomorrow ? "" : tr("; a holnapi árak még nincsenek közölve (általában kora délután érkeznek)", ". Tomorrow’s prices have yet to be published (usually in the early afternoon)"))
    });
    if (neg) {
      var nl = neg.min <= cn.high ? "high" : "info";
      alerts.push({
        id: "negprice:" + neg.key, kind: "negprice", level: nl, rank: RANK[nl],
        title: tr("Mélyen negatív day-ahead ár ", "Deeply negative day-ahead price ") + dayWord(neg.key, o.nowMs),
        when: dayWord(neg.key, o.nowMs) + ", " + hm(Date.parse(o.D.prices.ts[neg.minIdx])), value: neg.min, unit: "€/MWh",
        summary: tr("A legalacsonyabb ár ", "Minimum price: ") + nf(neg.min, 2) + tr(" €/MWh. Negatív áron a termelő fizet a villamos energia leadásáért. Az enyhén negatív ár gyakori, ezért csak a ", " €/MWh. At negative prices, producers pay to deliver electricity. Slightly negative prices are common. Alert threshold: ≤ ") + nf(cn.warn, 0) + tr(" €/MWh alatti értéket jelezzük.", " €/MWh."), facts: [], q: { kind: "measured", source: "ENTSO-E", time: "" }, link: "#piac"
      });
    }
    return alerts;
  }

  // ------------------------------------------------------------------ frekvencia
  function freqAlerts(o, checks) {
    var m = o.F && o.F.minute, c = o.cfg.freq, lab = tr("Hálózati frekvencia (percátlag, utolsó 24 óra)", "Grid frequency (minute averages, last 24 hours)"), rule = tr("eltérés ≥ ", "deviation ≥ ") + nf(c.warn * 1000, 0) + " / " + nf(c.extreme * 1000, 0) + " mHz";
    if (!m || !m.mean || !m.t0 || !m.step) { checks.push({ id: "freq", label: lab, rule: rule, state: "nodata", now: tr("nincs adat", "no data") }); return []; }
    var t0 = Date.parse(m.t0), st = m.step * 1000, worst = null, out = 0, n = 0, last = -1, i, v, dev;
    for (i = 0; i < m.mean.length; i++) {
      v = m.mean[i];
      if (!num(v)) continue;
      if (t0 + i * st > o.nowMs + 120e3 || t0 + i * st < o.nowMs - 24 * 3600e3) continue;   // csak az utolsó 24 óra, a jövőbeli (óra-eltérés) érték nem számít
      n++; last = i; dev = v - 50;
      if (Math.abs(dev) >= c.warn) out++;
      if (!worst || Math.abs(dev) > Math.abs(worst.dev)) worst = { dev: dev, v: v, t: t0 + i * st };
    }
    if (!n) { checks.push({ id: "freq", label: lab, rule: rule, state: "nodata", now: tr("nincs adat", "no data") }); return []; }
    var lastT = t0 + last * st;
    if (o.nowMs - lastT > c.staleHours * 3600e3) { checks.push({ id: "freq", label: lab, rule: rule, state: "nodata", now: tr("az utolsó percátlag ", "last minute average at ") + hm(lastT) + tr("-kor érkezett, nem friss", " is stale") }); return []; }
    var lvl = Math.abs(worst.dev) >= c.extreme ? "extreme" : Math.abs(worst.dev) >= c.warn ? "high" : null;
    checks.push({ id: "freq", label: lab, rule: rule, state: lvl ? "alert" : "ok", now: tr("legnagyobb eltérés ", "largest deviation: ") + nf(Math.abs(worst.dev) * 1000, 0) + " mHz (" + nf(worst.v, 3) + " Hz, " + hm(worst.t) + ")" });
    if (!lvl) return [];
    return [{
      id: "freq", kind: "freq", level: lvl, rank: RANK[lvl], title: tr("Nagy frekvenciaeltérés", "Large frequency deviation"),
      when: hm(worst.t), value: worst.v, unit: "Hz",
      summary: tr("A legnagyobb eltéréskor a percátlag ", "Minute average at the largest deviation: ") + nf(worst.v, 3) + " Hz (" + (worst.dev > 0 ? "+" : "−") + nf(Math.abs(worst.dev) * 1000, 0) + tr(" mHz) ekkor: ", " mHz) at ") + hm(worst.t) + tr(". Az utolsó 24 órában ", ". In the last 24 hours, ") + out + tr(" percben volt az átlag legalább ", " minute averages deviated by at least ") + nf(c.warn * 1000, 0) + tr(" mHz-re az 50 Hz-től.", " mHz from 50 Hz."),
      facts: [], q: { kind: "measured", source: "Energy-Charts", time: hm(worst.t) }, link: "#rendszerallapot"
    }];
  }

  // ------------------------------------------------------------------ eltérési ár
  function imbAlerts(o, checks) {
    var E = o.E, c = o.cfg.imb, lab = tr("Eltérési ár (utolsó 24 óra)", "Imbalance price (last 24 hours)"), rule = "≥ " + c.warn + " / " + c.high + " €/MWh";
    var I = E && E.imbalance, ts = E && E.hourly_ts;
    if (!I || !ts) { checks.push({ id: "imb", label: lab, rule: rule, state: "nodata", now: tr("nincs adat", "no data") }); return []; }
    var mx = null, i, a;
    for (i = 0; i < ts.length; i++) {
      var t = Date.parse(ts[i]);
      if (t > o.nowMs || o.nowMs - t > 24 * 3600e3) continue;
      a = [I.long && I.long[i], I.short && I.short[i]].filter(num);
      a.forEach(function (v) { if (!mx || v > mx.v) mx = { v: v, t: t }; });
    }
    if (!mx) { checks.push({ id: "imb", label: lab, rule: rule, state: "nodata", now: tr("nincs adat", "no data") }); return []; }
    var lvl = mx.v >= c.high ? "high" : mx.v >= c.warn ? "info" : null;
    checks.push({ id: "imb", label: lab, rule: rule, state: lvl ? "alert" : "ok", now: tr("legmagasabb ", "maximum ") + nf(mx.v, 0) + " €/MWh (" + hm(mx.t) + ")" });
    if (!lvl) return [];
    return [{
      id: "imb", kind: "imb", level: lvl, rank: RANK[lvl], title: tr("Emelkedett eltérési ár", "Elevated imbalance price"),
      when: hm(mx.t), value: mx.v, unit: "€/MWh",
      summary: tr("Az eltérési ár az elmúlt 24 órában legfeljebb ", "The highest imbalance price in the last 24 hours was ") + nf(mx.v, 0) + tr(" €/MWh volt (", " €/MWh (") + hm(mx.t) + tr("). Az eltérési ár a rendszer pillanatnyi egyensúlyi helyzetéről szól, a day-ahead ártól függetlenül.", "). This price reflects the system imbalance and is distinct from the day-ahead price."),
      facts: [], q: { kind: "measured", source: "ENTSO-E", time: hm(mx.t) }, link: "#rendszerallapot"
    }];
  }

  // ------------------------------------------------------------------ nem tervezett kiesés
  // Két forrás: az ENTSO-E kiesési dokumentumai (outages_gen) és a HUPX IIP közlései (hupx.json). A két forrás egységei nem párosíthatók
  // (az ENTSO-E-tételnek nincs EIC-kódja), ezért az összegeket nem adjuk össze: a nagyobbikat mutatjuk („legalább”), így nincs kétszeres számolás.
  function outageAlerts(o, checks) {
    var E = o.E, c = o.cfg.unplanned, lab = tr("Nem tervezett kiesés (azonosítható egységek)", "Unplanned outages (identifiable units)"), rule = "≥ " + c.warn + " / " + c.high + " MW";
    var eUp = null, ePl = null, eList = [];
    if (E && root.GFCap && E.hourly_ts) {
      var T = root.GFCap.table(E, { nowMs: o.nowMs, atMs: o.nowMs });
      if (T) {
        eUp = 0; ePl = 0;
        T.rows.forEach(function (r) {
          (r.outages || []).forEach(function (x) {
            if (x.planned) ePl += x.d; else { eUp += x.d; eList.push({ g: r.label, name: x.name, d: x.d }); }
          });
        });
      }
    }
    var H = A.hupxAt(o.X, o.nowMs, o.nowMs, o.cfg), hOk = H.state === "ok";
    if (eUp == null && !hOk) {
      checks.push({ id: "unplanned", label: lab, rule: rule, state: "nodata", now: H.state === "stale" ? tr("nincs friss adat (a HUPX-közlések frissítése régebbi, mint ", "no recent data (HUPX update older than ") + c.staleHours + tr(" óra)", " hours)") : tr("nincs adat", "no data") });
      return [];
    }
    var parts = [
      eUp != null ? "ENTSO-E: " + nf(eUp, 0) + tr(" MW nem tervezett, ", " MW unplanned, ") + nf(ePl, 0) + tr(" MW tervezett", " MW planned") : tr("ENTSO-E: nincs adat", "ENTSO-E: no data"),
      hOk ? "HUPX: " + nf(H.up, 0) + tr(" MW nem tervezett, ", " MW unplanned, ") + nf(H.pl, 0) + tr(" MW tervezett", " MW planned") + (H.noMw ? " (" + H.noMw + tr(" közlésnél nincs MW-érték)", " notices missing MW values)") : "") + (H.noType ? " (" + H.noType + tr(" közlésnél nincs típus)", " notices missing outage type)") : "") : H.state === "stale" ? tr("HUPX: nincs friss adat", "HUPX: stale data") : tr("HUPX: nincs adat", "HUPX: no data")
    ];
    var hUp = hOk ? H.up : 0, up = Math.max(eUp || 0, hUp), fromH = hOk && hUp >= (eUp || 0) && hUp > 0, both = eUp != null && hOk, overlap = (eUp || 0) > 0 && hUp > 0;   // „legalább”: csak ha mindkét forrás jelez, és az egységek átfedése nem zárható ki
    var lvl = up >= c.high ? "high" : up >= c.warn ? "info" : null;
    checks.push({ id: "unplanned", label: lab, rule: rule, state: lvl ? "alert" : "ok", now: parts.join("; ") + (both ? "" : tr(" (csak egy forrás alapján)", " (single source)")) });
    if (!lvl) return [];
    var facts, src;
    if (fromH) {
      src = both ? "HUPX IIP (REMIT), ENTSO-E" : "HUPX IIP (REMIT)";
      facts = H.unplanned.slice(0, 4).map(function (x) {
        return { id: "u", label: x.participant || tr("HUPX-közlés", "HUPX notice"), text: x.name + ": " + nf(x.d, 0) + tr(" MW kiesés, ", " MW unavailable, ") + dt(x.startMs) + " – " + (isFinite(x.endMs) ? dt(x.endMs) : tr("nyitott végű", "open-ended")) + (x.reason ? ", " + clip(x.reason, 70) : ""), q: { kind: "measured", source: "HUPX IIP (REMIT)", time: "" } };
      });
    } else {
      src = both ? "ENTSO-E, HUPX IIP (REMIT)" : "ENTSO-E";
      eList.sort(function (a, b) { return b.d - a.d; });
      facts = eList.slice(0, 4).map(function (x) { return { id: "u", label: x.g, text: x.name + ": " + nf(x.d, 0) + tr(" MW kiesés", " MW unavailable"), q: { kind: "measured", source: "ENTSO-E", time: "" } }; });
    }
    return [{
      id: "unplanned", kind: "unplanned", level: lvl, rank: RANK[lvl], title: tr("Nagy nem tervezett kiesés", "Large unplanned outage"),
      when: tr("most", "now"), value: up, unit: "MW",
      summary: (overlap ? tr("Legalább ", "At least ") : "") + nf(up, 0) + tr(" MW nem tervezett kiesés van közölve az azonosítható egységeknél (", " MW of unplanned outages reported for identifiable units (") + (fromH ? "HUPX" : "ENTSO-E") + tr("). A tervezett kiesések nem számítanak bele.", "). Planned outages are excluded."),
      note: overlap ? tr("A két forrás egységei nem párosíthatók, ezért az összegeket nem adjuk össze, hanem a nagyobbat mutatjuk. ", "The units cannot be matched across sources. The larger total is shown to avoid double counting. ") + parts.join("; ") + tr(". Az időpontok budapesti idő szerintiek.", ". All times are Budapest local time.") : tr("Az időpontok budapesti idő szerintiek.", "All times are Budapest local time."),
      facts: facts, q: { kind: "measured", source: src, time: "" }, link: "#eromuvek"
    }];
  }

  // ------------------------------------------------------------------ összegzés
  // o: {D, E, F, H, nowMs, cfg?}
  A.detect = function (o) {
    o = o || {};
    o.nowMs = o.nowMs == null ? Date.now() : o.nowMs;
    o.cfg = o.cfg || A.CFG;
    var checks = [], alerts = [];
    [priceAlerts, freqAlerts, imbAlerts, outageAlerts].forEach(function (f) { alerts = alerts.concat(f(o, checks)); });
    var order = { price: 0, negprice: 1, freq: 2, imb: 3, unplanned: 4 };
    alerts.sort(function (a, b) { return b.rank - a.rank || (order[a.kind] - order[b.kind]) || (a.id < b.id ? -1 : 1); });
    return { nowMs: o.nowMs, alerts: alerts, checks: checks, top: alerts.length ? alerts[0].level : null };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = A;
  root.GFAlert = A;
})(typeof window !== "undefined" ? window : globalThis);
