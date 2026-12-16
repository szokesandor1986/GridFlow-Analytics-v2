// A rendkívüli jelenségek észlelésének (assets/gfalert.js) tesztje Node-ban.
// Futtatás:  node tests/test_gfalert.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl };
ctx.window = ctx; vm.createContext(ctx);
["assets/gfcap.js", "assets/gfalert.js"].forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx));
const A = ctx.GFAlert;
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log("  ok   " + m); };
const eq = (a, b, m) => { assert.strictEqual(a, b, m + " (" + a + " vs " + b + ")"); n++; console.log("  ok   " + m); };

const MIN = 60e3, HOUR = 3600e3, DAY = 24 * HOUR;
const iso = (ms) => new Date(ms).toISOString();
// „most”: 2026-12-02 13:00 magyar idő = 12:00 UTC. A holnap (2026-12-03) magyar napja 2026-12-02T23:00Z-től tart.
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const D2 = Date.UTC(2026, 11, 2, 23, 0, 0);   // 2026-12-03 00:00 magyar idő
const D1 = Date.UTC(2026, 11, 1, 23, 0, 0);   // 2026-12-02 00:00 magyar idő (ma)
const PEAK = Date.UTC(2026, 11, 3, 15, 0, 0); // 2026-12-03 16:00 magyar idő

// ---- árak: ma és holnap, 15 perces felbontás
function priceData(opt) {
  opt = opt || {};
  const ts = [], hu = [], at = [], sk = [], ro = [];
  for (let t = D1 - DAY; t < D2 + DAY; t += 15 * MIN) {   // tegnap + ma + holnap
    ts.push(iso(t));
    const tomorrow = t >= D2, yesterday = t < D1;
    let v = 90 + 40 * Math.sin((t - D1) / HOUR / 24 * 6.28);
    if (yesterday) v = opt.yesterdayPeak != null ? opt.yesterdayPeak : 100;
    if (tomorrow && opt.peak != null && t >= PEAK && t < PEAK + HOUR) v = [opt.peak, opt.peak - 7, opt.peak - 17, opt.peak - 27][(t - PEAK) / (15 * MIN)];
    if (tomorrow && opt.peak != null && t >= PEAK - HOUR && t < PEAK) v = opt.peak * 0.8;
    if (tomorrow && opt.hide) v = null;
    if (!tomorrow && opt.negToday != null && t === D1 + 12 * HOUR) v = opt.negToday;
    hu.push(v); at.push(v == null ? null : v * 0.85); sk.push(v == null ? null : v * 0.9); ro.push(v == null ? null : v * 0.95);
  }
  const zones = { HU: hu, AT: at, SK: sk, RO: ro };
  if (opt.noHU) delete zones.HU;
  return { prices: { ts, zones } };
}
const hist = (extra, partialMax) => {
  const months = {};
  for (let i = 0; i < 30; i++) { const k = "2024-" + String(1 + (i % 12)).padStart(2, "0") + (i >= 12 ? "x" + i : ""); months[k] = { price: { max: 200 + i * 15, avg: 100 }, partial: false }; }
  (extra || []).forEach((v, i) => { months["2022-1" + i] = { price: { max: v }, partial: false }; });
  if (partialMax) months["2026-12"] = { price: { max: partialMax }, partial: true };
  return { months };
};

