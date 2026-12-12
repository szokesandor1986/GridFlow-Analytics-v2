// A főoldali „A nap alakja” számításainak (assets/gfday.js) tesztje Node-ban, szintetikus és demo adattal.
// Futtatás:  node tests/test_gfday.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl, isFinite, parseInt };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfday.js"), "utf8"), ctx);
const G = ctx.GFDay;
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log("  ok   " + m); };
const eq = (a, b, m) => { assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m + " (" + JSON.stringify(a) + " vs " + JSON.stringify(b) + ")"); n++; console.log("  ok   " + m); };
const near = (a, b, t, m) => ok(Math.abs(a - b) <= t, m + " (" + a + " vs " + b + ")");
const iso = (ms) => new Date(ms).toISOString().replace(".000Z", "Z");
const H = 3600000;
function hours(startIso, count) { const t0 = +new Date(startIso); return Array.from({ length: count }, (_, i) => iso(t0 + i * H)); }

console.log("[helyi nap és óraátállítás]");
eq(G.localDate("2026-11-28T23:30:00Z"), "2026-11-29", "UTC 23:30 már a következő helyi nap (CET)");
eq(G.localDate("2026-07-01T22:30:00Z"), "2026-07-02", "nyáron UTC 22:30 már a következő helyi nap (CEST)");
eq(G.localHour("2026-07-01T10:00:00Z"), 12, "a helyi óra nyáron UTC+2");
eq(G.localHour("2026-11-28T23:00:00Z"), 0, "éjfél helyi óra 0 (nem 24)");
const dd = G.days(hours("2026-03-27T23:00:00Z", 24 * 4));
const d29 = dd.filter((d) => d.day === "2026-03-29")[0];
eq(d29.hours, 23, "a tavaszi átállás napja 23 órás");
const dd2 = G.days(hours("2026-10-23T22:00:00Z", 24 * 4));
eq(dd2.filter((d) => d.day === "2026-10-25")[0].hours, 25, "az őszi átállás napja 25 órás");
eq(G.dayIndices(hours("2026-11-27T23:00:00Z", 30), "2026-11-28").length, 24, "egy szokásos nap 24 órás");

// ---- szintetikus adat: öt teljes nap + ma részben
function synth(opts) {
  const start = "2026-11-17T23:00:00Z", N = 24 * 8;
  const ts = hours(start, N);
  const lh = ts.map(G.localHour);
  const mk = (f) => ts.map((t, i) => f(i, lh[i], G.localDate(t)));
  const solarF = (h) => (h >= 8 && h <= 16 ? 100 * (1 - Math.abs(h - 12) / 5) : 0);
  const E = {
    hourly_ts: ts,
    load: { actual: mk((i, h) => 5000 + 40 * h + (opts.rampBoost && i >= 24 * 7 ? 0 : 0)), forecast: mk((i, h) => 5000 + 40 * h) },
    generation: {}, solar_wind_forecast: { solar: mk((i, h) => solarF(h)), wind: mk(() => 100) }
  };
  const ramp = (day, h) => (h >= 15 && h <= 18 ? (h - 14) * (day === opts.bigDay ? 400 : 100) : h > 18 ? 4 * (day === opts.bigDay ? 400 : 100) : 0);
  E.load.actual = mk((i, h, d) => 5000 + ramp(d, h));
  E.load.forecast = E.load.actual.slice();
  ["nuclear", "gas", "coal", "bio", "hydro", "other"].forEach((g) => { E.generation[g] = mk(() => 400); });
  E.generation.solar = mk((i, h) => solarF(h));
  E.generation.wind = mk(() => 100);
  return { E, ts, lh };
}
const S = synth({ bigDay: "2026-11-24" });
const days = G.days(S.ts);
const dayNames = days.map((d) => d.day);

