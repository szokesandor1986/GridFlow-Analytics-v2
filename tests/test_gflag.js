// A forrásadat-késés jelzésének (assets/gf.js: GF.lagH, GF.lastDataTs, GF.state, GF.banners) tesztje Node-ban. Futtatás: node tests/test_gflag.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const el = { innerHTML: "" };
const elStub = () => ({ setAttribute() {}, removeAttribute() {}, getAttribute() { return null; }, addEventListener() {}, appendChild() {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, style: {}, querySelector() { return null; }, querySelectorAll() { return []; } });
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl, setTimeout, clearTimeout, URLSearchParams, location: { search: "", hash: "" }, localStorage: { getItem() { return null; }, setItem() {} }, matchMedia() { return { matches: false, addEventListener() {}, addListener() {} }; }, addEventListener() {}, navigator: { userAgent: "node" } };
ctx.document = Object.assign(elStub(), { readyState: "complete", documentElement: elStub(), body: elStub(), head: elStub(), getElementById() { return null; }, createElement: elStub, addEventListener() {} });
ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../assets/gf.js"), "utf8"), ctx);
const GF = ctx.GF;
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log("  ok   " + m); };
const HOUR = 3600e3, iso = (ms) => new Date(ms).toISOString();
const NOW = Date.UTC(2026, 11, 2, 21, 40);

ok(Math.abs(GF.lagH(iso(NOW - 5.7 * HOUR), NOW) - 4.7) < 0.01, "az óra kezdete 5,7 órája: az óra vége 4,7 órája ért véget");
ok(GF.lagH(iso(NOW - 0.2 * HOUR), NOW) === 0, "a még le nem zárult óra késése 0, nem negatív");
ok(GF.lagH(null, NOW) === null && GF.lagH("hibás", NOW) === null, "hiányzó vagy hibás időnél null, nem 0");
ok(Math.abs(GF.lagH(iso(NOW - 2 * HOUR), NOW, 0) - 2) < 0.01, "pillanatértéknél (0 órás fedés) az időponttól számol");
let tm = GF.timeMeta({ dataUtc: iso(NOW - 5 * HOUR), generatedUtc: iso(NOW - 2 * HOUR), now: NOW });
ok(tm.sourceLagH === 2 && tm.collectionAgeH === 2, "a forráskésés a közölt óra végétől a futásig, a gyűjtési kor a futástól mostanáig számolódik");
tm = GF.timeMeta({ dataUtc: "hibás", generatedUtc: "hibás", now: NOW });
ok(tm.dataUtc === null && tm.generatedUtc === null && tm.sourceLagH === null && tm.collectionAgeH === null, "hibás időbélyegeknél a késések ismeretlenek maradnak");
const timeHtml = GF.timeMetaHTML({ dataUtc: iso(NOW - 5 * HOUR), generatedUtc: iso(NOW - 2 * HOUR), now: NOW });
ok(/Adat időszaka/.test(timeHtml) && /Gyűjtőfutás indulása/.test(timeHtml) && /Forráskésés a futáskor/.test(timeHtml) && !/NaN|undefined/.test(timeHtml), "az átláthatósági blokk mindhárom időpontot érthetően mutatja");

let st = GF.state({ generatedUtc: iso(NOW - 10 * 60e3), now: NOW, staleHours: 3, dataUtc: iso(NOW - 5.7 * HOUR) });
ok(st.kind === "lag" && st.lagging, "friss fájl, de 4,7 órával lezárult adat: „lag” állapot");
st = GF.state({ generatedUtc: iso(NOW - 10 * 60e3), now: NOW, staleHours: 3, dataUtc: iso(NOW - 2.5 * HOUR) });
ok(st.kind === "live", "1,5 órás késés még rendben (a szokásos közlési csúszás)");
st = GF.state({ generatedUtc: iso(NOW - 10 * 60e3), now: NOW, staleHours: 3 });
ok(st.kind === "live" && st.lagH === null, "dataUtc nélkül a régi viselkedés marad");
st = GF.state({ generatedUtc: iso(NOW - 6 * HOUR), now: NOW, staleHours: 3, dataUtc: iso(NOW - 9 * HOUR) });
ok(st.kind === "stale" && !st.lagging, "ha a fájl maga régi, az „elavult” az elsődleges, nem duplázódik");
st = GF.state({ demo: true, generatedUtc: iso(NOW), now: NOW, dataUtc: iso(NOW - 9 * HOUR) });
ok(st.kind === "demo", "demo adatnál nem jelez késést");
st = GF.state({ generatedUtc: iso(NOW), now: NOW, dataUtc: iso(NOW - 4 * HOUR), lagHours: 6 });
ok(st.kind === "live", "a küszöb felülírható (lagHours)");

