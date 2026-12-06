/* GridFlow Analytics – Időjárás fejezet (GFWx3): időjárás-térkép (szél, csapadék, napsugárzás, felhő, hőmérséklet), időcsúszka, helyi előrejelzés,
   szél- és naperőművek becsült termelése, és két kipróbálható képlet (szélturbina, napelem).
   A számítások tiszta függvények (Node-ban tesztelhetők: tests/test_gfwx3.js); semmit nem találunk ki: a becslés neve „becslés", a képlet látszik.
   Adat: wxgrid.json (Open-Meteo, CC BY 4.0, nem kereskedelmi használatra) és plants3.json. */
(function (root) {
  "use strict";
  var X = {};
  function num(v) { return v != null && isFinite(v); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function nf(d) { return new Intl.NumberFormat("hu-HU", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  var NF = [nf(0), nf(1), nf(2)];
  function f(v, d) { return num(v) ? NF[d || 0].format(v) : "–"; }

  // ------------------------------------------------------------------ fizikai modell
  // Szélturbina: 3 MW-os, 120 m rotorátmérőjű gép (jellemző új telepítés, fajlagos teljesítmény ≈ 265 W/m²). Be: 3 m/s, ki: 25 m/s, Cp ≈ 0,45.
  X.TURBINE = { rated: 3, d: 120, vin: 3, vout: 25, cp: 0.45, rho: 1.225 };
  // A szélben áramló mozgási energia teljesítménye a rotorkörön: P = ½·ρ·A·v³ (MW).
  X.windKinetic = function (v, T) { T = T || X.TURBINE; var A = Math.PI * T.d * T.d / 4; return 0.5 * T.rho * A * v * v * v / 1e6; };
  X.BETZ = 16 / 27;      // a mozgási energia legfeljebb ekkora része nyerhető ki (Betz-határ ≈ 59,3 %)
  // A turbina tényleges kimenete (MW): Cp-vel számolt görbe, a névleges teljesítménynél lefogva; a be- és kikapcsolási sebességen kívül nulla.
  X.windMW = function (v, T) { T = T || X.TURBINE; if (!num(v) || v < T.vin || v >= T.vout) return 0; return Math.min(T.rated, X.windKinetic(v, T) * T.cp); };
  // A névleges teljesítményhez viszonyított kimenet (0..1).
  X.windFrac = function (v, T) { T = T || X.TURBINE; return X.windMW(v, T) / T.rated; };
  // Az a sebesség, amelynél a Cp-vel számolt görbe eléri a névleges teljesítményt (m/s).
  X.ratedSpeed = function (T) { T = T || X.TURBINE; var A = Math.PI * T.d * T.d / 4; return Math.cbrt(T.rated * 1e6 / (0.5 * T.rho * A * T.cp)); };
  // Napelem: a névleges (1000 W/m², 25 °C) teljesítményhez viszonyított kimenet. A cellahőmérséklet a levegőé + 0,03 K/(W/m²)·G; −0,35 %/K hőfoktényező; 86 % rendszerhatásfok.
  X.PV = { pr: 0.86, tc: 0.0035, dT: 0.03 };
  X.cellTemp = function (g, t) { return t + X.PV.dT * g; };
  X.pvFrac = function (g, t) { if (!num(g) || g <= 0) return 0; var tc = X.cellTemp(g, num(t) ? t : 15); return Math.max(0, X.PV.pr * (g / 1000) * (1 - X.PV.tc * (tc - 25))); };
  // Fűtési fokóra: a 15 °C alatti hiány óránként (a fűtési igény mértéke).
  X.heatDeg = function (t, base) { base = base == null ? 15 : base; return num(t) ? Math.max(0, base - t) : 0; };

  // ------------------------------------------------------------------ országos minta
  // Az ország területén belüli mintapontok (földrajzi koordináta), hogy az „országos átlag" ne a rács téglalapjára vonatkozzon.
  X.huPoints = function (D, M, dlat, dlon) {
    dlat = dlat || 0.2; dlon = dlon || 0.3; var rings = M.parsePath(D.hu), out = [];
    for (var la = 45.7; la <= 48.6; la += dlat) for (var lo = 16.0; lo <= 22.9; lo += dlon) { var p = M.project(la, lo, D); if (M.inside(rings, p[0], p[1])) out.push([la, lo]); }
    return out;
  };
  X.meanAt = function (G, name, ti, pts) { var s = 0, n = 0, F = root.GFField; for (var i = 0; i < pts.length; i++) { var v = F.value(G, name, ti, pts[i][0], pts[i][1]); if (num(v)) { s += v; n++; } } return n ? s / n : null; };
  X.nationalSeries = function (G, name, pts) { var out = []; for (var t = 0; t < G.nt; t++) out.push(X.meanAt(G, name, t, pts)); return out; };

  // ------------------------------------------------------------------ erőművek becsült termelése
  // plants: plants3.json „plants"; csak a szél- és naperőművek. A szélparkokat a 120 m-es, a naperőműveket a sugárzás és a hőmérséklet adja.
  X.parkEstimates = function (G, plants, ti) {
    var F = root.GFField, out = [];
    (plants || []).forEach(function (p) {
      if (p.kind !== "wind" && p.kind !== "solar") return;
      var t = F.value(G, "temperature_2m", ti, p.lat, p.lon), r = { id: p.id, name: p.name, kind: p.kind, mw: p.mw || 0, lat: p.lat, lon: p.lon, t: t };
      if (p.kind === "wind") {
        var v120 = F.value(G, "wind_speed_120m", ti, p.lat, p.lon), v10 = F.value(G, "wind_speed_10m", ti, p.lat, p.lon);
        r.v = num(v120) ? v120 : (num(v10) ? v10 * 1.3 : null); r.cf = num(r.v) ? X.windFrac(r.v) : null;
      } else {
        r.g = F.value(G, "shortwave_radiation", ti, p.lat, p.lon); r.cf = num(r.g) ? X.pvFrac(r.g, t) : null;
      }
      r.est = num(r.cf) ? r.cf * r.mw : null; out.push(r);
    });
    return out;
  };
  X.totals = function (est) {
    var o = { wind: { inst: 0, est: 0, n: 0 }, solar: { inst: 0, est: 0, n: 0 } };
    est.forEach(function (e) { var k = o[e.kind]; if (!k || !num(e.est)) return; k.inst += e.mw; k.est += e.est; k.n++; });
    return o;
  };

  // ------------------------------------------------------------------ összefoglaló a következő napokra (országos átlagokból)
  X.summary = function (G, S) {   // S: {t, w120, g, rain, cloud} országos idősorok
    function ext(a, max) { var bi = -1, bv = null; a.forEach(function (v, i) { if (!num(v)) return; if (bv == null || (max ? v > bv : v < bv)) { bv = v; bi = i; } }); return bi < 0 ? null : { i: bi, v: bv }; }
    var rainSum = 0; S.rain.forEach(function (v) { if (num(v)) rainSum += v; });
    var hd = 0, hn = 0; S.t.forEach(function (v) { if (num(v)) { hd += X.heatDeg(v); hn++; } });
    return { wind: ext(S.w120, true), calm: ext(S.w120, false), sun: ext(S.g, true), rain: ext(S.rain, true), rainSum: rainSum, tmin: ext(S.t, false), tmax: ext(S.t, true), heatDegAvg: hn ? hd / hn : null };
  };

  // ------------------------------------------------------------------ idő
  var DAY = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", weekday: "long" });
  var HM = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  var DH = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  var YMD = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Budapest", year: "numeric", month: "2-digit", day: "2-digit" });
  X.whenLabel = function (ms) { return DH.format(new Date(ms)); };
  // Helyi (budapesti) éjfélek az idősorban: [{i (tört időindex), label}] – a napok elválasztásához.
  X.midnights = function (G) {
    var out = [], prev = null;
    G.tms.forEach(function (ms, i) { var d = YMD.format(new Date(ms)); if (prev != null && d !== prev) out.push({ i: i, label: DAY.format(new Date(ms)) }); prev = d; });
    return out;
  };
  X.firstDay = function (G) { return DAY.format(new Date(G.tms[0])); };

  // ------------------------------------------------------------------ nézet
  var LAYERS = [["wind_speed_10m", "Szél"], ["precipitation", "Csapadék"], ["shortwave_radiation", "Napsugárzás"], ["cloud_cover", "Felhőzet"], ["temperature_2m", "Hőmérséklet"]];
  var HELP = {
    wind_speed_10m: "A szél a villamosenergia-rendszer legváltozékonyabb szereplője. A turbina teljesítménye a szélsebesség harmadik hatványával nő, ezért a térképen a kis különbségek is nagy termeléskülönbséget jelentenek.",
    precipitation: "A csapadék közvetve számít: felhőt és hűvösebb időt jelent (kevesebb napenergia), a folyók vízhozamán át pedig a vízerőműveket is érinti.",
    shortwave_radiation: "A napelemek teljesítménye közel arányos a felületükre érkező sugárzással. Téli napokon a hazai napsugárzás a nyári töredéke, ezért is más a rendszer télen.",
    cloud_cover: "A felhő a napsugárzást gyengíti: a teljesen borult ég a derült égnek csak töredékét engedi át. A felhőtakaró változása a napelemes termelés gyors ingadozását okozza.",
    temperature_2m: "A hőmérséklet a fogyasztást mozgatja: hidegben a fűtés, nyáron a hűtés növeli. A forró nap a napelemek hatásfokát is rontja."
  };

  X.mount = function (host) {
    host.innerHTML = '<p class="hint">Az időjárási adatok betöltése…</p>';
    var demo = /[?&]demo\b/.test(location.search);
    Promise.all([GF.getJson(demo ? "demo-wxgrid.json" : "wxgrid.json").catch(function () { return null; }), GF.getJson("plants3.json", { static: true }).catch(function () { return null; })]).then(function (r) {
      if (!r[0] || !root.GFField.parse(r[0])) { host.innerHTML = '<div class="panel wx-empty"><h3>Az időjárás-térkép adata még nem érhető el</h3><p>A rácsos előrejelzést háromóránként tölti le egy automatikus munkafolyamat. Amint az első futás lefutott, itt megjelenik a szél, a csapadék, a napsugárzás, a felhőzet és a hőmérséklet. Addig a <a href="?demo=1#idojaras">demo nézet</a> megmutatja, hogyan fog kinézni (szintetikus adattal).</p></div>'; return; }
      build(host, root.GFField.parse(r[0]), r[1], demo);
    });
  };

  function build(host, G, P, demo) {
    var F = root.GFField, M = root.GFMap, D = root.GFMapData, W = root.GFWxMap;
    var nowMs = demo ? Date.parse(G.doc.generated_utc) : Date.now(), nowIdx = Math.round(F.idxAt(G, nowMs));
    var pts = X.huPoints(D, M), plants = P && P.plants ? P.plants.filter(function (p) { return p.kind === "wind" || p.kind === "solar"; }) : [];
    var S = { t: X.nationalSeries(G, "temperature_2m", pts), w120: X.nationalSeries(G, "wind_speed_120m", pts), g: X.nationalSeries(G, "shortwave_radiation", pts), rain: X.nationalSeries(G, "precipitation", pts), cloud: X.nationalSeries(G, "cloud_cover", pts), w10: X.nationalSeries(G, "wind_speed_10m", pts) };
    var st = { layer: "wind_speed_10m", ti: nowIdx, pick: { lat: 47.4979, lon: 19.0402, name: "Budapest" }, parks: false, playing: false };
    var SERIES = { wind_speed_10m: "w10", precipitation: "rain", shortwave_radiation: "g", cloud_cover: "cloud", temperature_2m: "t" };

    host.innerHTML =
      '<div class="wx">' +
      '<div class="panel wx-main">' +
      '<div class="wx-bar"><div class="wx-seg" role="group" aria-label="Térképréteg">' + LAYERS.map(function (l, i) { return '<button type="button" data-l="' + l[0] + '"' + (i === 0 ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>' + l[1] + '</button>'; }).join("") + '</div>' +
      '<label class="wx-chk"><input type="checkbox" id="wxWind" checked> Szélrészecskék</label><label class="wx-chk"><input type="checkbox" id="wxParks"> Szél- és naperőművek becsült termelése</label></div>' +
      '<div class="wx-mapbox"><div id="wxMap"></div><div class="wx-legend" id="wxLegend" aria-hidden="true"></div>' + (demo ? '<span class="wx-demo">demo adat</span>' : "") + '</div>' +
      '<div class="wx-time"><button type="button" class="wx-play" id="wxPlay" aria-label="Lejátszás">▶</button><div class="wx-chart" id="wxChart"></div><div class="wx-when"><b id="wxWhen"></b><small id="wxKind"></small></div></div>' +
      '<input type="range" class="wx-range" id="wxRange" min="0" max="' + (G.nt - 1) + '" step="1" value="' + st.ti + '" aria-label="Időpont">' +
      '<p class="wx-help" id="wxHelp"></p></div>' +
      '<aside class="wx-side">' +
      '<section class="panel wx-pick" id="wxPick" aria-live="polite"></section>' +
      '<section class="panel wx-est" id="wxEst"></section>' +
      '<section class="panel wx-sum" id="wxSum"></section></aside></div>' +
      '<section class="wx-learn" aria-labelledby="wxLearnH"><h3 id="wxLearnH">Hogyan lesz a szélből és a napból villamos energia?</h3>' +
      '<div class="wx-lab"><div class="panel" id="wxLabWind"></div><div class="panel" id="wxLabPv"></div></div></section>' +
      '<p class="wx-src" id="wxSrc"></p>';
    var $ = function (s) { return host.querySelector(s); };

    var map = M.create($("#wxMap"), { cities: "major", label: "Időjárás-térkép Magyarországról: " + LAYERS.map(function (l) { return l[1].toLowerCase(); }).join(", ") });
    var wx = W.attach(map, G, { layer: st.layer, ti: st.ti, wind: true, onPick: function (la, lo) { doPick(la, lo, null); } });
    map.setGrid(false);

    // ---- vezérlők
    function setLayer(name) {
      st.layer = name; wx.setLayer(name);
      host.querySelectorAll(".wx-seg button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-l") === name)); });
      $("#wxHelp").textContent = HELP[name]; legend(); chart(); pickPanel();
    }
    host.querySelector(".wx-seg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setLayer(b.getAttribute("data-l")); });
    $("#wxWind").addEventListener("change", function () { wx.setWind(this.checked); });
    $("#wxParks").addEventListener("change", function () { st.parks = this.checked; drawParks(); });
    function legend() {
      var L = F.LAYERS[st.layer], ramp = F.ramp(st.layer), lo = L.legend[0], hi = L.legend[L.legend.length - 1], stops = [];
      for (var i = 0; i <= 12; i++) { var c = ramp(lo + (hi - lo) * i / 12); stops.push("rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + "," + Math.max(0.12, c[3] / 255).toFixed(2) + ") " + (i * 100 / 12).toFixed(0) + "%"); }
      $("#wxLegend").innerHTML = '<b>' + esc(L.label) + ' (' + esc(L.unit) + ')</b><span class="bar" style="background:linear-gradient(to right,' + stops.join(",") + ')"></span><span class="ticks">' + L.legend.map(function (v) { return "<i>" + esc(String(v).replace(".", ",")) + "</i>"; }).join("") + '</span>';
    }
    function setTime(ti, fromPlay) {
      st.ti = Math.max(0, Math.min(G.nt - 1, ti)); wx.setTime(st.ti);
      $("#wxRange").value = Math.round(st.ti);
      $("#wxWhen").textContent = X.whenLabel(G.tms[Math.round(st.ti)]); var past = Math.round(st.ti) < nowIdx - 0.5, same = Math.abs(Math.round(st.ti) - nowIdx) < 0.5;
      $("#wxKind").textContent = demo ? "demo" : same ? "a legutóbbi óra" : past ? "visszamenőleg (modell)" : "előrejelzés";
      cursor(); pickPanel(); estPanel(); if (st.parks) drawParks();
    }
    $("#wxRange").addEventListener("input", function () { setTime(+this.value); });

    // ---- idősor-diagram: országos átlag + a kiválasztott hely; az idő itt is állítható
    var CW = 640, CH = 118, PL = 6, PR = 6, PT = 10, PB = 20, NS = "http://www.w3.org/2000/svg";
    var chartHost = $("#wxChart"), ccur = null;
    function xOf(i) { return PL + (CW - PL - PR) * i / Math.max(1, G.nt - 1); }
    function chart() {
      var key = SERIES[st.layer], nat = S[key], name = st.layer === "wind_speed_10m" ? "wind_speed_10m" : st.layer, pt = F.series(G, name, st.pick.lat, st.pick.lon);
      var all = nat.concat(pt).filter(num), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
      if (st.layer === "precipitation" || st.layer === "shortwave_radiation") lo = 0; if (st.layer === "cloud_cover") { lo = 0; hi = 100; } if (hi - lo < 1e-6) hi = lo + 1;
      var pad = (hi - lo) * 0.08; if (st.layer !== "cloud_cover" && st.layer !== "precipitation" && st.layer !== "shortwave_radiation") lo -= pad; hi += pad;
      function yOf(v) { return PT + (CH - PT - PB) * (1 - (v - lo) / (hi - lo)); }
      function path(a) { var d = "", pen = false; a.forEach(function (v, i) { if (!num(v)) { pen = false; return; } d += (pen ? "L" : "M") + xOf(i).toFixed(1) + " " + yOf(v).toFixed(1); pen = true; }); return d; }
      var L = F.LAYERS[st.layer], nm = X.midnights(G), s = '<svg viewBox="0 0 ' + CW + ' ' + CH + '" class="wxc" role="img" aria-label="' + esc(L.label) + ' alakulása az elkövetkező napokban: országos átlag és a kiválasztott hely">';
      nm.forEach(function (m) { s += '<line class="day" x1="' + xOf(m.i).toFixed(1) + '" x2="' + xOf(m.i).toFixed(1) + '" y1="' + PT + '" y2="' + (CH - PB) + '"/><text class="dl" x="' + (xOf(m.i) + 4).toFixed(1) + '" y="' + (CH - 6) + '">' + esc(m.label) + '</text>'; });
      s += '<text class="dl" x="' + (PL + 2) + '" y="' + (CH - 6) + '">' + esc(X.firstDay(G)) + '</text>';
      s += '<path class="area" d="' + path(nat) + "L" + xOf(G.nt - 1).toFixed(1) + " " + yOf(lo).toFixed(1) + "L" + xOf(0).toFixed(1) + " " + yOf(lo).toFixed(1) + 'Z"/><path class="nat" d="' + path(nat) + '"/><path class="pt" d="' + path(pt) + '"/>';
      s += '<text class="yl" x="' + (CW - PR) + '" y="' + (PT + 8) + '" text-anchor="end">' + f(hi, L.digits) + '</text><text class="yl" x="' + (CW - PR) + '" y="' + (CH - PB - 2) + '" text-anchor="end">' + f(lo, L.digits) + ' ' + esc(L.unit) + '</text>';
      if (!demo && nowIdx > 0 && nowIdx < G.nt - 1) s += '<line class="now" x1="' + xOf(nowIdx).toFixed(1) + '" x2="' + xOf(nowIdx).toFixed(1) + '" y1="' + PT + '" y2="' + (CH - PB) + '"/><text class="nl" x="' + (xOf(nowIdx) - 3).toFixed(1) + '" y="' + (PT + 8) + '" text-anchor="end">most</text>';
      s += '<g class="cur"><line x1="0" x2="0" y1="' + PT + '" y2="' + (CH - PB) + '"/><circle class="c1" r="3.4"/><circle class="c2" r="3.4"/></g></svg>' +
        '<div class="wxc-leg"><i class="k nat"></i> országos átlag <i class="k pt"></i> ' + esc(st.pick.name || "kiválasztott hely") + '</div>';
      chartHost.innerHTML = s; chartHost._y = yOf; chartHost._nat = nat; chartHost._pt = pt; ccur = chartHost.querySelector(".cur"); cursor();
    }
    function cursor() {
      if (!ccur) return; var x = xOf(st.ti), y = chartHost._y, i = Math.round(st.ti);
      ccur.querySelector("line").setAttribute("x1", x.toFixed(1)); ccur.querySelector("line").setAttribute("x2", x.toFixed(1));
      var a = chartHost._nat[i], b = chartHost._pt[i], c1 = ccur.querySelector(".c1"), c2 = ccur.querySelector(".c2");
      c1.style.display = num(a) ? "" : "none"; c2.style.display = num(b) ? "" : "none";
      if (num(a)) { c1.setAttribute("cx", x.toFixed(1)); c1.setAttribute("cy", y(a).toFixed(1)); } if (num(b)) { c2.setAttribute("cx", x.toFixed(1)); c2.setAttribute("cy", y(b).toFixed(1)); }
    }
    function scrub(e) { var r = chartHost.getBoundingClientRect(), u = (e.clientX - r.left) / r.width * CW; setTime(Math.round((u - PL) / (CW - PL - PR) * (G.nt - 1))); }
    var dragging = false;
    chartHost.addEventListener("pointerdown", function (e) { dragging = true; chartHost.setPointerCapture && chartHost.setPointerCapture(e.pointerId); stopPlay(); scrub(e); });
    chartHost.addEventListener("pointermove", function (e) { if (dragging) scrub(e); });
    chartHost.addEventListener("pointerup", function () { dragging = false; }); chartHost.addEventListener("pointercancel", function () { dragging = false; });

    // ---- lejátszás
    var raf = 0, lastT = 0;
    function stopPlay() { st.playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; var b = $("#wxPlay"); b.textContent = "▶"; b.setAttribute("aria-label", "Lejátszás"); }
    function tick(ts) {
      if (!st.playing) return; var dt = Math.min(0.1, (ts - (lastT || ts)) / 1000); lastT = ts;
      var n = st.ti + dt * 5; if (n >= G.nt - 1) { n = 0; }     // az idősor végén elölről kezdi
      setTime(n); raf = requestAnimationFrame(tick);
    }
    $("#wxPlay").addEventListener("click", function () {
      if (st.playing) { stopPlay(); return; }
      st.playing = true; lastT = 0; this.textContent = "❚❚"; this.setAttribute("aria-label", "Szünet"); raf = requestAnimationFrame(tick);
    });

    // ---- kiválasztott hely
    function doPick(lat, lon, name) {
      var xy = map.project(lat, lon), nm = name || (W.nearestCity(D, xy[0], xy[1]) ? W.nearestCity(D, xy[0], xy[1]) + " környéke" : f(lat, 2) + " °É, " + f(lon, 2) + " °K");
      st.pick = { lat: lat, lon: lon, name: nm }; wx.pick(lat, lon); chart(); pickPanel();
    }
    function pickPanel() {
      var s = W.sample(G, st.ti, st.pick.lat, st.pick.lon), dir = s.dir != null ? F.dirName(s.dir) : "";
      var rows = [["Hőmérséklet", f(s.temperature_2m, 1), "°C"], ["Szél (10 m)", f(s.wind_speed_10m, 1), "m/s " + dir], ["Szél (120 m)", f(s.wind_speed_120m, 1), "m/s"], ["Csapadék", f(s.precipitation, 1), "mm/óra"], ["Napsugárzás", f(s.shortwave_radiation, 0), "W/m²"], ["Felhőzet", f(s.cloud_cover, 0), "%"]];
      $("#wxPick").innerHTML = '<h3>' + esc(st.pick.name) + '</h3><p class="sub">' + esc(X.whenLabel(G.tms[Math.round(st.ti)])) + (demo ? " · demo adat" : "") + '</p><dl>' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + ' <small>' + esc(r[2]) + '</small></dd></div>'; }).join("") + '</dl><p class="hint">Kattints a térképen egy másik helyre, hogy az előrejelzés ott is látszódjon.</p>';
    }

    // ---- erőművek becsült termelése
    var estCache = null;
    function estimates() { var k = Math.round(st.ti * 4); if (estCache && estCache.k === k) return estCache.v; var v = X.parkEstimates(G, plants, st.ti); estCache = { k: k, v: v }; return v; }
    function estPanel() {
      var el = $("#wxEst"); if (!plants.length) { el.innerHTML = '<h3>Becsült termelés</h3><p class="hint">Az erőműadat nem érhető el.</p>'; return; }
      var T = X.totals(estimates()), w = T.wind, s = T.solar;
      function row(lbl, o, cls) { var pct = o.inst ? o.est / o.inst * 100 : 0; return '<div class="er ' + cls + '"><div class="er-h"><b>' + lbl + '</b><span>' + f(o.est, 0) + ' / ' + f(o.inst, 0) + ' MW</span></div><div class="er-bar"><i style="width:' + Math.min(100, pct).toFixed(1) + '%"></i></div><small>a telepített teljesítmény ' + f(pct, 0) + ' %-a · ' + o.n + ' erőmű</small></div>'; }
      el.innerHTML = '<h3>Becsült termelés ebben az órában</h3>' + row("Szélparkok", w, "w") + row("Naperőművek", s, "s") +
        '<p class="hint">Becslés, nem mérés: a modell szelét és sugárzását általános turbina- és napelemgörbére vetítjük, csak a térképen szereplő nagyobb erőművekre (nem a háztetőkre). A képlet lent kipróbálható.</p>';
    }
    function drawParks() {
      if (!st.parks) { map.setPlants([]); return; }
      var est = estimates(), byId = {}; est.forEach(function (e) { byId[e.id] = e; });
      var list = plants.map(function (p) { var e = byId[p.id] || {}; return { id: p.id, name: p.name, kind: p.kind, mw: p.mw, lat: p.lat, lon: p.lon, st: { state: num(e.est) && e.cf > 0.03 ? "producing" : "idle" }, label: p.name + ", becsült " + f(e.est, 1) + " MW" }; });
      map.setPlants(list, { onSelect: function (id) { var p = plants.filter(function (q) { return q.id === id; })[0]; if (p) { doPick(p.lat, p.lon, p.name); map.select(id); } },
        tipHTML: function (p) {
          var e = byId[p.id] || {}, pp = plants.filter(function (q) { return q.id === p.id; })[0];
          var line = p.kind === "wind" ? "120 m-es szél: " + f(e.v, 1) + " m/s" : "sugárzás: " + f(e.g, 0) + " W/m², hőmérséklet: " + f(e.t, 0) + " °C";
          return "<b>" + esc(p.name) + '</b><span class="t2">' + (p.kind === "wind" ? "szélerőmű" : "naperőmű") + ", " + f(p.mw, p.mw < 10 ? 1 : 0) + " MW telepített</span><span class=\"t3\">" + line + "</span><span class=\"t3\">becsült: <b>" + f(e.est, 1) + " MW</b> (" + f((e.cf || 0) * 100, 0) + " %)</span>";
        } });
    }
    function sumPanel() {
      var s = X.summary(G, S), at = function (o) { return o ? X.whenLabel(G.tms[o.i]) : ""; }, L = [];
      if (s.wind) L.push(["Legerősebb szél", f(s.wind.v, 1) + " m/s (120 m, országos átlag)", at(s.wind), s.wind.i]);
      if (s.calm) L.push(["Legcsendesebb", f(s.calm.v, 1) + " m/s", at(s.calm), s.calm.i]);
      if (s.sun) L.push(["Legnagyobb sugárzás", f(s.sun.v, 0) + " W/m²", at(s.sun), s.sun.i]);
      if (s.rain && s.rain.v > 0.05) L.push(["Legcsapadékosabb óra", f(s.rain.v, 2) + " mm/óra", at(s.rain), s.rain.i]);
      if (s.tmin) L.push(["Leghidegebb", f(s.tmin.v, 1) + " °C", at(s.tmin), s.tmin.i]);
      if (s.tmax) L.push(["Legmelegebb", f(s.tmax.v, 1) + " °C", at(s.tmax), s.tmax.i]);
      $("#wxSum").innerHTML = '<h3>A következő napok, országos átlagban</h3><ul>' + L.map(function (r) { return '<li><button type="button" data-i="' + r[3] + '"><b>' + esc(r[0]) + '</b> ' + r[1] + '<small>' + esc(r[2]) + '</small></button></li>'; }).join("") + '</ul>';
    }
    $("#wxSum").addEventListener("click", function (e) { var b = e.target.closest("button[data-i]"); if (b) { stopPlay(); setTime(+b.getAttribute("data-i")); } });

    // ---- kipróbálható képletek
    labWind($("#wxLabWind"), function () { var i = Math.round(st.ti); return S.w120[i]; });
    labPv($("#wxLabPv"), function () { var i = Math.round(st.ti); return { g: S.g[i], t: S.t[i] }; });
    $("#wxSrc").innerHTML = 'Forrás: Open-Meteo időjárás-előrejelzés (CC BY 4.0, nem kereskedelmi használatra), ' + esc(String(G.doc.source || "")) + '. Rácsfelbontás kb. ' + f(G.dlat * 111, 0) + ' × ' + f(G.dlon * 76, 0) + ' km, óránkénti adat; a térképi értékek a rácspontok közötti interpoláció, nem állomásmérések. Letöltve: ' + esc(String(G.doc.generated_utc || "")) + '.';

    setLayer("wind_speed_10m"); sumPanel(); setTime(st.ti); doPick(st.pick.lat, st.pick.lon, st.pick.name);
  }

  // ------------------------------------------------------------------ szélturbina-labor: P = ½ρAv³, Betz-határ, a turbina görbéje
  function labWind(el, curV) {
    var T = X.TURBINE, vmax = 28, W = 420, H = 230, PL = 40, PR = 12, PT = 12, PB = 30, ymax = 8, v = Math.round((curV() || 8) * 2) / 2;
    el.innerHTML = '<h4>Szélturbina</h4><p class="lab-lead">Mekkora teljesítmény van a szélben, és mennyit ad belőle egy 3 MW-os, 120 m rotorátmérőjű turbina? Húzd a csúszkát.</p>' +
      '<div class="lab-fig" id="lwFig"></div><label class="lab-sl">Szélsebesség (agymagasságban): <b id="lwV"></b><input type="range" id="lwR" min="0" max="' + vmax + '" step="0.5" value="' + v + '" aria-label="Szélsebesség m/s-ban"></label>' +
      '<dl class="lab-out" id="lwOut"></dl><p class="lab-note">Képlet: <i>P = ½ · ρ · A · v³</i> (ρ = 1,225 kg/m³ a levegő sűrűsége, A = π·d²/4 a rotorkör). Ennek legfeljebb a <i>16/27 ≈ 59,3 %</i>-a nyerhető ki (Betz-határ); a valódi gép <i>Cp ≈ 0,45</i> körül dolgozik, és a névleges teljesítménynél a vezérlés lefogja. 25 m/s fölött védelmi okból leáll.</p>' +
      '<button type="button" class="lab-now" id="lwNow">Az országos átlagszél most</button>';
    var fig = el.querySelector("#lwFig");
    function x(vv) { return PL + (W - PL - PR) * vv / vmax; } function y(p) { return PT + (H - PT - PB) * (1 - Math.min(p, ymax) / ymax); }
    function curve(fn) { var d = "", pen = false; for (var vv = 0; vv <= vmax; vv += 0.25) { var p = fn(vv); if (p > ymax) break; d += (pen ? "L" : "M") + x(vv).toFixed(1) + " " + y(p).toFixed(1); pen = true; } return d; }
    var base = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="labc" role="img" aria-label="Szélturbina teljesítménye a szélsebesség függvényében">';
    [0, 2, 4, 6, 8].forEach(function (p) { base += '<line class="g" x1="' + PL + '" x2="' + (W - PR) + '" y1="' + y(p).toFixed(1) + '" y2="' + y(p).toFixed(1) + '"/><text class="t" x="' + (PL - 5) + '" y="' + (y(p) + 4).toFixed(1) + '" text-anchor="end">' + p + '</text>'; });
    [0, 5, 10, 15, 20, 25].forEach(function (vv) { base += '<text class="t" x="' + x(vv).toFixed(1) + '" y="' + (H - 16) + '" text-anchor="middle">' + vv + '</text>'; });
    base += '<text class="t" x="' + (W - PR) + '" y="' + (H - 2) + '" text-anchor="end">szélsebesség (m/s)</text><text class="t" x="' + PL + '" y="9">MW</text>' +
      '<path class="kin" d="' + curve(function (vv) { return X.windKinetic(vv, T); }) + '"/><path class="betz" d="' + curve(function (vv) { return X.windKinetic(vv, T) * X.BETZ; }) + '"/><path class="out" d="' + curve(function (vv) { return X.windMW(vv, T); }) + '"/>' +
      '<g id="lwCur"><line y1="' + PT + '" y2="' + (H - PB) + '"/><circle r="4.5"/></g></svg>' +
      '<ul class="lab-leg"><li><i class="kin"></i>a szélben lévő teljesítmény</li><li><i class="betz"></i>Betz-határ: ennek 59,3 %-a nyerhető ki</li><li><i class="out"></i>a turbina kimenete</li></ul>';
    fig.innerHTML = base;
    function upd() {
      var vv = +el.querySelector("#lwR").value, kin = X.windKinetic(vv, T), out = X.windMW(vv, T), cur = fig.querySelector("#lwCur"), cx = x(vv);
      cur.querySelector("line").setAttribute("x1", cx.toFixed(1)); cur.querySelector("line").setAttribute("x2", cx.toFixed(1)); cur.querySelector("circle").setAttribute("cx", cx.toFixed(1)); cur.querySelector("circle").setAttribute("cy", y(out).toFixed(1));
      el.querySelector("#lwV").textContent = f(vv, 1) + " m/s (" + f(vv * 3.6, 0) + " km/h)";
      var state = vv < T.vin ? "a turbina áll: a szél gyengébb a bekapcsolási 3 m/s-nál" : vv >= T.vout ? "védelmi leállás: 25 m/s fölött a turbina lekapcsol" : out >= T.rated - 1e-9 ? "névleges teljesítmény: a vezérlés a lapátszög állításával lefogja" : "a teljesítmény a sebesség harmadik hatványával nő";
      el.querySelector("#lwOut").innerHTML = '<div><dt>A szélben lévő teljesítmény</dt><dd>' + f(kin, 2) + ' MW</dd></div><div><dt>A turbina kimenete</dt><dd>' + f(out, 2) + ' MW <small>(' + f(out / T.rated * 100, 0) + ' %)</small></dd></div><div class="wide"><dt>Mi történik?</dt><dd class="txt">' + state + '</dd></div>' +
        (vv >= 2 && out < T.rated - 1e-9 ? '<div class="wide"><dt>Kétszer erősebb szélnél</dt><dd class="txt">' + f(Math.pow(2, 3), 0) + '-szoros teljesítmény a szélben (névleges korlátig)</dd></div>' : "");
    }
    el.querySelector("#lwR").addEventListener("input", upd);
    el.querySelector("#lwNow").addEventListener("click", function () { var cv = curV(); if (num(cv)) { el.querySelector("#lwR").value = Math.round(cv * 2) / 2; upd(); } });
    upd();
  }

  // ------------------------------------------------------------------ napelem-labor: sugárzás és hőmérséklet -> kimenet
  function labPv(el, cur) {
    var W = 420, H = 240, PL = 40, PR = 12, PT = 12, PB = 34, gmax = 1100, g0 = 600, t0 = 20;
    el.innerHTML = '<h4>Napelem</h4><p class="lab-lead">Egy 1 kWp-es napelem kimenete a sugárzástól és a hőmérséklettől függ. Melegben kevesebbet ad: próbáld ki.</p>' +
      '<div class="lab-fig" id="lpFig"></div><label class="lab-sl">Sugárzás: <b id="lpG"></b><input type="range" id="lpGr" min="0" max="' + gmax + '" step="10" value="' + g0 + '" aria-label="Sugárzás W/m²-ben"></label>' +
      '<label class="lab-sl">Levegő hőmérséklete: <b id="lpT"></b><input type="range" id="lpTr" min="-15" max="40" step="1" value="' + t0 + '" aria-label="Hőmérséklet °C-ban"></label><dl class="lab-out" id="lpOut"></dl>' +
      '<p class="lab-note">Képlet: <i>P = P<sub>n</sub> · η<sub>rendszer</sub> · (G / 1000) · (1 − 0,0035 · (T<sub>cella</sub> − 25))</i>, ahol T<sub>cella</sub> = T<sub>levegő</sub> + 0,03 · G, η<sub>rendszer</sub> = 0,86 (inverter, kábel, szennyeződés). A kristályos szilícium cella hőfoktényezője kb. −0,35 %/K. A számítás vízszintes síkra vonatkozó sugárzásból indul, ezért durva becslés.</p>' +
      '<button type="button" class="lab-now" id="lpNow">Az országos átlag most</button>';
    var fig = el.querySelector("#lpFig");
    function x(g) { return PL + (W - PL - PR) * g / gmax; } function y(p) { return PT + (H - PT - PB) * (1 - p / 1000); }
    function curve(t) { var d = ""; for (var g = 0; g <= gmax; g += 10) d += (g ? "L" : "M") + x(g).toFixed(1) + " " + y(X.pvFrac(g, t) * 1000).toFixed(1); return d; }
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="labc" role="img" aria-label="Napelem kimenete a sugárzás függvényében">';
    [0, 250, 500, 750, 1000].forEach(function (p) { s += '<line class="g" x1="' + PL + '" x2="' + (W - PR) + '" y1="' + y(p).toFixed(1) + '" y2="' + y(p).toFixed(1) + '"/><text class="t" x="' + (PL - 5) + '" y="' + (y(p) + 4).toFixed(1) + '" text-anchor="end">' + p + '</text>'; });
    [0, 250, 500, 750, 1000].forEach(function (g) { s += '<text class="t" x="' + x(g).toFixed(1) + '" y="' + (H - 16) + '" text-anchor="middle">' + g + '</text>'; });
    s += '<text class="t" x="' + (W - PR) + '" y="' + (H - 2) + '" text-anchor="end">sugárzás (W/m²)</text><text class="t" x="' + PL + '" y="9">W (1 kWp-re)</text><path class="betz" d="' + curve(25) + '"/><path class="out" id="lpCurve" d=""/><g id="lpCur"><line y1="' + PT + '" y2="' + (H - PB) + '"/><circle r="4.5"/></g></svg><ul class="lab-leg"><li><i class="betz"></i>25 °C-os levegőn</li><li><i class="out"></i>a kiválasztott hőmérsékleten</li></ul>';
    fig.innerHTML = s;
    function upd() {
      var g = +el.querySelector("#lpGr").value, t = +el.querySelector("#lpTr").value, p = X.pvFrac(g, t) * 1000, tc = X.cellTemp(g, t), loss = g > 0 ? (1 - X.PV.tc * (tc - 25)) : 1;
      fig.querySelector("#lpCurve").setAttribute("d", curve(t)); var c = fig.querySelector("#lpCur"); c.querySelector("line").setAttribute("x1", x(g).toFixed(1)); c.querySelector("line").setAttribute("x2", x(g).toFixed(1)); c.querySelector("circle").setAttribute("cx", x(g).toFixed(1)); c.querySelector("circle").setAttribute("cy", y(p).toFixed(1));
      el.querySelector("#lpG").textContent = f(g, 0) + " W/m²"; el.querySelector("#lpT").textContent = f(t, 0) + " °C";
      el.querySelector("#lpOut").innerHTML = '<div><dt>Kimenet</dt><dd>' + f(p, 0) + ' W <small>(1 kWp-re)</small></dd></div><div><dt>Cellahőmérséklet</dt><dd>' + f(tc, 0) + ' °C</dd></div><div class="wide"><dt>Hőmérséklet hatása</dt><dd class="txt">' + (g > 0 ? (loss >= 1 ? "nincs veszteség: a cella hidegebb 25 °C-nál, a kimenet kicsit nő (" + f((loss - 1) * 100, 1) + " %)" : f((1 - loss) * 100, 1) + " % veszteség a cella melegedése miatt") : "sugárzás nélkül nincs termelés") + '</dd></div>';
    }
    el.querySelectorAll("input").forEach(function (i) { i.addEventListener("input", upd); });
    el.querySelector("#lpNow").addEventListener("click", function () { var c = cur(); if (c && num(c.g)) { el.querySelector("#lpGr").value = Math.round(Math.max(0, c.g) / 10) * 10; if (num(c.t)) el.querySelector("#lpTr").value = Math.round(c.t); upd(); } });
    upd();
  }

  root.GFWx3 = X;
  if (typeof module !== "undefined" && module.exports) module.exports = X;
})(typeof window !== "undefined" ? window : globalThis);
