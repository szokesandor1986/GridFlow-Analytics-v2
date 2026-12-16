// A rendszerkép modelljének (assets/gfsystem.js) tesztje Node-ban: a pillanatkép órája, hiányzó adat ≠ nulla, egyenleg, vonalvastagság.
// Futtatás:  node tests/test_gfsystem.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl, isFinite };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfsystem.js"), "utf8"), ctx);
const S = ctx.GFSystem;
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log("  ok   " + m); };
const eq = (a, b, m) => { assert.strictEqual(a, b, m + " (" + a + " vs " + b + ")"); n++; console.log("  ok   " + m); };

const H = (i) => new Date(Date.UTC(2026, 11, 1, 0) + i * 3600e3).toISOString();
const N = 30, ts = Array.from({ length: N }, (_, i) => H(i));
const ser = (v, last) => ts.map((_, i) => (i > (last == null ? 25 : last) ? null : v));
function make() {
  return {
    hourly_ts: ts,
    load: { actual: ser(5000), forecast: ser(5100) },
    generation: { nuclear: ser(1500), gas: ser(1800), coal: ser(200), solar: ser(300), wind: ser(70), bio: ser(220), hydro: ser(17), other: ser(90) },
    installed_mw: { nuclear: 2000, gas: 3000 },
    flows: {
      SK: { phys_net: ser(100) }, AT: { phys_net: ser(200) }, RO: { phys_net: ser(-50) }, HR: { phys_net: ser(-30) }, RS: { phys_net: ser(20) }, SI: { phys_net: ser(10) },
      UA: { phys_net: ts.map(() => null) }
    },
    imbalance: { long: ser(60), short: ser(110) }, balancing: { afrr_up: ser(70), afrr_down: ser(5) },
    outages_tx: [{ start: H(0), end: H(40), planned: false, name: "x" }, { start: H(0), end: H(40), planned: true, name: "y" }]
  };
}
const now = Date.parse(H(25)) + 1000;

// ---- vonalvastagság és mozgási idő
ok(S.strokeWidth(null) === 0 && S.strokeWidth(0) === 0 && S.strokeWidth(-5) === 0, "nincs adat / nulla / negatív teljesítmény: nincs vonal");
ok(S.strokeWidth(10) < S.strokeWidth(100) && S.strokeWidth(100) < S.strokeWidth(1000), "a vonalvastagság monoton nő a teljesítménnyel");
eq(S.strokeWidth(1e6), 16, "a vonalvastagság legfeljebb 16 px");
ok(S.flowSeconds(1) <= 3.5 && S.flowSeconds(1e6) >= 0.5, "a mozgási idő 0,5 és 3,5 s között marad");
ok(S.flowSeconds(100) > S.flowSeconds(2000), "nagyobb teljesítmény gyorsabb mozgás");
eq(S.flowSeconds(null), 0, "nincs adat: nincs mozgás");

// ---- pillanatkép órája
let E = make();
eq(S.pickIdx(E, now), 25, "teljes adat esetén a legutóbbi közölt óra");
E = make(); E.flows.RS.phys_net[25] = null;
eq(S.pickIdx(E, now), 24, "ha egy közlő határ hiányzik a legutóbbi órán, az előző teljes órát választja");
E = make(); E.flows.RS.phys_net = ts.map((_, i) => (i < 18 ? 20 : null));
eq(S.pickIdx(E, now), 25, "ha a hiány több mint 6 órás, a legutóbbi órát használja (a hiányt jelzi)");
E = make(); E.generation.hydro[25] = null; E.generation.other[25] = null; E.generation.bio[25] = null; E.generation.wind[25] = null;
eq(S.pickIdx(E, now), 24, "5-nél kevesebb termelési csoport: a korábbi órát választja");
eq(S.pickIdx(null, now), -1, "nincs adat: -1");
eq(S.model({ E: { hourly_ts: [], load: { actual: [] }, generation: {} }, nowMs: now }), null, "üres adat: nincs modell");
E = make();
eq(S.pickIdx(E, Date.parse(H(10)) + 1000), 11, "a jövőbeli órát (több mint 1 órával a jelen után) nem választja");

