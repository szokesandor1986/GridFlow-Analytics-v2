// A szélerőmű-bemutató (assets/gftour.js) fizikájának és az erőműhöz kötött szélsebesség (P3.windNow) tesztje.
// Futtatás: node tests/test_gftour.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl, URLSearchParams }; ctx.window = ctx; ctx.globalThis = ctx;
ctx.GF = { esc: s => String(s), nf: x => String(x) };
vm.createContext(ctx);
["assets/gfplants.js", "assets/gfmap-hu.js", "assets/gfmap.js", "assets/gfplants3.js", "assets/gftour.js", "assets/gfwake.js"].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f }));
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
const W = { ts: ["2026-01-01T10:00", "2026-01-01T11:00", "2026-01-01T12:00"], places: [
  { name: "Közel", lat: 47.0, lon: 17.0, hourly: { wind_speed_120m: [5, 7, 9] } },
  { name: "Messze", lat: 48.0, lon: 21.0, hourly: { wind_speed_120m: [1, 1, 1] } }] };
const t = Date.parse("2026-01-01T11:10Z");
const r = P3.windNow(W, 47.05, 17.05, t);
ok(r && r.place === "Közel" && r.v === 7, "a legközelebbi pont és a legközelebbi óra értéke");
ok(r && r.km > 0 && r.km < 15, "a távolság km-ben értelmes");
ok(P3.windNow(W, 47, 17, Date.parse("2026-01-02T11:00Z")) === null, "3 óránál régebbi adatból nem mutat sebességet");
ok(P3.windNow(null, 47, 17, t) === null && P3.windNow(W, NaN, 17, t) === null, "hiányzó adat vagy koordináta: null, nem kitalált érték");
ok(P3.windNow({ ts: W.ts, places: [{ name: "x", lat: 47, lon: 17, hourly: { wind_speed_120m: [null, null, null] } }] }, 47, 17, t) === null, "hiányzó (null) mérésből nincs sebesség");

console.log("[park-árnyékhatás]");
const Wk = ctx.GFWake, D = 90, k0 = 0.05;
const one = Wk.physics({ v: 8, dir: 270, pts: [{ x: 500, y: 500 }], D });
ok(Math.abs(one.u[0] - 8) < 1e-9 && Math.abs(one.loss) < 1e-9, "egyetlen gépnek nincs árnyékhatása");
// két gép egymás mögött 5 D-re, nyugati szélben: a második a Jensen-képlet szerinti sebességet kapja
const two = Wk.physics({ v: 8, dir: 270, pts: [{ x: 500, y: 500 }, { x: 500 + 5 * D, y: 500 }], D });
const ct8 = Wk.ct(8, 2, D), expU = 8 * (1 - (1 - Math.sqrt(1 - ct8)) / Math.pow(1 + 2 * k0 * 5, 2));
ok(Math.abs(two.u[0] - 8) < 1e-9, "a szél felőli gép szabad szelet kap");
ok(Math.abs(two.u[1] - expU) < 1e-6, "a mögötte álló gép szele a Jensen-képlet szerinti (" + two.u[1].toFixed(3) + " ≈ " + expU.toFixed(3) + ")");
ok(two.loss > 0 && two.pSum < two.pFree, "a veszteség pozitív, a park teljesítménye kisebb a szabad szélénél");
// oldalra tolva (nincs átfedés) nincs árnyék; fordított szélirányban a sorrend megcserélődik
const side = Wk.physics({ v: 8, dir: 270, pts: [{ x: 500, y: 500 }, { x: 500 + 5 * D, y: 500 + 3 * D }], D });
ok(Math.abs(side.u[1] - 8) < 1e-6, "a nyomvonal-kúpon kívül álló gép nem kap árnyékot");
const rev = Wk.physics({ v: 8, dir: 90, pts: [{ x: 500, y: 500 }, { x: 500 + 5 * D, y: 500 }], D });
ok(Math.abs(rev.u[1] - 8) < 1e-9 && Math.abs(rev.u[0] - two.u[1]) < 1e-9, "keleti szélben a másik gép áll az árnyékban");
// nagyobb távolság kisebb veszteség
const L = S => Wk.physics({ v: 8, dir: 270, pts: Wk.layout(4, 3, S, D), D }).loss;
ok(L(8) < L(6) && L(6) < L(4), "nagyobb géptávolság kisebb árnyékhatás-veszteséget ad (4 D > 6 D > 8 D)");
// a szélirány számít: a gépsorok irányában nagyobb a veszteség, mint átlósan
ok(L(6) > Wk.physics({ v: 8, dir: 315, pts: Wk.layout(4, 3, 6, D), D }).loss, "a gépsorok irányából fújó szél nagyobb veszteséget okoz, mint az átlós");
const f = Wk.field({ v: 8, dir: 270, pts: [{ x: 1000, y: 682 }], D }, one, 160, 90);
ok(f[45 * 160 + 80] < 1 && f[5 * 160 + 80] === 1, "a szélmező a gép mögött lassabb, mellette szabad");
ok(Wk.ct(0, 2, D) === 0 && Wk.ct(30, 2, D) === 0 && Wk.ct(6, 2, D) === 0.8, "a tolóerő-tényező: leállva 0, névleges alatt 0,8");
ok(Wk.physics({ v: 2, dir: 270, pts: Wk.layout(4, 3, 6, D), D }).pSum === 0, "3 m/s alatt a park nem termel, a veszteség nem NaN");
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
