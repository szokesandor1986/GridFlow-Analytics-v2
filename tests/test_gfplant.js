// A részletes, kattintható erőművi sémák (assets/gfplant.js, assets/gfplant-scenes.js) tiszta részeinek tesztje, böngésző nélkül.
// Futtatás: node tests/test_gfplant.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const ctx = { console, module: undefined }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ["gfplant.js", "gfplant-scenes.js", "gfplant-scenes2.js", "gfplant-scenes3.js", "gfplant-ke.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", f), "utf8"), ctx);
const P = ctx.GFPlant, SC = ctx.GFPlantScenes; let fail = 0;
const ok = (c, m) => { console.log((c ? "  ok   " : "  HIBA ") + m); if (!c) fail++; };
const near = (a, b, t) => Math.abs(a - b) <= (t == null ? 1e-6 : t);

// ---- a kit tiszta részei
ok(P.nf(1234.5, 1) === "1234,5" && P.nf(12345, 0) === "12 345" && P.nf(-3.2, 1) === "−3,2" && P.nf(null) === "–" && P.nf(NaN) === "–" && P.nf(true) === "–" && P.nf(0.04, 1) === "0,0", "nf: magyar formátum, 5 jegytől ezres tagolás, mínusz, hiányzó érték = „–”");
ok(P.clamp(5, 1, 3) === 3 && P.clamp(-1, 0, 9) === 0 && P.clamp("4", 0, 9) === 4 && P.clamp(NaN, 2, 9) === 2, "clamp: határok közé szorít, érvénytelen értéknél az alsó határ");
ok(P.layerShown("gas steam", "steam") && !P.layerShown("gas", "steam") && P.layerShown("", "steam") && P.layerShown("gas", "all") && P.layerShown("gas", null), "layerShown: réteg nélküli elem mindig látszik, „all” = mind");
ok(P.layersOf("  a  b ").join() === "a,b" && P.layersOf("").length === 0 && P.layersOf(null).length === 0, "layersOf: szóközök mentén bont");
ok(P.sceneParts('<g data-part="a"></g><g data-part="b"></g><g data-part="a"></g>').join() === "a,b", "sceneParts: sorrend, ismétlés nélkül");
ok(P.esc('<a href="x">&</a>') === "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;" && P.esc(null) === "", "esc: HTML-karakterek");

// ---- fizikai összefüggések
const c0 = SC.physics.chp(400, 0), c1 = SC.physics.chp(400, 18), c2 = SC.physics.chp(400, 90);
ok(near(c0.el, 232, 1e-9) && c0.heat === 0 && near(c0.etaEl, 0.58, 1e-9), "chp: hőkiadás nélkül a kondenzációs hatásfok (58 %)");
ok(near(c1.el + c1.heat + c1.loss, 400, 1e-9) && c1.el < c0.el && c1.util > c0.util, "chp: az energiamérleg zár; hőkiadással a villamos teljesítmény csökken, a hasznosítás nő");
ok(near(c2.heat, 400 * 0.36, 1e-9), "chp: a hőkiadás 36 %-nál megáll (nincs korlátlan érték)");
const h = SC.physics.hydro(10, 100, 0.9);
ok(near(h.hyd, 9.81, 1e-9) && near(h.el, 9.81 * 0.9, 1e-9), "vízerőmű: 10 m esés, 100 m³/s → kb. 9,81 MW hidraulikus teljesítmény");
ok(near(SC.physics.cooling(952, 25), 952e6 / (1000 * 4186 * 25), 1e-12) && isNaN(SC.physics.cooling(100, 0)), "hűtés: ΔT = P / (ρ·c·Q), nulla vízhozamnál nincs érték");
const n = SC.physics.nuclear(100, 25, 14, 1500), n2 = SC.physics.nuclear(50, 25, 14, 1500);
ok(near(n.el, 448, 1e-9) && near(n.th - n.el, n.waste, 1e-9) && near(n.tOut, 14 + n.dTc, 1e-12) && n.dTr < n.dTc, "atom: a villamos teljesítmény a hatásfokból jön, a folyó felmelegedése kisebb, mint a hűtővízé");
ok(near(n2.waste * 2, n.waste, 1e-9) && SC.physics.nuclear(100, 40, 14, 1500).dTc < n.dTc, "atom: a hulladékhő a teljesítménnyel arányos; több hűtővíz kisebb felmelegedést ad");

