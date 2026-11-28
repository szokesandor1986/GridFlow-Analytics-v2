// Az Időjárás–energia összefüggések számítási rétegének tesztje (assets/gfwx.js), böngésző nélkül.  Futtatás: node tests/test_gfwx.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const ctx = { console, module: undefined }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", "gfwx.js"), "utf8"), ctx);
const W = ctx.GFWx; let fail = 0;
const ok = (c, m) => { console.log((c ? "  ok   " : "  HIBA ") + m); if (!c) fail++; };
const J = (x) => JSON.stringify(x);

console.log("[kvantilis]");
ok(W.quantile([1, 2, 3, 4, 5], 0.5) === 3, "medián (5 elem)");
ok(W.quantile([1, 2, 3, 4], 0.5) === 2.5, "medián (4 elem) = 2,5");
ok(W.quantile([1, 2, 3, 4, 5], 0.25) === 2 && W.quantile([1, 2, 3, 4, 5], 0.75) === 4, "kvartilisek (7-es típus)");
ok(W.quantile([], 0.5) === null, "üres tömb: null");

console.log("[párok]");
const p = W.pairs([1, null, 3, 4, NaN], [10, 20, null, 40, 50]);
ok(J(p.map(q => q.i)) === "[0,3]", "csak ahol mindkét érték érvényes: " + J(p.map(q => q.i)));
ok(W.pairs([0, 5, 0], [1, 2, 3], (i, x) => x > 0).length === 1, "a szűrő működik (x > 0)");
ok(W.pairs([0], [0]).length === 1, "a nulla érvényes érték (nem hiányzik)");

console.log("[sávok]");
const pts = []; for (let i = 0; i < 40; i++) pts.push({ x: 0.5, y: i }); for (let i = 0; i < 5; i++) pts.push({ x: 1.5, y: 100 });
const b = W.bins(pts, [0, 1, 2], 30);
ok(b.length === 2 && b[0].n === 40 && b[0].med === 19.5, "az első sáv: n=40, medián 19,5");
ok(b[1].n === 5 && b[1].med === null && b[1].q1 === null, "kevés pontnál (n=5 < 30) nincs medián (null, nem nulla)");
ok(b[0].q1 === 9.75 && b[0].q3 === 29.25, "kvartilisek a sávban");
ok(W.bins([{ x: 2, y: 1 }], [0, 1, 2], 1)[1].n === 1, "a felső szélső érték az utolsó sávba kerül");
ok(W.bins([{ x: -5, y: 1 }, { x: 9, y: 1 }], [0, 1, 2], 1).every(s => s.n === 0), "a tartományon kívüli pont nem számít");

console.log("[napi párok és hétvége]");
const days = [], xa = [], ya = [];
for (let h = 0; h < 24; h++) { days.push("2025-01-04"); xa.push(2); ya.push(5000); }      // szombat
for (let h = 0; h < 24; h++) { days.push("2025-01-06"); xa.push(-1); ya.push(6000); }     // hétfő
for (let h = 0; h < 10; h++) { days.push("2025-01-07"); xa.push(0); ya.push(6000); }      // kevés óra
for (let h = 0; h < 24; h++) { days.push("2025-01-08"); xa.push(null); ya.push(6000); }   // hiányzó hőmérséklet
const d = W.daily(xa, ya, days);
ok(d.length === 2 && d[0].day === "2025-01-04" && d[0].x === 2 && d[1].y === 6000, "két érvényes nap; a 10 órás és a hiányzó hőmérsékletű nap kimarad");
ok(W.isWeekend("2025-01-04") && W.isWeekend("2025-01-05") && !W.isWeekend("2025-01-06"), "szombat és vasárnap hétvége, hétfő nem");

console.log("[összefüggések]");
const n = 24 * 400, t0 = 1700000000;
const g = { t0, n, step: 3600, series: { solar: [], wind: [] } }, l = { t0, n, step: 3600, series: { load: [] } }, w = { t0, n, step: 3600, series: { ghi: [], wind100: [], temp: [] } };
const dk = [];
for (let i = 0; i < n; i++) {
  const day = "2025-" + String(1 + Math.floor(i / 24 / 31) % 12).padStart(2, "0") + "-" + String(1 + Math.floor(i / 24) % 28).padStart(2, "0");
  dk.push(day);
  const ghi = i % 24 >= 8 && i % 24 <= 16 ? 400 + (i % 7) * 50 : 0;
  w.series.ghi.push(ghi); g.series.solar.push(ghi * 2); w.series.wind100.push((i % 12) * 1.0); g.series.wind.push((i % 12) * 20);
  w.series.temp.push(10 + (i % 24) / 2); l.series.load.push(5000 + (i % 24) * 10);
}
const r = W.relations({ gen: g, load: l }, w, dk);
ok(r.solar && r.solar.nAll > 0 && r.solar.points.every(q => q.x > 0), "a napelemes összefüggés csak sugárzásos órákat tartalmaz");
const sb = r.solar.bins.filter(s => s.med !== null);
ok(sb.length > 0 && sb.every(s => Math.abs(s.med - 2 * s.x) <= 51), "a medián követi a kitalált y = 2x kapcsolatot (sávon belül)");
ok(r.wind && r.wind.bins.filter(s => s.med !== null).length > 5, "a szélsebesség–termelés sávok megvannak");
ok(r.temp && r.temp.nAll > 0, "a napi hőmérséklet–fogyasztás párok megvannak");
const r2 = W.relations({ gen: g, load: l }, null, dk);
ok(r2.solar === null && r2.notes.length === 1, "időjárási partíció nélkül nincs összefüggés, és a megjegyzés megmondja miért");
const g2 = Object.assign({}, g, { t0: g.t0 + 3600 });
const r3 = W.relations({ gen: g2, load: l }, w, dk);
ok(r3.solar === null && r3.wind === null && r3.temp !== null && r3.notes.length === 1, "eltérő rácsú termelési partíció: a termelési összefüggések kimaradnak, a hőmérsékleti marad");
const r4 = W.relations({ gen: { t0, n, step: 3600, series: {} }, load: l }, w, dk);
ok(r4.solar === null && r4.wind === null, "hiányzó oszlopnál nincs összefüggés (nem nulla)");
ok(W.usableYears({ 2024: { hours: 9000 }, 2025: { hours: 100 }, 2026: { hours: 5000 } }, 4000).join() === "2024,2026", "az évválasztó a kevés adatú évet kihagyja");
console.log("\n" + (fail ? fail + " HIBA" : "MINDEN OK")); process.exit(fail ? 1 : 0);
