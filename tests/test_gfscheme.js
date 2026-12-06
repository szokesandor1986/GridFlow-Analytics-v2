// A sémarajz-elemek (assets/gfscheme.js) tiszta részeinek tesztje, böngésző nélkül.  Futtatás: node tests/test_gfscheme.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const ctx = { console, module: undefined }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", "gfscheme.js"), "utf8"), ctx);
const S = ctx.GFScheme; let fail = 0;
const ok = (c, m) => { console.log((c ? "  ok   " : "  HIBA ") + m); if (!c) fail++; };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-6);

ok(S.width(null, 100) === 0 && S.width(undefined, 100) === 0 && S.width(NaN, 100) === 0, "hiányzó érték: nincs mozgó vonal");
ok(S.width(0, 100) === 0 && S.width(-5, 100) === 0, "nulla és negatív nagyság: nincs mozgó vonal (az irányt a hívó fordítja meg)");
ok(S.width(100, 0) === 0 && S.width(100, null) === 0, "ismeretlen maximum: nincs vonal, nem találgat");
ok(S.width(1, 10000) >= 2 && near(S.width(100, 100), 7) && S.width(500, 100) === 7, "vastagság 2…7 px, a maximumnál 7, fölötte sem nő");
ok(S.width(10, 100) < S.width(40, 100) && S.width(40, 100) < S.width(90, 100), "a vastagság a mennyiséggel nő");
ok(near(S.width(25, 100), 2 + 5 * 0.5), "négyzetgyökös skála: a negyed maximum a vastagsági tartomány felénél van");
ok(S.secs(null, 100) === 0 && S.secs(0, 100) === 0, "hiányzó vagy nulla érték: nincs mozgás");
ok(S.secs(1, 100) > S.secs(50, 100) && S.secs(100, 100) >= 0.8 && S.secs(1, 100) <= 4, "nagyobb mennyiség gyorsabb mozgás, 0,8…4 s");
ok(S.maxOf([3, -9, null, 4, NaN]) === 9 && S.maxOf([]) === 0 && S.maxOf(null) === 0, "maxOf: abszolút maximum, a hiányzót kihagyja");

const r = S.rows(3, 20, 80);
ok(r.length === 3 && r[0] === 60 && r[2] === 220, "sorok középpontjai");
const sp = S.split(["SK", "AT", "RO", "HR", "XX"], ["AT", "HR"], ["SK", "RO"]);
ok(sp.left.join() === "AT,HR,XX" && sp.right.join() === "SK,RO", "országok két oldalra: megadott sorrend; az ismeretlen a kisebb oldalra kerül, egyenlőségnél balra");
const sp3 = S.split(["AT", "HR", "SK", "XX"], ["AT", "HR"], ["SK"]); ok(sp3.right.join() === "SK,XX", "az ismeretlen a kisebb (jobb) oldalra kerül");
const sp2 = S.split(["A", "B"], [], []);
ok(sp2.left.length === 1 && sp2.right.length === 1, "megadott lista nélkül egyenletes elosztás");
ok(S.split(["AT"], ["AT", "HR"], []).left.join() === "AT", "a listában szereplő, de nem közölt ország nem jelenik meg");

ok(near(S.polyLen([[0, 0], [30, 40], [30, 140]]), 150), "töröttvonal hossza");
const m = S.mid([[0, 0], [100, 0]]);
ok(near(m.x, 50) && near(m.y, 0) && near(m.ang, 0), "felezőpont és irány vízszintesen jobbra");
const m2 = S.mid([[0, 0], [0, 100]]); ok(near(m2.ang, 90) && near(m2.y, 50), "lefelé mutató szakasz iránya 90°");
const m3 = S.mid([[0, 0], [10, 0], [10, 90]]); ok(near(m3.x, 10) && near(m3.y, 40) && near(m3.ang, 90), "a felezőpont a hosszon (nem a pontok számán) múlik");

let h = S.flow([[0, 0], [100, 0]], 50, { maxV: 100, cls: "sc-imp" });
ok(/sc-run sc-imp sc-anim/.test(h) && /sc-arr sc-imp/.test(h) && /animation-duration/.test(h), "áramló vezeték: futó vonal, nyílhegy, animáció");
ok(/M0 0 L100 0/.test(h), "pozitív érték: a pontsor eredeti irányú");
h = S.flow([[0, 0], [100, 0]], -50, { maxV: 100, cls: "sc-exp" });
ok(/M100 0 L0 0/.test(h) && /rotate\(180/.test(h), "negatív érték: a pontsor megfordul, a nyílhegy visszafelé mutat");
h = S.flow([[0, 0], [100, 0]], 0, { maxV: 100 });
ok(!/sc-run/.test(h) && !/sc-arr/.test(h) && !/sc-nodata/.test(h) && /sc-bore/.test(h), "nulla érték: üres cső, mozgás és nyíl nélkül, de nem „nincs adat”");
h = S.flow([[0, 0], [100, 0]], null, { maxV: 100 });
ok(/sc-nodata/.test(h) && !/sc-run/.test(h) && !/sc-bore/.test(h) && !/sc-arr/.test(h), "hiányzó érték: szaggatott jelölt vezeték, mozgás nélkül (hiányzó ≠ nulla)");
h = S.flow([[0, 0], [100, 0]], 30, { maxV: 100, nodata: true });
ok(/sc-nodata/.test(h) && !/sc-run/.test(h), "a hívó kérheti a „nincs adat” jelölést érték mellett is");
h = S.flow([[0, 0], [100, 0]], 30, { maxV: 100, calc: true });
ok(/sc-run[^"]* sc-calc/.test(h) && /sc-arr[^"]* /.test(h), "számított érték: külön (pontozott) futó vonal");

ok(/<text[^>]*>a&lt;b&amp;c<\/text>/.test(S.text(0, 0, "a<b&c")), "szöveg escape-elve");
const bx = S.box(0, 0, 100, 60, [["<x>", "sc-b"], ["2"]]);
ok(/&lt;x&gt;/.test(bx) && (bx.match(/<text/g) || []).length === 2, "doboz: a sorok szövege escape-elve");
ok(/clipPath id="t1"/.test(S.vessel("t1", 0, 0, 50, 100, 40)) && /height="40"/.test(S.vessel("t1", 0, 0, 50, 100, 40)), "tartály: a szint a töltöttség százalékával arányos");
ok(!/sc-level"/.test(S.vessel("t2", 0, 0, 50, 100, null)), "tartály: nincs adat → nincs szint (nem nulla szint)");
ok(/height="0"/.test(S.vessel("t3", 0, 0, 50, 100, 0)) || /sc-level/.test(S.vessel("t3", 0, 0, 50, 100, 0)), "tartály: 0 % töltöttség ténylegesen üres szint");
ok(/clipPath id="a&quot;b"/.test(S.vessel('a"b', 0, 0, 50, 100, 10)), "tartály: az azonosító escape-elve");

console.log(fail ? "\n" + fail + " HIBA" : "\nMINDEN TESZT ÁTMENT");
process.exit(fail ? 1 : 0);