// ---- mérnöki adat (E): óránként 2026-11-25 .. 2026-12-08
const ets = []; for (let t = Date.UTC(2026, 10, 25); t < Date.UTC(2026, 11, 9); t += HOUR) ets.push(iso(t));
const upTo = (v) => ets.map((s) => (Date.parse(s) <= NOW ? v : null));
function eng(o) {
  o = o || {};
  const all = (v) => ets.map(() => v);
  const swf = { wind: ets.map((s) => (Date.parse(s) >= D2 ? 20 : 120)), solar: all(10) };
  return {
    hourly_ts: ets,
    installed_mw: { nuclear: 2000, gas: 3000, coal: 600, solar: 9000, wind: 300, bio: 370, hydro: 28, other: 1700 },
    generation: { nuclear: upTo(1500), gas: upTo(1800), coal: upTo(200), solar: upTo(0), wind: upTo(70), bio: upTo(220), hydro: upTo(17), other: upTo(90) },
    units: [{ name: "PA_gép1", group: "nuclear", mw: upTo(250) }],
    unit_capacity: [{ name: "Paksi Atomerőmű", group: "nuclear", mw: 2000 }],
    outages_gen: o.outages || [{ start: iso(D2 - 2 * DAY), end: iso(D2 + 3 * DAY), avail_mw: 1500, nominal_mw: 2000, name: "Paksi Atomerőmű", group: "nuclear", planned: true }],
    solar_wind_forecast: swf,
    imbalance: { long: ets.map((s) => (Date.parse(s) <= NOW ? (o.imb != null && Date.parse(s) === NOW - 3 * HOUR ? o.imb : 120) : null)), short: ets.map((s) => (Date.parse(s) <= NOW ? 150 : null)) },
    flows: {
      AT: { sched_da_net: ets.map((s) => (Date.parse(s) === PEAK ? 900 : 300)) }, SK: { sched_da_net: ets.map((s) => (Date.parse(s) === PEAK ? 700 : 200)) },
      RO: { sched_da_net: all(100) }, HR: { sched_da_net: all(50) }, RS: { sched_da_net: all(-50) }, UA: { sched_da_net: all(0) }
    }
  };
}
// ---- data.json hourly rész (nettó import)
function netData(last, days) {
  const n = (days || 30) * 24, hts = [], net = [], comp = [];
  for (let i = 0; i < n; i++) { hts.push(iso(NOW - (n - 1 - i) * HOUR)); net.push(Math.round(300 * Math.sin(i / 7) + 500)); comp.push(true); }
  net[n - 1] = last;
  return { hourly_ts: hts, net_import_mw: net, complete: comp };
}
function freq(devs) {
  const m = { t0: iso(NOW - 6 * HOUR), step: 60, mean: Array.from({ length: 360 }, () => 50.0), min: [], max: [] };
  Object.keys(devs || {}).forEach((i) => { m.mean[+i] = 50 + devs[i]; });
  return { minute: m };
}
const merge = (...a) => Object.assign({}, ...a);
const find = (R, id) => R.alerts.filter((x) => x.id === id)[0];
const chk = (R, id) => R.checks.filter((x) => x.id === id)[0];
const noBad = (R, m) => { const s = JSON.stringify(R); ok(!/NaN|undefined|Infinity/.test(s), m); };

console.log("[nyugodt állapot]");
let R = A.detect({ D: merge(priceData(), netData(500)), E: eng(), F: freq(), H: hist(), nowMs: NOW });
eq(R.alerts.length, 0, "normál adatnál nincs jelzés");
eq(R.top, null, "nincs legmagasabb szint");
ok(R.checks.length === 4 && R.checks.every((c) => c.state === "ok"), "mind a 4 ellenőrzés „ok” (" + R.checks.map((c) => c.id + ":" + c.state).join(", ") + ")");
ok(/holnapi árak még nincsenek közölve/.test(chk(R, "price").now) === false, "a holnapi ár megvan, ezt nem jelzi hiányként");
noBad(R, "nincs NaN/undefined a nyugodt eredményben");

console.log("[ár – küszöbök]");
const lv = (peak) => { const r = A.detect({ D: merge(priceData({ peak }), netData(500)), E: eng(), F: freq(), H: hist(), nowMs: NOW }); const a = r.alerts.filter((x) => x.kind === "price")[0]; return a ? a.level : null; };
eq(lv(250), null, "250 €/MWh: nincs jelzés");
eq(lv(300), "info", "300 €/MWh (határ): figyelem");
eq(lv(499), "info", "499 €/MWh: figyelem");
eq(lv(500), "high", "500 €/MWh (határ): magas");
eq(lv(799), "high", "799 €/MWh: magas");
eq(lv(800), "extreme", "800 €/MWh (határ): rendkívüli");

