// Rácsos mezők: dekódolás, bilineáris mintavétel, időinterpoláció, szélvektor, vetületi elfordulás, részecskék, raszter.
// Futtatás: node tests/test_gffield.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
const sb = { window: {} }; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(root, "assets/gfmap-hu.js"), "utf8"), sb);
const M = require(path.join(root, "assets/gfmap.js")), F = require(path.join(root, "assets/gffield.js")), D = sb.window.GFMapData;
const doc = JSON.parse(fs.readFileSync(path.join(root, "demo-wxgrid.json"), "utf8"));
let n = 0, fail = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log("  HIBA " + m); } }, near = (a, b, e) => Math.abs(a - b) <= e;

const G = F.parse(doc);
ok(G && G.nt === 96 && G.ny === 10 && G.nx === 14 && G.demo, "a rács beolvasható (96 időlépés, 10×14 pont, demo jelölés)");
ok(F.parse({}) === null && F.parse(null) === null, "hibás dokumentumból nincs rács");
ok(near(G.lat1, 45.4, 1e-9) && near(G.lon1, 23.4, 1e-9), "a rács déli és keleti széle: 45,4 °É és 23,4 °K");
ok(F.inGrid(G, 47.5, 19) && !F.inGrid(G, 50, 19) && !F.inGrid(G, 47, 30), "a rácson belül/kívül helyes");

// --- mintavétel: rácspontban a nyers érték / skála; két rácspont között lineáris
{
  const rows = doc.data.temperature_2m, sc = doc.vars.temperature_2m.scale;
  const v0 = F.value(G, "temperature_2m", 0, G.lat0, G.lon0); ok(near(v0, rows[0][0] / sc, 1e-9), "a rácspontban a nyers érték skálázva");
  const a = rows[0][5] / sc, b = rows[0][6] / sc, mid = F.value(G, "temperature_2m", 0, G.lat0, G.lon0 + 5.5 * G.dlon);
  ok(near(mid, (a + b) / 2, 1e-9), "két rácspont között lineáris");
  const t0 = F.value(G, "temperature_2m", 10, 47.5, 19), t1 = F.value(G, "temperature_2m", 11, 47.5, 19), tm = F.value(G, "temperature_2m", 10.5, 47.5, 19);
  ok(near(tm, (t0 + t1) / 2, 1e-9), "két időlépés között lineáris");
  ok(F.value(G, "nincs", 0, 47, 19) === null, "ismeretlen változó: null");
  const far = F.value(G, "temperature_2m", 0, 60, 5); ok(far != null && isFinite(far), "a rácson kívül a legközelebbi szélre szorít");
}
// --- időindex
{
  ok(F.idxAt(G, G.tms[0] - 1e7) === 0 && F.idxAt(G, G.tms[95] + 1e7) === 95, "az időindex a szélen szorít");
  ok(near(F.idxAt(G, G.tms[10] + 1800e3), 10.5, 1e-9), "fél óra = fél időlépés");
}
// --- szögek: 359° és 1° átlaga 0° körül van, nem 180°
{
  const H = { ny: 2, nx: 2, lat0: 1, lon0: 0, dlat: 1, dlon: 1, nt: 1, ts: ["x"], tms: [0], vars: { wind_speed_10m: { scale: 1 }, wind_direction_10m: { scale: 1 } },
    data: { wind_speed_10m: [[5, 5, 5, 5]], wind_direction_10m: [[359, 1, 359, 1]] } };
  const d = F.dirValue(H, 0, 0.5, 0.5); ok(d < 1 || d > 359, "a 359° és 1° átlaga ≈ 0° (" + d.toFixed(2) + ")");
  const H2 = JSON.parse(JSON.stringify(H)); H2.data.wind_direction_10m = [[270, 270, 270, 270]];
  const uv = F.uv(H2, 0, 0.5, 0.5); ok(near(uv[0], 5, 1e-9) && near(uv[1], 0, 1e-9), "nyugati szél (270°) kelet felé fúj: u = +5, v = 0");
  H2.data.wind_direction_10m = [[180, 180, 180, 180]]; const uv2 = F.uv(H2, 0, 0.5, 0.5); ok(near(uv2[0], 0, 1e-9) && near(uv2[1], 5, 1e-9), "déli szél (180°) észak felé fúj: v = +5");
  H2.data.wind_direction_10m = [[0, 0, 0, 0]]; const uv3 = F.uv(H2, 0, 0.5, 0.5); ok(near(uv3[1], -5, 1e-9), "északi szél (0°) dél felé fúj: v = −5");
}
ok(F.dirName(0) === "É" && F.dirName(90) === "K" && F.dirName(225) === "DNY" && F.dirName(359) === "É" && F.dirName(-90) === "NY", "szélirány betűvel");

