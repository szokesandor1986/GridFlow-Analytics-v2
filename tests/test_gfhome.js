"use strict";
// A főoldali történet tiszta számításai (assets/gfhome.js): nyíl, fordulatidő, frekvencia-görbe, határ nettó értéke.
const G = require("../assets/gfhome.js");
let fail = 0;
function t(name, ok) { console.log((ok ? "  ok   " : "  HIBA ") + name); if (!ok) fail++; }
const close = (a, b, e) => Math.abs(a - b) <= (e || 1e-9);

console.log("[Nyíl]");
let a = G.arrow(500); t("pozitív nettó: import irány", a.dir === "in" && a.mw === 500);
a = G.arrow(-250); t("negatív nettó: export irány, a nagyság abszolút", a.dir === "out" && a.mw === 250);
t("nagyobb áramlás vastagabb és gyorsabb", G.arrow(900).width > G.arrow(100).width && G.arrow(900).seconds < G.arrow(100).seconds);
t("a sebesség korlátos (0,45–3 s)", G.arrow(1e6).seconds === 0.45 && G.arrow(2).seconds === 3);
t("hiányzó érték nem nulla, hanem null", G.arrow(null) === null && G.arrow(undefined) === null && G.arrow(NaN) === null);
a = G.arrow(0); t("nulla áramlás: nincs mozgás", a.dir === "none" && a.width === 0 && a.seconds === 0);

console.log("[Forgó tömeg tárcsa]");
t("a referenciaértéknél a megadott fordulatidő", close(G.spinSeconds(1000, 1000, 8), 8));
t("kétszeres érték: fele fordulatidő (a sebesség arányos)", close(G.spinSeconds(2000, 1000, 8), 4));
t("hiányzó vagy nem pozitív érték: nincs forgás", G.spinSeconds(null) === null && G.spinSeconds(0, 1000, 8) === null && G.spinSeconds(-5, 1000, 8) === null);

console.log("[Frekvencia-görbe]");
let p = G.freqPath([50, 50.1, 49.9], 100, 100, 49.9, 50.1);
t("három pont: M + két L", p === "M0.0 50.0L50.0 0.0L100.0 100.0");
p = G.freqPath([50, null, 50, 50], 90, 10, 49.9, 50.1);
t("hiány megszakítja a vonalat (új M)", (p.match(/M/g) || []).length === 2);
t("a sávon kívüli érték a szélre vágódik", G.freqPath([51, 49], 10, 10, 49.9, 50.1).indexOf("0.0") >= 0);
t("két pontnál kevesebb: üres", G.freqPath([50], 10, 10, 49.9, 50.1) === "");

console.log("[Határ nettó értéke]");
const b = { import_mw: [100, null, 300], export_mw: [40, null, null] };
t("import - export", G.netAt(b, 0) === 60);
t("mindkettő hiányzik: null (nem nulla)", G.netAt(b, 1) === null);
t("csak az egyik irány közölt: a nettó ismeretlen (null), nem nulla", G.netAt(b, 2) === null);
t("érvénytelen index: null", G.netAt(b, -1) === null && G.netAt(null, 0) === null);

console.log(fail ? "\n" + fail + " HIBA" : "\nMINDEN OK");
process.exit(fail ? 1 : 0);
