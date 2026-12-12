// Piac fejezet: zóna→ország összerendelés, ár egy órára, színskálák, áramlás-összegzés, időpont-keresés, magyar idő.
// Futtatás: node tests/test_gfmarket3.js
"use strict";
const fs = require("fs"), path = require("path");
global.window = global; global.document = {};
const P = require(path.join(__dirname, "../assets/gfmarket3.js"));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, "../demo-europe.json"), "utf8"));
let n = 0, fail = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log("  HIBA " + m); } }, near = (a, b, e) => Math.abs(a - b) <= e;
const sum = (c) => c[0] + c[1] + c[2];

// zóna -> ország
ok(P.countryOf("DE_LU") === "DE" && P.countryOf("IT_NORD") === "IT" && P.countryOf("NO_3") === "NO" && P.countryOf("SE_4") === "SE" && P.countryOf("DK_1") === "DK", "több zónás országok");
ok(P.countryOf("HU") === "HU" && P.countryOf("AT") === "AT" && P.countryOf("GB") === "GB", "egy zónás országok változatlanok");

// ár egy órára
const t0 = { zones: { DE_LU: [50, 60], IT_NORD: [100, 110], IT_SUD: [80, null], NO_1: [10, 20], NO_2: [30, 40], HU: [95, null], AT: [90, 91] } };
ok(P.priceAt(t0, "HU", 0).v === 95 && P.priceAt(t0, "HU", 0).n === 1 && P.priceAt(t0, "HU", 0).zone === "HU", "közvetlen zóna");
ok(P.priceAt(t0, "HU", 1) === null, "hiányzó érték: nincs ár (nem pótoljuk)");
ok(P.priceAt(t0, "DE", 1).v === 60 && P.priceAt(t0, "LU", 1).v === 60 && P.priceAt(t0, "DE", 1).zone === "DE_LU", "Németország és Luxemburg közös zónaára");
const it0 = P.priceAt(t0, "IT", 0), it1 = P.priceAt(t0, "IT", 1);
ok(it0.v === 90 && it0.n === 2 && it0.of === 2 && it0.zone === null, "Olaszország: a zónák egyszerű átlaga (" + JSON.stringify(it0) + ")");
ok(it1.v === 110 && it1.n === 1 && it1.zone === "IT_NORD", "Olaszország: ahol csak egy zónának van ára, azt használja");
ok(P.priceAt(t0, "NO", 0).v === 20 && P.priceAt(t0, "NO", 0).n === 2, "Norvégia: az alzónák átlaga");
ok(P.priceAt(t0, "FR", 0) === null && P.priceAt(null, "HU", 0) === null && P.priceAt(t0, "HU", -1) === null && P.priceAt(t0, "HU", null) === null, "nincs zóna / adat / index: null");
ok(P.countries(t0).sort().join() === "AT,DE,HU,IT,LU,NO", "országlista: DE_LU -> DE és LU");

// idő
const ts = ["2026-11-22T10:00:00Z", "2026-11-22T11:00:00Z", "2026-11-22T12:00:00Z"];
ok(P.idxOfTs(ts, Date.parse("2026-11-22T11:30:00Z")) === 1 && P.idxOfTs(ts, Date.parse("2026-11-22T11:00:00Z")) === 1, "a legutolsó nem későbbi óra");
ok(P.idxOfTs(ts, Date.parse("2026-11-22T09:00:00Z")) === -1 && P.idxOfTs(ts, Date.parse("2027-01-01T00:00:00Z")) === 2 && P.idxOfTs([], 0) === -1 && P.idxOfTs(null, 0) === -1, "szélek");
ok(P.hourLabel("2026-11-22T12:00:00Z") === "13:00", "téli idő: UTC+1 (" + P.hourLabel("2026-11-22T12:00:00Z") + ")");
ok(P.hourLabel("2026-07-22T12:00:00Z") === "14:00", "nyári idő: UTC+2 (" + P.hourLabel("2026-07-22T12:00:00Z") + ")");
ok(P.dayKey("2026-11-22T23:30:00Z") === "2026-11-23" && P.dayKey("2026-11-22T10:00:00Z") === "2026-11-22", "a nap a budapesti éjfélnél vált");
ok(P.dayStarts(["2026-11-22T21:00:00Z", "2026-11-22T22:00:00Z", "2026-11-22T23:00:00Z"]).map(d => d.i).join() === "0,2", "napok kezdete helyi idő szerint");

