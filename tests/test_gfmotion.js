// A „Mozgás” kapcsoló (assets/gfmotion.js) tiszta részeinek tesztje.
// Futtatás: node tests/test_gfmotion.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
function load(store) {
  const ls = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error, RegExp, localStorage: ls }; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfmotion.js"), "utf8"), ctx);
  return ctx;
}
let n = 0, fail = 0;
function ok(c, m) { n++; if (!c) { fail++; console.log("  HIBA " + m); } }

console.log("[beállítás]");
const st = {}, c = load(st), M = c.GFMotion;
ok(M.isOff() === false, "alapból a mozgás be van kapcsolva");
st["gf-motion"] = "off"; ok(M.isOff() === true, "a „off” érték kikapcsolt mozgást jelent");
st["gf-motion"] = "valami"; ok(M.isOff() === false, "ismeretlen érték nem kapcsolja ki a mozgást");
const broken = load({}); broken.localStorage = { getItem() { throw new Error("tiltott"); } };
ok(broken.GFMotion.isOff() === false, "ha a tárolás tiltott, a mozgás marad bekapcsolva (nem dob hibát)");

console.log("[matchMedia-csomagoló]");
const orig = q => ({ matches: /reduce/.test(q) ? false : true, media: q, tag: "eredeti" });
const on = M.wrapMatchMedia(orig, () => false), off = M.wrapMatchMedia(orig, () => true);
ok(on("(prefers-reduced-motion: reduce)").tag === "eredeti", "bekapcsolt mozgásnál az eredeti válasz érvényes");
ok(off("(prefers-reduced-motion: reduce)").matches === true, "kikapcsolva a „reduce” kérdésre igen a válasz");
ok(off("(prefers-reduced-motion:no-preference)").matches === false, "kikapcsolva a „no-preference” kérdésre nem a válasz");
ok(off("(max-width: 820px)").tag === "eredeti", "a többi médiakérdés érintetlen");
const f = off("(prefers-reduced-motion: reduce)");
ok(typeof f.addEventListener === "function" && typeof f.addListener === "function" && f.media === "(prefers-reduced-motion: reduce)", "a hamis lista a régi és az új figyelő-API-t is tudja");

console.log("[CSS-médiafeltételek átírása]");
ok(M.rewriteMedia("(prefers-reduced-motion:reduce)") === "(min-width:0px)", "reduce: mindig igaz");
ok(M.rewriteMedia("(prefers-reduced-motion: no-preference)") === "(min-width:1px) and (max-width:0px)", "no-preference: soha nem igaz");
ok(M.rewriteMedia("(max-width:820px) and (prefers-reduced-motion:reduce)") === "(max-width:820px) and (min-width:0px)", "a szélességi feltétel megmarad");
ok(M.rewriteMedia("(max-width:600px)") === "(max-width:600px)", "más feltétel nem változik");
const mk = t => ({ media: { mediaText: t }, cssRules: [] });
const inner = mk("(prefers-reduced-motion:no-preference)");
const sheet = { cssRules: [mk("(prefers-reduced-motion:reduce)"), { selectorText: ".a" }, mk("(max-width:600px)"), { media: { mediaText: "screen" }, cssRules: [inner] }] };
const bad = { get cssRules() { throw new Error("idegen eredetű"); } };
const doc = { styleSheets: [sheet, bad] };
ok(M.rewriteSheets(doc, false) === 0 && sheet.cssRules[0].media.mediaText === "(prefers-reduced-motion:reduce)", "bekapcsolt mozgásnál a lapok érintetlenek");
const cnt = M.rewriteSheets(doc, true);
ok(cnt === 2 && sheet.cssRules[0].media.mediaText === "(min-width:0px)" && inner.media.mediaText.indexOf("max-width:0px") > 0, "kikapcsolva a szabályok átíródnak, a beágyazottak is (" + cnt + ")");
ok(sheet.cssRules[2].media.mediaText === "(max-width:600px)", "a nem érintett szabály változatlan");
ok(M.rewriteSheets(doc, true) === 0, "másodszori futtatás nem ír át semmit (idempotens), az idegen lap nem dob hibát");

console.log("[gomb]");
const a = M.buttonState(false, false), b = M.buttonState(false, true), d = M.buttonState(true, false);
ok(a.text === "Mozgás: be" && a.pressed === false && !a.disabled, "bekapcsolt állapot");
ok(b.text === "Mozgás: ki" && b.pressed === true && !b.disabled, "kézzel kikapcsolt állapot");
ok(d.pressed === true && d.disabled && /rendszer/.test(d.text) && /rendszerbeállítás/.test(d.title), "ha a rendszer kéri, a gomb ezt jelzi és nem kapcsolható");
ok(M.buttonState(true, true).disabled && M.buttonState(false, true).title !== M.buttonState(false, false).title, "a súgószöveg az állapottal változik");
ok(M.osReduces(q => ({ matches: true })) === true && M.osReduces(null) === false && M.osReduces(() => { throw new Error("x"); }) === false, "a rendszerbeállítás felismerése hibatűrő");

console.log(fail ? "\n" + fail + " HIBA / " + n + " ellenőrzés" : "\nminden rendben: " + n + " ellenőrzés");
process.exit(fail ? 1 : 0);
