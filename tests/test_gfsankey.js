// Az energiamérleg (Sankey) tiszta részének tesztje: oldalak összege, hiányzó adat ≠ nulla, elrendezés (nincs átfedés, arányos sáv).
// Futtatás:  node tests/test_gfsankey.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, Intl, isFinite };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfsystem.js"), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfsankey.js"), "utf8"), ctx);
const S = ctx.GFSystem, K = ctx.GFSankey;
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log("  ok   " + m); };
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-6, m + " (" + a + " vs " + b + ")");

const H = i => new Date(Date.UTC(2026, 11, 1, i)).toISOString(), ts = [H(0), H(1)];
const ser = v => [v, v];
function E(over) {
  const e = {
    hourly_ts: ts, load: { actual: ser(5000) },
    generation: { nuclear: ser(1500), gas: ser(1800), coal: ser(200), solar: ser(300), wind: ser(70), bio: ser(220), hydro: ser(17), other: ser(90) },
    flows: { SK: { phys_net: ser(100) }, AT: { phys_net: ser(200) }, RO: { phys_net: ser(-50) }, HR: { phys_net: ser(-30) }, RS: { phys_net: ser(20) }, SI: { phys_net: ser(10) }, UA: { phys_net: ser(0) } }
  };
  return Object.assign(e, over || {});
}
// teljes adat: a bal és a jobb oldal összege egyenlő (a nem közölt rész kiegyenlíti)
let m = S.model({ E: E(), idx: 1, nowMs: Date.parse(H(2)) });
let N = K.nodes(m);
ok(m.residual != null, "teljes adatnál a nem közölt rész ismert");
near(N.sumL, N.sumR, "a források és a felhasználás összege egyenlő");
near(N.sumR, m.load + m.exp + Math.max(0, -m.residual), "a jobb oldal = fogyasztás + export (+ negatív különbözet)");
ok(N.R[0].id === "load", "a fogyasztás az első a jobb oldalon");
ok(N.L.every(x => x.mw > 0) && N.R.every(x => x.mw > 0), "csak pozitív sávok szerepelnek");
ok(!N.L.some(x => x.id === "i-UA") && !N.R.some(x => x.id === "e-UA"), "a 0 MW-os határ nem kap sávot");
// hiányzó termelési csoport: nincs nem közölt rész, a különbözet jelzett, nem nulla sáv
const e2 = E(); delete e2.generation.wind;
m = S.model({ E: e2, idx: 1, nowMs: Date.parse(H(2)) });
N = K.nodes(m);
ok(m.residual == null && !N.L.some(x => x.id === "res") && !N.R.some(x => x.id === "res"), "hiányzó adatnál nincs kitalált nem közölt rész");
ok(!N.L.some(x => x.id === "g-wind"), "a nem közölt csoport nem jelenik meg nullával");
ok(N.gap > 0, "a két oldal különbsége jelezhető (gap = " + Math.round(N.gap) + " MW)");
// elrendezés
m = S.model({ E: E(), idx: 1, nowMs: Date.parse(H(2)) });
const lay = K.layout(m, {});
const noOverlap = list => list.every((a, i) => i === 0 || a.y >= list[i - 1].y + list[i - 1].h - 1e-6);
ok(noOverlap(lay.L) && noOverlap(lay.R), "a csomópontok nem fedik egymást");
ok(lay.L.concat(lay.R).every(x => x.y >= 0 && x.y + x.h <= lay.h + 1e-6), "minden csomópont az ábrán belül van");
const big = lay.R.find(x => x.id === "load"), small = lay.L.find(x => x.id === "g-hydro");
near(big.fh / small.fh, big.mw / small.mw, "a sávszélesség arányos a teljesítménnyel");
near(lay.mid.h, lay.k * Math.max(lay.sumL, lay.sumR), "a középső sáv a nagyobbik oldal magasságú");
ok(lay.links.length === lay.L.length + lay.R.length && lay.links.every(l => isFinite(l.x0 + l.y0 + l.x1 + l.y1 + l.th)), "minden sávnak van véges görbéje");
ok(K.rows(m).every(r => !/NaN|undefined/.test(r.join(" "))), "a szöveges táblázatban nincs NaN vagy undefined");
// egyetlen oldal üres (nincs export): továbbra is rajzolható
const e3 = E(); Object.keys(e3.flows).forEach(k => e3.flows[k] = { phys_net: ser(10) });
m = S.model({ E: e3, idx: 1, nowMs: Date.parse(H(2)) });
ok(K.layout(m, {}).R.length >= 1, "export nélkül is van elrendezés");
console.log("\nminden teszt rendben (" + n + ")");
