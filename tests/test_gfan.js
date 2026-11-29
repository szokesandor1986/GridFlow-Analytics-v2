// Az elemzések számító rétege: éves összesítés, import-részarány, percentilis, fordulópont (futtatás: node tests/test_gfan.js)
const fs = require("fs"), vm = require("vm");
const ctx = { window: {} }; ctx.window.window = ctx.window; ctx.globalThis = ctx.window; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + "/../assets/gfan.js", "utf8"), ctx);
const A = ctx.window.GFAn;
let bad = 0;
const ok = (c, m) => { console.log((c ? "  ok   " : "  HIBA ") + m); if (!c) bad++; };
const near = (a, b, e, m) => ok(Math.abs(a - b) <= e, m + " (" + a + " ≈ " + b + ")");
const gen = (o) => Object.assign({ nuclear: 100, gas: 50, coal: 10, solar: 0, wind: 5, bio: 5, hydro: 1, other: 4 }, o);
const mk = (o) => Object.assign({ partial: false, gen: gen({}), load_gwh: 300, imp_gwh: 30 }, o);
const H = { months: {
  "2020-01": mk(), "2020-02": mk(), "2020-03": mk({ gen: gen({ solar: null }) }),     // 2020: egy hónap hiányos termelés
  "2021-01": mk({ gen: gen({ solar: 100, coal: 5 }) }), "2021-02": mk({ gen: gen({ solar: 100, coal: 5 }), imp_gwh: null }),
  "2021-03": mk({ partial: true }),
} };
ok(A.months(H).length === 6 && A.months(H)[0].k === "2020-01" && A.months(H)[0].mo === 1, "hónapok rendezve, év és hónap kiolvasva");
ok(A.through(H) === "2021-02", "az adatok állása az utolsó lezárt hónap");
ok(A.genTotal(H.months["2020-03"]) === null, "hiányzó csoportnál nincs összeg (nem nulla)");
const Y = A.yearly(H, { from: 2020 });
ok(Y.length === 2 && Y[0].n === 2 && !Y[0].complete, "2020: két használható hónap, nem teljes év");
near(Y[0].total, 2 * 175, 1e-9, "2020 termelés összege");
near(Y[1].share.solar, 100 * 200 / (2 * (100 + 50 + 5 + 100 + 5 + 5 + 1 + 4)), 1e-9, "2021 napenergia-részarány");
ok(Y[1].nImp === 1 && Math.abs(Y[1].impShare - 10) < 1e-9, "a hiányzó importú hónap nem számít az import-részarányba");
ok(A.crossYear(Y, "solar", "coal") === 2021, "fordulópont: a nap 2021-ben előzi meg a szenet");
ok(A.crossYear(Y, "coal", "nuclear") === null, "nincs fordulópont, ha nincs ilyen év");
near(A.pct([1, 2, 3, 4, 5], 0.5), 3, 1e-9, "medián");
near(A.pct([1, 2, 3, 4], 0.99), 3.97, 1e-9, "99. percentilis lineáris interpolációval");
ok(A.pct([null, undefined], 0.5) === null, "csupa hiányzó érték: nincs percentilis");
const full = { months: {} };
for (let m = 1; m <= 12; m++) full.months["2025-" + String(m).padStart(2, "0")] = mk();
const L = A.last12(full);
ok(L && L.from === "2025-01" && L.to === "2025-12" && Math.abs(L.share - 10) < 1e-9, "utolsó 12 hónap import-részaránya = Σ import / Σ fogyasztás");
delete full.months["2025-06"];
ok(A.last12(full) === null, "hiányzó hónap: nincs 12 hónapos érték");
const roll = A.rolling(A.months({ months: Object.assign({}, { "2025-01": mk() }) }));
ok(roll[0] === null, "gördülő átlag: kevés hónapnál nincs érték");
const rb = A.rampByYear({ keys: ["2024-01-01", "2024-01-02", "2025-01-01"], series: { ramp_eve: { avg: [100, 300, null] } } });
ok(rb.length === 1 && rb[0].y === 2024 && rb[0].p50 === 200 && rb[0].max === 300, "napi rámpa-statisztika évenként (hiányzó nap kimarad)");
const sm = A.sameMonth({ months: { "2020-06": mk({ ramp_p99: 280 }), "2021-06": mk({ ramp_p99: null }), "2021-07": mk({ ramp_p99: 5 }) } }, 6, (m) => m.ramp_p99);
ok(sm.length === 1 && sm[0].y === 2020, "azonos hónap összevetése: a hiányzó érték kimarad");
const sa = A.summerAvg({ months: { "2020-05": mk({ ramp_p99: 300 }), "2020-06": mk({ ramp_p99: 320 }), "2020-07": mk({ ramp_p99: 300 }), "2020-08": mk({ ramp_p99: 324 }), "2021-05": mk({ ramp_p99: 1 }), "2021-06": mk({ ramp_p99: 1 }), "2021-07": mk({ ramp_p99: null }), "2021-08": mk({ ramp_p99: 1 }) } }, "ramp_p99");
ok(sa.length === 1 && sa[0].y === 2020 && Math.abs(sa[0].v - 311) < 1e-9, "nyári átlag: csak a négy hónapos év számít (hiányzó hónapnál nincs érték)");
// ---- nap és szél: penetráció, komplementaritás
near(A.shareOfLoad({ gen: { solar: 50 }, load: 400 }, "solar"), 12.5, 1e-9, "a nap éves aránya a fogyasztáshoz");
ok(A.shareOfLoad({ gen: { solar: null }, load: 400 }, "solar") === null && A.shareOfLoad({ gen: { solar: 5 }, load: 0 }, "solar") === null, "hiányzó termelés vagy nulla fogyasztás: nincs arány");
const lin = Array.from({ length: 20 }, (_, i) => i);
near(A.pearson(lin, lin.map((v) => 2 * v + 1)), 1, 1e-12, "Pearson: egyenes arány");
near(A.pearson(lin, lin.map((v) => -v)), -1, 1e-12, "Pearson: fordított arány");
ok(A.pearson([1, 2, 3], [1, 2, 3]) === null, "Pearson: kevés pár esetén nincs érték");
ok(A.pearson(lin, lin.map((v) => 5)) === null, "Pearson: állandó sornál nincs érték");
const ma = A.movAvg(lin, 5); ok(ma[0] === null && ma[1] === null && Math.abs(ma[5] - 5) < 1e-12 && ma[19] === null, "mozgóátlag: a szélén nincs érték");
const gap = lin.slice(); gap[5] = null; gap[6] = null; gap[7] = null; ok(A.movAvg(gap, 5)[6] === null, "mozgóátlag: túl sok hiányzó érték esetén nincs érték");
const keys = [], sol = [], wnd = [];
for (let i = 0; i < 730; i++) { const d = new Date(Date.UTC(2024, 0, 1 + i)); keys.push(d.toISOString().slice(0, 10)); const ph = 2 * Math.PI * i / 365; sol.push(500 + 400 * Math.sin(ph - 1.5) + ((i * 7) % 13) * 4); wnd.push(300 - 150 * Math.sin(ph - 1.5) + ((i * 11) % 17) * 4); }
const cp = A.complement(keys, sol, wnd);
ok(cp.ok && cp.rSeason < -0.95, "komplementaritás: az ellentétes évszakos menet erős negatív havi korreláció (" + cp.rSeason + ")");
ok(Math.abs(cp.rDaily) < 0.5, "komplementaritás: a napi eltérések az évszak kivonása után nem követik az évszakos menetet (" + cp.rDaily + ")");
ok(A.complement(keys.slice(0, 40), sol.slice(0, 40), wnd.slice(0, 40)).ok === false, "komplementaritás: 90 napnál rövidebb adatból nincs érték");
const base = Array.from({ length: 400 }, (_, i) => Math.sin(i * 0.7) * 100 + 500), inv = base.map((v) => 1000 - v);
const cm = A.complement(Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10)), base, inv);
ok(cm.ok && cm.rDaily < -0.99 && cm.smooth > 0.99, "pontosan ellentétes sorok: napi korreláció −1, a simítás ≈ 1 (" + cm.rDaily + ", " + cm.smooth + ")");
const same = A.complement(Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10)), base, base);
ok(same.ok && same.rDaily > 0.99 && Math.abs(same.smooth) < 1e-9, "azonos sorok: korreláció +1, nincs simítás");
const tiny = A.complement(Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10)), base, base.map((v) => v * 0.001));
ok(tiny.ok && Math.abs(tiny.smooth) < 0.01, "ha az egyik sor elhanyagolható, a simítás mechanikusan nulla közeli");
near(A.invShare([30, null, 10, 5], [100, 100, 0, 50])[0], 30, 1e-12, "inverteres arány = nap+szél / összes közölt termelés");
const sh = A.invShare([30, null, 10, 5], [100, 100, 0, 50]); ok(sh[1] === null && sh[2] === null && Math.abs(sh[3] - 10) < 1e-12, "hiányzó érték vagy nulla termelés: nincs arány");
const t0 = Date.UTC(2025, 5, 15, 10) / 1000, ks = [t0, t0 + 3600, t0 + 7200, Date.UTC(2026, 0, 1, 12) / 1000];
const by = A.shareByYear(ks, [20, 55, 75, 40], [30, 50, 70]);
ok(by.length === 2 && by[0].y === 2025 && by[0].max === 75 && by[0].maxAt === t0 + 7200 && by[0].over[50] === 2 && by[0].over[70] === 1 && by[0].n === 3, "évenkénti statisztika: maximum, időpont, küszöb feletti órák");
ok(by[1].y === 2026 && by[1].over[30] === 1, "évenkénti statisztika: másik év külön");
const bm = A.shareByMonth(ks, [20, 55, 75, 40]); ok(bm.length === 2 && bm[0].k === "2025-06" && bm[0].max === 75, "havi maximum a helyi hónap szerint");
const bn = A.binBy([5, 5, 15, 95, null], [10, 20, 30, 40, 50], 10, 2);
ok(bn.length === 10 && bn[0].n === 2 && bn[0].p50 === 15 && bn[1].p50 === null && bn[9].p50 === null, "sávozás: a kevés órás sáv nem kap értéket");
console.log(bad ? bad + " HIBA" : "MINDEN OK"); process.exit(bad ? 1 : 0);