console.log("[ár – a 2026-12-03-i eset: 906,97 €/MWh]");
const P = { D: merge(priceData({ peak: 906.97 }), netData(500)), E: eng(), F: freq(), H: hist([1000, 950], 4000), nowMs: NOW };
R = A.detect(P);
const pa = find(R, "price:2026-12-03");
ok(!!pa, "van árjelzés a holnapi napra");
eq(pa.level, "extreme", "szint: rendkívüli");
eq(R.top, "extreme", "a legmagasabb szint rendkívüli");
ok(Math.abs(pa.value - 906.97) < 1e-9, "érték: 906,97 €/MWh");
ok(/holnap/.test(pa.title) && /Rendkívül magas/.test(pa.title), "cím: " + pa.title);
ok(/16:00/.test(pa.when), "időpont: " + pa.when);
ok(/15 perces/.test(pa.summary), "a felbontást (15 perces) megnevezi");
ok(/906,97/.test(pa.summary), "az összegzés a pontos értéket mutatja (906,97)");
ok(pa.histData && pa.histData.higher === 2, "a 32 teljes hónap közül 2 csúcs-óraár magasabb (1000 és 950); a részleges hónap (4000) nem számít");
eq(pa.histData.total, 32, "32 teljes hónap az összevetésben");
ok(/óránkénti átlagban/i.test(pa.history) && /óta eltelt 32 teljes hónap/.test(pa.history) && /2 volt ennél magasabb/.test(pa.history) && /\d{4}\. \p{L}+\)/u.test(pa.history), "a történeti szöveg órás átlagot említ, nem 15 perces csúcsot hasonlít az óraárakhoz");
ok(pa.chart.values.length > 100, "az ársor a grafikonhoz meg van adva");
const ids = pa.facts.map((f) => f.id);
ok(["neighbours", "nuclear", "outages", "swforecast", "daNet"].every((x) => ids.indexOf(x) >= 0), "mind az 5 tény megvan: " + ids.join(","));
const F = (id) => pa.facts.filter((f) => f.id === id)[0];
ok(/AT 7\d\d/.test(F("neighbours").text) && /SK 8\d\d/.test(F("neighbours").text), "szomszédos zónák ára ugyanabban az időpontban");
ok(/1\s?500 MW/.test(F("nuclear").text) && /75 %/.test(F("nuclear").text) && /tervezett/.test(F("nuclear").text), "atomenergia: 1500 MW a 2000-ből (75 %), tervezett kiesés");
ok(/előző 7 nap/.test(F("swforecast").text) || /előző \d nap/.test(F("swforecast").text), "szél+nap: összevetés az előző napokkal");
ok(/1\s?700 MW/.test(F("daNet").text) && /NTC/.test(F("daNet").text), "menetrend szerinti import + az NTC hiányának jelzése");
ok(pa.facts.every((f) => f.text && (f.q === null || f.q.kind)), "minden tény szöveges és minősítéssel vagy „nincs adat”-tal jelölt");
ok(/nem előrejelzés/.test(pa.note), "megjegyzés: a másnapi ár aukcióeredmény, nem előrejelzés");
noBad(R, "nincs NaN/undefined a jelzésekben");

console.log("[ár – ma / tegnap, hiány]");
R = A.detect({ D: merge(priceData({ yesterdayPeak: 1500 }), netData(500)), E: eng(), F: freq(), H: hist(), nowMs: NOW });
eq(R.alerts.length, 0, "a tegnapi csúcs (1500) már nem jelez");
R = A.detect({ D: merge(priceData({ hide: true }), netData(500)), E: eng(), F: freq(), H: hist(), nowMs: NOW });
ok(/még nincsenek közölve/.test(chk(R, "price").now), "ha a holnapi ár még nincs, azt kiírja (nem nulla)");
R = A.detect({ D: merge(priceData({ noHU: true }), netData(500)), E: eng(), F: freq(), H: hist(), nowMs: NOW });
eq(chk(R, "price").state, "nodata", "HU zóna nélkül: „nincs adat”");
const negAl = (v) => { const r = A.detect({ D: merge(priceData({ negToday: v }), netData(500)), E: eng(), F: freq(), H: hist(), nowMs: NOW }); return { a: r.alerts.filter((x) => x.kind === "negprice")[0], c: chk(r, "price") }; };
eq(negAl(-12.5).a, undefined, "az enyhén negatív ár (−12,5 €/MWh) rendszeres jelenség, nem jelzés");
eq(negAl(-99).a, undefined, "−99 €/MWh: még nincs jelzés");
eq(negAl(-100).a.level, "info", "−100 €/MWh (határ): figyelem");
eq(negAl(-350).a.level, "high", "−350 €/MWh: magas");
ok(negAl(-150).c.state === "alert" && /legalacsonyabb −?150/.test(negAl(-150).c.now.replace("−", "-").replace("-", "−")), "az ár-ellenőrzés a legalacsonyabb értéket is kiírja: " + negAl(-150).c.now);
R = A.detect({ D: merge(priceData({ peak: 906.97 }), netData(500)), E: null, F: null, H: null, nowMs: NOW });
ok(!!find(R, "price:2026-12-03") && find(R, "price:2026-12-03").history === null, "engineer/history nélkül is jelez, előzmény nélkül (nem találgat)");
ok(!R.checks.some((c) => c.id === "net") && !R.alerts.some((a) => a.kind === "net"), "nettó import/export jelzés nincs (nincs elég hosszú összehasonlító sor)");
ok(find(R, "price:2026-12-03").facts.map((f) => f.id).join() === "neighbours,hupxOutages" && find(R, "price:2026-12-03").facts[1].q === null && /nincs adat/.test(find(R, "price:2026-12-03").facts[1].text), "engineer és HUPX nélkül a szomszédos zónák ténye és egy „nincs adat” sor marad");

