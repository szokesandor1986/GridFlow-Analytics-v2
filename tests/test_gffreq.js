"use strict";
const F = require("../assets/gffreq.js");
let n = 0;
function ok(c, m) { n++; if (!c) { console.error("HIBA: " + m); process.exit(1); } }
const near = (a, b, e) => Math.abs(a - b) <= (e == null ? 1e-9 : e);

// RoCoF-képlet
ok(near(F.rocof(2000, 3000), 0.0375), "RoCoF: 2000 GWs, 3000 MW -> 0,0375 Hz/s");
ok(near(F.rocof(1000, 500), 0.0125), "RoCoF: 1000 GWs, 500 MW");
ok(F.rocof(0, 100) === null && F.rocof(null, 100) === null && F.rocof(100, NaN) === null, "érvénytelen bemenet -> null");

// Nincs kiesés: a frekvencia 50 Hz marad
let r = F.simulate({ dp: 0, e: 2400, fcr: 3000, frr: true });
ok(r && r.f.every(v => v === 50), "kiesés nélkül 50 Hz");
ok(F.simulate({ dp: 100, e: 0, fcr: 0 }) === null && F.simulate({ dp: 100, e: -5 }) === null, "E <= 0 -> null");

// Referencia-kiesés: lefutás és fizikai ellenőrzések
r = F.simulate({ dp: 3000, e: 2400, fcr: 3000, frr: false });
const s = r.stats;
ok(near(s.rocof0, 3000 / 1000 * 50 / (2 * 2400)), "kezdeti RoCoF a képletből");
ok(s.nadir < 50 && s.nadir > 49.5, "mélypont 49,5 és 50 Hz között (" + s.nadir + ")");
ok(s.tNadir > 2 && s.tNadir < 30, "a mélypont néhány másodpercnél, nem az elején (" + s.tNadir + ")");
ok(s.f60 > s.nadir - 1e-9 || near(s.f60, s.nadir, 0.05), "60 s-nál nincs mélyebb, mint a mélypont");
// kezdeti meredekség egyezik a képlettel (t = 0,5 s: csak a mozgási energia dolgozik, az FCR még alig)
ok(near((r.f[1] - r.f[0]) / 0.5, -s.rocof0, 0.004), "az első 0,5 s meredeksége ≈ −RoCoF (" + (r.f[1] - r.f[0]) / 0.5 + ")");
// teljesítmény-egyensúly: a négy tag összege a kiesés
let maxErr = 0; r.t.forEach((t, i) => { maxErr = Math.max(maxErr, Math.abs(r.inertia[i] + r.fcr[i] + r.load[i] + r.frr[i] - r.dp)); });
ok(maxErr < 1e-6, "a forgó tömeg + FCR + terhelés + FRR = ΔP minden időpontban (hiba " + maxErr + ")");
// tartós állapot: P_FCR + D·|Δf| = ΔP  (FRR nélkül, 90 s után)
const a90 = F.at(r, 90);
ok(near(a90.fcr + a90.load, r.dp, 15), "90 s-nál az FCR és a terhelés fedezi a kiesést (" + (a90.fcr + a90.load) + ")");
ok(a90.fcr <= r.fcrCap + 1e-6, "az FCR nem lépi túl a tartalékot");

// Monotonitás: nagyobb kiesés -> mélyebb mélypont; kisebb mozgási energia -> mélyebb mélypont és nagyobb RoCoF
const small = F.simulate({ dp: 500, e: 2400, fcr: 3000, frr: false }).stats;
ok(small.nadir > s.nadir, "kisebb kiesés -> sekélyebb mélypont");
const lowE = F.simulate({ dp: 3000, e: 1000, fcr: 3000, frr: false }).stats;
ok(lowE.nadir < s.nadir && lowE.rocof0 > s.rocof0, "kevesebb mozgási energia -> mélyebb mélypont, nagyobb RoCoF");
ok(lowE.tNadir < s.tNadir, "kevesebb mozgási energia -> a mélypont hamarabb jön");
// A mozgási energia nem változtatja a tartós értéket
ok(near(lowE.f60, s.f60, 0.01), "a 60 s-os érték gyakorlatilag független a mozgási energiától");

// FCR nélkül mélyebb, és tovább süllyed
const nofcr = F.simulate({ dp: 3000, e: 2400, fcr: 0, frr: false });
ok(nofcr.stats.nadir < s.nadir, "FCR nélkül mélyebb a mélypont");
ok(nofcr.stats.f60 < s.f60, "FCR nélkül a 60 s-os érték is alacsonyabb");
ok(near(nofcr.stats.dfEnd, -3000 / nofcr.stats.D, 0.01), "FCR nélkül a tartós eltérés ≈ −ΔP/D (" + nofcr.stats.dfEnd + ")");

