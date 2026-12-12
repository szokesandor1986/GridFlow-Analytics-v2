// Az egységes erőműnézet tiszta részei (assets/gfplants3.js) és az erőmű-tábla (plants3.json) tesztje.
// Futtatás: node tests/test_gfplants3.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl, URLSearchParams }; ctx.window = ctx; ctx.globalThis = ctx;
ctx.GF = { esc: s => String(s), nf: x => String(x) };
vm.createContext(ctx);
["assets/gfplants.js", "assets/gfmap-hu.js", "assets/gfmap.js", "assets/gfplants3.js"].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx));
const P3 = ctx.GFPlants3, M = ctx.GFMap;
const doc = JSON.parse(fs.readFileSync(path.join(ROOT, "plants3.json"), "utf8"));
let n = 0, fail = 0;
function ok(c, m) { n++; if (!c) { fail++; console.log("  HIBA " + m); } }
const num = v => v != null && isFinite(v);

// ---------------------------------------------------------------- az erőmű-tábla
console.log("[plants3.json]");
ok(doc.schema === 3 && Array.isArray(doc.plants) && Array.isArray(doc.kinds), "a séma 3, vannak erőművek és típusok");
const ids = doc.plants.map(p => p.id);
ok(new Set(ids).size === ids.length, "az azonosítók egyediek");
const kindKeys = doc.kinds.map(k => k.k);
ok(doc.plants.every(p => kindKeys.includes(p.kind)), "minden erőmű ismert típusú");
ok(["nuclear", "gas", "coal", "solar", "wind", "bio", "hydro", "storage", "other"].every(k => kindKeys.includes(k)), "mind a kilenc típus szerepel (atom, gáz, szén, nap, szél, biomassza, víz, tároló, egyéb)");
ok(doc.plants.every(p => num(p.lat) && num(p.lon) && p.lat > 45.7 && p.lat < 48.7 && p.lon > 16 && p.lon < 23), "minden koordináta Magyarország téglalapjában van");
ok(doc.plants.every(p => p.mw == null || (num(p.mw) && p.mw > 0)), "a névleges teljesítmény pozitív szám vagy ismeretlen (null), sosem 0 helyettesítő");
ok(doc.plants.every(p => Array.isArray(p.src) && p.src.length > 0), "minden erőműnek van megnevezett forrása");
ok(doc.plants.every(p => !(p.units && p.units.length) || (p.match && p.match.length)), "ahol vannak egységek, van egyeztető tő is");
ok(doc.attribution && /OpenStreetMap/.test(doc.attribution), "az OpenStreetMap-forrásmegjelölés a fájlban van");
const byKind = k => doc.plants.filter(p => p.kind === k);
ok(byKind("nuclear").length === 1 && byKind("nuclear")[0].mw === 2000, "egy atomerőmű (Paks), 2000 MW");
ok(byKind("coal").length === 1 && byKind("coal")[0].id === "matra", "egy széntüzelésű erőmű (Mátra)");
ok(byKind("solar").length >= 40 && byKind("wind").length >= 10 && byKind("hydro").length >= 10 && byKind("storage").length >= 4, "nap-, szél-, víz- és tárolóerőművek is vannak");
const solarSum = byKind("solar").reduce((a, p) => a + (p.mw || 0), 0);
ok(solarSum > 1800 && solarSum < 2100, "a feltérképezett naperőművek összege az OSM-ből ≈ 1934 MW (" + solarSum.toFixed(0) + ")");
const paks = doc.plants.find(p => p.id === "paks");
ok(paks.units.length === 8 && P3.group(paks.units).length === 4 && P3.group(paks.units).every(g => g.units.length === 2), "Paks: nyolc turbógenerátor, négy blokk, blokkonként kettő");
ok(paks.facts.some(f => /becslés|számozásból/.test(f.t + " " + f.s)), "a blokk-turbógenerátor párosítás becslésként van megjelölve");
const matra = doc.plants.find(p => p.id === "matra");
ok(matra.units.length === 3 && !matra.units.some(u => u.b != null), "Mátra: három egység, a blokkhoz rendelést nem állítjuk");
ok(doc.plants.filter(p => p.facts).every(p => p.facts.every(f => f.t && f.s)), "minden megadott tény mellett ott a forrás");

