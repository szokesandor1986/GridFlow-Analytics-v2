// Az adatminőség-jelölések és a mozgás tiszta logikájának (assets/gfquality.js) tesztje Node-ban, böngésző nélkül.
// Futtatás:  node tests/test_gfquality.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ROOT = path.resolve(__dirname, "..");

function load() {
  const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl, isFinite };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfquality.js"), "utf8"), ctx);
  return ctx.GFQ;
}
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log("  ok   " + m); };
const eq = (a, b, m) => { assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m + " (" + JSON.stringify(a) + " vs " + JSON.stringify(b) + ")"); n++; console.log("  ok   " + m); };
const Q = load();

console.log("[minőségek]");
eq(Object.keys(Q.Q), ["measured", "calculated", "estimated", "forecast", "missing"], "öt adatminőség, rögzített sorrendben");
const labels = Object.values(Q.Q).map((d) => d.label);
eq(labels, ["MÉRT", "SZÁMÍTOTT", "BECSÜLT", "ELŐREJELZETT", "NINCS ADAT"], "a szavak a megállapodás szerintiek");
ok(new Set(Object.values(Q.Q).map((d) => d.glyph)).size === 5, "minden minőségnek külön glifája van");
assert.throws(() => Q.describe("kitalalt"), /ismeretlen/); n++; console.log("  ok   ismeretlen minőségre hibát dob");

console.log("[vonalstílus]");
const dashes = ["measured", "calculated", "estimated", "forecast"].map((q) => Q.lineStyle(q).dash);
ok(new Set(dashes).size === 4, "a négy vonalstílus szaggatásmintája páronként különbözik (" + dashes.join(" | ") + ")");
eq(Q.lineStyle("measured").dash, "", "a mért vonal folytonos");
eq(Q.lineStyle("estimated").cap, "round", "a becsült vonal kerek végű pontsor");
eq(Q.lineStyle("missing"), null, "hiányzó adatnak nincs vonala");

console.log("[kitöltés]");
const a = {};
["measured", "calculated", "estimated", "forecast", "missing"].forEach((q) => { a[q] = Q.areaStyle(q, "#123456", "p", "x"); });
eq(a.measured.fill, "#123456", "a mért terület tömör");
ok(/^url\(#p-calculated-x\)$/.test(a.calculated.fill), "a számított terület vonalkázott mintát használ");
ok(/^url\(#p-estimated-x\)$/.test(a.estimated.fill), "a becsült terület pontozott mintát használ");
eq([a.forecast.fill, a.forecast.dash], ["none", "5 3"], "az előrejelzett terület kitöltés nélküli, szaggatott kontúr");
eq([a.missing.fill, a.missing.stroke], ["none", "none"], "hiányzó adat nem rajzol területet");
const defs = Q.patternDefs("p", { x: "var(--s-gas)", y: "#fff" });
ok((defs.match(/<pattern /g) || []).length === 4, "színenként két minta készül (vonalkázott, pontozott)");
ok(defs.indexOf('style="fill:var(--s-gas)') >= 0, "a minta CSS-változót használ, így követi a témát");

console.log("[hiányzó adat nem nulla]");
eq(Q.segments([1, 2, null, null, 3, undefined, 4, 5]), [[0, 1], [4, 4], [6, 7]], "a szakaszok a hiányzó értékeknél megszakadnak");
eq(Q.segments([null, null]), [], "csupa hiányzó érték: nincs szakasz");
eq(Q.segments([0, 0, 0]), [[0, 2]], "a nulla érvényes érték, nem hiány");
eq(Q.linePath([0, 1, 2, 3, 4], [1, 2, null, 4, null]), "M0 1 L1 2 M3 4 L3 4", "az útvonal megszakad, a különálló pont nulla hosszúságú szakasz");
ok(Q.linePath([0, 1, 2], [null, null, null]) === "", "csupa hiányzó érték: üres útvonal");
ok(Q.linePath([0, 1, 2], [0, 0, 0]) === "M0 0 L1 0 L2 0", "a nulla értékű görbe valódi nullát rajzol");
eq(Q.sumNullable([[1, 2, 3], [1, null, 1], [0, 0, 0]]), [2, null, 4], "az összeg hiányzik, ha bármelyik tag hiányzik; a nulla tag nem hiány");
eq(Q.sumNullable([]), [], "üres bemenet: üres kimenet");

console.log("[idő]");
eq(Q.localTime("2026-11-28T10:00:00Z"), "2026-11-28 11:00 CET", "téli idő: UTC+1, a zóna kiírva");
eq(Q.localTime("2026-07-01T10:00:00Z"), "2026-07-01 12:00 CEST", "nyári idő: UTC+2, a zóna kiírva");
eq(Q.localTime("2026-03-29T00:30:00Z"), "2026-03-29 01:30 CET", "óraátállítás előtt (március 29.) még CET");
eq(Q.localTime("2026-03-29T01:30:00Z"), "2026-03-29 03:30 CEST", "óraátállítás után az óra 03:30 CEST (a 02:xx kimarad)");
eq(Q.localTime("2026-10-25T00:30:00Z"), "2026-10-25 02:30 CEST", "őszi átállás előtt CEST");
eq(Q.localTime("2026-10-25T01:30:00Z"), "2026-10-25 02:30 CET", "őszi átállás után ugyanaz a helyi óra CET (25 órás nap)");
eq(Q.localTime("nem dátum"), "", "érvénytelen időből üres szöveg");
eq(Q.localTime("2026-11-28T23:30:00Z"), "2026-11-29 00:30 CET", "éjfél utáni helyi idő a következő napra esik, 24 helyett 00");

console.log("[címke]");
eq(Q.label("measured", "ENTSO-E", "2026-11-28 11:00 CET"), "■ MÉRT · ENTSO-E · 2026-11-28 11:00 CET", "a címke szövege");
const h = Q.chipHTML("calculated", "ENTSO-E <b>", "x\"y");
ok(h.indexOf("q-calculated") > 0 && h.indexOf("SZÁMÍTOTT") > 0, "a címke HTML-je tartalmazza az osztályt és a szót");
ok(h.indexOf("<b>") < 0 && h.indexOf("&lt;b&gt;") > 0 && h.indexOf("&quot;") > 0, "a forrás és az idő ki van szűrve (nincs HTML-befecskendezés)");
ok(Q.chipHTML("missing").indexOf("qsrc") < 0, "forrás nélkül nincs forrás-elem");

console.log("[mozgás]");
near01(Q.easeOutBack(0), 0, "a felfutás nullán indul");
near01(Q.easeOutBack(1), 1, "a felfutás az értéken ér véget");
ok(Math.max.apply(null, [0.5, 0.6, 0.7, 0.8, 0.9].map(Q.easeOutBack)) > 1, "enyhe túllendülés az érték előtt");
ok(Q.easeOutCubic(0.5) > 0.5 && Q.easeOutCubic(1) === 1, "a lassuló ütem gyorsan indul, az értéken ér véget");
ok(Q.reducedMotion() === false, "matchMedia nélkül nincs csökkentett mozgás (a böngészőteszt a valós beállítást nézi)");
function near01(v, t, m) { ok(Math.abs(v - t) < 1e-9, m); }

console.log("\n%d ellenőrzés rendben", n);