// ---- modell: teljes eset
let m = S.model({ E: make(), nowMs: now });
eq(m.idx, 25, "a modell a 25. órát használja");
ok(m.genComplete && m.genN === 8, "mind a 8 termelési csoport közölt");
eq(m.genTotal, 1500 + 1800 + 200 + 300 + 70 + 220 + 17 + 90, "közölt termelés összege");
ok(Math.abs(m.gen.reduce((a, g) => a + g.share, 0) - 100) < 1e-9, "a részarányok összege 100 %");
eq(m.gen[0].installed, 2000, "a beépített teljesítmény átkerül a modellbe");
eq(m.gen[2].installed, null, "ismeretlen beépített teljesítmény: null, nem nulla");
eq(m.load, 5000, "fogyasztás");
eq(m.loadForecast, 5100, "day-ahead előrejelzés");
eq(m.net, 100 + 200 - 50 - 30 + 20 + 10, "nettó import = a közlő határok fizikai nettó áramlásának összege");
eq(m.imp, 330, "import összesen"); eq(m.exp, 80, "export összesen");
eq(m.netKnown, 6, "6 határ közölt");
ok(m.silent && m.silent.length === 1 && m.silent[0] === "Ukrajna", "az egész időszakban néma határ (Ukrajna) külön jelölt");
ok(!m.netComplete, "a nem közlő határ mellett részleges marad a nettó import");
eq(m.residual, null, "hat hiánytalan határ nem elég az országos mérleghez");
const withAll = make();
withAll.flows.UA.phys_net = ser(0);
const allBorders = S.model({ E: withAll, nowMs: now });
ok(allBorders.netComplete, "7/7 határ közölt, a közölt nulla érvényes");
eq(allBorders.residual, 5000 - allBorders.genTotal - allBorders.net, "mérleg csak 7/7 határ és 8/8 csoport mellett");
ok(m.imbalance && m.imbalance.long === 60 && m.imbalance.short === 110, "eltérési ár");
ok(m.afrr && m.afrr.up === 70 && m.afrr.down === 5, "aktivált aFRR");
eq(m.txCount, 2, "két aktív átviteli kiesés"); eq(m.txUnplanned, 1, "ebből egy nem tervezett");
eq(m.freq, null, "frekvencia nélkül a modellben null");

// ---- hiányzó adat nem nulla
E = make(); ["gas", "other", "hydro"].forEach((g) => { for (let i = 15; i <= 25; i++) E.generation[g][i] = null; });
m = S.model({ E, nowMs: now });
eq(m.idx, 25, "hiányzó termelési csoportok mellett is megvan a pillanatkép (≥ 5 csoport)");
ok(!m.genComplete && m.gen[1].mw === null && m.gen[1].share === null, "a hiányzó csoport értéke null, részaránya null (nem nulla)");
eq(m.residual, null, "hiányos termelésnél a nem közölt rész nem számolható");
E = make(); E.flows.RS.phys_net[25] = null; E.flows.RS.phys_net[24] = null; E.flows.RS.phys_net[23] = null; E.flows.RS.phys_net[22] = null; E.flows.RS.phys_net[21] = null; E.flows.RS.phys_net[20] = null; E.flows.RS.phys_net[19] = null; E.flows.RS.phys_net[18] = null;
m = S.model({ E, nowMs: now });
ok(!m.netComplete, "ha egy közlő határ hiányzik, a nettó import nem teljes");
eq(m.residual, null, "nem teljes nettó importnál a nem közölt rész nem számolható");
eq(m.borders.filter((b) => b.code === "RS")[0].net, null, "a hiányzó határ értéke null");

// ---- frekvencia
const F = { minute: { t0: H(25), step: 60, mean: [49.98, 50.01, null, 50.02] } };
m = S.model({ E: make(), F, nowMs: now });
ok(m.freq && Math.abs(m.freq.hz - 50.02) < 1e-9, "a frekvencia az utolsó közölt percátlag");
m = S.model({ E: make(), F: { minute: { t0: H(25), step: 60, mean: [null, null] } }, nowMs: now });
eq(m.freq, null, "csupa hiányzó frekvenciaértéknél null");

// ---- csak a data.json: határonkénti bontás nélkül (történeti tár tartaléka)
E = make(); E.flows = {};
const D = { hourly_ts: ts, net_import_mw: ts.map(() => 123), complete: ts.map(() => true) };
m = S.model({ E, D, nowMs: now });
ok(m.netOnly && m.net === 123 && !m.netComplete, "határonkénti adat nélkül az összesített nettó import jelenik meg (netOnly)");
D.complete[25] = false; m = S.model({ E, D, nowMs: now });
eq(m.net, null, "nem teljes órára az összesített nettó import nem használható");