// ---------------------------------------------------------------- állapotok, a valós ENTSO-E egységnevekkel
console.log("[állapotok]");
const ts = []; for (let i = 0; i < 48; i++) ts.push(new Date(Date.UTC(2026, 10, 22, 12 + i)).toISOString());
const units = [];
doc.plants.forEach(p => (p.units || []).forEach((u, i) => units.push({ name: u.n, type: "x", group: p.fuel === "other" ? "other" : p.fuel, mw: ts.map((_, k) => p.id === "kelenfold" ? 0 : (k === 47 ? 100 + i : 100 + i)) })));
units.push({ name: "ISMERETLEN_gép9", type: "x", group: "gas", mw: ts.map(() => 50) });
const E = { hourly_ts: ts, units, installed_mw: { nuclear: 2000, gas: 2900, coal: 700, solar: 8500, wind: 330, bio: 300, hydro: 60 }, generation: { nuclear: ts.map(() => 1500), gas: ts.map(() => null), coal: ts.map(() => 240) } };
const now = Date.parse(ts[47]);
const R = P3.states(doc, E, now);
ok(Object.keys(R.states).length === doc.plants.length, "minden erőműhöz van állapot");
ok(R.states.paks.state === "producing" && R.states.paks.units.length === 8, "Paks termel, mind a nyolc egység párosul");
ok(R.states.matra.state === "producing" && R.states.matra.units.length === 3, "Mátra termel, mind a három egység párosul");
ok(R.states.kelenfold.state === "idle" && R.states.kelenfold.mw === 0, "Kelenföld: a mért 0 MW állapota „áll”, nem „nincs adat”");
ok(R.states.dunamenti.units.length === 3 && R.states.csepel.units.length === 3, "Dunamenti és Csepel egységei párosulnak");
ok(R.unmatched.length === 1 && R.unmatched[0].name === "ISMERETLEN_gép9", "a nem párosítható egység a „nem rendelhető” listába kerül, nem kap erőművet");
ok(R.ambiguous.length === 0, "egyik egység sem illik két erőműhöz");
const noUnits = doc.plants.filter(p => !(p.units && p.units.length));
ok(noUnits.every(p => R.states[p.id].state === "nodata"), "egység nélküli erőműnek nincs élő érték: „nincs adat”, nem 0");
// egy egységnév sem párosulhat két erőműhöz a teljes tábla szerint
const allNames = units.map(u => u.name), owners = {};
doc.plants.forEach(p => (R.states[p.id].units || []).forEach(u => { owners[u.unit.name] = (owners[u.unit.name] || 0) + 1; }));
ok(allNames.filter(x => x !== "ISMERETLEN_gép9").every(x => owners[x] === 1), "minden valós egységnév pontosan egy erőműhöz tartozik");
// hiányzó érték nem lesz nulla
const E2 = JSON.parse(JSON.stringify(E)); E2.units.forEach(u => { u.mw = u.mw.map((v, i) => (i > 40 ? null : v)); });
const R2 = P3.states(doc, E2, now);
ok(R2.states.paks.state !== "idle", "ha az utolsó órák hiányoznak, az erőmű nem lesz „0 MW”");
ok(R2.states.paks.mw === 828 || R2.states.paks.state === "stale" || R2.states.paks.state === "producing", "a hiányzó órák helyett az utolsó közölt érték vagy „nincs friss érték” áll");
ok(P3.states(null, E, now).unmatched.length === 0, "tábla nélkül üres állapot, nincs hiba");

