// A „Mennyi ez valójában?” modul (assets/gfscale.js) tesztje.
// Futtatás: node tests/test_gfscale.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl }; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfscale.js"), "utf8"), ctx);
const S = ctx.GFScale;
let n = 0, fail = 0;
function ok(c, m) { n++; if (!c) { fail++; console.log("  HIBA " + m); } }
const g = (key, mw, installed) => ({ key, mw, installed });
const M = { load: 5000, net: 1000, netComplete: true, genComplete: true, genTotal: 4000,
  gen: [g("wind", 165, 330), g("solar", 3400, 8500), g("gas", 400, 2900), g("nuclear", 1500, 2000)] };
const by = (a, id) => a.filter(x => x.id === id)[0];

console.log("[számítás]");
const r = S.model(M);
ok(by(r, "paks").big === "2,5×", "5000 MW / 2000 MW = 2,5-szeres paksi teljesítmény (" + by(r, "paks").big + ")");
ok(by(r, "household").big === "1982", "5000 MWh / 2,523 MWh = ~1982 háztartás-év (" + by(r, "household").big + ")");
ok(by(r, "household").q === "estimated" && by(r, "paks").q === "calculated", "a háztartási átlag BECSÜLT, az arány SZÁMÍTOTT");
ok(by(r, "net").big === "20%" && /import/.test(by(r, "net").unit) && /2,0 paksi blokk/.test(by(r, "net").text), "1000 MW import = a fogyasztás 20%-a = 2,0 paksi blokk (500 MW)");
ok(by(r, "nuclear").big === "38%", "atom részesedése 1500/4000 = 37,5% ≈ 38% (" + by(r, "nuclear").big + ")");
ok(by(r, "solar").big === "40%" && by(r, "wind").big === "50%", "kihasználtság: nap 3400/8500=40%, szél 165/330=50%");

console.log("[hiányzó adat: a sor kimarad, nem lesz nulla]");
ok(S.model(null).length === 0, "nincs modell: nincs sor");
const noLoad = S.model({ net: 1000, netComplete: true, gen: M.gen, genComplete: true, genTotal: 4000 });
ok(!by(noLoad, "paks") && !by(noLoad, "household") && !by(noLoad, "net"), "fogyasztás nélkül nincs arány-, háztartás- és importsor");
const part = S.model(Object.assign({}, M, { netComplete: false }));
ok(!by(part, "net"), "nem minden határ közölt: nincs importsor (hiányzó határ ≠ nulla)");
const incomplete = S.model(Object.assign({}, M, { genComplete: false }));
ok(!by(incomplete, "nuclear"), "nem minden termelési csoport közölt: nincs atom-részesedés (a nevező hiányos)");
const noInst = S.model({ load: 4000, gen: [g("solar", 100, null), g("wind", 50, 0)] });
ok(!by(noInst, "solar") && !by(noInst, "wind"), "ismeretlen vagy 0 beépített teljesítménynél nincs kihasználtság-sor");
ok(!by(S.model({ load: 4000, gen: [g("solar", null, 8500)] }), "solar"), "nem közölt napelem-termelés: nincs sor");

console.log("[irány és szélső esetek]");
const ex = by(S.model(Object.assign({}, M, { net: -500 })), "net");
ok(ex && ex.big === "10%" && /export/.test(ex.unit) && /1,0 paksi blokk/.test(ex.text), "−500 MW = export, a fogyasztás 10%-a, 1,0 paksi blokk");
ok(!by(S.model(Object.assign({}, M, { net: 0.4 })), "net"), "~0 nettó: nincs sor");
ok(by(S.model(Object.assign({}, M, { gen: [g("solar", 9000, 8500)] })), "solar").big === "100%", "a kihasználtság nem lépi túl a 100%-ot");
ok(by(S.model(M, { paksMw: 1000 }), "paks").big === "5,0×", "a paksi teljesítmény a bemenetből jön (1000 MW → 5,0×)");
ok(by(S.model(M, { paksMw: null }), "paks").big === "2,5×", "érvénytelen paksi érték: az alapérték (2000 MW)");

console.log("[HTML]");
ok(S.html([]) === "" && S.html(null) === "", "üres lista: üres HTML");
const h = S.html(r);
ok(/Mennyi ez valójában\?/.test(h) && (h.match(/<li /g) || []).length === r.length, "címsor és minden sor megvan");
ok(!/<script|onerror/i.test(S.html([{ id: "x", big: "<b>", unit: "\"", text: "<script>", q: "measured" }])), "a szöveg escape-elve kerül a HTML-be");
const el = { innerHTML: "", hidden: true };
S.mount(el, M); ok(!el.hidden && el.innerHTML.length > 100, "mount: kitölti és megjeleníti");
S.mount(el, null); ok(el.hidden && el.innerHTML === "", "mount: adat nélkül elrejti és kiüríti");

console.log(fail ? "\n" + fail + " HIBA / " + n + " ellenőrzés" : "\nminden rendben: " + n + " ellenőrzés");
process.exit(fail ? 1 : 0);