console.log("[nettó terhelés]");
const m0 = G.build(S.E, null, dayNames[3]);
eq([m0.n, m0.hour[0], m0.hour[23]], [24, 0, 23], "a nap 24 órás, helyi óra 0–23");
const k12 = 12;
near(m0.nl.values[k12], m0.load.actual[k12] - 100 - 100, 1e-9, "NL = fogyasztás − szél − nap (déli óra)");
ok(m0.nl.src.every((s) => s === "measured"), "csupa mért bemenetnél az NL számított (measured forrás)");
// hiányzó mért szél: az óra az előrejelzésből jön, előrejelzettként jelölve
const E2 = JSON.parse(JSON.stringify(S.E)); const i2 = G.dayIndices(E2.hourly_ts, dayNames[3])[10];
E2.generation.wind[i2] = null;
const m2 = G.build(E2, null, dayNames[3]);
eq(m2.nl.src[10], "forecast", "hiányzó mért szél: az NL az előrejelzésből jön és előrejelzettként jelölt");
near(m2.nl.values[10], m2.load.forecast[10] - m2.fc.wind[10] - m2.fc.solar[10], 1e-9, "az előrejelzett NL értéke a fogyasztás- és nap/szél-előrejelzésből számolt");
E2.solar_wind_forecast.wind[i2] = null;
const m3 = G.build(E2, null, dayNames[3]);
eq([m3.nl.values[10], m3.nl.src[10]], [null, null], "mért és előrejelzés is hiányzik: az NL hiányzik, nem nulla");
ok(m3.nl.values[9] !== null && m3.nl.values[11] !== null, "a szomszédos órák érintetlenek");
// halmozott termelés érvényessége
const E3 = JSON.parse(JSON.stringify(S.E)); const i3 = G.dayIndices(E3.hourly_ts, dayNames[3])[5];
["nuclear", "gas", "coal", "bio"].forEach((g) => { E3.generation[g][i3] = null; });
const m4 = G.build(E3, null, dayNames[3]);
eq([m4.genOk[5], m4.genTotal[5]], [false, null], "négy hiányzó típus: a halmozott termelés az órában nem érvényes (null, nem részösszeg)");
eq(m4.genOk[6], true, "a következő óra érvényes");

console.log("[esti rámpa]");
const mb = G.build(S.E, null, "2026-11-24");
ok(mb.ramp !== null, "van esti rámpa");
// kézi számítás: NL(14)=5000+0−100−60=4840, NL(17)=5000+1200−100−0=6100 → 1260 MW; a 15→18 ablak 1240 MW, tehát a 14→17 a legnagyobb
eq([mb.hour[mb.ramp.from], mb.hour[mb.ramp.to]], [14, 17], "a legnagyobb háromórás emelkedés 14:00 és 17:00 között");
near(mb.ramp.delta, 1260, 1e-6, "az emelkedés kézzel újraszámolva: 1260 MW");
near(mb.ramp.avg, mb.ramp.delta / 3, 1e-9, "az átlag MW/h a háromórás emelkedés harmada");
ok(mb.ramp.maxHourly >= mb.ramp.avg - 1e-9, "a legnagyobb egyórás emelkedés legalább az átlag");
eq(mb.ramp.quality, "calculated", "mért bemenetnél a rámpa számított");
// hiányzó végpont: a rámpa más ablakot választ vagy hiányzik
const E5 = JSON.parse(JSON.stringify(S.E)); const ii = G.dayIndices(E5.hourly_ts, "2026-11-24");
[ii[18]].forEach((i) => { E5.load.actual[i] = null; E5.load.forecast[i] = null; });
const m5 = G.build(E5, null, "2026-11-24");
ok(m5.ramp === null || (m5.hour[m5.ramp.to] !== 18 && m5.hour[m5.ramp.from] !== 18), "hiányzó óránál nem számol átkötéssel (a 18:00-s óra nem végpont)");
// előrejelzés alapú rámpa jelölése
const E6 = JSON.parse(JSON.stringify(S.E)); G.dayIndices(E6.hourly_ts, "2026-11-24").slice(16).forEach((i) => { E6.load.actual[i] = null; });
const m6 = G.build(E6, null, "2026-11-24");
eq(m6.ramp && m6.ramp.quality, "forecast", "előrejelzett végpontnál a rámpa előrejelzettként jelölt");
// DST nap: a rámpa a helyi órákra vonatkozik
const SD = (() => { const ts = hours("2026-03-28T23:00:00Z", 23); return { hourly_ts: ts, load: { actual: ts.map((t) => 5000 + 100 * Math.max(0, G.localHour(t) - 14)), forecast: ts.map(() => null) }, generation: {}, solar_wind_forecast: { solar: ts.map(() => 0), wind: ts.map(() => 0) } }; })();
["nuclear", "gas", "coal", "bio", "hydro", "other", "solar", "wind"].forEach((g) => { SD.generation[g] = SD.hourly_ts.map(() => 0); });
const md = G.build(SD, null, "2026-03-29");
eq(md.n, 23, "a tavaszi átállás napján 23 óra van a modellben");
ok(md.ramp && md.hour[md.ramp.to] - md.hour[md.ramp.from] === 3, "a rámpa a helyi órákra számol az átállás napján is");

