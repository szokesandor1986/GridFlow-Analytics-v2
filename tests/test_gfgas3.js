// Gáz fejezet: dátumkeresés, színskála, korábbi évek, ország-sorrend, nyílméret.
// Futtatás: node tests/test_gfgas3.js
"use strict";
const fs = require("fs"), path = require("path");
global.window = global; global.document = {};
const G = require(path.join(__dirname, "../assets/gfgas3.js"));
const d = JSON.parse(fs.readFileSync(path.join(__dirname, "../demo-gas.json"), "utf8")), A = d.agsi;
let n = 0, fail = 0; const ok = (c, m) => { n++; if (!c) { fail++;console.log("  HIBA " + m); } }, near = (a, b, e) => Math.abs(a - b) <= e;
const dates = ["2024-01-01", "2024-01-02", "2024-01-04", "2024-01-05"];
ok(G.idxOf(dates, "2024-01-02") === 1 && G.idxOf(dates, "2024-01-03") === 1 && G.idxOf(dates, "2024-01-04") === 2, "dátum -> a legutolsó nem későbbi nap");
ok(G.idxOf(dates, "2023-12-31") === -1 && G.idxOf(dates, "2030-01-01") === 3 && G.idxOf([], "2024-01-01") === -1 && G.idxOf(null, "x") === -1, "a lista elején túl -1, a végén túl az utolsó, üres: -1");
ok(G.dateLabel("2026-11-22") === "2026. november 22." && G.dateLabel("2026-03-05") === "2026. március 5.", "magyar dátumcímke");
ok(G.fillColor(null, "dark") === null && G.fillColor(NaN, "dark") === null, "adat nélkül nincs szín");
const c0 = G.fillColor(0, "dark"), c50 = G.fillColor(50, "dark"), c100 = G.fillColor(100, "dark");
ok(c0.every((v, i) => v === [27, 37, 48][i]) && c100.every((v, i) => v === [143, 183, 214][i]), "a sötét skála két vége");
ok(c0[0] + c0[1] + c0[2] < c50[0] + c50[1] + c50[2] && c50[0] + c50[1] + c50[2] < c100[0] + c100[1] + c100[2], "sötét témán a telítettebb tároló világosabb");
const l0 = G.fillColor(0, "light"), l100 = G.fillColor(100, "light"); ok(l0[0] + l0[1] + l0[2] > l100[0] + l100[1] + l100[2], "világos témán a telítettebb tároló sötétebb");
ok(G.fillColor(-20, "dark").join() === c0.join() && G.fillColor(140, "dark").join() === c100.join(), "a tartományon kívüli érték a szélre szorul");
ok(G.css([1, 2, 3]) === "rgb(1,2,3)" && G.css(null) === "", "css-szín");
// korábbi évek
{
  const dd = [], vv = []; for (let y = 2021; y <= 2026; y++) for (const md of ["01-01", "06-15", "11-22"]) { dd.push(y + "-" + md); vv.push(y === 2023 && md === "11-22" ? null : (y - 2000) + (md === "06-15" ? 0.5 : 0)); }
  const s = G.sameDay(dd, vv, "2026-11-22", 4); ok(s.length === 4 && s[0].year === 2022 && s[3].year === 2025, "négy korábbi év, a legrégebbitől");
  ok(s[0].v === 22 && s[1].v === null && s[3].v === 25, "az érték a pontosan azonos napról; hiányzó nap: null (" + s.map(x => x.v) + ")");
  const r = G.sameDay(dd, vv, "2026-11-23", 2); ok(r.every(x => x.v === null), "ha pontosan az a nap nincs a listában, nincs érték (nem ad szomszédot)");
  const l = G.sameDay(dd, vv, "2024-02-29", 1); ok(l[0].date === "2023-02-28", "szökőnap: február 28.");
}
ok(G.valueAt([1, null, null, null, null], 4, 3) === null && G.valueAt([1, null, 3, null], 3, 3) === 3 && G.valueAt([5], 0) === 5, "utolsó érvényes érték legfeljebb 3 napra visszanézve");
// valódi (demo) adat
const last = A.dates.length - 1, rk = G.rank(A, last);
ok(rk.length === Object.keys(A.series).length - 1 && rk.every(r => r.c !== "EU"), "az országsorrend nem tartalmazza az EU összesítőt");
ok(rk.every((r, i) => i === 0 || (r.v == null ? -1 : r.v) <= (rk[i - 1].v == null ? -1 : rk[i - 1].v)), "csökkenő sorrend");
ok(rk.some(r => r.c === "HU") && A.series.HU.full[last] > 0 && A.series.HU.full[last] <= 100, "Magyarország tárolója 0–100 %");
ok(Object.keys(A.series).every(k => A.series[k].full.length === A.dates.length), "minden sorozat a dátumlistával egyező hosszú");
ok(d.flows.points.every(p => p.gwh.length === d.flows.days.length && ["entry", "exit"].includes(p.side)), "a határpontok sorozata a napokkal egyező hosszú, irányuk entry/exit");
ok(d.lng.fac.every(f => f.inv.length === d.lng.fac_dates.length), "az LNG-készletek a napokkal egyező hosszúak");
// nyílméret
const a0 = G.arrowSize(0, 100), a1 = G.arrowSize(25, 100), a2 = G.arrowSize(100, 100), an = G.arrowSize(null, 100);
ok(a0.len === 16 && a2.len === 50 && near(a1.len, 33, 1e-9) && a0.len < a1.len && a1.len < a2.len && a0.w < a1.w && a1.w < a2.w, "a nyíl hossza és vastagsága az áramlással nő (négyzetgyökös)");
ok(an.len === 16 && G.arrowSize(5, 0).len === 16, "adat nélkül a legkisebb nyíl");
// vezetékvastagság
ok(G.pipeWidth({ c: "hu", d: 800 }) === 3.6 && G.pipeWidth({ c: "hu", d: 400 }) === 2.8 && G.pipeWidth({ c: "hu", d: 250 }) === 2 && G.pipeWidth({ c: "hu" }) === 1.4, "a magyar vezeték vastagsága az átmérővel nő");
ok(G.pipeWidth({ c: "tso", d: 800 }) === 2.4 && G.pipeWidth({ c: "dist", d: 800 }) === 1.3 && G.pipeWidth(null) === 1.4, "a szomszédos és az elosztó vezeték vékonyabb marad; adat nélkül a legvékonyabb");
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
