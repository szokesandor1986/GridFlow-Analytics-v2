// A Stresszradar számítási rétegének tesztje (assets/gfstress.js), böngésző nélkül.  Futtatás: node tests/test_gfstress.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const ctx = { console, module: undefined }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", "gfstress.js"), "utf8"), ctx);
const G = ctx.GFStress; let fail = 0;
const ok = (c, m) => { console.log((c ? "  ok   " : "  HIBA ") + m); if (!c) fail++; };
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const seq = (n) => Array.from({ length: n }, (_, i) => i + 1);          // 1..n

console.log("[percentilis]");
ok(G.percentile(seq(10), 5) === null, "kevés előzmény (<30 nap): nincs percentilis, nem találgatunk");
ok(near(G.percentile(seq(100), 101), 100), "minden korábbi nap kisebb: 100");
ok(near(G.percentile(seq(100), 0), 0), "minden korábbi nap nagyobb: 0");
ok(near(G.percentile(seq(100), 50), 49.5), "50 a 1..100-ban: (49 + 0,5)/100·100 = 49,5");
ok(G.percentile(seq(100), null) === null && G.percentile(seq(100), NaN) === null, "hiányzó érték: null");
ok(near(G.percentile(seq(100).concat([null, null]), 100.5), 100), "a hiányzó (null) napok nem számítanak bele a mintába");

console.log("[irány és állapot]");
ok(G.stressScore(90, "high") === 90 && G.stressScore(10, "low") === 90 && G.stressScore(null, "low") === null, "az alacsony érték feszesebb irányban megfordul");
ok(G.stateOf(null) === "nincs adat" && G.stateOf(50) === "szokásos" && G.stateOf(80) === "emelkedett" && G.stateOf(94.9) === "emelkedett" && G.stateOf(95) === "kiugró", "állapot-jelölések (80. és 95. percentilis)");
ok(near(G.quantile([1, 2, 3, 4, 5], 0.5), 3) && near(G.quantile([1, 2, 3, 4], 0.5), 2.5) && G.quantile([], 0.5) === null, "kvantilis");

console.log("[napi értékek és értékelés]");
const ind = G.INDICATORS.find((i) => i.id === "imb_vol_peak");
const dv = G.dailyValues(ind, { max: { series: { volume: [10, -3, null, 4] } }, min: { series: { volume: [-12, -9, null, null] } } });
ok(JSON.stringify(dv) === "[12,9,null,4]", "előjel nélküli csúcs: max(|max|, |min|), a hiány marad");
ok(G.dailyValues(ind, {}) === null, "nincs lekérdezés: null");
const a = G.INDICATORS.find((i) => i.id === "afrr_up");
const vals = seq(60).concat([null, null]);                                  // az utolsó két nap hiányzik
const e = G.evaluate(a, vals);
ok(e.idx === 59 && e.value === 60 && e.n === 59 && e.p > 99 && e.state === "kiugró", "az utolsó ismert nap értékelése, a hiányzó utáni napot nem találjuk ki");
ok(G.evaluate(a, [null, null]).state === "nincs adat" && G.evaluate(a, []).value === null && G.evaluate(a, null).state === "nincs adat", "nincs adat állapot");
ok(G.evaluate(a, seq(20)).state === "nincs adat" || G.evaluate(a, seq(20)).p === null, "kevés előzménynél nincs percentilis");
const low = G.INDICATORS.find((i) => i.id === "afrr_up_off");
const el = G.evaluate(low, seq(60).reverse(), 59);                          // az utolsó érték a legkisebb: alacsony ajánlat = feszes
ok(el.value === 1 && el.score > 99 && el.state === "kiugró", "alacsony ajánlott teljesítmény = feszes irány");
ok(G.evaluate(a, seq(60), 10).n === 10 && G.evaluate(a, seq(60), 10).p === null, "a vizsgált nap csak a korábbi napokhoz mérődik (10 előzmény: kevés)");

console.log("[percentilis-sor]");
const ps = G.percentileSeries(seq(40), "high");
ok(ps.length === 40 && ps[29] === null && ps[30] > 99 && ps[39] > 99, "az első 30 nap üres, utána a korábbiakhoz mért érték");
ok(G.percentileSeries([1, null, 3], "low").every((v) => v === null), "rövid sor: minden null");

console.log("[mutató-lista]");
const ids = G.INDICATORS.map((i) => i.id);
ok(new Set(ids).size === ids.length && G.INDICATORS.every((i) => i.cat && i.series && i.stat && (i.dir === "high" || i.dir === "low") && i.unit && i.label), "azonosítók egyediek, minden mező megvan");
ok(!G.INDICATORS.some((i) => /index|összetett|súly/i.test(i.label)), "nincs összetett index");

if (fail) { console.log("\n" + fail + " HIBA"); process.exit(1); } console.log("\nMINDEN OK");
