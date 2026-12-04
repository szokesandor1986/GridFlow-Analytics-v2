// Az OVF Aszálymonitoring számítási rétegének tesztje (assets/gfovf.js), böngésző nélkül.  Futtatás: node tests/test_gfovf.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const ctx = { console, module: undefined }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", "gfovf.js"), "utf8"), ctx);
const O = ctx.GFOvf; let fail = 0;
const ok = (c, m) => { console.log((c ? "  ok   " : "  HIBA ") + m); if (!c) fail++; };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-9);

const main = {
  variables: [
    { key: "air_temp", label: "Levegőhőmérséklet", varid: 1, unit: "°C", kind: "mért", minfreq: "hourly" },
    { key: "soil_moist_45", label: "Talajnedvesség 45 cm", varid: 11, unit: "V/V %", kind: "mért", level_cm: 45, minfreq: "hourly" },
    { key: "soil_moist_10", label: "Talajnedvesség 10 cm", varid: 8, unit: "V/V %", kind: "mért", level_cm: 10, minfreq: "hourly" },
    { key: "soil_temp_10", label: "Talajhőmérséklet 10 cm", varid: 2, unit: "°C", kind: "mért", level_cm: 10, minfreq: "hourly" },
    { key: "drought_index", label: "Aszályindex", varid: 16, unit: null, kind: "számított", minfreq: "daily" },
    { key: "deficit_80", label: "Vízhiány 80 cm", varid: 18, unit: "mm", kind: "számított", level_cm: 80, minfreq: "daily" },
    { key: "deficit_35", label: "Vízhiány 35 cm", varid: 17, unit: "mm", kind: "számított", level_cm: 35, minfreq: "daily" },
    { key: "precip", label: "Csapadék", varid: 15, unit: "mm", kind: "mért", minfreq: "hourly" },
    { key: "uj_valtozo", label: "Új", varid: 99, unit: "x", kind: "mért", minfreq: "hourly" }
  ],
  stations: [{ i: 0, id: "A", name: "Ádánd", last_hour_utc: "2026-12-03T20:00:00Z" }, { i: 1, id: "B", name: "Gyula", last_hour_utc: "2026-12-03T10:00:00Z" },
             { i: 2, id: "C", name: "Régi", last_hour_utc: "2026-11-30T10:00:00Z" }, { i: 3, id: "D", name: "Üres", last_hour_utc: null }],
  latest: {
    soil_moist_10: [["2026-12-03T20:00:00Z", 30.5], ["2026-12-03T10:00:00Z", 0], null, null],
    drought_index: [["2026-12-03T00:00:00Z", 0.5], ["2026-12-03T00:00:00Z", 0.9], null, null]
  },
  daily: {
    dates: ["2026-12-01", "2026-12-02", "2026-12-03"],
    precip: [[1, 0, null, null], [2, null, null, null], [null, 4, null, null]],
    drought_index: [[0.5, 0.7, 0.9, null], [0.6, 0.8, null, null], [null, null, null, null]]
  }
};

console.log("[paraméterek dinamikusan]");
const g = O.groups(main);
ok(g.moist.map(v => v.level_cm).join() === "10,45", "talajnedvesség mélység szerint rendezve: " + g.moist.map(v => v.key));
ok(g.temp.length === 1 && g.air.key === "air_temp" && g.drought.key === "drought_index" && g.precip.key === "precip", "levegő, aszályindex, csapadék, hőmérséklet felismerve");
ok(g.deficit.map(v => v.level_cm).join() === "35,80", "vízhiány 35 és 80 cm sorrendben");
ok(g.other.length === 1 && g.other[0].key === "uj_valtozo", "az ismeretlen kulcsú paraméter nem vész el (other)");
ok(O.unitOf(g.drought) === "" && O.unitOf(g.air) === "°C", "a hiányzó mértékegység üres szöveg (nem „null”)");