console.log("[frekvencia]");
R = A.detect({ D: merge(priceData(), netData(500)), E: eng(), F: freq({ 100: -0.22 }), H: hist(), nowMs: NOW });
eq(find(R, "freq").level, "extreme", "−220 mHz: rendkívüli");
R = A.detect({ D: merge(priceData(), netData(500)), E: eng(), F: freq({ 100: 0.12, 101: -0.11 }), H: hist(), nowMs: NOW });
eq(find(R, "freq").level, "high", "120 mHz: magas");
ok(/2 percben/.test(find(R, "freq").summary), "az eltéréses percek száma: 2");
R = A.detect({ D: merge(priceData(), netData(500)), E: eng(), F: freq({ 100: 0.09 }), H: hist(), nowMs: NOW });
eq(find(R, "freq"), undefined, "90 mHz: nincs jelzés");
const stale = freq({ 100: 0.3 }); stale.minute.t0 = iso(NOW - 40 * HOUR);
R = A.detect({ D: merge(priceData(), netData(500)), E: eng(), F: stale, H: hist(), nowMs: NOW });
eq(chk(R, "freq").state, "nodata", "elavult frekvenciaadat: nem jelez, „nincs adat”");
R = A.detect({ D: merge(priceData(), netData(500)), E: eng(), F: { minute: { t0: iso(NOW - HOUR), step: 60, mean: [null, null] } }, H: hist(), nowMs: NOW });
eq(chk(R, "freq").state, "nodata", "csupa hiányzó frekvenciaérték: „nincs adat”, nem 0");

console.log("[eltérési ár, kiesés]");
R = A.detect({ D: merge(priceData(), netData(500)), E: eng({ imb: 1600 }), F: freq(), H: hist(), nowMs: NOW });
eq(find(R, "imb").level, "high", "1600 €/MWh eltérési ár: magas");
R = A.detect({ D: merge(priceData(), netData(500)), E: eng({ imb: 800 }), F: freq(), H: hist(), nowMs: NOW });
eq(find(R, "imb").level, "info", "800 €/MWh eltérési ár: figyelem");
R = A.detect({ D: merge(priceData(), netData(500)), E: eng({ outages: [{ start: iso(NOW - HOUR), end: iso(NOW + DAY), avail_mw: 1500, nominal_mw: 2000, name: "Paksi Atomerőmű", group: "nuclear", planned: true }] }), F: freq(), H: hist(), nowMs: NOW });
eq(find(R, "unplanned"), undefined, "500 MW tervezett kiesés: nincs jelzés");
R = A.detect({ D: merge(priceData(), netData(500)), E: eng({ outages: [{ start: iso(NOW - HOUR), end: iso(NOW + DAY), avail_mw: 1400, nominal_mw: 2000, name: "Paksi Atomerőmű", group: "nuclear", planned: false }] }), F: freq(), H: hist(), nowMs: NOW });
eq(find(R, "unplanned").level, "high", "600 MW nem tervezett kiesés: magas");
ok(/Paksi/.test(find(R, "unplanned").facts[0].text), "a jelzés megnevezi az egységet");


