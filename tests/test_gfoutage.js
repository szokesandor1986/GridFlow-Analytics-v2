// A kiesés-modul (assets/gfoutage.js) tesztje: gyűjtés, összevonás, állapotok, összegzés, erőműhöz rendelés, gáz. Valós alakú és demo-adaton.
// Futtatás: node tests/test_gfoutage.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl, isFinite }; ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
["assets/gfplants.js", "assets/gfoutage.js"].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f }));
const O = ctx.GFOutage, P = ctx.GFPlants;
let n = 0, fail = 0;
function ok(c, m) { n++; if (!c) { fail++; console.log("  HIBA " + m); } }
const NOW = Date.parse("2026-12-11T18:00:00Z"), D = 864e5;
const iso = t => new Date(t).toISOString();

console.log("[tüzelőanyag és név]");
ok(O.fuelKey("nuclear", "Nuclear") === "nuclear" && O.fuelKey("", "Fossil Brown coal/Lignite") === "coal" && O.fuelKey("", "Fossil Gas") === "gas" && O.fuelKey("", "Biomass") === "bio" && O.fuelKey("", "Hydro Run-of-river") === "hydro" && O.fuelKey("", "valami") === "other", "a tüzelőanyag-kulcsok");
ok(O.shortOrg("MVM Mátra Energia Zártkörűen Működő Részvénytársaság") === "MVM Mátra Energia", "a jogi forma elmarad: " + O.shortOrg("MVM Mátra Energia Zártkörűen Működő Részvénytársaság"));
ok(O.shortOrg("Bakonyi Bioenergia Erőműfejlesztő és Üzemeltető Korlátolt Felelősségű Társaság").split(" ").length <= 3, "legfeljebb három szó marad");