console.log("[ár és import]");
const quarters = (startIso, vals) => { const t0 = +new Date(startIso); return { ts: vals.map((_, i) => iso(t0 + i * 900000)), vals }; };
const q = quarters("2026-11-24T10:00:00Z", [10, 20, 30, 40, 5, 5, null, 5]);
const Dp = { prices: { ts: q.ts, zones: { HU: q.vals } } };
const hp = G.hourlyPrice(Dp, ["2026-11-24T10:00:00Z", "2026-11-24T11:00:00Z", "2026-11-24T12:00:00Z"]);
eq(hp, [25, null, null], "az óránkénti ár a négy negyedóra átlaga; hiányzó negyedóránál nincs érték; a rácson kívüli óra hiányzik");
const Dh = { prices: { ts: ["2026-11-24T10:00:00Z", "2026-11-24T11:00:00Z"], zones: { HU: [90, -4] } } };
eq(G.hourlyPrice(Dh, ["2026-11-24T10:00:00Z", "2026-11-24T11:00:00Z"]), [90, -4], "óránkénti rácsnál az óra értéke");
eq(G.hourlyPrice({}, ["x"]), [null], "ár nélkül minden érték hiányzik");
const Dn = { hourly_ts: ["2026-11-24T10:00:00Z", "2026-11-24T11:00:00Z", "2026-11-24T12:00:00Z"], net_import_mw: [100, -50, 70], complete: [true, true, false] };
eq(G.netImportHourly(Dn, Dn.hourly_ts), [100, -50, null], "a nem teljes óra nettó importja hiányzik (nem részösszeg)");

console.log("[megfigyelés]");
const models = dayNames.map((d) => G.build(S.E, null, d));
const ti = dayNames.indexOf("2026-11-24");
const withPrice = (m, p) => Object.assign({}, m, { price: p });
const negModels = models.slice(); negModels[ti] = withPrice(models[ti], models[ti].price.map((_, k) => (k >= 11 && k <= 14 ? -5 - k : 40)));
const o1 = G.observation(negModels, ti);
eq([o1.id, o1.count, o1.first, o1.last, o1.min, o1.minHour], ["negativ-ar", 4, 11, 15, -19, 14], "negatív ár: óraszám, időablak és mélypont az adatból");
const o2 = G.observation(models, ti);
eq([o2.id, o2.n >= G.MIN_REF_DAYS], ["rampa-max", true], "a legnagyobb esti rámpa az összevethető napok között megfigyelést ad");
ok(o2.delta > 0 && o2.from === 14 && o2.to === 17, "a rámpa értéke és időablaka a számításból jön");
const fewer = models.filter((m, i) => i >= 3 && i <= 5); // kevés összevethető nap
const o3 = G.observation(fewer, fewer.findIndex((m) => m.day === "2026-11-24"));
ok(o3 === null || o3.id !== "rampa-max", "kevés összevethető napnál nincs „legnagyobb” állítás (minimum " + G.MIN_REF_DAYS + " nap)");
// semmi nem teljesül → nincs megfigyelés
const flat = synth({ bigDay: "none" }); const fm = G.days(flat.ts).map((d) => G.build(flat.E, null, d.day));
eq(G.observation(fm, 4), null, "ha egy szabály sem teljesül, nincs megfigyelés (nincs töltelék)");
// irányváltás
const flipM = fm.slice(); flipM[4] = Object.assign({}, fm[4], { netImport: fm[4].netImport.map((_, k) => (k < 12 ? -300 : 200)) });
const o4 = G.observation(flipM, 4);
eq([o4.id, o4.hour, o4.toImport], ["import-irany", 12, true], "a nettó import irányváltása megfigyelés, az órával");

console.log("[tengelyléptékek]");
eq(G.niceTicks(0, 7300, 5), [0, 2000, 4000, 6000, 8000], "mértékletes MW-lépték");
const t2 = G.niceTicks(-120, 80, 5); ok(t2[0] <= -120 && t2[t2.length - 1] >= 80, "a lépték lefedi a negatív tartományt is");
const t3 = G.niceTicks(5, 5, 5); ok(t3.length >= 2, "egyetlen értéknél is értelmes lépték");