console.log("[HUPX-közlések: nem tervezett kiesés]");
// hupx.json minta: a valós szerkezet mezői (hupx.py convert)
const hx = (o) => Object.assign({ name: "X egység", participant: "Termelő Zrt.", type: "Fossil Gas", event_type: "Production unavailability", start: iso(NOW - 3 * HOUR), end: iso(NOW + 2 * DAY), open_end: false, planned: false, nominal_mw: 500, avail_mw: 250, unavail_mw: 250, reason: "Forced outage", reason_hu: "Üzemzavar", published: iso(NOW - 2 * HOUR), version: 1 }, o);
const hupx = (items, genMs) => ({ generated_utc: iso(genMs != null ? genMs : NOW - 10 * MIN), count: items.length, items });
const base = (X, E) => A.detect({ D: merge(priceData(), netData(500)), E: E || eng(), F: freq(), H: hist(), X: X, nowMs: NOW });
let X = hupx([hx({ name: "PA_gép6", unavail_mw: 253 })]);
R = base(X);
eq(find(R, "unplanned").level, "info", "HUPX 253 MW nem tervezett (az ENTSO-E-ben nincs): figyelem");
ok(/HUPX/.test(find(R, "unplanned").summary) && !/Legalább/.test(find(R, "unplanned").summary), "egy forrásból: nincs „legalább”, a forrás megnevezve");
ok(/PA_gép6: 253 MW/.test(find(R, "unplanned").facts[0].text) && /Üzemzavar/.test(find(R, "unplanned").facts[0].text), "a tény megnevezi az egységet, a nagyságot és az okot");
eq(find(R, "unplanned").facts[0].q.source, "HUPX IIP (REMIT)", "a tény forrása: HUPX IIP (REMIT)");
ok(/csak egy forrás/.test(chk(R, "unplanned").now) || /ENTSO-E: .* HUPX: 253/.test(chk(R, "unplanned").now), "az ellenőrzési sor mindkét forrást kiírja: " + chk(R, "unplanned").now);
R = base(hupx([hx({ unavail_mw: 600 })]));
eq(find(R, "unplanned").level, "high", "HUPX 600 MW nem tervezett: magas");
R = base(hupx([hx({ planned: true, unavail_mw: 900 })]));
eq(find(R, "unplanned"), undefined, "HUPX 900 MW tervezett kiesés: nincs jelzés");
ok(/0 MW nem tervezett, 900 MW tervezett/.test(chk(R, "unplanned").now), "a tervezett összeg látszik, de nem jelez: " + chk(R, "unplanned").now);
R = base(hupx([hx({ start: iso(NOW + DAY), end: iso(NOW + 2 * DAY), unavail_mw: 700 }), hx({ start: iso(NOW - 3 * DAY), end: iso(NOW - HOUR), unavail_mw: 700 })]));
eq(find(R, "unplanned"), undefined, "a még nem kezdődött és a már véget ért közlés nem számít „most”");
R = base(hupx([hx({ open_end: true, end: null, unavail_mw: 300 })]));
eq(find(R, "unplanned").level, "info", "nyitott végű közlés érvényes");
ok(/nyitott végű/.test(find(R, "unplanned").facts[0].text), "a nyitott vég kimondva");
R = base(hupx([hx({ event_type: "Transmission unavailability", unavail_mw: 800 }), hx({ event_type: "Consumption unavailability", unavail_mw: 800 })]));
eq(find(R, "unplanned"), undefined, "csak termelői kiesés számít (átviteli és fogyasztói nem)");
R = base(hupx([hx({ unavail_mw: null, nominal_mw: 500, avail_mw: 100 })]));
eq(find(R, "unplanned").value, 400, "hiányzó kieső MW-nél a névleges − elérhető számít");
R = base(hupx([hx({ unavail_mw: null, nominal_mw: null, avail_mw: null }), hx({ name: "Y", unavail_mw: 250 })]));
eq(find(R, "unplanned").value, 250, "a MW nélküli közlés nem számít nullának, nem torzítja az összeget");
ok(/1 közlésnél nincs MW-érték/.test(chk(R, "unplanned").now), "a MW nélküli közlés száma kiírva");
R = base(hupx([hx({ planned: null, unavail_mw: 800 }), hx({ name: "Z", unavail_mw: 250 })]));
eq(find(R, "unplanned").value, 250, "a nem közölt típusú (planned: null) közlés se tervezettnek, se nem tervezettnek nem számít");
ok(/1 közlésnél nincs típus/.test(chk(R, "unplanned").now), "a típus nélküli közlés száma kiírva: " + chk(R, "unplanned").now);
R = base(hupx([hx({ planned: null, unavail_mw: 900 })]));
eq(find(R, "unplanned"), undefined, "csak típus nélküli, nagy közlés: nincs jelzés (nem találgatunk)");
R = base(hupx([hx({ unavail_mw: 400 })], NOW - 10 * HOUR));
eq(find(R, "unplanned"), undefined, "elavult HUPX-fájl (10 óra) nem ad jelzést");
ok(/HUPX: nincs friss adat/.test(chk(R, "unplanned").now), "az elavultság kimondva: " + chk(R, "unplanned").now);
R = base(null);
ok(/HUPX: nincs adat/.test(chk(R, "unplanned").now) && chk(R, "unplanned").state === "ok", "HUPX nélkül az ENTSO-E-alapú ellenőrzés marad, a hiány kimondva");
R = A.detect({ D: merge(priceData(), netData(500)), E: null, F: freq(), H: hist(), X: null, nowMs: NOW });
eq(chk(R, "unplanned").state, "nodata", "egyik forrás sincs: „nincs adat”, nem nyugodt");
R = A.detect({ D: merge(priceData(), netData(500)), E: null, F: freq(), H: hist(), X: hupx([hx({ unavail_mw: 450 })]), nowMs: NOW });
eq(find(R, "unplanned").value, 450, "ENTSO-E nélkül a HUPX önmagában is jelez");