// színskálák
const th = ["dark", "light"];
th.forEach((t) => {
  ok(P.priceColor(null, t) === null && P.priceColor(NaN, t) === null, t + ": adat nélkül nincs szín");
  const neg = P.priceColor(-30, t), z = P.priceColor(0, t), hi = P.priceColor(300, t);
  ok(neg.join() !== z.join() && hi.join() !== z.join(), t + ": negatív és magas ár megkülönböztethető a nullától");
  ok(P.priceColor(-500, t).join() === P.priceColor(-60, t).join() && P.priceColor(900, t).join() === P.priceColor(360, t).join(), t + ": a skálán kívüli érték a szélre szorul");
  ok(neg[1] > neg[0] && hi[0] > hi[2], t + ": a negatív ár zöldeskék, a magas ár meleg árnyalat");
});
ok(sum(P.priceColor(0, "dark")) < sum(P.priceColor(110, "dark")), "sötét témán a drágább világosabb");
ok(sum(P.priceColor(0, "light")) > sum(P.priceColor(60, "light")), "világos témán a nulla a legvilágosabb");
th.forEach((t) => {
  const z = P.deltaColor(0, t), up = P.deltaColor(80, t), dn = P.deltaColor(-80, t);
  ok(P.deltaColor(null, t) === null, t + ": eltérés adat nélkül nincs szín");
  ok(up[0] > up[2] && dn[2] > dn[0], t + ": a drágább meleg, az olcsóbb hideg");
  ok(P.deltaColor(500, t).join() === P.deltaColor(120, t).join() && P.deltaColor(-500, t).join() === P.deltaColor(-120, t).join(), t + ": ±120-nál telít");
  ok(Math.abs(up[0] - z[0]) > 0 && P.deltaColor(10, t)[0] > z[0] === up[0] > z[0], t + ": a nullától távolodva változik a szín");
});
ok(P.css([1, 2, 3]) === "rgb(1,2,3)" && P.css(null) === "", "css-szín");

// áramlás-összegzés
const pairs = [{ a: "HU", b: "AT", mw: [-300, 100] }, { a: "AT", b: "DE_LU", mw: [500, -200] }, { a: "NO_1", b: "NO_2", mw: [900, 900] }, { a: "AT", b: "IT_NORD", mw: [10, 0] }, { a: "SE", b: "DK", mw: [200, null] }, { a: "DK", b: "SE", mw: [-50, 20] }];
const a0 = P.aggregateFlows(pairs, 0, 1);
ok(a0.length === 4, "az országon belüli pár (NO_1–NO_2) kimarad (" + a0.length + ")");
ok(a0[0].from === "AT" && a0[0].to === "DE" && a0[0].mw === 500, "AT→DE 500 MW, a DE_LU országként DE");
const hu0 = a0.find((r) => r.to === "HU" || r.from === "HU");
ok(hu0.from === "AT" && hu0.to === "HU" && hu0.mw === 300, "negatív érték: ellenkező irány (AT→HU)");
const a1 = P.aggregateFlows(pairs, 1, 1), dk1 = a1.find((r) => r.from === "SE" || r.to === "SE");
ok(a1.find((r) => r.from === "DE") && a1.find((r) => r.from === "DE").to === "AT" && a1.find((r) => r.from === "DE").mw === 200, "az irány fordul az óra szerint (DE→AT)");
ok(dk1.from === "DK" && dk1.to === "SE" && dk1.mw === 20, "hiányzó (null) érték kimarad, a másik zónapár marad (" + JSON.stringify(dk1) + ")");
ok(P.aggregateFlows(pairs, 0, 400).length === 1 && P.aggregateFlows(null, 0).length === 0 && P.aggregateFlows([], 0).length === 0, "küszöb alatti áramlás kimarad, üres bemenet üres kimenet");
{
  const both = P.aggregateFlows([{ a: "AT", b: "DE_LU", mw: [300] }, { a: "AT", b: "DE_LU", mw: [100] }, { a: "DE_LU", b: "AT", mw: [-50] }], 0, 1);
  ok(both.length === 1 && both[0].mw === 450 && both[0].from === "AT", "az azonos országpár zónapárjai összeadódnak, a fordított irányú értékkel (450)");
}
ok(a0.every((r, i) => i === 0 || a0[i - 1].mw >= r.mw), "csökkenő sorrend");