const host = { innerHTML: "" };
st = GF.banners(host, { generatedUtc: iso(NOW - 10 * 60e3), now: NOW, staleHours: 3, dataUtc: iso(NOW - 5.7 * HOUR), what: "a rendszerábra adatai" });
ok(/Késő forrásadat/.test(host.innerHTML) && /órája volt/.test(host.innerHTML) && /adatfájl 10 perce frissült/.test(host.innerHTML), "a sáv kimondja a késést és hogy a fájl friss: " + host.innerHTML.replace(/<[^>]+>/g, "").slice(0, 160));
ok(!/NaN|undefined|null/.test(host.innerHTML), "nincs NaN/undefined a sávban");
ok(/Késő forrásadat/.test(GF.stateTag(st)) && /késéssel közöl/.test(GF.stateTag(st)), "az állapotcímke szöveggel is jelez (nem csak színnel)");
GF.banners(host, { generatedUtc: iso(NOW - 10 * 60e3), now: NOW, dataUtc: iso(NOW - 2 * HOUR) });
ok(!/Késő/.test(host.innerHTML), "normál késésnél nincs sáv");

// forrás- és gyűjtési késés szétválasztása
st = GF.state({ generatedUtc: iso(NOW - 3 * HOUR), now: NOW, staleHours: 6, dataUtc: iso(NOW - 3 * HOUR - 2.5 * HOUR) });
ok(!st.lagging && Math.abs(st.srcLagH - 1.5) < 0.01 && Math.abs(st.lagH - 4.5) < 0.01, "a forráskésés a gyűjtés idejéhez mér (1,5 óra), az összkésés a mostanihoz (4,5 óra)");
st = GF.state({ generatedUtc: iso(NOW - 3 * HOUR), now: NOW, staleHours: 6, dataUtc: iso(NOW - 3 * HOUR - 5.5 * HOUR) });
ok(st.lagging && Math.abs(st.srcLagH - 4.5) < 0.01, "4,5 órás forráskésés a gyűjtéskor: jelez (küszöb 4 óra)");
st = GF.state({ generatedUtc: iso(NOW - 2 * HOUR), now: NOW, staleHours: 3, collectHours: 1.5, dataUtc: iso(NOW - 3 * HOUR) });
ok(st.slow && !st.lagging && st.kind === "live", "2 órás fájl, normál forráskésés: csak a gyűjtés csúszik (slow)");
GF.banners(host, { generatedUtc: iso(NOW - 2 * HOUR), now: NOW, staleHours: 3, collectHours: 1.5, dataUtc: iso(NOW - 3 * HOUR) });
ok(/Csúszik a gyűjtés/.test(host.innerHTML) && !/Késő forrásadat/.test(host.innerHTML) && /2 órája frissült|2 órája/.test(host.innerHTML), "a sáv a gyűjtés csúszását mondja, nem a forrásét: " + host.innerHTML.replace(/<[^>]+>/g, "").slice(0, 120));
st = GF.state({ generatedUtc: iso(NOW - 2 * HOUR), now: NOW, staleHours: 3 });
ok(!st.slow, "collectHours nélkül (lassan frissülő oldalak) nincs „csúszik” jelzés");
st = GF.state({ generatedUtc: iso(NOW - 10 * 60e3), now: NOW, staleHours: 3, collectHours: 1.5, dataUtc: iso(NOW - 3 * HOUR) });
ok(!st.slow && !st.lagging, "friss fájl, szokásos forráskésés: semmi sem jelez");

const ts = [0, 1, 2, 3, 4, 5].map((i) => iso(NOW - (5 - i) * HOUR));
const E = { hourly_ts: ts, generation: { gas: [1, 1, 1, 1, null, null], nuclear: [1, 1, 1, null, null, null] }, load: { actual: [1, 1, 1, 1, 1, null] } };
ok(GF.lastDataTs(E) === ts[4], "a legkésőbbi nem üres óra a termelésből és a fogyasztásból");
ok(GF.lastDataTs({ hourly_ts: ts, generation: { gas: [null, null, null, null, null, null] } }) === null, "csupa hiányzó érték: null");
ok(GF.lastDataTs(null) === null, "hiányzó fájl: null");
console.log("\n" + n + " ellenőrzés rendben.");
