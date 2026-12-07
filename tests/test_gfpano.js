// A fejléc-panoráma (assets/gfpano.js) modelljének és kirajzolásának tesztje.
// Futtatás: node tests/test_gfpano.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl }; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfpano.js"), "utf8"), ctx);
const P = ctx.GFPano;
let n = 0, fail = 0;
function ok(c, m) { n++; if (!c) { fail++; console.log("  HIBA " + m); } }
const g = (key, mw, installed) => ({ key, mw, installed });
const M = { gen: [g("wind", 227, 330), g("solar", 0, 8500), g("gas", 2114, 2900), g("nuclear", 1499, 2000)], net: -282 };

console.log("[panoráma-modell]");
const m = P.model(M);
ok(Math.abs(m.kinds.wind.frac - 227 / 330) < 1e-9 && m.kinds.wind.on, "a szél kihasználtsága a beépítettből jön");
ok(m.kinds.solar.known && !m.kinds.solar.on && m.kinds.solar.frac === 0, "0 MW nap: ismert, nem termel (nem „nincs adat”)");
ok(m.grid.dir === "export" && m.grid.net === -282 && m.grid.dur > 0.8 && m.grid.dur < 3.5, "negatív nettó = export, a pontok sebessége korlátos");
ok(P.model({ gen: M.gen, net: 300 }).grid.dir === "import", "pozitív nettó = import");
ok(P.model({ gen: M.gen, net: 0.2 }).grid.dir === null, "~0 nettó: nincs irány");
const none = P.model(null);
ok(!none.known && Object.keys(none.kinds).every(k => !none.kinds[k].known && none.kinds[k].frac === null) && none.grid.net === null, "adat nélkül minden elem „nincs adat”, nem nulla");
const noInst = P.model({ gen: [g("wind", 100, null)], net: null });
ok(noInst.kinds.wind.on && noInst.kinds.wind.frac === 0.5, "ismeretlen beépített teljesítménynél semleges (0,5) intenzitás, a szám külön kiírva");
ok(P.model({ gen: [g("wind", 9999, 330)] }).kinds.wind.frac === 1, "a kihasználtság nem lépi túl az 1-et");

console.log("[forgás]");
ok(P.spinSeconds(m.kinds.solar) === null && P.spinSeconds(none.kinds.wind) === null, "ami nem termel, az áll");
const slow = P.spinSeconds({ on: true, frac: 0.1 }), fast = P.spinSeconds({ on: true, frac: 1 });
ok(slow > fast && fast >= 1.6 && slow <= 9.5, "nagyobb kihasználtság gyorsabb forgás, korlátok között");

console.log("[kirajzolás]");
const h = P.html(M, { when: "11:00" });
ok(/<svg class="pano-svg"/.test(h) && /role="img"/.test(h) && /data-anim/.test(h), "SVG, szöveges alternatívával és szüneteltethető animációval");
ok(/Szél <b>227 MW<\/b>/.test(h) && /Nettó export <b>282 MW<\/b>/.test(h), "a legenda szövegben is kiírja a számokat");
ok(/Szemléltető rajz, nem térkép/.test(h) && /\(11:00\)/.test(h), "a rajz szemléltető voltát és az időpontot kimondja");
ok((h.match(/pano-spin"/g) || []).length === 3 && !/pano-spin still/.test(h), "3 szélerőmű forog, ha van szél");
ok(/pano-spin still/.test(P.html({ gen: [g("wind", 0, 330)], net: 1 }, {})), "szélcsendben a rotorok állnak");
ok(!/class="pp"/.test(P.html({ gen: [g("gas", 0, 2900)], net: 1 }, {})) && /class="pp"/.test(h), "füst csak termelő gáz mellett van");
const hn = P.html(null, {});
ok(/nincs adat/.test(hn) && /pano-svg nodata/.test(hn) && !/NaN|undefined/.test(hn), "adat nélkül szürke elemek és „nincs adat”, NaN/undefined nélkül");
ok(!/NaN|undefined/.test(h), "a kirajzolásban nincs NaN/undefined");
ok(!/villamos áram|áramtermel|áramrendszer/i.test(fs.readFileSync(path.join(ROOT, "assets/gfpano.js"), "utf8")), "nincs „áram” az energia helyén");
const idx = fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), now = fs.readFileSync(path.join(ROOT, "assets/gfnow.js"), "utf8");
ok(/gfpano\.js/.test(idx) && idx.indexOf("gfpano.js") < idx.indexOf("gfnow.js"), "az index.html a gfnow.js előtt tölti be a panorámát");
ok(/id="dtPano"/.test(now) && /GFPano\.mount/.test(now), "a gfnow a fejlécbe rakja a panorámát");
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