console.log("[demo adat]");
const E = JSON.parse(fs.readFileSync(path.join(ROOT, "demo-engineer.json"), "utf8")), D = JSON.parse(fs.readFileSync(path.join(ROOT, "demo-data.json"), "utf8"));
const dm = G.days(E.hourly_ts); ok(dm.length >= 7, "a demo adat legalább hét helyi napot tartalmaz (" + dm.length + ")");
const dmods = dm.map((d) => G.build(E, D, d.day));
ok(dmods.every((m) => m.n === m.ts.length && m.nl.values.length === m.n && m.price.length === m.n), "minden napi modell tömbjei azonos hosszúak");
const nums = JSON.stringify(dmods.map((m) => [m.nl.values, m.price, m.genTotal]));
ok(!/NaN|Infinity|undefined/.test(nums), "a modellekben nincs NaN vagy végtelen érték");
ok(dmods.some((m) => m.ramp), "legalább egy demo napon van esti rámpa");
const slots = [0,15,30,45,60].map(i=>new Date(Date.UTC(2026,1,1,0,i)).toISOString());
const prices = {ts:slots, zones:{HU:[0,-2,2,4,900]}};
eq(G.hourlyPrice({prices},[slots[0],slots[4]]),[1,null],"a magányos negyedóra nem órás ár");
eq(G.flips({n:3,netImport:[1,null,-1]}),[],"hiányon keresztül nincs irányváltás");
eq(G.flips({n:2,ts:[slots[0],slots[2]],netImport:[1,-1]}),[],"csak szomszédos órák");
eq(G.eveningRamp({n:4,hour:[14,15,16,17],ts:[0,1,2,3].map(i=>new Date(Date.UTC(2026,1,1,i)).toISOString()),nl:{values:[1,null,3,4],src:[]}}),null,"belső adathiány esetén nincs rámpa");
const earlier = new Date(Date.parse(slots[0])-864e5).toISOString();
eq(G.hourlyPrice({prices:{ts:[earlier,...slots],zones:{HU:[3,0,-2,2,4,900]}}},[earlier,slots[0],slots[4]]),[3,1,null],"vegyes felbontásnál a korábbi órás ár megmarad");
const em = G.energySummary({ts:["2026-11-24T00:00:00Z","2026-11-24T01:00:00Z","2026-11-24T02:00:00Z","2026-11-24T02:00:00Z"],load:{actual:[100,200,999,999]},gen:{solar:[0,null,999,999],wind:[null,null,999,999]},netImport:[50,-20,999,999],price:[-1,0,-1,-1]});
eq(em.load,{mwh:300,n:2},"energia: duplikált órák kizárása");
eq(em.solar,{mwh:0,n:1},"mért nulla és hiány megkülönböztetése");
eq(em.wind,{mwh:null,n:0},"hiányzó energia nem nulla");
eq(em.netImport,{mwh:50,n:2},"pozitív nettó importórák integrálása");
eq(em.netExport,{mwh:20,n:2},"negatív nettó importórák integrálása");
eq(em.negativePrice,{n:1,valid:2},"negatív órás átlagár és lefedettség");
const partialMix={n:1,genOk:[true],genTotal:[100],gen:Object.fromEntries(G.GROUPS.map(g=>[g,[g==="other"?null:10]]))};
eq(G.solarPeak(partialMix),null,"részleges termelési mixből nincs napenergia-részarány");
const mixTs=hours("2026-11-24T00:00:00Z",3);
const mixFixture={ts:mixTs,load:{actual:[100,300,null]},gen:Object.fromEntries(G.GROUPS.map(g=>[g,[10,g==="other"?null:20,30]]))};
const gm=G.generationSummary(mixFixture);
eq(gm.commonHours,2,"mix: csak a teljes közös órák");
eq(gm.commonTotal,320,"közös órák teljes termelése MWh");
eq(gm.by.solar.mwh,60,"technológia saját óráinak összege");
eq(gm.by.solar.commonMwh,40,"részarány azonos időablakban");
near(gm.by.solar.share,12.5,1e-9,"közös órák részaránya");
eq(gm.peak,{mw:300,ts:mixTs[1]},"közölt fogyasztás maximuma");
eq(gm.low,{mw:100,ts:mixTs[0]},"közölt fogyasztás minimuma");
eq(gm.loadHours,2,"fogyasztási lefedettség");
const emptyMix=G.generationSummary({ts:[],load:{actual:[]},gen:{}});
eq([emptyMix.commonTotal,emptyMix.by.solar.mwh,emptyMix.by.solar.share,emptyMix.peak],[null,null,null,null],"hiányzó mix nem nulla");
console.log("\n%d ellenőrzés rendben", n);