console.log("[frissesség]");
const ref = Date.parse("2026-12-03T21:00:00Z");
ok(O.isSummer(new Date("2026-07-01T10:00:00Z")) && !O.isSummer(new Date("2026-12-03T10:00:00Z")), "nyár: április–szeptember (budapesti idő szerint)");
ok(O.isSummer(new Date("2026-03-31T23:30:00Z")) === true && O.isSummer(new Date("2026-09-30T22:30:00Z")) === false, "a hónaphatár helyi idő szerint dől el");
ok(O.normalLagH(new Date("2026-07-01T10:00:00Z")) === 4 && O.normalLagH(new Date("2026-12-03T10:00:00Z")) === 8, "rendes késés: nyáron 4, télen 8 óra");
const f = main.stations.map(s => O.freshness(s, ref));
ok(f[0].state === "fresh" && near(f[0].ageH, 1), "1 órás: friss (télen 8 óráig rendes)");
ok(f[1].state === "fresh" && near(f[1].ageH, 11) === true ? false : f[1].state === "late", "11 órás télen: késik (8 óra fölött)");
ok(f[2].state === "old" && f[3].state === "none" && f[3].ageH === null, "3 napos: régi; nincs mérés: nincs adat (nem „friss”)");
ok(O.freshness({ last_hour_utc: "2026-07-03T15:00:00Z" }, Date.parse("2026-07-03T21:00:00Z")).state === "late" && O.freshness({ last_hour_utc: "2026-12-03T15:00:00Z" }, Date.parse("2026-12-03T21:00:00Z")).state === "fresh", "ugyanaz a 6 órás késés nyáron késés, télen még rendes");

console.log("[állomásadatok]");
const rows = O.stationRows(main, 1);
const m10 = rows.find(r => r.key === "soil_moist_10");
ok(m10.has && m10.value === 0 && m10.unit === "V/V %", "a mért 0 érték érvényes érték (has=true)");
ok(!rows.find(r => r.key === "air_temp").has && rows.find(r => r.key === "air_temp").value === null, "ami nincs a latest-ben, az nincs (has=false, érték null)");
ok(rows.length === main.variables.length && rows.find(r => r.key === "drought_index").kind === "számított", "minden paraméter sor + mért/számított jelölés");
const rg = O.range(main, "soil_moist_10");
ok(rg.lo === 0 && rg.hi === 30.5 && rg.n === 2, "értéktartomány csak a tényleges értékekből");
ok(O.range(main, "air_temp").n === 0 && O.range(main, "air_temp").lo === null, "nincs érték: üres tartomány");
ok(O.bucket(0, 0, 30.5, 5) === 0 && O.bucket(30.5, 0, 30.5, 5) === 4 && O.bucket(15, 0, 30, 5) === 2, "színsáv: alsó, felső határ és közép");
ok(O.bucket(null, 0, 1, 5) === null && O.bucket(5, 5, 5, 5) === 2 && O.bucket(NaN, 0, 1, 5) === null, "hiányzó érték nincs sávban; egyforma értékek a középső sávban");
const rk = O.rank(main, "drought_index", true);
ok(rk.length === 2 && rk[0].name === "Gyula" && rk[1].name === "Ádánd", "rangsor csökkenő; az érték nélküli állomások kimaradnak");

console.log("[idősorok]");
const ds = O.dailySeries(main, "drought_index", 0);
ok(ds.values.join() === "0.5,0.6," && ds.values[2] === null, "napi sor: a hiányzó nap null");
ok(O.dailySeries(main, "nincs_ilyen", 0) === null, "ismeretlen kulcs: null");
const ws = O.windowSum(O.dailySeries(main, "precip", 0), 3, 0.5);
ok(ws.sum === 3 && ws.known === 2 && ws.of === 3, "csapadékösszeg: a hiányzó napot kihagyja (nem nulla), a lefedettséget közli");
ok(O.windowSum(O.dailySeries(main, "precip", 2), 3, 0.5).sum === null, "csupa hiányzó nap: nincs összeg (nem 0 mm)");
ok(O.windowSum(O.dailySeries(main, "precip", 0), 3, 0.9).sum === null, "kevés ismert nap (2/3 < 90%): nincs összeg");
const oras = { series: { air_temp: { "0": [[100, 1.5], [160, null], [220, 2.5]] } } };
const hs = O.hourlySeries(oras, "air_temp", 0);
ok(hs.t[1] === 160 * 60000 && hs.values[1] === null && hs.values[2] === 2.5, "óránkénti sor: perc -> ezredmásodperc, a null megmarad");
ok(O.hourlySeries(oras, "air_temp", 5) === null, "adatnélküli állomás: null");
const nd = O.nationalDaily(main, "drought_index", 2);
ok(near(nd.mean[0], 0.7) && nd.median[0] === 0.7 && nd.n[0] === 3, "országos átlag/medián az állomásokból: n=3");
ok(nd.mean[1] === 0.7 && nd.n[1] === 2 && nd.mean[2] === null && nd.n[2] === 0, "két állomás elég (minN=2); nulla állomásnál nincs érték");
ok(O.nationalDaily(main, "drought_index", 3).mean[1] === null, "minN felett nincs összesítés: null, nem a kevés állomás átlaga");