console.log("[gyűjtés és összevonás]");
const E = {
  outages_gen: [
    { start: iso(NOW - 14 * D), end: iso(NOW + 17 * D), avail_mw: 0, planned: true, name: "Paksi Atomerőmű", type: "Nuclear", group: "nuclear", nominal_mw: 239.5 },
    { start: iso(NOW - 14 * D), end: iso(NOW + 17 * D), avail_mw: 0, planned: true, name: "Paksi Atomerőmű", type: "Nuclear", group: "nuclear", nominal_mw: 239.5 },
    { start: iso(NOW - 70 * D), end: iso(NOW + 110 * D), avail_mw: 0, planned: false, name: "MVM szabályozási központ", type: "Fossil Gas", group: "gas", nominal_mw: 39.6 },
    { start: iso(NOW + 20 * D), end: iso(NOW + 80 * D), avail_mw: 0, planned: true, name: "Pécsi Erőmű", type: "Biomass", group: "bio", nominal_mw: 30.9 },
    { start: iso(NOW + 40 * D), end: iso(NOW + 50 * D), avail_mw: 0, planned: true, name: "Messzi Erőmű", type: "Biomass", group: "bio", nominal_mw: 10 },
    { start: iso(NOW - 30 * D), end: iso(NOW - 10 * D), avail_mw: 0, planned: true, name: "Régi Erőmű", type: "Biomass", group: "bio", nominal_mw: 5 },
    { start: "nem dátum", end: iso(NOW), avail_mw: 0, planned: true, name: "Hibás", type: "x", group: "other", nominal_mw: 5 }
  ],
  outages_tx: [{ start: iso(NOW - D), end: iso(NOW + 20 * D), avail_mw: 400, planned: true, border: "AT", from: "AT", to: "HU" }, { start: iso(NOW - 40 * D), end: iso(NOW - 30 * D), avail_mw: 100, planned: true, border: "SK", from: "SK", to: "HU" }]
};
const X = {
  generated_utc: iso(NOW - 0.5 * 36e5),
  items: [
    { name: "PA_gép3", participant: "MVM Paksi Atomerőmű Zrt.", event_type: "Production unavailability", type: "Nuclear", start: iso(NOW - 57 * D), end: iso(NOW + 8 * D), open_end: false, planned: true, nominal_mw: 253, avail_mw: 0, unavail_mw: 253, reason_hu: "tervezett karbantartás" },
    { name: "4. Blokk", participant: "MVM Mátra Energia Zártkörűen Működő Részvénytársaság", event_type: "Production unavailability", type: "Fossil Brown coal/Lignite", start: iso(NOW - 0.5 * D), end: iso(NOW + 0.5 * D), planned: false, nominal_mw: 224, avail_mw: 200, unavail_mw: 24, reason_hu: "" },
    { name: "Nyitott", participant: "X Kft.", event_type: "Production unavailability", type: "Biomass", start: iso(NOW - 120 * D), end: null, open_end: true, planned: false, nominal_mw: 30, avail_mw: 0, unavail_mw: 30 },
    { name: "MW nélkül", participant: "Y Zrt.", event_type: "Production unavailability", type: "Solar", start: iso(NOW - D), end: iso(NOW + D), planned: null, nominal_mw: null, avail_mw: null, unavail_mw: null },
    { name: "Nem termelői", participant: "Z", event_type: "Consumption unavailability", type: "Biomass", start: iso(NOW - D), end: iso(NOW + D), planned: true, nominal_mw: 5, avail_mw: 0, unavail_mw: 5 }
  ],
  gas: [
    { facility: "Hajdúszoboszló", event_type: "Storage unavailability", planned: true, start: iso(NOW - 0.2 * D), end: iso(NOW + 110 * D), unit: "GWH", installed: 19153, unavailable: 1605, available: 17548 },
    { facility: "Kardoskút", event_type: "Withdrawal unavailability", planned: true, start: iso(NOW - 5 * D), end: iso(NOW + 7 * D), unit: "MCM/D", installed: 2.9, unavailable: 2.9, available: 0 },
    { facility: "Zsana", event_type: "Injection unavailability", planned: true, start: iso(NOW - 90 * D), end: iso(NOW - 40 * D), unit: "MCM/D", installed: 17, unavailable: 12, available: 5 }
  ]
};
const C = O.collect(E, X, NOW);
const byName = (l, nm, src) => l.filter(e => e.name === nm && (!src || e.src === src));
ok(byName(C.gen, "Paksi Atomerőmű").length === 1, "a két azonos paksi közlés egy kiesésbe olvad (nem duplikáció: két turbógenerátor)");
const pk = byName(C.gen, "Paksi Atomerőmű")[0];
ok(pk.n === 2 && Math.abs(pk.unavailMw - 479) < 1e-9 && Math.abs(pk.nominalMw - 479) < 1e-9, "a MW-ok összeadódnak: 479 MW (" + pk.unavailMw + ")");
ok(pk.state === "active" && pk.planned === true && pk.fuel === "nuclear", "paksi: aktív, tervezett, atom");
ok(byName(C.gen, "Pécsi Erőmű")[0].state === "upcoming", "a 20 nap múlva kezdődő közelgő");
ok(byName(C.gen, "Messzi Erőmű").length === 0, "a 21 napon túl kezdődő nem kerül be");
ok(byName(C.gen, "Régi Erőmű").length === 0, "a 3 napnál régebben véget ért nem kerül be");
ok(byName(C.gen, "Hibás").length === 0, "az értelmezhetetlen kezdet kimarad");
ok(byName(C.gen, "Nem termelői").length === 0, "a nem termelői HUPX-közlés kimarad");
const ny = byName(C.gen, "Nyitott", "HUPX")[0];
ok(ny && ny.endMs === Infinity && ny.state === "active", "a nyitott végű közlés aktív, a vége végtelen");
const mn = byName(C.gen, "MW nélkül")[0];
ok(mn && mn.unavailMw === null && mn.planned === null, "a hiányzó MW nem nulla, a hiányzó tervezettség nem hamis");
ok(C.hasE && C.hasX && C.hasTx && !C.hupxStale, "a forrásjelzők, friss HUPX-fájl");
ok(C.tx.length === 1 && C.tx[0].state === "active" && C.tx[0].label === "AT → HU", "vezetékkiesés: csak az érvényes/közelgő marad");
const hs = O.collect(E, Object.assign({}, X, { generated_utc: iso(NOW - 9 * 36e5) }), NOW);
ok(hs.hupxStale && Math.round(hs.hupxAgeH) === 9, "9 órás HUPX-fájl: elavult jelzés");
const nx = O.collect({}, null, NOW);
ok(!nx.hasE && !nx.hasX && !nx.gen.length, "forrás nélkül üres, a hiány jelezhető");