// ---------------------------------------------------------------- típusösszesítő és lefedettség
console.log("[összesítők]");
const KS = P3.kindSummary(doc, E, 47);
const K = k => KS.filter(x => x.k === k)[0];
ok(K("nuclear").installed === 2000 && K("nuclear").gen === 1500 && Math.abs(K("nuclear").frac - 0.75) < 1e-9, "atom: beépített 2000, termelés 1500, arány 0,75");
ok(K("gas").gen === null && K("gas").frac === null, "ha az óra termelése hiányzik, null marad (nem 0)");
ok(K("storage").installed === null && K("storage").gen === null, "a tárolónak nincs ENTSO-E csoportja: nincs kitalált érték");
ok(K("other").installed === null, "a geotermikus erőmű nem veszi át az ENTSO-E „egyéb” aggregátumot");
ok(KS.length === doc.kinds.length && KS.every(x => x.n === byKind(x.k).length), "a darabszámok a táblából jönnek");
const KS2 = P3.kindSummary(doc, null, -1);
ok(KS2.every(x => x.installed === null && x.gen === null), "ENTSO-E adat nélkül minden érték null");
const COV = P3.coverage(doc, E);
const C = g => COV.filter(x => x.group === g)[0];
ok(C("nuclear").rest === 0 && !C("nuclear").over, "atom: a térkép lefedi az országos kapacitást");
ok(C("coal").over === true && C("coal").rest === 0, "szén: ha az OSM összege nagyobb, „eltérő definíció” jelzés, a maradék nem negatív");
ok(C("solar").share > 0.2 && C("solar").share < 0.25 && C("solar").rest > 6000, "nap: a térkép az országos kapacitás kb. 23%-át mutatja");
ok(COV.length === 7 && COV.every(x => num(x.mapped)), "hét csoport, mindegyiknél van térképi összeg");
ok(P3.coverage(doc, null).every(x => x.installed === null && x.rest === null && x.share === null), "ENTSO-E adat nélkül nincs kitalált lefedettség");

// ---------------------------------------------------------------- idősor és vonal
console.log("[idősor]");
const u = { mw: [1, 2, null, 4, 5, null, null] };
const ts7 = ts.slice(0, 7);
const S = P3.series(u, ts7, Date.parse(ts7[6]), 72);
ok(S && S.v.length === 5 && S.v[4] === 5 && S.max === 5 && S.n === 4, "az idősor az utolsó közölt értékig tart, a lyuk megmarad (null)");
ok(S.v[2] === null, "a hiányzó óra null, nem 0");
ok(P3.series(u, ts7, Date.parse(ts7[1]), 72).v.length === 2, "a jövőbeli rácspontot nem vesszük figyelembe");
ok(P3.series({ mw: [null, null] }, ts7, now, 72) === null, "közölt érték nélkül nincs idősor");
ok(P3.series(u, ts7, Date.parse(ts7[6]), 2).v.length === 2, "az n óra szerinti vágás működik");
const d = P3.sparkPath([0, 5, null, 10], 200, 34, 10);
ok(/^M/.test(d) && (d.match(/M/g) || []).length === 2 && !/NaN/.test(d), "a lyuk megszakítja a vonalat (két szakasz), nincs NaN");
ok(P3.sparkPath([], 200, 34, 1) === "" && !/NaN/.test(P3.sparkPath([3], 200, 34, 0)), "üres és egypontos vonal nem hibás");
const y0 = parseFloat(P3.sparkPath([0, 10], 200, 34, 10).match(/M[\d.]+,([\d.]+)/)[1]);
ok(y0 > 28 && y0 <= 32, "a nulla az ábra alján van");

// ---------------------------------------------------------------- kiesések
const o = { start: "2026-11-22T00:00:00Z", end: "2026-11-23T00:00:00Z" };
ok(P3.outageNow(o, Date.parse("2026-11-22T12:00:00Z")) && !P3.outageNow(o, Date.parse("2026-11-23T00:00:00Z")) && !P3.outageNow(o, Date.parse("2026-11-21T23:59:00Z")), "a kiesés a kezdettől a végéig (a végpont nélkül) érvényes");