console.log("[két forrás együtt]");
const entsoeUp = (mw) => eng({ outages: [{ start: iso(NOW - HOUR), end: iso(NOW + DAY), avail_mw: 2000 - mw, nominal_mw: 2000, name: "Paksi Atomerőmű", group: "nuclear", planned: false }] });
R = base(hupx([hx({ unavail_mw: 250 })]), entsoeUp(300));
eq(find(R, "unplanned").value, 300, "két forrás: a nagyobbik számít, nem az összeg (550 helyett 300)");
ok(/^Legalább 300 MW/.test(find(R, "unplanned").summary), "két forrásnál „legalább”: " + find(R, "unplanned").summary);
ok(/nem párosíthatók/.test(find(R, "unplanned").note) && /ENTSO-E: 300 MW nem tervezett/.test(find(R, "unplanned").note) && /HUPX: 250 MW nem tervezett/.test(find(R, "unplanned").note), "a megjegyzés mindkét forrás számát és a párosíthatatlanságot kimondja");
R = base(hupx([hx({ unavail_mw: 450 })]), entsoeUp(300));
eq(find(R, "unplanned").value, 450, "két forrás: a HUPX nagyobb, azt mutatjuk");
ok(/HUPX IIP/.test(find(R, "unplanned").q.source) && /ENTSO-E/.test(find(R, "unplanned").q.source), "a minősítő mindkét forrást nevezi");
noBad(R, "nincs NaN/undefined a kétforrásos eredményben");

console.log("[HUPX-tény az áremelkedés jelzésben]");
const peakX = hupx([hx({ name: "PA_gép3+4", planned: true, unavail_mw: 506, start: iso(D2 - DAY), end: iso(D2 + 5 * DAY) }), hx({ name: "Gönyű", unavail_mw: 428, start: iso(D2), end: iso(D2 + 2 * DAY) }), hx({ name: "Későn kezdődő", unavail_mw: 111, start: iso(PEAK + DAY), end: iso(PEAK + 2 * DAY) })]);
R = A.detect({ D: merge(priceData({ peak: 906.97 }), netData(500)), E: eng(), F: freq(), H: hist(), X: peakX, nowMs: NOW });
let hf = find(R, "price:2026-12-03").facts.filter((f) => f.id === "hupxOutages")[0];
ok(!!hf && hf.q && hf.q.source === "HUPX IIP (REMIT)", "van HUPX-tény a csúcs idejére, forrással");
ok(/nem tervezett 428 MW, tervezett 506 MW, összesen 2 közlés/.test(hf.text), "a tény a csúcs idején érvényes közléseket összegzi (a későbbi nem): " + hf.text);
ok(/PA_gép3\+4 506 MW/.test(hf.text) && /Gönyű 428 MW \(nem tervezett\)/.test(hf.text) && !/Későn/.test(hf.text), "megnevezi a legnagyobbakat, a nem tervezettet jelöli");
ok(/nem adjuk össze/.test(hf.text), "kimondja, hogy a két forrás nem adható össze");
ok(find(R, "price:2026-12-03").facts.map((f) => f.id).indexOf("hupxOutages") === find(R, "price:2026-12-03").facts.map((f) => f.id).indexOf("outages") + 1, "a HUPX-tény az ENTSO-E kiesési tény után áll");
R = A.detect({ D: merge(priceData({ peak: 906.97 }), netData(500)), E: eng(), F: freq(), H: hist(), X: hupx([], NOW - 20 * HOUR), nowMs: NOW });
hf = find(R, "price:2026-12-03").facts.filter((f) => f.id === "hupxOutages")[0];
ok(hf.q === null && /nincs friss adat/.test(hf.text), "elavult fájlnál az ártény „nincs friss adat”, nem „0 MW”");
noBad(R, "nincs NaN/undefined");