// FRR: 15 percen belül visszatér 50 Hz-re, az FCR visszaengedi magát
const frr = F.simulate({ dp: 3000, e: 2400, fcr: 3000, frr: true });
ok(Math.abs(frr.stats.dfEnd) < 0.005, "FRR-rel 15 perc után ≈ 50 Hz (" + frr.stats.fEnd + ")");
const aEnd = F.at(frr, 900);
ok(Math.abs(aEnd.fcr) < 150 && near(aEnd.frr, 3000, 1e-6), "a végén az FRR viszi a terhet, az FCR visszaengedett");
ok(F.at(frr, 20).frr === 0, "az FRR 30 s előtt nem indul");
ok(F.at(frr, 200).frr > 0 && F.at(frr, 200).frr < 3000, "az FRR 5 percig lineárisan fut fel");
ok(Math.abs(F.at(frr, 20).f - F.at(F.simulate({ dp: 3000, e: 2400, fcr: 3000, frr: false }), 20).f) < 1e-9, "30 s-ig az FRR nem módosít semmit");

// Holtsáv: ±10 mHz alatt az FCR nem lép be (nagyon kis kiesés, nagy tehetetlenség)
const tiny = F.simulate({ dp: 100, e: 3000, fcr: 3000, frr: false });
ok(Math.max.apply(null, tiny.fcr.map(Math.abs)) < 1e-6 || tiny.stats.nadirDf > -F.K.DEADBAND - 0.02, "kis kiesésnél az FCR a holtsáv miatt alig dolgozik");

// Értékelés a küszöbökhöz
const A = F.assess(r);
ok(A.nadir === "belül" && A.rocof === "alatta", "a referencia-kiesés a 800 mHz-en és a 0,5 Hz/s-on belül");
ok(F.assess(nofcr).nadir !== "belül" || F.assess(nofcr).steady === "túl", "FCR nélkül a tartós eltérés túl nagy");
const big = F.simulate({ dp: 5000, e: 800, fcr: 0, frr: false });
ok(F.assess(big).nadir === "lekapcsolás", "5000 MW, 800 GWs, FCR nélkül eléri a 49,0 Hz-es lekapcsolási szintet");

// „Beálló érték”: ha nincs visszaemelkedés (FCR nélkül), a mélypont a beálló érték
ok(nofcr.stats.settled === true && s.settled === false && frr.stats.settled === false, "settled: FCR nélkül igaz, FCR-rel hamis");
ok(/áll be/.test(F.explain(nofcr)) && /mélypont/i.test(F.explain(r)), "a szöveg a két esetet külön mondja");

// at(): a legközelebbi pont
ok(F.at(r, 0).t === 0 && F.at(r, 1e6).t === r.t[r.t.length - 1], "at(): az első és az utolsó pont");
ok(F.at(r, 9.74).t === 9.5 && F.at(r, 9.8).t === 10, "at(): a legközelebbi tárolt pont (0,5 s rács)");

// Magyarázat: tartalmaz számokat, nem használja az „áram” szót, és a szokott fogalmakat
const ex = F.explain(r);
ok(/3\s?000\sMW/.test(ex) && /GWs/.test(ex) && /Hz\/s/.test(ex), "a magyarázat a bemeneteket és a RoCoF-ot is említi");
ok(!/\báram/i.test(ex), "a magyarázat nem használja az „áram” szót");
ok(/FRR/.test(F.explain(frr)) && /nem tér vissza/.test(F.explain(r)), "az FRR-es és FRR nélküli szöveg eltér");
ok(/49,0 Hz/.test(F.explain(big)), "a lekapcsolási szint külön figyelmeztetést kap");
ok(F.explain(F.simulate({ dp: 0, e: 2000, fcr: 1000 })).indexOf("50 Hz") >= 0, "kiesés nélkül a szöveg 50 Hz-et ír");

// Alapértékek és előbeállítások
let d = F.defaults(null);
ok(d.dp === 3000 && d.fcr === 3000 && d.e === 2400 && d.live === false, "alapértékek élő adat nélkül");
d = F.defaults(2237);
ok(d.e === 2250 && d.live === true, "élő E 50 GWs-ra kerekítve (" + d.e + ")");
d = F.defaults(99999); ok(d.e === F.LIMITS.e[1], "az élő E a csúszka határára korlátozva");
d = F.defaults(NaN); ok(d.live === false && d.e === 2400, "érvénytelen élő érték -> alapérték");
ok(F.PRESETS.length >= 4 && F.PRESETS.every(p => p.id && p.label && p.set), "előbeállítások");
ok(F.PRESETS.every(p => !("dp" in p.set) || (p.set.dp >= F.LIMITS.dp[0] && p.set.dp <= F.LIMITS.dp[1])), "előbeállítások a csúszka határain belül");
ok(F.PRESETS.every(p => !("e" in p.set) || (p.set.e >= F.LIMITS.e[0] && p.set.e <= F.LIMITS.e[1])), "előbeállítások E-ja a határokon belül");

// HTML váz
const h = F.html();
ok(/id="mfSvg"/.test(h) && /id="mf_dp"/.test(h) && /id="mf_e"/.test(h) && /id="mf_fcr"/.test(h) && /id="mf_frr"/.test(h), "a váz tartalmazza a vezérlőket");
ok(!/\báram/i.test(h.replace(/áramlás/gi, "")), "a HTML nem használ „áram” szót energia értelemben");

console.log(n + " ellenőrzés rendben (gffreq)");