// ---------------------------------------------------------------- erőműsémák: melyik séma, mi a mozgás valós alapja
console.log("[séma és mozgás]");
const SCN = { nuclear: {}, hydro: {}, ccgt: {}, coal: {}, gt: {}, geo: {}, kelenfold: {}, solar: {}, wind: {}, storage: {}, bio: {} };
const pk = doc.plants.find(p => p.id === "paks");
ok(P3.sceneFor(pk, SCN) === "nuclear", "Paks → atomerőmű-séma");
ok(P3.sceneFor(doc.plants.find(p => p.id === "tiszalok"), SCN) === "hydro", "a vízerőmű → vízerőmű-séma");
ok(P3.sceneFor(doc.plants.find(p => p.id === "gonyu"), SCN) === "ccgt", "Gönyű (kombinált ciklus) → kombinált ciklusú séma");
const byid = id => doc.plants.find(p => p.id === id);
ok(P3.sceneFor(byid("liter"), SCN) === "gt" && P3.sceneFor(byid("sajoszoged"), SCN) === "gt" && P3.sceneFor(byid("lorinci"), SCN) === "gt", "az egyszerű gázturbinás erőművekhez gázturbinás séma tartozik, nem kombinált ciklusú");
ok(P3.sceneFor(byid("kelenfold"), SCN) === "kelenfold" && P3.sceneFor(byid("gonyu"), SCN) === "ccgt", "Kelenföld a saját általános szerkezetű sémáját kapja, a többi kombinált ciklusú erőmű a kombinált ciklusú sémát");
ok(P3.sceneFor(byid("matra"), SCN) === "coal" && P3.sceneFor(byid("tura_geo"), SCN) === "geo", "szénerőmű → szénsémája, geotermikus erőmű → geotermikus séma");
ok(["solar", "wind", "storage"].every(k => doc.plants.filter(p => p.kind === k).every(p => P3.sceneFor(p, SCN) === k)), "minden napelemes, szél- és tárolóerőműhöz a saját típusa szerinti séma tartozik");
ok(doc.plants.every(p => P3.sceneFor(p, SCN) !== null), "az adatbázis minden erőművéhez tartozik séma (" + doc.plants.length + " erőmű)");
ok(P3.sceneFor(byid("dunamenti"), { nuclear: {} }) === null, "ha a séma nincs betöltve, nincs séma (nem hibázik)");
ok(P3.sceneVariant(byid("szarvas_biogaz")) === "gas" && P3.sceneVariant(byid("zoldforras")) === "gas" && P3.sceneVariant(byid("ajka")) === "steam" && P3.sceneVariant(byid("fkf")) === "steam" && P3.sceneVariant(byid("matra")) === null, "biomassza: biogázüzem → fermentoros nézet, a többi → kazános; más típusnál nincs nézet");
ok(P3.sceneExact(pk) && P3.sceneExact(byid("gonyu")) && P3.sceneExact(byid("liter")) && !P3.sceneExact(byid("matra")) && !P3.sceneExact(byid("ujpest")) && !P3.sceneExact(byid("tiszalok")), "pontos felépítés csak ott, ahol ismert; a többinél a séma elvi (típus szerinti)");
ok(P3.sceneFor(pk, {}) === null && P3.sceneFor(null, SCN) === null, "séma nélkül, vagy erőmű nélkül nincs séma");
let L = P3.liveBasis({ mw: 1500, state: "producing", frac: 0.75 }, null);
ok(L.basis === "unit" && L.run === true && L.frac === 0.75, "egységszintű mérésnél a mozgás a mért értéket követi");
L = P3.liveBasis({ mw: 0, state: "idle", frac: 0 }, { gen: 900, frac: 0.5 });
ok(L.basis === "unit" && L.run === false, "mért 0 MW: a séma áll (a típus összesítése nem írja felül)");
L = P3.liveBasis({ state: "nodata" }, { gen: 120, frac: 0.2 });
ok(L.basis === "kind" && L.run === true && L.mw === 120, "egységmérés nélkül a típus összesítése az alap, és ez külön jelölve van");
L = P3.liveBasis({ state: "nodata" }, { gen: 0, frac: 0 });
ok(L.basis === "kind" && L.run === false, "a típus 0 MW-ja: áll");
L = P3.liveBasis({ state: "nodata" }, { gen: null, frac: null });
ok(L.basis === "none" && L.run === null && L.mw === null, "nincs adat: nem nulla, hanem ismeretlen (a séma áll)");
L = P3.liveBasis({ mw: 10, state: "producing", frac: 4 }, null);
ok(L.frac === 1, "a terhelési arány 1-nél nem lehet nagyobb");
const live = n => ({ latest: { mw: n } });
let B = P3.blocks(pk, { PA_gép1: live(240), PA_gép2: live(241), PA_gép3: live(0), PA_gép4: live(0), PA_gép5: live(250), PA_gép6: live(249), PA_gép7: live(250), PA_gép8: live(250) });
ok(B && B.n === 4 && B.running === 3 && B.unknown === 0 && B.items[0].mw === 481 && B.items[1].on === false, "Paks: négy blokk, három termel, a második áll");
B = P3.blocks(pk, { PA_gép1: live(0) });
ok(B.items[0].on === null, "egyetlen nulla nem jelent blokkállást");
B = P3.blocks(pk, {});
ok(B && B.n === 4 && B.running === 0 && B.unknown === 4 && B.items.every(i => i.mw === null && i.on === null), "mérés nélkül a blokkok állapota ismeretlen, nem „áll”");
B = P3.blocks(pk, { PA_gép1: live(240) });
ok(B.items[0].on === true && B.items[0].complete === false && B.items[1].on === null, "félig mért blokk: termel, de nem teljes, a többi ismeretlen");
ok(P3.blocks(doc.plants.find(p => p.id === "csepel"), {}) === null, "blokkbesorolás nélküli erőműnél nincs blokkösszegzés");
ok(P3.speedFactor(0) === 0.5 && P3.speedFactor(1) === 2 && P3.speedFactor(null) === 1 && P3.speedFactor(7) === 2, "a mozgássebesség 0,5 és 2 közötti, ismeretlen terhelésnél 1");

