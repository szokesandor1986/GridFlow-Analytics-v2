// A főoldali tartalék: használhatóság, életkor-jelzés (futtatás: node tests/test_gfhomefb.js)
const fs = require("fs"), vm = require("vm");
const ctx = { window: {} }; ctx.window.window = ctx.window; ctx.globalThis = ctx.window; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + "/../assets/gfhomefb.js", "utf8"), ctx);
const F = ctx.window.GFHomeFb || ctx.GFHomeFb;
let bad = 0;
const ok = (c, m) => { console.log((c ? "  ok   " : "  HIBA ") + m); if (!c) bad++; };
const now = Date.parse("2026-11-28T12:00:00Z");
const ts = (h) => new Date(now - h * 36e5).toISOString();
const mk = (ageH, groups) => { const E = { hourly_ts: [ts(ageH + 1), ts(ageH)], load: { actual: [5000, 5100] }, generation: {} }; F.GROUPS.slice(0, groups).forEach((g) => (E.generation[g] = [100, 100])); return E; };
ok(F.usable(null, now, 3) === false, "hiányzó fájl: nem használható");
ok(F.usable({ hourly_ts: [ts(1)], load: { actual: [null] }, generation: {} }, now, 3) === false, "csupa null fogyasztás: nem használható");
ok(F.usable(mk(1, 4), now, 3) === false, "négy termelési csoport: nem használható (legalább öt kell)");
ok(F.usable(mk(1, 6), now, 3) === true, "friss, hat csoport: használható");
ok(F.usable(mk(5, 8), now, 3) === false, "5 órás adat: elavult, a tartalék jön");
ok(F.ageText(1) === "" && F.ageText(5) === "5 órával ezelőtti" && F.ageText(72) === "3 napja nem frissült", "korjelzés szövege");
ok(F.ageHours(null, now) === null && Math.abs(F.ageHours(ts(4), now) - 4) < 1e-9, "életkor órában");
console.log(bad ? bad + " HIBA" : "MINDEN OK"); process.exit(bad ? 1 : 0);
