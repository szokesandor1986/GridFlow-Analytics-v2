// A „Tévhit vagy tény?” kártyák (assets/gfmyth.js) tesztje: létező fejezet, ismert minősítés, szóhasználat, biztonságos HTML.
// Futtatás: node tests/test_gfmyth.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Error }; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/gfmyth.js"), "utf8"), ctx);
const Y = ctx.GFMyth, html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
let n = 0, fail = 0;
function ok(c, m) { n++; if (!c) { fail++; console.log("  HIBA " + m); } }

console.log("[kártyák]");
const ids = Object.keys(Y.CARDS);
ok(ids.length >= 6, "legalább hat fejezetnek van kártyája");
ids.forEach(id => {
  ok(new RegExp('<section id="' + id + '"').test(html), id + ": az index.html-ben van ilyen fejezet");
  Y.CARDS[id].forEach((c, i) => {
    const t = id + "/" + (i + 1);
    ok(Y.VERDICTS.indexOf(c.verdict) >= 0, t + ": ismert minősítés (" + c.verdict + ")");
    ok(c.claim.length > 20 && c.claim.length < 140 && /[.?]$/.test(c.claim), t + ": az állítás értelmes hosszú, mondatvégi írásjellel");
    ok(c.why.length > 120 && c.why.length < 700, t + ": a magyarázat érdemi, de nem hosszú (" + c.why.length + ")");
    ok(c.see && /^#[a-z]+$/.test(c.see[0]) && new RegExp('<section id="' + c.see[0].slice(1) + '"').test(html) && c.see[1].length > 5, t + ": a hivatkozás létező fejezetre mutat");
  });
});
const all = JSON.stringify(Y.CARDS);
ok(!/villamos áram|áramtermel|áramrendszer|áramot term|áramszünet|áramfogyaszt/i.test(all), "nincs „áram” az energia helyett");
ok(!/<|>/.test(all), "a szövegekben nincs HTML (a kirajzolás escape-el)");
ok(/−600 €\/MWh/.test(all) && /2026\. május 28/.test(all) && !/alsó árkorlát −500/.test(all), "a harmonizált alsó árkorlát a jelenlegi (−600 €/MWh, 2026. május 28-tól), a régi csak „korábban”");
ok(/50 Hz ± 50 mHz/.test(all), "a normál frekvenciasáv egyezik a módszertannal (±50 mHz)");
ok(Y.CARDS.halozat.some(c => /\(N−1\)/.test(c.why)), "az (N−1) elv szerepel a hálózati kártyán");

console.log("[HTML]");
ok(Y.html("nincsilyen") === "" && Y.html("modszertan") === "", "ismeretlen vagy kártya nélküli fejezetre üres");
const h = Y.html("piac");
ok((h.match(/<details /g) || []).length === Y.CARDS.piac.length && /<summary>/.test(h) && /Tévhit vagy tény\?/.test(h), "minden kártya kinyitható (details/summary), van címsor");
ok(/class="my-v">Tévhit</.test(h) && /class="my-v">Részben igaz</.test(h), "a minősítés szóval is ki van írva");
Y.CARDS.__x = [{ claim: '<img onerror=x> "idézet"', verdict: "Tévhit", why: "<script>", see: ['#a"b', "<b>"] }];
const bad = Y.html("__x"); delete Y.CARDS.__x;
ok(!/<img|<script|<b>/.test(bad) && /&lt;img/.test(bad) && /&quot;/.test(bad), "a szöveg escape-elve kerül a HTML-be");

console.log("[felrakás]");
ok(/GFMyth\.tag\(document\)/.test(html) && /assets\/gfmyth\.js/.test(html), "az index.html betölti és meghívja a modult");
const els = {}, mkDoc = ids2 => ({ getElementById: id => ids2.indexOf(id) >= 0 ? (els[id] = els[id] || { id, kids: [], querySelector(sel) { return this.kids.filter(k => "." + k.className === sel)[0] || null; }, appendChild(k) { this.kids.push(k); } }) : null,
  createElement: () => ({ className: "", innerHTML: "", setAttribute() {} }) });
const doc = mkDoc(["piac", "gaz"]); Y.tag(doc); Y.tag(doc);
ok(els.piac.kids.length === 1 && els.gaz.kids.length === 1 && /my-card/.test(els.piac.kids[0].innerHTML), "a megadott fejezetek végére egyszer kerül kártya-blokk (a második hívás nem duplikál)");
console.log(fail ? `${fail} HIBA / ${n}` : `${n} ellenőrzés rendben.`);
process.exit(fail ? 1 : 0);
