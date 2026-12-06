// A hazai térkép tiszta részei: vetítés (a Python-építővel azonos), jelméret, jelalakok, belépési pont, áramlási sebesség.
// Futtatás: node tests/test_gfmap.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
const sandbox = { window: {} }; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, "assets/gfmap-hu.js"), "utf8"), sandbox);
const M = require(path.join(root, "assets/gfmap.js"));
const D = sandbox.window.GFMapData;
let n = 0, fail = 0;
function ok(c, m) { n++; if (!c) { fail++; console.log("  HIBA " + m); } }
function near(a, b, e) { return Math.abs(a - b) <= e; }

// --- vetítés: a scripts/build_map.py képletével számolt értékek (három tizedes)
const REF = [["Budapest", 47.4979, 19.0402, 447.416, 244.495], ["Paks", 46.578, 18.855, 422.274, 418.595], ["Debrecen", 47.53, 21.63, 778.701, 234.877],
  ["Szeged", 46.253, 20.148, 591.163, 480.164], ["Sopron", 47.685, 16.59, 135.204, 202.317]];
REF.forEach(r => { const p = M.project(r[1], r[2], D); ok(near(p[0], r[3], 0.01) && near(p[1], r[4], 0.01), `${r[0]} vetülete a Python-építőével azonos (${p.map(v => v.toFixed(3))})`); });
ok(M.project(47.1, 19.5, D)[0] > 0 && M.project(48, 19.5, D)[1] < M.project(46, 19.5, D)[1], "észak felé a nézetpont y csökken, kelet felé x nő");
REF.forEach(r => { const p = M.project(r[1], r[2], D); ok(p[0] > 0 && p[0] < D.w && p[1] > 0 && p[1] < D.h, `${r[0]} a nézeten belül van`); });

// --- minden erőmű a magyar határon belül van (nincs rossz koordináta a táblában)
const doc = JSON.parse(fs.readFileSync(path.join(root, "plants3.json"), "utf8"));
const hu = M.parsePath(D.hu);
ok(hu.length >= 1 && hu[0].length > 100, "a magyar határ sokszög beolvasható");
// az 1:10 milliós határ egyszerűsített (néhány km eltérés a határmenti pontoknál), ezért a határ közelében (4 nézetpont ≈ 7 km) elfogadjuk
const near4 = (q) => [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, 3], [3, -3], [-3, -3]].some(d => M.inside(hu, q[0] + d[0], q[1] + d[1]));
const out = doc.plants.filter(p => !near4(M.project(p.lat, p.lon, D)));
ok(out.length === 0, "minden erőmű a magyar határon belülre (vagy a határ 7 km-es sávjába) vetül; kívül: " + out.map(p => p.id).join(","));
const far = doc.plants.filter(p => { const q = M.project(p.lat, p.lon, D); return !M.inside(hu, q[0], q[1]); });
ok(far.length <= 3, "legfeljebb három határmenti erőmű esik az egyszerűsített határon kívülre: " + far.map(p => p.id).join(","));
ok(M.inside(hu, ...M.project(47.4979, 19.0402, D)), "Budapest belül van");
ok(!M.inside(hu, ...M.project(48.15, 17.1, D)), "Pozsony kívül van");

// --- jelméret
ok(M.radius(null) === 4 && M.radius(0) === 4 && M.radius(-5) === 4, "ismeretlen vagy nem pozitív teljesítmény: legkisebb jel");
ok(M.radius(2000) === 14 && M.radius(1e6) === 14, "a jel mérete felül korlátos");
ok(M.radius(100) > M.radius(10) && M.radius(10) > M.radius(1), "nagyobb teljesítmény, nagyobb jel");
ok(M.radius(50) >= 4 && M.radius(50) <= 14, "a jelméret a sávban marad");

// --- jelalakok: minden típushoz van, és típusonként eltérő (színvakság: a szín mellett az alak is különbözik)
const kinds = ["nuclear", "gas", "coal", "solar", "wind", "bio", "hydro", "storage", "other"];
const shapes = kinds.map(k => M.shapePath(k, 6));
ok(shapes.every(s => /^M/.test(s) && s.length > 8 && !/NaN/.test(s)), "minden típus jelalakja érvényes path");
ok(new Set(shapes).size === kinds.length, "a kilenc típus jelalakja páronként különbözik");
ok(M.shapePath("coal", 6) !== M.shapePath("storage", 6), "a szén és a tároló alakja nem azonos");
ok(M.shapePath("gas", 6) === M.shapePath("ismeretlen", 6), "ismeretlen típus: kör");

// --- a típusszínek a többi grafikon tokenjei (--s-*), a tároló semleges
ok(M.KIND_VAR.nuclear === "--s-nuclear" && M.KIND_VAR.coal === "--s-coal" && M.KIND_VAR.solar === "--s-solar", "a típusszín a közös --s-* token");
ok(M.KIND_VAR.storage === "--ink2", "a tároló semleges színű");
const css = fs.readFileSync(path.join(root, "assets/gf.css"), "utf8");
kinds.filter(k => k !== "storage").forEach(k => ok(new RegExp("--s-" + k + ":").test(css), "a gf.css definiálja: --s-" + k));

// --- belépési pont és áramlási sebesség
const sq = [[[0, 0], [10, 0], [10, 10], [0, 10]]];
ok(M.inside(sq, 5, 5) && !M.inside(sq, 15, 5), "pont a négyzetben");
const e = M.entry(sq, 30, 5, 5, 5);
ok(e && near(e[0], 10, 0.2) && near(e[1], 5, 0.01), "a belépési pont a négyzet szélén van");
ok(M.entry(sq, 30, 30, 40, 40) === null, "ha az irány nem metszi, nincs belépési pont");
ok(M.flowSpeed(null) === null && M.flowSpeed(0) === null && M.flowSpeed(-3) === null, "0, negatív vagy ismeretlen áramlás: nincs mozgás");
ok(M.flowSpeed(10) > M.flowSpeed(100) && M.flowSpeed(100) > M.flowSpeed(1000), "nagyobb áramlás, gyorsabb mozgás");
ok(M.flowSpeed(1) <= 5 && M.flowSpeed(1e9) >= 0.9, "a mozgás sebessége korlátos (nem villog, nem áll)");

// --- a térképalap adatai: nyolc szomszéd, húsz megye, a folyók és a tavak megvannak
ok(Object.keys(D.countries).length === 8, "nyolc szomszédos ország");
ok(D.counties.length === 20, "húsz megye (a főváros külön elem lehet)");
ok(D.lakes.length >= 3 && D.rivers.length >= 10, "tavak és folyók");
ok(D.cities.length >= 15 && D.cities.some(c => c.cap), "városok és a főváros");
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