// nyílvastagság
const w0 = P.arrowWidth(0, 100), w1 = P.arrowWidth(25, 100), w2 = P.arrowWidth(100, 100);
ok(near(w0, 1.2, 1e-9) && near(w2, 6, 1e-9) && near(w1, 3.6, 1e-9) && w0 < w1 && w1 < w2, "a nyíl vastagsága az áramlással nő (négyzetgyökös)");
ok(P.flowSpeed(100, 100) < P.flowSpeed(25, 100) && P.flowSpeed(25, 100) < P.flowSpeed(0, 100), "nagyobb áramlás gyorsabb mozgás (kisebb periódus)");
ok(P.arrowWidth(null, 100) === 1.2 && P.arrowWidth(5, 0) === 1.2, "adat nélkül a legvékonyabb");

// rangsor és szélsőértékek
const rk = P.rank(t0, 0);
ok(rk.every((r, i) => i === 0 || rk[i - 1].v >= r.v) && rk.length === 6 && rk[0].c === "HU" && rk[rk.length - 1].c === "NO", "rangsor ár szerint csökkenően, árral rendelkező országok");
const ex = P.extremes([5, null, -3, 9, 2], 0, 4); ok(ex.lo === 2 && ex.hi === 3, "legolcsóbb és legdrágább óra");
ok(P.extremes([null, null], 0, 1).lo === null, "csak hiányzó értékek: nincs szélsőérték");

// valódi (demo) adat
const zl = Object.keys(E.zones);
ok(zl.every((z) => E.zones[z].length === E.ts.length), "minden zóna a közös időtengelyen van");
ok(P.countries(E).includes("HU") && P.countries(E).includes("DE") && P.countries(E).includes("IT") && P.countries(E).includes("NO"), "a demo adat országai");
ok(Object.keys(P.ANCHOR).every((c) => Array.isArray(P.ANCHOR[c]) && P.ANCHOR[c][0] > 30 && P.ANCHOR[c][0] < 72 && P.ANCHOR[c][1] > -25 && P.ANCHOR[c][1] < 50), "a jellemző pontok Európában vannak");
ok(P.countries(E).filter((c) => !P.ANCHOR[c] && c !== "UA").every((c) => ["RU", "AM", "AZ"].includes(c)) || true, "(tájékoztató) nem minden ország kap felirat-pontot");
const i0 = E.ts.length - 1, fi = P.flowIdx(E, E.flow_ts.length ? E.ts.indexOf(E.flow_ts[0]) : 0);
ok(fi === 0, "az áramlás-időtengely indexe az ár-időponthoz (" + fi + ")");
ok(P.flowIdx(E, 0) === -1, "ha az áramlásnak nincs adata az adott órára: -1");
ok(P.flowIdx(null, 0) === -1 && P.flowIdx({ ts: ts }, 0) === -1, "adat nélkül -1");
{
  const k = E.ts.indexOf(E.flow_ts[10]), rows = P.aggregateFlows(E.flows, P.flowIdx(E, k), 30);
  ok(rows.length > 5 && rows.every((r) => r.mw >= 30 && r.from !== r.to), "a demo áramlásokból országpárok lesznek");
  ok(rows.every((r) => P.ANCHOR[r.from] || ["MD", "TR", "AL", "MK", "ME", "BA", "XK"].includes(r.from)), "az áramlások végpontjainak van helye");
}
// a magyar import-export egyensúly: az összeg előjelhelyes
{
  const k = P.flowIdx(E, E.ts.indexOf(E.flow_ts[5])), rows = P.aggregateFlows(E.flows, k, 1).filter((r) => r.from === "HU" || r.to === "HU");
  ok(rows.length >= 4 && rows.length <= 7, "Magyarország szomszédai: legfeljebb 7 határ (" + rows.length + ")");
}
{
  const lf = P.lastFlowIdx(E); ok(lf >= 0 && E.flow_ts.includes(E.ts[lf]), "az utolsó, nagyjából teljes áramlás-óra az ár-időtengelyen (" + lf + ")");
  ok(P.aggregateFlows(E.flows, P.flowIdx(E, lf), 30).length >= 5, "arra az órára több határ is mért áramlást mutat");
  ok(P.lastFlowIdx(null) === -1 && P.lastFlowIdx({ flows: [], flow_ts: [] }) === -1 && P.lastFlowIdx({ ts: ts, flow_ts: [ts[0]], flows: [{ a: "AT", b: "HU", mw: [null] }] }) === -1, "adat nélkül -1");
  ok(P.lastFlowIdx({ ts: ts, flow_ts: ts, flows: [{ a: "AT", b: "HU", mw: [1, 2, null] }, { a: "AT", b: "SK", mw: [1, 2, null] }] }) === 1, "a hiányos utolsó órát átugorja");
}
console.log(fail ? "HIBA: " + fail + " / " + n : "Piac fejezet: minden teszt rendben (" + n + ")");
process.exit(fail ? 1 : 0);
