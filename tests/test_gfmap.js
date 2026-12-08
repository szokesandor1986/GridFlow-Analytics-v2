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

// --- Európa-nézet és átviteli hálózat: tiszta részek
ok(M.GRID_CLASSES.length === 5 && M.GRID_CLASSES.map(c => c.k).join() === "750,400,330,220,110", "öt feszültségosztály, a nagyobb elöl");
const WB = M.worldBounds(D), EU = M.euView(D), FRAME = { x0: 0, y0: 0, x1: D.w, y1: D.h };
ok(WB.x0 < -1000 && WB.x1 > D.w + 1000 && WB.y0 < -1000 && WB.y1 > D.h + 1000, "a világtéglalap sokkal nagyobb a magyar keretnél");
ok(EU.k > 0.05 && EU.k < 0.3, "az Európa-nézet kicsinyít (k=" + EU.k.toFixed(3) + ")");
const c50 = M.project(50, 14, D); ok(near(EU.x + c50[0] * EU.k, D.w / 2, 0.01) && near(EU.y + c50[1] * EU.k, D.h / 2, 0.01), "az Európa-nézet közepe 14° K / 50° É");
const bp = M.project(47.5, 19.04, D), bx = EU.x + bp[0] * EU.k, by = EU.y + bp[1] * EU.k; ok(bx > 0 && bx < D.w && by > 0 && by < D.h, "Budapest látszik az Európa-nézetben");
const eu0 = M.project(36, -9, D), eu1 = M.project(62, 33, D); ok(EU.x + eu0[0] * EU.k > -50 && EU.x + eu1[0] * EU.k < D.w + 50, "Ibéria és a Balti-tenger térsége belefér a nézetbe vízszintesen");
// clampZ: a magyar kereten belül a régi viselkedés; Európa-nézetben a világ határán belül
let cz = M.clampZ({ k: 1, x: 50, y: -30 }, D, FRAME); ok(cz.x === 0 && cz.y === 0, "k=1 mellett a magyar keret nem mozdítható");
cz = M.clampZ({ k: 2, x: 100, y: 100 }, D, FRAME); ok(cz.x === 0 && cz.y === 0, "kinagyítva sem lóghat ki a bal-felső sarkon");
cz = M.clampZ({ k: 2, x: -5000, y: -5000 }, D, FRAME); ok(near(cz.x, D.w - D.w * 2, 1e-9) && near(cz.y, D.h - D.h * 2, 1e-9), "kinagyítva a jobb-alsó sarkon megáll");
cz = M.clampZ({ k: 0.5, x: 0, y: 0 }, D, FRAME); ok(near(cz.x, D.w * 0.25, 1e-9) && near(cz.y, D.h * 0.25, 1e-9), "ha a keret kisebb a nézetnél, középre kerül");
cz = M.clampZ({ k: EU.k, x: 1e6, y: 1e6 }, D, WB); ok(cz.x < 1e6 && cz.y < 1e6 && -cz.x / cz.k >= WB.x0 - 1e-6, "Európa-nézetben a világ határán túl nem húzható");
cz = M.clampZ({ k: EU.k, x: EU.x, y: EU.y }, D, WB); ok(near(cz.x, EU.x, 1e-6) && near(cz.y, EU.y, 1e-6), "az Európa-nézet a határon belül van, nem mozdul");

// --- a hálózati adatfájlok (scripts/build_grid.py kimenete)
const gs = { window: {} }; gs.globalThis = gs; vm.createContext(gs);
vm.runInContext(fs.readFileSync(path.join(root, "assets/gfgrid-hu.js"), "utf8"), gs);
vm.runInContext(fs.readFileSync(path.join(root, "assets/gfgrid-eu.js"), "utf8"), gs);
const GH = gs.window.GFGridDataHU, GE = gs.window.GFGridDataEU, KEYS = M.GRID_CLASSES.map(c => c.k);
ok(GH && GE, "mindkét hálózati adatfájl betöltődik");
ok(GH.levels.every(l => KEYS.indexOf(l.k) >= 0 && /^M-?\d/.test(l.d)), "a magyar rétegek ismert osztályúak, útvonalak");
ok(["400", "220"].every(k => GH.levels.some(l => l.k === k && l.d.length > 2000)) && GH.levels.some(l => l.k === "110" && l.d.length > 5000), "Magyarországon van 400, 220 és 110 kV-os vezeték");
ok(GH.lines.length > 300 && GH.lines.some(l => l.s === "entsoe") && GH.lines.some(l => l.s === "osm") && GH.lines.every(l => KEYS.indexOf(l.k) >= 0 && /^M-?\d/.test(l.d)), "a vezetékenkénti adat az ENTSO-E térképből és az OSM-ből is megvan");
ok(GE.levels.some(l => l.k === "750") && GE.levels.some(l => l.k === "400") && GE.levels.every(l => KEYS.indexOf(l.k) >= 0), "Európában is vannak szintek");
ok(/OpenStreetMap/.test(GH.src) && /ENTSO-E/.test(GH.src), "a forrásmegjelölés (OSM, ENTSO-E) az adatban van");
ok(["HU", "AT", "DE", "FR", "RO", "UA", "ES", "PL"].every(k => GE.countries[k] && /^M/.test(GE.countries[k].d)), "az európai országalakok megvannak");
ok(GE.countries.HU.lx != null && GE.countries.DE.lx != null && GE.countries.LU.lx == null, "a feliratok: nagyoknak van, a törpéknek nincs");
// a hálózat és az erőművek vetülete egymásra illik: a Paksi Atomerőmű 400 kV-os vezetékcsomópontja közelében van
const pts = (d) => (d.match(/-?\d+\.?\d*\s-?\d+\.?\d*/g) || []).map(t => t.split(" ").map(Number));
const p400 = pts(GH.levels.filter(l => l.k === "400")[0].d), paks = M.project(46.5707, 18.8537, D);
const dmin = Math.min.apply(null, p400.map(q => Math.hypot(q[0] - paks[0], q[1] - paks[1])));
ok(dmin < 16, "a 400 kV-os hálózat Paks közelében halad (az ENTSO-E térkép rajza kb. 5–7 km pontos) (" + dmin.toFixed(1) + " nézetpont ≈ " + (dmin / D.s).toFixed(1) + " km)");
const subPaks = GH.subs.filter(q => /Paks/.test(q[3]))[0]; ok(subPaks && Math.hypot(subPaks[0] - paks[0], subPaks[1] - paks[1]) < 15, "a paksi alállomás az erőmű mellett van");
const allHU = GH.levels.reduce((a, l) => a.concat(pts(l.d)), []);
ok(allHU.every(q => q[0] > -5 && q[0] < D.w + 5 && q[1] > -5 && q[1] < D.h + 5), "a magyar rétegek a nézetablakon belül maradnak");