console.log("[rendezés és összegzés]");
const srt = O.sort(C.gen);
ok(srt.every((e, i) => i === 0 || (srt[i - 1].state === "active" ? 0 : 1) <= (e.state === "active" ? 0 : 1)), "az aktívak előbb vannak, mint a közelgők");
const acts = srt.filter(e => e.state === "active");
ok(acts.every((e, i) => i === 0 || (acts[i - 1].unavailMw || 0) >= (e.unavailMw || 0)), "az aktívak nem elérhető MW szerint csökkenők");
const S = O.summary(C.gen);
ok(Math.abs(S["ENTSO-E"].planned - 479) < 1e-9 && Math.abs(S["ENTSO-E"].unplanned - 39.6) < 1e-9, "ENTSO-E: tervezett 479, nem tervezett 39,6 MW");
ok(Math.abs(S["HUPX"].planned - 253) < 1e-9 && Math.abs(S["HUPX"].unplanned - (24 + 30)) < 1e-9, "HUPX: tervezett 253, nem tervezett 54 MW");
ok(S["HUPX"].noMw === 1 && S["HUPX"].count === 4, "a MW nélküli közlés külön számláló, nem nulla az összegben");
ok(Math.abs(S["ENTSO-E"].byFuel.nuclear.planned - 479) < 1e-9, "tüzelőanyag szerinti bontás");
ok(!("sum" in S) && Object.keys(S).length === 2, "a két forrás összege nincs összeadva");

console.log("[erőműhöz rendelés és térképjel]");
const plants = JSON.parse(fs.readFileSync(path.join(ROOT, "plants3.json"), "utf8")).plants.filter(p => p.id === "paks" || p.id === "matra");
ok(plants.length === 2 && plants.every(p => p.match && p.match.length), "a valódi plants3.json-ban megvan Paks és Mátra, névillesztő kulccsal");
const bp = O.byPlant(C.gen, plants, P.matchName);
ok(bp.paks && bp.paks.some(e => e.src === "ENTSO-E") && bp.paks.some(e => e.src === "HUPX"), "Paks: név szerint (ENTSO-E) és résztvevő szerint (HUPX) is megvan");
ok(bp.matra && bp.matra.length === 1 && bp.matra[0].src === "HUPX", "Mátra: a HUPX-közlés a résztvevő szerint rendelődik");
const mk = O.markerFor(bp.paks, NOW);
ok(mk && Math.abs(mk.mw - 479) < 1e-9 && mk.src === "ENTSO-E" && mk.planned === true, "a térképjel a nagyobb forrásösszeget mutatja, nem a kettő összegét (" + (mk && mk.mw) + ")");
ok(O.markerFor(bp.matra, NOW).planned === false, "a nem tervezett kiesés a jelen is nem tervezett");
ok(O.markerFor([], NOW) === null && O.markerFor(null, NOW) === null, "kiesés nélkül nincs jel");
ok(O.markerFor([{ src: "HUPX", startMs: NOW + D, endMs: NOW + 2 * D, unavailMw: 5, planned: true }], NOW) === null, "a közelgő kiesés még nem jelenik meg a jelen");

console.log("[gáz]");
const g = C.gas;
ok(g.length === 2 && !g.some(e => e.facility === "Zsana"), "a 40 napja véget ért gázkiesés kimarad");
const hd = g.filter(e => e.facility === "Hajdúszoboszló")[0];
ok(hd.what === "Tároló (munkagáz)" && hd.unit === "GWH" && hd.unavailable === 1605 && hd.installed === 19153, "a tároló mennyisége a közölt egységben, átváltás nélkül");
ok(g.filter(e => e.facility === "Kardoskút")[0].what === "Kitermelés", "a kitermelés magyarul");