console.log("[rendezés, szétválasztás]");
R = A.detect({ D: merge(priceData({ peak: 906.97, negToday: -5 }), netData(500)), E: eng({ imb: 800 }), F: freq({ 100: -0.12 }), H: hist(), nowMs: NOW });
ok(R.alerts[0].level === "extreme" && R.alerts[0].kind === "price", "az első jelzés a rendkívüli ár");
ok(R.alerts.every((a, i) => i === 0 || a.rank <= R.alerts[i - 1].rank), "szint szerint csökkenő sorrend");
ok(R.alerts.every((a) => a.id && a.title && a.summary && a.q && a.q.kind), "minden jelzésnek van azonosítója, címe, összegzése és minősítése");
noBad(R, "nincs NaN/undefined az összetett eredményben");
const q2 = A.detect({ D: merge(priceData({ peak: 906.97 }), netData(500)), E: eng(), F: freq(), H: hist(), nowMs: NOW, cfg: Object.assign({}, A.CFG, { price: { elevated: 1000, high: 2000, extreme: 3000 } }) });
eq(q2.alerts.filter((x) => x.kind === "price").length, 0, "a küszöb felülírható (cfg), a modul nem tartalmaz rejtett konstanst");
eq(A.monthName("2019-01"), "2019. január", "hónapnév magyarul");
eq(A.dayKey(Date.UTC(2026, 11, 2, 23, 30)), "2026-12-03", "a nap határa magyar idő szerint (23:30 UTC = másnap 00:30)");

const sparse = {prices:{ts:[0,15,30,45,60].map(m=>iso(D1+m*MIN)),zones:{HU:[1,2,3,4,999]}}};
eq(A.priceDays(sparse,NOW).days[0].hourMax,2.5,"csak teljes óra hasonlítható az archívumhoz");
sparse.prices.zones.HU[2]=null;
eq(A.priceDays(sparse,NOW).days[0].hourMax,null,"nincs összehasonlítható ár");
ctx.GFI18n = {language:"en"};
const enResult = A.detect({D:priceData({peak:906.97}), E:eng(), F:freq(), H:hist(), nowMs:NOW});
const ep = find(enResult, "price:2026-12-03");
ok(ep.title.includes("tomorrow") && ep.summary.includes("906.97"),"angol cím és tizedespont");
ok(ep.facts.some(f=>f.id==="daNet" && f.text.includes("6/7 borders")), "részleges menetrend lefedettsége");
ok(enResult.checks.every(c=>!/[áéíóöőúüű]/i.test(c.label+c.rule+c.now)), "angol ellenőrzési szabályok és értékek");
ctx.GFI18n.language = "hu";
eq(A.monthName("2019-01"),"2019. január","visszaváltás magyarra");
const mixedPrices = {prices:{ts:[iso(D1+HOUR),iso(D2+15*MIN)],zones:{HU:[50,900]}}};
const mixedDays = A.priceDays(mixedPrices,NOW).days;
eq(mixedDays[0].hourMax,50,"a korábbi órás ár érvényes");
eq(mixedDays[1].hourMax,null,"negyedórás csúcs nem órás átlag");
console.log("\n" + n + " ellenőrzés rendben.");