// --- a vetítés inverze (egérmutató -> földrajzi hely): körbejárás pontos
REF.forEach(r => { const p = M.project(r[1], r[2], D), q = M.unproject(p[0], p[1], D); ok(near(q[0], r[1], 1e-6) && near(q[1], r[2], 1e-6), `${r[0]}: vetítés és inverze egyezik (${q.map(v => v.toFixed(6))})`); });
{ const q = M.unproject(D.w / 2, D.h / 2, D); ok(q[0] > 46 && q[0] < 48.5 && q[1] > 18 && q[1] < 21, "a térkép közepe az országra esik"); }
{ const a = M.project(47.0, 19.0, D), b = M.project(47.0, 20.0, D); ok(near(Math.hypot(a[0] - b[0], a[1] - b[1]) / D.s, 76, 3), "1° hosszúság 47° szélességen ≈ 76 km"); }

// --- szakaszindex: a legközelebbi vezetékszakasz megtalálása
{
  const lines = [{ pts: [[0, 0], [100, 0]] }, { pts: [[50, 50], [50, 120], [200, 120]] }, { pts: [[300, 300], [310, 300]] }];
  const idx = M.buildSegIndex(lines, 24);
  let h = M.nearestSeg(idx, 40, 3, 6); ok(h && h.li === 0 && near(h.d, 3, 1e-9), "a vízszintes szakasz 3 egységre találat");
  h = M.nearestSeg(idx, 40, 30, 6); ok(h === null, "6 egységen belül nincs szakasz: nincs találat");
  h = M.nearestSeg(idx, 48, 80, 5); ok(h && h.li === 1 && near(h.d, 2, 1e-9), "a töréspontos vonal függőleges szakasza");
  h = M.nearestSeg(idx, 120, 118, 5); ok(h && h.li === 1 && near(h.d, 2, 1e-9), "a töréspontos vonal vízszintes szakasza (másik rácscellában)");
  h = M.nearestSeg(idx, 102, 0, 5); ok(h && h.li === 0 && near(h.d, 2, 1e-9), "a vég után a végponthoz mért távolság (nem a végtelen egyeneshez)");
  h = M.nearestSeg(idx, 25, 2, 10); ok(h && h.li === 0, "a rácscellák határán is megtalálja");
  ok(near(M.polyKm([[0, 0], [30, 40]], 10), 5, 1e-9), "polyKm: 50 nézetpont / 10 nézetpont/km = 5 km");
  // a valódi hálózati adaton: Paks alállomás közelében van 400 kV-os vezeték
  const ln = GH.lines.map(l => { const m = l.d.replace(/[ML]/g, " ").trim().split(/\s+/).map(Number), pp = []; for (let i = 0; i + 1 < m.length; i += 2) pp.push([m[i], m[i + 1]]); return { k: l.k, pts: pp }; });
  const ix = M.buildSegIndex(ln, 24), pk = GH.subs.filter(q => /Paks/.test(q[3]))[0], hit = M.nearestSeg(ix, pk[0], pk[1], 12);
  ok(hit && ln[hit.li].k === "400", "a paksi alállomás mellett 400 kV-os vezeték van a mutatóadatban");
  ok(GH.lines.length > 300 && GH.lines.every(l => l.k && l.v && l.d && typeof l.l === "number"), "a vezetékenkénti adat teljes (osztály, feszültség, útvonal, hossz)");
  const ids = GH.lines.filter(l => l.o && l.o !== "HU"); ok(ids.length > 30 && ids.every(l => /^[A-Z]{2}$/.test(l.o)), "a határkeresztezőknél ország van megadva");
}
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