// ---- napelem I–V görbe (szemléltető, egységértékes): a maximális teljesítménypontot számoljuk
const pv1 = SC.physics.pvcurve(1000, 25), pv2 = SC.physics.pvcurve(500, 25), pv3 = SC.physics.pvcurve(1000, 60), pv0 = SC.physics.pvcurve(0, 25);
ok(pv1.mpp.p > 0.7 && pv1.mpp.p < 0.9 && pv1.mpp.v > 0.7 && pv1.mpp.v < 0.95, "I–V: a szabványos munkapont a görbe térdénél van (kitöltési tényező 0,7–0,9 közt)");
ok(Math.abs(pv1.pts[0][1] - pv1.isc) < 1e-9 && pv1.pts[pv1.pts.length - 1][1] < 1e-9, "I–V: rövidzárnál I = I_sc, szakadásnál nulla");
ok(pv2.isc < pv1.isc * 0.55 && pv2.mpp.p < pv1.mpp.p * 0.55 && pv2.voc < pv1.voc, "I–V: fele besugárzásnál az áramerősség és a teljesítmény nagyjából feleződik, a feszültség kicsit csökken");
ok(pv3.mpp.v < pv1.mpp.v && pv3.mpp.p < pv1.mpp.p, "I–V: melegebb modulnál kisebb a munkaponti feszültség és a teljesítmény");
ok(pv0.mpp.p === 0 && pv0.pts.every(q => isFinite(q[0]) && isFinite(q[1])), "I–V: éjszaka nincs teljesítmény, és nincs NaN");

