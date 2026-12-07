// A költségsorrend-szimulátor (assets/gfmerit.js) tiszta részeinek tesztje.
// Futtatás: node tests/test_gfmerit.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl }; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfmerit.js"), "utf8"), ctx);
const M = ctx.GFMerit, html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
let n = 0, fail = 0;
function ok(c, m) { n++; if (!c) { fail++; console.log("  HIBA " + m); } }
const near = (a, b, e) => Math.abs(a - b) <= (e || 0.01);
const cfg = (o) => Object.assign({ inst: null, solarPct: 30, windPct: 30, gas: 35, co2: 70, imp: 100 }, o || {});

console.log("[határköltség]");
const A = M.ASSUME;
ok(near(M.cost(A.nuclear, 35, 70).total, 12), "atom: csak üzemeltetési költség (12 €/MWh)");
const cc = M.cost(A.ccgt, 35, 70);
ok(near(cc.fuel, 35 / 0.55) && near(cc.co2, 0.202 / 0.55 * 70) && near(cc.total, 35 / 0.55 + 0.202 / 0.55 * 70 + 3), "kombinált ciklus: gázár/η + (kibocsátás/η)·CO₂-ár + üzemeltetés = " + cc.total.toFixed(1));
const pk = M.cost(A.peaker, 35, 70);
ok(pk.total > cc.total && near(pk.total, 35 / 0.38 + 0.202 / 0.38 * 70 + 3), "a kisebb hatásfokú gáz drágább");
const cl = M.cost(A.coal, 35, 70);
ok(near(cl.fuel, 6 / 0.35) && near(cl.co2, 0.364 / 0.35 * 70) && near(cl.total, 6 / 0.35 + 0.364 / 0.35 * 70 + 3), "lignit: a saját üzemanyag-ár, nem a gázár (" + cl.total.toFixed(1) + ")");
ok(M.cost(A.ccgt, 35, 0).co2 === 0 && M.cost(A.ccgt, 35, 150).total > M.cost(A.ccgt, 35, 0).total, "CO₂-ár nélkül nincs kvótaköltség, a magasabb ár drágít");
ok(M.cost(A.ccgt, 80, 70).total > M.cost(A.ccgt, 35, 70).total, "a gázár növeli a gáz határköltségét");
ok(M.cost(A.coal, 80, 70).total === M.cost(A.coal, 35, 70).total, "a gázár nem hat a lignitre");

console.log("[tömbök]");
const B = M.blocks(cfg());
const by = (a, k) => a.filter(x => (x.key || x.b && x.b.key) === k)[0];
ok(B.length === 7 && B.every(b => b.mw >= 0 && isFinite(b.cost)), "hét termelői tömb, nem negatív teljesítmény, véges költség");
ok(near(by(B, "solar").mw, 8500 * 0.3, 1) && near(by(B, "wind").mw, 330 * 0.3, 1), "a nap és a szél a kihasználtság százalékával skálázódik");
ok(near(by(B, "ccgt").mw + by(B, "peaker").mw, 2900, 1), "a két gázblokk együtt a beépített gázteljesítmény");
ok(by(B, "import").cost === 100 && by(B, "import").parts.fixed, "az import ára a csúszkából jön");
ok(M.blocks(cfg({ inst: { nuclear: 1500, solar: 1000 } })).filter(b => b.key === "nuclear")[0].mw === 1500 && M.blocks(cfg({ inst: { wind: -5 } })).filter(b => b.key === "wind")[0].mw === M.DEFAULT_INST.wind * 0.3, "a megadott beépített teljesítmény érvényes, érvénytelen vagy hiányzó érték helyett az alapérték");
ok(by(M.blocks(cfg({ solarPct: 250 })), "solar").mw === 8500, "a kihasználtság 100%-nál megáll");

