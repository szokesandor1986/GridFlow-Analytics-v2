// A fejezetek élén álló adatminőség-sor (GFSpa.SEC_DATA) tesztje: létező fejezet, ismert címke, helyes szóhasználat.
// Futtatás: node tests/test_gfsecdata.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error }; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfquality.js"), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfspa.js"), "utf8"), ctx);
const S = ctx.GFSpa, Q = ctx.GFQ.Q, html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
let n = 0, fail = 0;
function ok(c, m) { n++; if (!c) { fail++; console.log("  HIBA " + m); } }

console.log("[fejezet-adatsor]");
const ids = Object.keys(S.SEC_DATA);
ok(ids.length >= 6, "legalább hat fejezetnek van adatminőség-sora");
ids.forEach(id => {
  ok(new RegExp('<section id="' + id + '"[^>]*>\\s*<header class="sec-head">').test(html), id + ": az index.html-ben van ilyen fejezet fejléccel");
  const rows = S.SEC_DATA[id];
  ok(rows.length >= 1 && rows.every(r => Q[r[0]] && Q[r[0]].id !== "missing"), id + ": minden címke a meglévő minőségi rendszerből való");
  ok(rows.every(r => typeof r[1] === "string" && r[1].length > 12 && r[1].length < 200), id + ": a szöveg értelmes hosszúságú");
  const h = S.secDataHTML(id, k => "<i>" + k + "</i>");
  ok(/class="sd-item"/.test(h) && /href="#modszertan"/.test(h), id + ": a sor tartalmazza a tételeket és a módszertani hivatkozást");
});
const all = JSON.stringify(S.SEC_DATA);
ok(!/villamos áram|áramtermel|áramrendszer|áramot term/i.test(all), "nincs „áram” az energia helyén");
ok(!/[<>]/.test(all.replace(/\\u003c/g, "")), "a szövegekben nincs HTML (a sor maga escape-el)");
ok(S.secDataHTML("nincsilyen", k => k) === "", "ismeretlen fejezetre üres a sor");
ok(/GFSpa\.tagSections\(document\)/.test(html), "az index.html meghívja a sor felrakását");
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
