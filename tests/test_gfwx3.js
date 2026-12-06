// Időjárás fejezet: fizikai modell (szélturbina, napelem), országos minta, erőművi becslés, összefoglaló, idő.
// Futtatás: node tests/test_gfwx3.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
const sb = { window: {} }; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(root, "assets/gfmap-hu.js"), "utf8"), sb);
global.window = global; global.document = {}; global.GFMapData = sb.window.GFMapData;
const M = require(path.join(root, "assets/gfmap.js")); global.GFMap = M;
const F = require(path.join(root, "assets/gffield.js")); global.GFField = F;
const X = require(path.join(root, "assets/gfwx3.js")), D = sb.window.GFMapData;
const doc = JSON.parse(fs.readFileSync(path.join(root, "demo-wxgrid.json"), "utf8")), plantsDoc = JSON.parse(fs.readFileSync(path.join(root, "plants3.json"), "utf8"));
let n = 0, fail = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log("  HIBA " + m); } }, near = (a, b, e) => Math.abs(a - b) <= e;
const G = F.parse(doc);

// --- szélturbina: kinetikus teljesítmény, Betz, görbe
{
  const T = X.TURBINE, A = Math.PI * 60 * 60;
  ok(near(X.windKinetic(10, T), 0.5 * 1.225 * A * 1000 / 1e6, 1e-9) && near(X.windKinetic(10, T), 6.93, 0.01), "120 m-es rotor, 10 m/s: ½ρAv³ ≈ 6,93 MW (" + X.windKinetic(10, T).toFixed(3) + ")");
  ok(near(X.windKinetic(20, T) / X.windKinetic(10, T), 8, 1e-9), "kétszeres szél, nyolcszoros teljesítmény a szélben");
  ok(near(X.BETZ, 0.5926, 1e-3), "a Betz-határ 16/27 ≈ 59,3 %");
  ok(X.windFrac(2.9) === 0 && X.windFrac(25) === 0 && X.windFrac(30) === 0 && X.windFrac(NaN) === 0, "be- és kikapcsolási sebességen kívül és hibás értéknél nincs termelés");
  ok(X.windFrac(3) > 0 && X.windFrac(3) < 0.05, "a bekapcsolásnál a kimenet még pár százalék");
  const vr = X.ratedSpeed(T); ok(near(vr, 9.87, 0.05) && near(X.windMW(vr, T), 3, 1e-6), "a névleges kimenetet ≈ 9,9 m/s-nál éri el (" + vr.toFixed(2) + ")");
  ok(X.windFrac(12) === 1 && X.windFrac(18) === 1 && near(X.windFrac(24.9), 1, 1e-9), "névleges sebesség fölött a névleges teljesítmény");
  ok(near(X.windFrac(8) * T.rated, X.windMW(8, T), 1e-12), "a százalékos és a megawattos görbe ugyanaz");
  let mono = true; for (let v = 3; v < vr; v += 0.25) if (X.windFrac(v + 0.25) < X.windFrac(v)) mono = false; ok(mono, "a görbe a névleges sebességig monoton nő");
  ok(near(X.windMW(8, T), Math.min(3, X.windKinetic(8, T) * 0.45), 1e-9) && X.windMW(8, T) < 3, "8 m/s: a Cp-vel számolt kimenet a névleges alatt (" + X.windMW(8, T).toFixed(2) + " MW)");
  ok(X.windMW(14, T) === 3 && X.windMW(2, T) === 0 && X.windMW(26, T) === 0, "a gép kimenete: lefogott, áll, leállt");
  ok(X.windMW(12, T) <= X.windKinetic(12, T) * X.BETZ + 1e-9, "a kimenet sosem lépi túl a Betz-határt");
}
// --- napelem
{
  ok(X.pvFrac(0, 20) === 0 && X.pvFrac(-5, 20) === 0 && X.pvFrac(NaN, 20) === 0, "sugárzás nélkül nincs termelés");
  ok(near(X.cellTemp(800, 20), 44, 1e-9), "800 W/m², 20 °C: a cella 44 °C");
  ok(near(X.pvFrac(1000, 25), 0.86 * (1 - 0.0035 * 30), 1e-9), "1000 W/m², 25 °C: 0,86·(1−0,0035·30) ≈ 0,77");
  ok(X.pvFrac(600, 35) < X.pvFrac(600, 5), "melegben kevesebbet ad ugyanakkora sugárzásból");
  ok(X.pvFrac(600, 20) > X.pvFrac(300, 20) && X.pvFrac(300, 20) > X.pvFrac(100, 20), "több sugárzás, több termelés");
  ok(X.pvFrac(1000, 25) < 1 && X.pvFrac(50, null) > 0, "sosem éri el a névleges 100 %-ot; ismeretlen hőmérséklettel is számol");
  ok(X.heatDeg(5) === 10 && X.heatDeg(20) === 0 && X.heatDeg(null) === 0 && X.heatDeg(10, 18) === 8, "fűtési fokóra");
}
// --- országos minta
const pts = X.huPoints(D, M);
ok(pts.length > 150 && pts.length < 600, "az ország területén belül mintapont: " + pts.length);
ok(pts.every(p => p[0] > 45.7 && p[0] < 48.7 && p[1] > 16 && p[1] < 23), "a pontok földrajzilag az országban vannak");
ok(pts.some(p => Math.abs(p[0] - 47.5) < 0.2 && Math.abs(p[1] - 19) < 0.3), "Budapest környékén is van minta");
const rings = M.parsePath(D.hu); ok(pts.every(p => { const q = M.project(p[0], p[1], D); return M.inside(rings, q[0], q[1]); }), "minden mintapont a határon belül van");
const S = { t: X.nationalSeries(G, "temperature_2m", pts), w: X.nationalSeries(G, "wind_speed_120m", pts), g: X.nationalSeries(G, "shortwave_radiation", pts), r: X.nationalSeries(G, "precipitation", pts) };
ok(S.t.length === 96 && S.t.every(v => v != null && isFinite(v)), "az országos idősor teljes (96 óra)");
ok(Math.max(...S.g) > 100 && Math.min(...S.g) === 0, "a sugárzás napközben van, éjjel nulla");
ok(Math.max(...S.t) - Math.min(...S.t) > 2, "a hőmérséklet napi menete látszik");
// --- erőművi becslés
{
  const est = X.parkEstimates(G, plantsDoc.plants, 40), kinds = new Set(est.map(e => e.kind));
  ok(est.length === plantsDoc.plants.filter(p => p.kind === "wind" || p.kind === "solar").length && kinds.size === 2 && !kinds.has("gas"), "csak a szél- és naperőművekre számol (" + est.length + ")");
  ok(est.every(e => e.est == null || (e.est >= 0 && e.est <= e.mw + 1e-9)), "a becslés nem negatív és nem haladja meg a telepített teljesítményt");
  const T = X.totals(est); ok(T.wind.inst > 150 && T.solar.inst > 1000 && T.wind.n === 13, "a telepített összeg: szél " + T.wind.inst.toFixed(0) + " MW, nap " + T.solar.inst.toFixed(0) + " MW");
  let dayIdx = S.g.indexOf(Math.max(...S.g)), nightIdx = S.g.findIndex(v => v === 0);
  const day = X.totals(X.parkEstimates(G, plantsDoc.plants, dayIdx)), night = X.totals(X.parkEstimates(G, plantsDoc.plants, nightIdx));
  ok(day.solar.est > 0 && night.solar.est === 0, "a naperőművek éjjel nem termelnek, délben igen (" + day.solar.est.toFixed(0) + " MW)");
  ok(day.solar.est < day.solar.inst * 0.9, "a napelemes becslés a névleges alatt marad");
  const e1 = X.parkEstimates(G, [{ id: "a", kind: "gas", mw: 100, lat: 47, lon: 19 }], 0); ok(e1.length === 0, "a gáztüzelésű erőmű kimarad");
  const e2 = X.parkEstimates(G, [{ id: "w", kind: "wind", mw: 10, lat: 47, lon: 19 }], 5); ok(e2.length === 1 && near(e2[0].est, e2[0].cf * 10, 1e-9), "a szélpark becslése = cf × telepített");
}
// --- összefoglaló
{
  const Sm = X.summary(G, { t: S.t, w120: S.w, g: S.g, rain: S.r, cloud: S.t });
  ok(Sm.wind && Sm.wind.v >= Sm.calm.v && Sm.tmax.v >= Sm.tmin.v && Sm.sun.v > 0, "az összefoglaló szélsőértékei rendezettek");
  ok(Sm.wind.i >= 0 && Sm.wind.i < 96 && S.w[Sm.wind.i] === Sm.wind.v, "a szélcsúcs indexe az idősorra mutat");
  ok(Sm.heatDegAvg >= 0, "átlagos fűtési fokóra");
  ok(X.summary(G, { t: [null, null], w120: [null], g: [], rain: [], cloud: [] }).wind === null, "üres adatból nincs szélsőérték");
}
// --- idő
{
  const mid = X.midnights(G); ok(mid.length >= 3 && mid.length <= 5, "az idősorban 3–5 helyi éjfél van: " + mid.map(m => m.label).join(", "));
  ok(mid.every((m, i) => i === 0 || m.i - mid[i - 1].i === 24 || m.i - mid[i - 1].i === 23 || m.i - mid[i - 1].i === 25), "az éjfelek 24 óránként követik egymást");
  ok(/^[a-záéíóöőúüű]+ \d\d:\d\d$/i.test(X.whenLabel(Date.parse("2026-11-25T11:00:00Z"))), "időcímke: " + X.whenLabel(Date.parse("2026-11-25T11:00:00Z")));
  ok(/szerda 12:00/.test(X.whenLabel(Date.parse("2026-11-25T11:00:00Z"))), "a budapesti idő: UTC+1 télen");
}
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