// ---- jelenetek
ok(SC.order.join() === "ccgt,hydro,nuclear", "három részletes séma (gázerőmű, vízerőmű, atomerőmű), rögzített sorrendben");
ok(SC.order2.join() === "coal,gt,geo,solar,wind,storage,bio,kelenfold", "nyolc további séma (szén, gázturbina, geotermikus, nap, szél, tároló, biomassza és biogáz, kelenföldi erőmű), rögzített sorrendben");
const BAD = /(?<![\p{L}])áram(?![\p{L}])|(?<![\p{L}])áramot|áramtermel|áramrendszer/iu, BADJS = /NaN|undefined/;   // az „egyenáram”, „áramlás” szó rendben van, a villamos energia helyén álló „áram” nem
const DOSSIER_BAD = /áramtermel|áramrendszer|(?<![\p{L}])áramot (?:termel|ad|szolgáltat)|villamos áram(?![\p{L}])/iu;   // a dossziékban a „zárlati áram”, „névleges áram” (A) rendben van; az energia helyén álló „áram” nem
const defaults = d => { const o = {}; (d.controls || []).forEach(c => o[c.id] = c.value); return o; };
for (const k of SC.order.concat(SC.order2 || [])) {
  const d = SC[k], vs = d.variants ? d.variants.map(v => v.id) : [""], ids = P.partIds(d), usedAll = new Set();
  ok(d.title && d.lead && d.viewBox && d.alt && d.note && d.intro, k + ": cím, bevezető, nézetablak, alternatív szöveg, magyarázat és megjegyzés van");
  ok(/szemléltet|Elvi séma/.test(d.note) && /nem egy konkrét|nem közöljük/.test(d.note), k + ": a megjegyzés kimondja, hogy elvi (szemléltető) séma, és mit nem közöl");
  ok(/^[\d.\- ]+$/.test(d.viewBox) && d.viewBox.split(" ").length === 4 && d.viewBox.split(" ").every(isFinite), k + ": a viewBox négy szám");
  for (const v of vs) {
    const layers = typeof d.layers === "function" ? d.layers(v) : d.layers, lids = layers.map(l => l.id), tag = k + (v ? "/" + v : "");
    const sc = d.scene(defaults(d), v), parts = P.sceneParts(sc);
    ok(parts.length >= 8, tag + ": legalább 8 kattintható elem (" + parts.length + ")");
    ok(parts.every(id => ids.indexOf(id) >= 0), tag + ": minden kattintható elemnek van adatlapja" + (parts.every(id => ids.indexOf(id) >= 0) ? "" : " – hiányzik: " + parts.filter(id => ids.indexOf(id) < 0).join(",")));
    const raw = [...sc.matchAll(/data-part="([^"]+)"/g)].map(m => m[1]);
    ok(raw.length === new Set(raw).size, tag + ": egy elemazonosító egyszer szerepel az ábrán" + (raw.length === new Set(raw).size ? "" : " – ismétlődik: " + raw.filter((x, i) => raw.indexOf(x) !== i).join(",")));
    parts.forEach(p => usedAll.add(p));
    const toks = new Set(); [...sc.matchAll(/data-l="([^"]+)"/g)].forEach(m => P.layersOf(m[1]).forEach(t => toks.add(t)));
    const unk = [...toks].filter(t => lids.indexOf(t) < 0);
    ok(unk.length === 0, tag + ": minden rétegjelölés szerepel a szűrők között" + (unk.length ? " – hiányzik: " + unk.join(",") : ""));
    ok(lids.every(l => toks.has(l)), tag + ": minden szűrőhöz tartozik elem az ábrán" + (lids.every(l => toks.has(l)) ? "" : " – üres: " + lids.filter(l => !toks.has(l)).join(",")));
    ok(!BAD.test(sc) && !BADJS.test(sc), tag + ": nincs „áram” az energia helyén, nincs NaN/undefined az ábrában");
    const opens = (sc.match(/<g[ >]/g) || []).length, closes = (sc.match(/<\/g>/g) || []).length;
    ok(opens === closes, tag + ": a csoportok kiegyensúlyozottak (" + opens + ")");
    const nums = [...sc.matchAll(/(?:x|y|cx|cy|width|height|r)="(-?[\d.]+)"/g)].map(m => +m[1]);
    ok(nums.every(isFinite) && nums.length > 50, tag + ": a koordináták számok (" + nums.length + ")");
    const pts = [...sc.matchAll(/(?:points|d)="([^"]*)"/g)].map(m => m[1]).join(" ");
    ok(!/NaN|Infinity|undefined/.test(pts), tag + ": az útvonalakban nincs NaN");
    // a számítás szélső csúszkaértékeknél is érvényes
    for (const mode of ["min", "max"]) {
      const vals = {}; d.controls.forEach(c => vals[c.id] = mode === "min" ? c.min : c.max);
      const sc2 = d.scene(vals, v), cc = d.calc(vals, v);
      ok(!BADJS.test(sc2) && cc.rows.every(r => r[0] && r[1] && !/NaN|undefined|–/.test(r[1])), tag + ": " + mode + " csúszkaértéknél véges értékek az ábrán és a számításban");
    }
  }
  ok(ids.every(id => usedAll.has(id)), k + ": minden adatlaphoz van elem valamelyik nézetben" + (ids.every(id => usedAll.has(id)) ? "" : " – nincs az ábrán: " + ids.filter(id => !usedAll.has(id)).join(",")));
  for (const id of ids) {
    const p = d.parts[id], tag = k + "/" + id;
    const good = p.name && p.group && p.role && p.role.length > 60 && Array.isArray(p.params) && p.params.length >= 1 && p.params.every(r => r[0] && r[1]);
    const links = (p.links || []).every(l => ids.indexOf(l) >= 0 && l !== id);
    if (!good || !links) ok(false, tag + ": adatlap hiányos vagy hibás hivatkozású (" + (good ? "" : "tartalom ") + (links ? "" : "kapcsolat: " + (p.links || []).filter(l => ids.indexOf(l) < 0 || l === id).join(",")) + ")");
    if (DOSSIER_BAD.test(JSON.stringify(p)) || BADJS.test(JSON.stringify(p))) ok(false, tag + ": „áram” az energia helyén vagy NaN/undefined az adatlapon");
    // szám + egység csak „jellemző” jelöléssel (vagy képlet, vagy a frekvenciából következő fizikai tény)
    p.params.forEach(r => { if (/\d/.test(r[1]) && !/=|Hz/.test(r[1]) && !/ANSI/.test(r[0]) && r[2] !== "jellemző" && r[2] !== "rajz" && r[2] !== "jelölés") ok(false, tag + ": jelöletlen számérték – „" + r[0] + ": " + r[1] + "”"); });
  }
  ok(true, k + ": " + ids.length + " adatlap ellenőrizve (tartalom, hivatkozások, „jellemző” jelölés, nincs „áram”)");
  const cc = d.calc(defaults(d), vs[0]);
  ok(cc.rows.length >= 4 && cc.formula && cc.assume && /nem egy konkrét|nagyságrend|jellemző|szemléltet/i.test(cc.assume) && !BAD.test(JSON.stringify(cc)) && !BADJS.test(JSON.stringify(cc)), k + ": a számításnak van képlete és feltevése, nincs benne NaN/„áram”");
}
// végigvezetés: a megadott sorrend minden elemet pontosan egyszer tartalmaz, és csak létező adatlapokra mutat
for (const k of Object.keys(SC)) { const d = SC[k]; if (!d || !d.parts || !d.tour) continue;
  ok(d.tour.length === new Set(d.tour).size && d.tour.every(id => d.parts[id]) && Object.keys(d.parts).every(id => d.tour.indexOf(id) >= 0), k + ": a végigvezetés sorrendje teljes és ismétlés nélküli (" + d.tour.length + " elem)"); }
// a jelenetek tiszta függvények: azonos bemenetre azonos kimenet
ok(SC.hydro.scene({ H: 9, Q: 250, eta: 90 }) === SC.hydro.scene({ H: 9, Q: 250, eta: 90 }) && SC.hydro.scene({ H: 4, Q: 250, eta: 90 }) !== SC.hydro.scene({ H: 12, Q: 250, eta: 90 }), "vízerőmű: a rajz az esésre reagál, azonos bemenetre azonos");
ok(SC.hydro.scene({ H: 9, Q: 60, eta: 90 }) !== SC.hydro.scene({ H: 9, Q: 600, eta: 90 }), "vízerőmű: az áramlás animációja a vízhozamra reagál");
console.log(fail ? "\nHIBA: " + fail : "\nminden teszt rendben"); process.exit(fail ? 1 : 0);