// ---------------------------------------------------------------- szöveg: nem „áram” az energia
const src = fs.readFileSync(path.join(ROOT, "assets/gfplants3.js"), "utf8");
ok(!/villamos áram|áramtermel|áramfogyaszt|áramrendszer|áramot term/i.test(src), "a szövegekben nincs „áram” az energia helyén");
// ---------------------------------------------------------------- az animáció mindig látszik: közös sémarajzoló és beágyazható séma
ok(typeof P3.renderScene === "function" && typeof P3.mountScene === "function", "a séma önállóan is kirajzolható (Most fejezet), nem csak kijelöléskor");
ok(/FEATURED = "paks"/.test(src) && /function showFeatured/.test(src), "kijelölés nélkül is a paksi séma látszik az Erőművek fejezetben");
ok(/renderList\(\)[\s\S]{0,80}showFeatured\(\)|map\.select\(null\); showFeatured\(\)/.test(src), "a lista visszaállításakor a séma nem tűnik el");
const nowSrc = fs.readFileSync(path.join(ROOT, "assets/gfnow.js"), "utf8");
ok(!/nowScene|mountScene/.test(nowSrc), "a sémarajz csak az Erőművek fejezetben van, a Most fejezetben nincs (elég egyszer)");
ok(/world: true/.test(nowSrc) && /setGrid\(true\)/.test(nowSrc), "a kezdőtérkép Európáig nagyítható és mutatja az átviteli hálózatot");
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
