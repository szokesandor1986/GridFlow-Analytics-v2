// A technológiánkénti kapacitás- és kihasználtság-számítás (assets/gfcap.js) tesztje Node-ban.
// Futtatás:  node tests/test_gfcap.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfcap.js"), "utf8"), ctx);
const C = ctx.GFCap;
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log("  ok   " + m); };
const near = (a, b, t, m) => { assert.ok(Math.abs(a - b) <= t, m + " (" + a + " vs " + b + ")"); n++; console.log("  ok   " + m); };

const H = (i) => new Date(Date.UTC(2026, 11, 1, 0) + i * 3600e3).toISOString();
const N = 30, ts = Array.from({ length: N }, (_, i) => H(i));
const flat = (v, from) => ts.map((_, i) => (i < (from || 0) || i > 25 ? null : v));
const E = {
  hourly_ts: ts,
  installed_mw: { nuclear: 2000, gas: 3000, coal: 600, solar: 9000, wind: 300, bio: 370, hydro: 28, other: 1700 },
  generation: { nuclear: flat(1500), gas: flat(1800), coal: flat(200), solar: flat(0), wind: flat(70), bio: flat(220), hydro: flat(17), other: flat(90) },
  units: [{ name: "PA_gép1", group: "nuclear", mw: flat(250) }, { name: "CSP_GT1", group: "gas", mw: flat(0) }],
  unit_capacity: [{ name: "MAVIRGYuz", group: "solar", mw: 3452 }, { name: "Paksi Atomerőmű", group: "nuclear", mw: 1915 }],
  outages_gen: [
    { start: H(0), end: H(40), avail_mw: 0, nominal_mw: 250, name: "Paksi Atomerőmű", group: "nuclear", planned: true },
    { start: H(0), end: H(40), avail_mw: 0, nominal_mw: 47.8, name: "EFLEXuz", group: "solar", planned: false },       // gyűjtő/kódnevű: nem számít
    { start: H(40), end: H(50), avail_mw: 0, nominal_mw: 900, name: "Paksi Atomerőmű", group: "nuclear", planned: false } // még nem érvényes
  ]
};
const now = Date.parse(H(25)) + 1000;

console.log("[utolsó óra]");
ok(C.lastIdx(E, now, 5) === 25, "az utolsó közölt óra a 25. (utána nincs adat)");
ok(C.lastIdx(E, Date.parse(H(10)), 5) === 11, "a jövőbeli (ts > most + 1 óra) órát nem választja");
ok(C.lastIdx({ hourly_ts: ts, generation: { gas: flat(1) } }, now, 5) === -1, "5-nél kevesebb közölt csoportnál nincs óra");
ok(C.lastIdx(null, now) === -1, "hiányzó adatnál -1");

console.log("[táblázat]");
const T = C.table(E, { nowMs: now }), R = {}; T.rows.forEach((r) => { R[r.group] = r; });
ok(T.rows.length === 8 && T.rows[0].group === "nuclear" && T.rows[7].group === "other", "nyolc csoport, a felület sorrendjében");
near(R.nuclear.util, 75, 1e-9, "atom: kihasználtság = 1500 / 2000 = 75 %");
near(R.gas.util, 60, 1e-9, "gáz: 60 %");
ok(R.solar.util === 0, "nap: a közölt 0 MW valódi nulla (0 %)");
ok(R.nuclear.unavailable === 250 && R.nuclear.available === 1750, "atom: a bejelentett 250 MW kiesés levonva: 1750 MW rendelkezésre áll");
ok(R.nuclear.outages.length === 1, "a jövőbeli kiesés nem számít bele");
ok(R.solar.availKnown === false && R.solar.available === null && R.solar.unavailable === null, "nap: csak gyűjtő/kódnevű tétel van, a rendelkezésre állás ismeretlen (nem a beépített, nem nulla)");
ok(R.gas.availKnown === true && R.gas.unavailable === 0 && R.gas.available === 3000, "gáz: van blokkszintű mérés, nincs bejelentett kiesés: a teljes beépített teljesítmény elérhető");
near(R.nuclear.avg24, 1500, 1e-9, "24 órás átlag a közölt órákból");
ok(T.totalGen === 1500 + 1800 + 200 + 0 + 70 + 220 + 17 + 90 && T.totalInstalled === 16998, "összesített termelés és beépített teljesítmény (minden csoport közölt)");

console.log("[hiány és túllépés]");
const E2 = JSON.parse(JSON.stringify(E)); E2.generation.wind[25] = null; E2.installed_mw.hydro = null; E2.generation.bio[25] = 500; E2.installed_mw.bio = 370;
const T2 = C.table(E2, { nowMs: now }), R2 = {}; T2.rows.forEach((r) => { R2[r.group] = r; });
ok(R2.wind.gen === null && R2.wind.util === null, "hiányzó termelés: null, nem nulla");
ok(R2.hydro.installed === null && R2.hydro.util === null, "hiányzó beépített teljesítmény: nincs kihasználtság");
ok(R2.bio.over === true && R2.bio.util > 100, "100 % feletti érték megjelölve (nincs elrejtve, nincs levágva)");
ok(T2.totalGen === null, "ha egy csoport hiányzik, nincs összesített termelés");

console.log("[görbe]");
const S = C.series(E, "gas", 25, 12);
ok(S.values.length === 12 && S.ts[11] === H(25), "a görbe az utolsó óráig tart, a kért hosszal");
ok(C.series(E, "gas", 25, 999).values.length === 26, "rövid adatnál nem hosszabbít");
ok(C.series(E, "gas", 25, 4).values.every((v) => v === 1800), "az értékek a csoportéi");
ok(C.kind("MAVIRGYuz") === "code" && C.kind("MVM szabályozási központ") === "center" && C.kind("Paksi Atomerőmű") === "named", "gyűjtő és kódnevű tétel felismerése");

console.log("[a kiesések tetszőleges pillanatra: atMs]");
const Tf = C.table(E, { nowMs: now, atMs: Date.parse(H(45)) }), Rf = {}; Tf.rows.forEach((r) => { Rf[r.group] = r; });
ok(Tf.idx === 25 && Rf.nuclear.gen === 1500, "az atMs a tényleges termelést nem változtatja (az utolsó közölt óra marad)");
near(Rf.nuclear.unavailable, 900, 1e-9, "a későbbi pillanatban érvényes nem tervezett kiesés (900 MW) látszik");
ok(Rf.nuclear.available === 1100 && Rf.nuclear.outages.length === 1 && Rf.nuclear.outages[0].planned === false, "rendelkezésre álló = 2000 − 900, a kiesés nem tervezett");
const Tn = C.table(E, { nowMs: now }), Rn = Tn.rows[0];
near(Rn.unavailable, 250, 1e-9, "atMs nélkül változatlan: az utolsó óra kiesése (250 MW, tervezett)");

console.log("\nMINDEN OK (" + n + " ellenőrzés)");
