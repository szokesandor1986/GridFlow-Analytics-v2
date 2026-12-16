// A szélerőmű-bemutató (assets/gftour.js) fizikájának és az erőműhöz kötött szélsebesség (P3.windNow) tesztje.
// Futtatás: node tests/test_gftour.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl, URLSearchParams }; ctx.window = ctx; ctx.globalThis = ctx;
ctx.GF = { esc: s => String(s), nf: x => String(x) };
vm.createContext(ctx);
["assets/gfplants.js", "assets/gfmap-hu.js", "assets/gfmap.js", "assets/gfplants3.js", "assets/gftour.js"].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f }));
const T = ctx.GFTour, P3 = ctx.GFPlants3;
let n = 0, fail = 0;
function ok(c, m) { n++; if (!c) { fail++; console.log("  HIBA " + m); } }

console.log("[szélfizika]");
const p0 = T.windPhysics(0), p3 = T.windPhysics(3), p6 = T.windPhysics(6), p12 = T.windPhysics(12), p30 = T.windPhysics(30);
ok(p0.el === 0 && p0.avail === 0, "szélcsend: nincs teljesítmény");
ok(p3.el > 0 && p3.el < p6.el && p6.el < p12.el, "a villamos teljesítmény a szélsebességgel nő (3 < 6 < 12 m/s)");
ok(Math.abs(p12.el - 2) < 1e-9 || p12.el <= 2 + 1e-9, "a teljesítmény nem lépi túl a névleges 2 MW-ot");
ok(p30.el === 0, "25 m/s felett a gép leáll (kikapcsolási sebesség)");
// P ~ v^3 a névleges alatt: a kétszeres szél nyolcszoros rotorteljesítmény
const a4 = T.windPhysics(4).avail, a8 = T.windPhysics(8).avail;
ok(Math.abs(a8 / a4 - 8) < 1e-6, "a rotoron átáramló szélteljesítmény a sebesség köbével nő (P ~ v³)");
// ρ=1,225; A=π·45²; P=½ρAv³ 8 m/s-nál
const A = Math.PI * 45 * 45, pe = 0.5 * 1.225 * A * 512 / 1e6;
ok(Math.abs(a8 - pe) / pe < 1e-6, "a szélteljesítmény ½·ρ·A·v³ (ρ=1,225 kg/m³, 90 m rotor)");

console.log("[P3.windNow]");
const W = { ts: ["2026-01-01T10:00:00Z", "2026-01-01T11:00:00Z", "2026-01-01T12:00:00Z"], places: [
  { name: "Közel", lat: 47.0, lon: 17.0, hourly: { wind_speed_120m: [5, 7, 9] } },
  { name: "Messze", lat: 48.0, lon: 21.0, hourly: { wind_speed_120m: [1, 1, 1] } }] };
const t = Date.parse("2026-01-01T11:10Z");
const r = P3.windNow(W, 47.05, 17.05, t);
ok(r && r.place === "Közel" && r.v === 7, "a legközelebbi pont és a legközelebbi óra értéke");
ok(r && r.km > 0 && r.km < 15, "a távolság km-ben értelmes");
ok(P3.windNow(W, 47, 17, Date.parse("2026-01-02T11:00Z")) === null, "3 óránál régebbi adatból nem mutat sebességet");
ok(P3.windNow(null, 47, 17, t) === null && P3.windNow(W, NaN, 17, t) === null, "hiányzó adat vagy koordináta: null, nem kitalált érték");
ok(P3.windNow({ ts: W.ts, places: [{ name: "x", lat: 47, lon: 17, hourly: { wind_speed_120m: [null, null, null] } }] }, 47, 17, t) === null, "hiányzó (null) mérésből nincs sebesség");

console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