console.log("[statisztika]");
const xs = [], ys = [], ns = []; for (let i = 0; i < 40; i++) { xs.push(i); ys.push(2 * i + 1); ns.push(i % 2 ? i : -i); }
const pr = O.pearson(xs, ys);
ok(pr.n === 40 && near(pr.r, 1, 1e-12), "tökéletes lineáris kapcsolat: r = 1");
ok(near(O.pearson(xs, ys.map(v => -v)).r, -1, 1e-12), "fordított: r = −1");
ok(O.pearson(xs.slice(0, 10), ys.slice(0, 10)).r === null && O.pearson(xs.slice(0, 10), ys.slice(0, 10)).n === 10, "kevés közös pontnál (10 < 30) nincs r, az n látszik");
ok(O.pearson(xs, xs.map(() => 5)).r === null, "nulla szórás: nincs r (nem 0 és nem NaN)");
ok(O.pearson([1, null, 3, 4], [2, 5, null, 8], 2).n === 2, "csak a mindkét oldalon érvényes párok számítanak");
const days = [], v = []; for (let i = 0; i < 60; i++) { const d = new Date(Date.UTC(2026, 0, 1 + i)); days.push(d.toISOString().slice(0, 10)); v.push(i < 31 ? 10 : 20); }
const an = O.removeMonthMean(days, v);
ok(an.slice(0, 59).every(x => x != null && Math.abs(x) < 1e-12) && an.length === 60 && an[59] === null, "hónapátlag levonása: két állandó hónap eltérése nulla; az 1 értékű március nem kap korrekciót");
ok(O.removeMonthMean(["2026-01-01", "2026-01-02"], [1, 2]).every(x => x === null), "kevés értékű hónap nem kap korrekciót (null)");
const j = O.joinDaily(["a", "b", "c"], [1, null, 3], ["b", "c", "d"], [5, 6, 7]);
ok(j.length === 1 && j[0].day === "c" && j[0].x === 3 && j[0].y === 6, "közös napok: csak ahol mindkét oldal érvényes");
const hd = O.histDaily({ keys: ["d1", "d2", "d3"], h: [24, 24, 24], series: { load: { avg: [5000, 5100, null], n: [24, 12, 24] } } }, "load");
ok(hd.values[0] === 5000 && hd.values[1] === null && hd.values[2] === null, "ENTSO-E napi érték: 12 órás nap és null nem számít");
ok(O.histDaily({ keys: [], series: {} }, "wind") === null, "hiányzó sorozat: null");
const cv = O.cover(["a", "b", "c", "d"], [null, 1, 2, null]);
ok(cv.first === "b" && cv.last === "c" && cv.n === 2, "lefedettség: első, utolsó, darabszám");
const ex = O.extremeDays([26, 27, 10, null, 24], [7000, 7200, 5000, 9999, 5100], 25, "ge");
ok(ex.n === 2 && ex.nRest === 2 && ex.median === 7100 && ex.medianRest === 5050 && ex.max === 7200, "extrém napok (≥25): n, medián és a többi nap mediánja; a hiányzó hőmérsékletű nap kimarad");
ok(O.extremeDays([1, 2], [1, 2], 25, "ge").median === null && O.extremeDays([1, 2], [1, 2], 25, "ge").n === 0, "nincs ilyen nap: n=0, medián null");
ok(O.extremeDays([-3, 4], [9, 1], 0, "le").n === 1, "fagyos nap (≤0)");

console.log(fail ? "\nHIBA: " + fail : "\nMINDEN TESZT ÁTMENT");
process.exit(fail ? 1 : 0);
