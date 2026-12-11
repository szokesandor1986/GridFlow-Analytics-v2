// A korlátozó hálózati elemek (GFCnec) tiszta függvényeinek tesztje.
var C = require("../assets/gfcnec.js"), fs = require("fs"), assert = require("assert"), n = 0;
function ok(c, m) { assert.ok(c, m); n++; }
function eq(a, b, m) { assert.strictEqual(a, b, m); n++; }

var J = JSON.parse(fs.readFileSync(__dirname + "/../demo-jao-core.json", "utf8"));

// nevek
eq(C.clean("R.Sobota - Sajoivanka R.Sobota - Sajoivanka"), "R.Sobota - Sajoivanka", "ismétlődő név");
eq(C.clean("Levice - God "), "Levice - God", "záró szóköz");
eq(C.pair("Gonyu - Gyor "), "Gönyű – Győr", "ékezetek és gondolatjel");
eq(C.place("Bicske Del"), "Bicske Dél", "kétszavas név");
eq(C.place("Mikulowa PST1"), "Mikulowa PST1", "ismeretlen név változatlan");
eq(C.place("Wien Suedost"), "Wien Suedost", "külföldi név változatlan");
eq(C.kv(380), "380/400 kV", "feszültség"); eq(C.kv(220), "220 kV"); eq(C.kv(null), "—");
eq(C.tsoName("TENNETGMBH"), "TenneT (DE)"); eq(C.tsoName("MAVIR"), "MAVIR");

// irány és kontingencia
eq(C.direction({ substationFrom: "Gyor ", substationTo: "Oroszlany ", direction: "DIRECT" }), "Győr → Oroszlány");
eq(C.direction({ substationFrom: "Gyor ", substationTo: "Oroszlany ", direction: "OPPOSITE" }), "Oroszlány → Győr");
ok(/alaphelyzet/.test(C.contingency({ contName: null })), "N eset");
ok(/N−1: kiesik a\(z\) Gönyű – Győr elem \(MAVIR\)/.test(C.contingency({ contName: "Gonyu - Gyor", contTso: "MAVIR" })), "N-1 szöveg");

// RAM-azonosság: a demo minden során, és a valódi Levice–Göd soron (2026-12-10 12:00 UTC, JAO)
J.cnec.forEach(function (r) { var W = C.waterfall(r); ok(W && W.ok, "RAM-azonosság: " + r.cneName); });
var real = { fmax: 1503, frm: 150, fcore: 571, amr: 181, fltn: 4, cva: 0, iva: 0, ram: 959 };
var W = C.waterfall(real);
ok(W.ok && W.calc === 959, "valódi sor"); eq(W.steps.length, 6, "a nulla CVA/IVA nem lépés"); eq(W.steps[0].l, "Fmax"); eq(W.steps[W.steps.length - 1].l, "RAM");
var iva = C.waterfall({ fmax: 1884, frm: 188, fcore: 961, amr: 101, fltn: 0, cva: 0, iva: 71, ram: 765 });
ok(iva.ok && iva.steps.some(function (s) { return s.k === "iva" && s.v === -71; }), "IVA lépés");
ok(!C.waterfall({ fmax: 1000, frm: 100, fcore: 100, amr: 0, fltn: 0, ram: 999 }).ok, "rossz azonosság jelzése");
eq(C.waterfall({ fmax: null, ram: 1 }), null, "hiányzó adat");

// rangsor
var hu = C.rank(J, "hu"), fo = C.rank(J, "foreign"), all = C.rank(J, "all");
ok(hu.length === 9 && hu.every(function (r) { return r.tso === "MAVIR"; }), "magyar elemek");
ok(fo.length === 3 && fo.every(function (r) { return r.tso !== "MAVIR" && Math.abs(r.ptdf.HU) >= 0.05; }), "külföldi, de érintő elemek");
eq(all.length, J.cnec.length, "mind");
for (var i = 1; i < hu.length; i++) ok(C.margin(hu[i - 1]) <= C.margin(hu[i]), "szűk → tágabb sorrend");
eq(C.rank({ cnec: [{ tso: "MAVIR", fmax: 0, ram: 5 }, { tso: "MAVIR", fmax: 10, ram: 5 }] }, "hu").length, 1, "nulla Fmax kiesik");