// ---- szöveges sorok
m = S.model({ E: make(), nowMs: now });
const rows = S.textRows(m);
ok(rows.some((r) => r[0] === "Fogyasztás" && /5\s?000/.test(r[1])), "a szöveges sorokban szerepel a fogyasztás");
ok(rows.filter((r) => /fizikai nettó áramlás/.test(r[0])).length === 7, "mind a 7 határ szerepel");
ok(rows.some((r) => r[0].indexOf("Ukrajna") === 0 && r[1] === "nincs adat"), "a néma határ „nincs adat”");
ok(rows.some((r) => r[0] === "Tárolás" && /nincs/.test(r[1])), "telephelylista nélkül a tárolás: nincs adat (nem találunk ki értéket)");
const P = { plants: [{ kind: "storage", mw: 10 }, { kind: "storage", mw: 49.9 }, { kind: "storage", mw: null }, { kind: "solar", mw: 500 }] };
m = S.model({ E: make(), P, nowMs: now });
eq(m.storage.n, 2, "tárolás: csak a névleges teljesítménnyel bíró akkumulátoros telephelyek");
ok(Math.abs(m.storage.mw - 59.9) < 1e-9, "tárolás: a névleges teljesítmények összege");
ok(S.textRows(m).some((r) => r[0] === "Tárolás" && /2 akkumulátoros/.test(r[1]) && /nem mért/.test(r[1])), "a tárolás szövege kimondja, hogy a töltés nem mért");
// ---- teljesítmény-egyensúly a frekvenciából: ΔP = (50 − f) · K
const FQ = (hz) => ({ minute: { t0: H(25), step: 60, mean: [hz] } });
m = S.model({ E: make(), F: FQ(49.962), nowMs: now });
eq(m.balance.dir, "hiány", "50 Hz alatt hiány van");
eq(m.balance.mw, 570, "49,962 Hz ≈ 570 MW hiány (K = 15 000 MW/Hz, 10 MW-ra kerekítve)");
m = S.model({ E: make(), F: FQ(50.020), nowMs: now });
eq(m.balance.dir, "többlet", "50 Hz felett többlet van");
eq(S.balanceText(m), "többlet ≈ 300 MW", "szöveg: többlet ≈ 300 MW");
m = S.model({ E: make(), nowMs: now });
eq(m.balance, null, "frekvencia nélkül nincs egyensúly-becslés");
eq(S.balanceText(m), "nincs adat", "frekvencia nélkül „nincs adat”");

// ---- időgép: a visszajátszható órák és a kiválasztott óra modellje
{
  const E2 = make(), ix = S.replayIdxs(E2, now, 48);
  ok(ix.length === 26 && ix[0] === 0 && ix[ix.length - 1] === 25, "az időgép az összes közölt órát (0…25) adja, növekvő sorrendben");
  eq(S.replayIdxs(E2, now, 10).length, 10, "legfeljebb n órát ad vissza");
  eq(S.replayIdxs(E2, now, 10)[9], 25, "a legutóbbi n órát tartja meg");
  const mm = S.model({ E: E2, idx: 12, nowMs: now });
  eq(mm.idx, 12, "a kiválasztott óra szerinti pillanatkép");
  eq(mm.ts, H(12), "a pillanatkép időbélyege a kiválasztott óráé");
  eq(S.model({ E: E2, idx: 27, nowMs: now }), null, "közlés nélküli órára nincs pillanatkép");
  const mn = { t0: H(10), step: 60, mean: Array.from({ length: 180 }, (_, i) => 49.9 + (i < 60 ? 0 : 0.1)) };
  ok(Math.abs(S.hourMean(mn, Date.parse(H(10))).mean - 49.9) < 1e-9, "óránkénti frekvenciaátlag: az első órában 49,9 Hz");
  ok(Math.abs(S.hourMean(mn, Date.parse(H(11))).mean - 50) < 1e-9, "óránkénti frekvenciaátlag: a másodikban 50,0 Hz");
  eq(S.hourMean(mn, Date.parse(H(14))), null, "a frekvenciasoron kívüli órára nincs átlag");
  const mf = S.model({ E: E2, F: { minute: mn }, idx: 10, nowMs: now });
  ok(mf.freq && mf.freq.hourly && Math.abs(mf.freq.hz - 49.9) < 1e-9 && mf.balance.dir === "hiány", "visszajátszáskor a frekvencia az óra átlaga, az egyensúly ebből számolódik");
}
console.log("\n" + n + " ellenőrzés rendben.");