console.log("[fedezés és ár]");
const D = M.dispatch(B, 5500);
ok(D.marginal === "ccgt" && near(D.price, cc.total), "5500 MW, 30% nap/szél: az árat a kombinált ciklusú gáz állítja be");
ok(near(D.rows.reduce((s, r) => s + r.use, 0), 5500, 1e-6) && D.shortfall === 0, "a használt teljesítmények összege a fogyasztás, hiány nincs");
ok(D.rows.every((r, i) => i === 0 || D.rows[i - 1].cost <= r.cost + 1e-9), "a sorrend határköltség szerint növekvő");
ok(D.rows.every((r, i) => near(r.start, i ? D.rows[i - 1].start + D.rows[i - 1].mw : 0, 1e-6)), "a tömbök egymás után, hézag nélkül sorakoznak");
ok(D.rows.filter(r => r.partial).length === 1 && D.rows.filter(r => r.partial)[0].key === "ccgt", "pontosan egy tömb részleges: az árbeállító");
ok(near(D.freeMw, 8500 * 0.3 + 330 * 0.3, 1), "a nulla határköltségű termelés a nap és a szél");
const low = M.dispatch(M.blocks(cfg({ solarPct: 60 })), 2500);
ok(low.price === 0 && low.marginal === "solar" && /0 €\/MWh/.test(M.explain(low)), "ha a nap és a szél önmagában fedez: 0 €/MWh az ár");
const hi = M.dispatch(M.blocks(cfg({ solarPct: 0, windPct: 0 })), 7200);
ok(hi.marginal === "import" && hi.price === 100 && hi.rows.filter(r => r.key === "import")[0].use > 0, "téli estén, nap és szél nélkül az import állítja be az árat");
const short = M.dispatch([{ key: "a", name: "A", kind: "gas", mw: 1000, cost: 50, parts: {}, vre: false }], 1500);
ok(short.price === null && short.marginal === null && near(short.shortfall, 500) && /500 MW hiányzik/.test(M.explain(short)), "ha a kínálat kevés: nincs ár, a hiány megnevezve");
const none = M.dispatch(B, 0);
ok(none.price === null && /nulla/.test(M.explain(none)), "nulla fogyasztásnál nincs ár");
let prev = -1, mono = true; for (let d = 2500; d <= 8500; d += 100) { const r = M.dispatch(B, d); if (r.price != null) { if (r.price < prev - 1e-9) mono = false; prev = r.price; } }
ok(mono, "a fogyasztás növelésével az ár nem csökken");
let more = true; for (let c = 0; c < 150; c += 10) { const a = M.dispatch(M.blocks(cfg({ co2: c })), 6000), b = M.dispatch(M.blocks(cfg({ co2: c + 10 })), 6000); if (a.price != null && b.price != null && b.price < a.price - 1e-9) more = false; }
ok(more, "a CO₂-ár növelése nem csökkentheti az árat");
ok(M.dispatch(M.blocks(cfg({ windPct: 80 })), 5500).price <= D.price + 1e-9, "több szél nem emeli az árat (merit order-hatás)");

console.log("[kiinduló érték az élő adatból]");
const m = { load: 5437, gen: [{ key: "solar", mw: 1286, installed: 8500 }, { key: "wind", mw: 227, installed: 330 }] };
const d = M.defaults(m, null);
ok(d.demand === 5400 && d.solarPct === 15 && d.windPct === 69 && d.live === true, "fogyasztás 100 MW-ra kerekítve, a nap/szél a mért termelés és a beépített hányadosa");
const d0 = M.defaults(null, null);
ok(d0.live === false && d0.demand === 5500 && d0.gas === 35 && d0.co2 === 70, "adat nélkül alapértékek, nem élőként jelölve");
ok(M.defaults({ load: 20000, gen: [] }, null).demand === 8500 && M.defaults({ load: 100, gen: [] }, null).demand === 2500, "a kiinduló fogyasztás a csúszka tartományán belül marad");
ok(M.defaults({ load: 5000, gen: [{ key: "wind", mw: null, installed: 330 }] }, null).windPct === 30, "nem közölt termelésnél az alapérték marad (nem nulla)");

console.log("[HTML és bekötés]");
const h = M.html();
["demand", "solarPct", "windPct", "gas", "co2", "imp"].forEach(k => ok(new RegExp('id="mr_' + k + '" min="\\d+" max="\\d+"').test(h), k + ": van csúszka tartománnyal"));
ok((h.match(/<button type="button" data-p=/g) || []).length === M.PRESETS.length && /id="mrTab"/.test(h) && /role="img"/.test(h), "kész példák, táblázatnézet és szöveges alternatíva megvan");
ok(/nem előrejelzés/.test(h) && /HUPX/.test(h) && /feltevés/.test(h), "a modell korlátait és a feltevéseket kimondja");
ok(!/villamos áram|áramtermel|áramrendszer|áramot term/i.test(h + JSON.stringify(M.PRESETS)), "nincs „áram” az energia helyett");
ok(/<div id="meritHost"/.test(html) && /assets\/gfmerit\.js/.test(html) && /GFMerit\.mount/.test(html), "az index.html betölti és kirajzolja");
ok(/<section id="piac"[\s\S]*id="meritHost"[\s\S]*<\/section>/.test(html), "a szimulátor a Piac fejezetben áll");
ok(!/a\(z\)/.test(M.explain(M.dispatch(M.blocks({ inst: null, solarPct: 0, windPct: 50, gas: 35, co2: 70, imp: 100 }), 4300))), "a magyarázó mondatban nincs „a(z)” kitérő");
ok(M.blocks({ inst: null, solarPct: 50, windPct: 50, gas: 35, co2: 70, imp: 100 }).every(b => b.short && b.short.length <= 12), "minden tömbnek van rövid (ábracímke) neve");
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