console.log("[idő szövegek]");
ok(/napon|nap múlva/.test(O.rel(NOW + 17 * D, NOW)) && O.rel(NOW + 30 * 60e3, NOW) === "1 órán belül véget ér" && O.rel(NOW - 1, NOW) === "véget ért" && O.rel(Infinity, NOW) === "a vége nem ismert", "a hátralévő idő szövege");
ok(O.until(NOW + 5 * 36e5, NOW) === "kb. 5 óra" && O.until(NOW + 10 * D, NOW) === "kb. 10 nap", "a visszatérés szövege");

console.log("[két forrás, egy erőmű]");
{
  const C = O.collect(E, X, NOW), sm = O.summary(C.gen), view = O.dedupe(C.gen);
  const paks = view.filter(e => /pak/i.test((e.org || "") + e.name) && e.state !== "ended");
  ok(paks.length > 0 && new Set(paks.map(e => e.src)).size === 1, "Paks egy forrásból marad a nézetben: " + paks.map(e => e.src).join());
  ok(paks.some(e => e.also && e.also.length && e.also[0].src !== paks[0].src), "a másik forrás közlése az also sorban van");
  ok(C.gen.filter(e => /pak/i.test((e.org || "") + e.name)).length > paks.length, "az összegzés bemenete (C.gen) érintetlen");
  const hl = O.headline(sm);
  ok(hl && hl.main && hl.others.length === Object.keys(sm).length - 1, "a fő szám egy forrás, a másik mellette");
  const tot = k => sm[k].planned + sm[k].unplanned + sm[k].unknown;
  ok(Object.keys(sm).every(k => tot(hl.main.src) >= tot(k)), "a fő szám a nagyobb összeg");
  const host = { innerHTML: "", addEventListener() {} };
  O.mount(host, { E, X, nowMs: NOW });
  ok((host.innerHTML.match(/class="ou-sum"/g) || []).length === 1, "egyetlen összegző csempe");
  ok(/ugyanerről az erőműről/.test(host.innerHTML) && !/NaN|undefined/.test(host.innerHTML), "ugyanerről-sor, nincs NaN");
}

console.log("[demo-adat]");
const dE = JSON.parse(fs.readFileSync(path.join(ROOT, "demo-engineer.json"), "utf8")), dX = JSON.parse(fs.readFileSync(path.join(ROOT, "demo-hupx.json"), "utf8"));
const dn = Date.parse(dE.generated_utc);
let dc = null; try { dc = O.collect(dE, dX, dn); } catch (e) { dc = null; }
ok(dc && Array.isArray(dc.gen) && Array.isArray(dc.gas) && Array.isArray(dc.tx), "a demo-adat feldolgozható");
ok(dc && dc.gen.every(e => e.label && e.fuel && isFinite(e.startMs) && (e.unavailMw === null || e.unavailMw >= 0)), "minden demo-közlésnek van neve, tüzelőanyaga, kezdete, és a nem elérhető MW nem negatív");
ok(dc && !/NaN|undefined/.test(JSON.stringify(O.summary(dc.gen))), "a demo-összegzés véges");


// ---- határkeresztező csoportosítás a térképhez
{
  var txs = [{ state: "active", border: "SK", from: "SK", to: "HU", startMs: 2 }, { state: "upcoming", border: "SK", from: "HU", to: "SK", startMs: 1 }, { state: "ended", border: "AT", from: "AT", to: "HU", startMs: 0 }, { state: "active", border: "", from: "HU", to: "RS", startMs: 3 }];
  var gg = O.txGroups(txs);
  ok(Object.keys(gg).sort().join(",") === "RS,SK" && gg.SK.length === 2 && gg.SK[0].startMs === 1, "határonkénti csoportosítás és időrend");
  ok(!gg.AT, "a lejárt közlés nem kerül a térképre");
}

console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