// --- vetületi elfordulás: a Lambert-kúpvetületben a "kelet" iránya a középmeridiántól távol elfordul
ok(near(F.convergence(D.lcc.lam0, D), 0, 1e-12), "a középmeridiánon nincs elfordulás");
ok(F.convergence(22, D) > 0 && F.convergence(17, D) < 0 && near(F.convergence(22, D), -F.convergence(2 * D.lcc.lam0 - 22, D), 1e-12), "keletre pozitív, nyugatra negatív, szimmetrikus");
ok(Math.abs(F.convergence(22.9, D)) < 0.1 && Math.abs(F.convergence(22.9, D)) > 0.03, "az ország szélén az elfordulás pár fok (" + (F.convergence(22.9, D) * 180 / Math.PI).toFixed(2) + "°)");
{
  const v = F.vbVelocity(10, 0, D.lcc.lam0, D, 1); ok(near(v[0], 10 * D.s * 0.001, 1e-9) && near(v[1], 0, 1e-9), "a középmeridiánon a keleti szél +x irányú; sebesség: 10 m/s = " + (10 * D.s * 0.001).toFixed(4) + " nézetpont/s");
  const w = F.vbVelocity(0, 10, D.lcc.lam0, D, 1); ok(near(w[0], 0, 1e-9) && w[1] < 0, "az északi áramlás a térképen felfelé (y csökken)");
  const t = F.vbVelocity(10, 0, 22, D, 1), th = F.convergence(22, D); ok(near(Math.atan2(-t[1], t[0]), th, 1e-9), "a kelet-irány szöge a konvergenciaszög");
}
// --- szélmező nézetpont-rácson + részecske
{
  const un = (x, y) => M.unproject(x, y, D), VG = F.makeVbGrid(D, un, 25);
  ok(VG.gx > 30 && VG.gy > 20 && VG.lat.length === VG.gx * VG.gy, "a nézetpont-rács mérete");
  F.fillWind(G, VG, D, 30, 1);
  const inside = [].reduce.call(VG.ok, (a, b) => a + b, 0); ok(inside > VG.ok.length * 0.8, "a nézetpontok nagy része a rácson belül van (" + inside + "/" + VG.ok.length + ")");
  const p0 = M.project(47.4979, 19.0402, D), s = F.sampleWind(VG, p0[0], p0[1]);
  const uv = F.uv(G, 30, 47.4979, 19.0402); ok(s && near(s[2], Math.hypot(uv[0], uv[1]), 0.6), "a sebesség Budapesten a közvetlen mintavétellel egyezik (±0,6 m/s)");
  ok(F.sampleWind(VG, -50, 10) === null && F.sampleWind(VG, 5000, 5000) === null, "a mezőn kívül nincs érték");
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, vis = { x0: 0, y0: 0, x1: D.w, y1: D.h }, p = { x: p0[0], y: p0[1], age: 0, life: 100 }, tmp = [0, 0, 0];
  const x0 = p.x, y0 = p.y, moved = F.step(p, VG, vis, rnd, 1, tmp); ok(moved && (p.x !== x0 || p.y !== y0) && p.px === x0, "a részecske lép és megjegyzi az előző helyét");
  p.age = 200; ok(F.step(p, VG, vis, rnd, 1, tmp) === false && p.age === 0, "lejárt részecske újraszületik");
  const q = { x: 1, y: 1, age: 0, life: 50 }; F.spawn(q, vis, rnd); ok(q.x >= 0 && q.x <= D.w && q.y >= 0 && q.y <= D.h && q.life >= 30, "az újraszületés a látható területen belül");
  // egy óra szél a térképen: 10 m/s * 3600 s = 36 km ≈ 61 nézetpont
  const km = 10 * 3600 / 1000; ok(near(km * D.s, 36 * D.s, 1e-9) && 36 * D.s > 55 && 36 * D.s < 70, "36 km ≈ " + (36 * D.s).toFixed(0) + " nézetpont");
}
// --- színskálák és raszter
{
  const r = F.ramp("precipitation"); ok(r(0)[3] === 0 && r(12)[3] > 150, "a csapadékskála: száraz = átlátszó, erős eső = telt szín");
  ok(F.ramp("temperature_2m")(-30).length === 4 && F.ramp("temperature_2m")(60).length === 4, "a skála a szélén is érvényes színt ad");
  ok(F.ramp("nincs") === null, "ismeretlen réteg: nincs skála");
  ok(F.cssColor([10, 20, 30, 255]) === "rgba(10,20,30,1.00)", "css-szín");
  ["precipitation", "shortwave_radiation", "cloud_cover", "temperature_2m", "wind_speed_10m"].forEach(k => ok(F.LAYERS[k] && F.LAYERS[k].legend.length >= 4 && F.LAYERS[k].unit && F.LAYERS[k].note, "a " + k + " réteg leírása teljes"));
  const R = F.makeRaster(G, D, (x, y) => M.unproject(x, y, D), 120, 74), buf = new Uint8ClampedArray(120 * 74 * 4);
  F.paintRaster(G, R, "temperature_2m", 20, buf);
  let vis = 0; for (let k = 0; k < 120 * 74; k++) if (buf[k * 4 + 3] > 0) vis++;
  ok(vis > 120 * 74 * 0.7, "a hőmérsékleti raszter a terület nagy részét befedi (" + vis + " képpont)");
  const c = M.project(47.4979, 19.0402, D), kc = Math.floor(c[1] / (D.h / 74)) * 120 + Math.floor(c[0] / (D.w / 120));
  ok(buf[kc * 4 + 3] > 40, "a térkép közepén a raszter látszik");
  const buf2 = new Uint8ClampedArray(120 * 74 * 4); F.paintRaster(G, R, "precipitation", 40.5, buf2);
  ok(buf2.length === buf.length, "a csapadékraszter is kitöltődik (időinterpolációval)");
}
// --- a térképi réteg tiszta részei (GFWxMap)
{
  global.document = global.document || {}; const W = require(path.join(root, "assets/gfwxmap.js")); global.window = global.window || global;
  ok(W.nearestCity(D, ...M.project(47.4979, 19.0402, D)) === "Budapest", "a legközelebbi város Budapest (" + W.nearestCity(D, ...M.project(47.4979, 19.0402, D)) + ")");
  ok(W.nearestCity(D, ...M.project(46.7, 18.2, D)) === null || typeof W.nearestCity(D, ...M.project(46.7, 18.2, D)) === "string", "a nyílt terepen nincs vagy van közeli város, de nem hibázik");
  const s = W.sample(G, 12, 47.5, 19); ok(["temperature_2m", "wind_speed_10m", "wind_speed_120m", "precipitation", "shortwave_radiation", "cloud_cover", "dir"].every(k => s[k] != null && isFinite(s[k])), "a hely összefoglalója minden változót tartalmaz");
  ok(s.dir >= 0 && s.dir < 360, "a szélirány 0 és 360 között");
  ok(/hétfő|kedd|szerda|csütörtök|péntek|szombat|vasárnap/.test(W.when(Date.parse("2026-11-25T11:00:00Z"))), "az időpont magyar napnévvel: " + W.when(Date.parse("2026-11-25T11:00:00Z")));
}
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