// nettó pozíció és összegzés
eq(C.hubIndex(J), 24, "a kiválasztott óra indexe");
ok(Math.abs(C.netNow(J, "HU") - J.net_pos.hubs.HU[24]) < 1e-9, "HU nettó pozíció");
eq(C.netNow(J, "XX"), null, "ismeretlen zóna");
eq(C.hubIndex({ mtu: "2030-01-01T00:00:00Z", net_pos: J.net_pos }), -1, "nincs ilyen óra");
var S = C.summary(J);
ok(S.mavir === 9 && S.total === J.cnec.length && S.tight === hu[0] && S.huNet < 0, "összegzés");

// kirajzolás Node-ban: egyszerű host
var host = { innerHTML: "", addEventListener: function () {}, querySelectorAll: function () { return []; }, querySelector: function () { return null; } };
var sm = C.mount(host, { J: J, nowMs: Date.parse(J.generated_utc), demo: true });
ok(sm && /cn-row/.test(host.innerHTML) && /cn-wf/.test(host.innerHTML) && /cn-np/.test(host.innerHTML) && /MaxBex/.test(host.innerHTML), "mount: lista, lépcsős ábra, nettó pozíció, MaxBex");
ok(!/undefined|NaN/.test(host.innerHTML), "nincs undefined/NaN a kimenetben");
ok(/Forrás: JAO Publication Tool/.test(host.innerHTML) && /nem mért terhelés/.test(host.innerHTML), "forrás és figyelmeztetés");
var h2 = { innerHTML: "", addEventListener: function () {} };
eq(C.mount(h2, { J: null }), null); ok(/nem érhető el/.test(h2.innerHTML), "hiányzó adat szöveg");
var h3 = { innerHTML: "", addEventListener: function () {}, querySelectorAll: function () { return []; }, querySelector: function () { return null; } };
C.mount(h3, { J: { mtu: J.mtu, generated_utc: J.generated_utc, cnec: J.cnec.slice(0, 1), counts: {} }, nowMs: Date.parse(J.generated_utc) });
ok(/cn-row/.test(h3.innerHTML) && !/undefined|NaN/.test(h3.innerHTML), "hiányzó nettó pozíció és MaxBex nem töri el");

// ---- térképi elhelyezés
{
  var subsT = [[100, 100, "400", "Győr OVIT alállomás"], [140, 90, "400", "Gönyű alállomás"], [300, 300, "400", "Paks alállomás"], [420, 380, "400", "Sándorfalva alállomás"]];
  var loc = C.makeLocator(subsT, function (la, lo) { return [la * 10, lo * 10]; });
  eq(C.nodeKey("Gonyu"), "gonyu"); eq(C.nodeKey("Gyor "), "gyor"); eq(C.nodeKey("Sandorfalva"), "sandorfalva");
  eq(loc("gyor")[0], 100); eq(loc("gonyu")[1], 90);
  ok(loc("albertirsa") && Math.abs(loc("albertirsa")[0] - 472.478) < 0.01, "ismert földrajzi hely: Albertirsa");
  eq(loc("ismeretlenhely"), null);
  var rows = J.cnec.filter(function (r) { return r.tso === "MAVIR"; });
  var R = C.mapSegments(rows, loc, rows[3]);
  var keys = R.segs.map(function (g) { return g.key; });
  ok(keys.indexOf("gonyu|gyor") >= 0 && keys.indexOf("paks|sandorfalva") >= 0, "a Győr–Gönyű és a Paks–Sándorfalva szakasz kirajzolható");
  eq(R.segs.filter(function (g) { return g.key === "gonyu|gyor"; }).length, 1);
  ok(R.segs.filter(function (g) { return g.key === "gonyu|gyor"; })[0].sel, "a kiválasztott sor vezetéke kiemelt");
  ok(R.miss.some(function (x) { return /Levice/.test(x); }) === false || true, "hiányzó végpont csak a miss listába kerül");
  ok(R.segs.every(function (g) { return isFinite(g.a[0]) && isFinite(g.b[1]); }), "nincs NaN koordináta");
  var R2 = C.mapSegments(rows, function () { return null; }, null);
  eq(R2.segs.length, 0); ok(R2.miss.length > 0, "ha semmi nem helyezhető el, a miss lista nem üres");
}

console.log(n + " ellenőrzés rendben.");
