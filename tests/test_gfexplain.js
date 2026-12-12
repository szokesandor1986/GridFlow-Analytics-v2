// A „Hogyan működik?” ábrák (assets/gfexplain.js, assets/gfexplain-scenes.js) tiszta részeinek tesztje, böngésző nélkül.  Futtatás: node tests/test_gfexplain.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const ctx = { console, module: undefined }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ["gfexplain.js", "gfexplain-scenes.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", f), "utf8"), ctx);
const X = ctx.GFExplain, SC = ctx.GFExplainScenes; let fail = 0;
const ok = (c, m) => { console.log((c ? "  ok   " : "  HIBA ") + m); if (!c) fail++; };

ok(X.parse("*").all === true && X.parse("").set.length === 0 && X.parse(null).all === false, "parse: csillag = mindig, üres/hiányzó = soha");
ok(X.parse("2 4-6").set.join() === "2,4,5,6", "parse: szóközös számok és tartomány");
ok(X.visible("*", 3) && X.visible("1-7", 7) && !X.visible("1-7", 8) && !X.visible("2", 1) && X.visible("1 5-7", 6) && !X.visible("1 5-7", 3), "visible: lépés szerinti kiemelés");
ok(X.clamp(0, 5) === 1 && X.clamp(9, 5) === 5 && X.clamp("3", 5) === 3 && X.clamp(NaN, 5) === 1 && X.clamp(2, 0) === 1, "clamp: 1…n közé szorít, érvénytelen értéknél 1");
ok(X.nav(1, 5, 1) === 2 && X.nav(5, 5, 1) === 1 && X.nav(1, 5, -1) === 5 && X.nav(3, 5, -1) === 2 && X.nav(1, 0, 1) === 1, "nav: körbeforduló léptetés");
ok(X.stepLabel(2, 7) === "2 / 7", "stepLabel");
ok(X.esc('<a href="x">&</a>') === "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;", "esc: HTML-karakterek");

ok(SC.order.length === 6 && SC.order.join() === "wind,solar,gas,nuclear,balance,hydro", "hat ábra, rögzített sorrendben");
ok(SC.balance.viewBox === "0 0 920 680", "rendszeregyensúly: részletes, széles műszaki rajzlap");
ok(/kontinentális európai szinkronrendszer/.test(SC.balance.lead) && /nem ad közvetlenül szinkron forgó tömeget/.test(SC.balance.steps()[2].x) && /gyors frekvenciatámogatást/.test(SC.balance.steps()[2].x), "rendszeregyensúly: európai mérési terület és inverteres támogatás pontosítva");
ok(/termelés/.test(SC.balance.scene()) && /fogyasztás/.test(SC.balance.scene()) && /FCR/.test(SC.balance.scene()) && /aFRR/.test(SC.balance.scene()) && /mFRR/.test(SC.balance.scene()), "rendszeregyensúly: az ábra jelöli a zavart és a három szabályozási lépcsőt");
ok(/ex-tech-stator/.test(SC.balance.scene()) && /ex-tech-rotor-detail/.test(SC.balance.scene()) && /ex-tech-shaft/.test(SC.balance.scene()) && /ex-balance-trace/.test(SC.balance.scene()) && /GOV/.test(SC.balance.scene()) && /AGC/.test(SC.balance.scene()) && !/ex-balance-spin/.test(SC.balance.scene()), "rendszeregyensúly: gépegység-metszet, egyvonalas hálózat és FCR/aFRR/mFRR szabályozási lánc");
const BAD = /(?<![\p{L}])áram(?![\p{L}])|(?<![\p{L}])áramot|áramtermel|áramrendszer/iu, BADJS = /NaN|undefined/;   // az „egyenáram”, „áramlás” szó rendben van, a villamos energia helyén álló „áram” nem
for (const k of SC.order) {
  const d = SC[k], vs = d.variants ? d.variants.map(v => v.id) : [""];
  ok(d.title && d.lead && d.viewBox && d.alt && d.note, k + ": cím, bevezető, nézetablak, alternatív szöveg és megjegyzés van");
  for (const v of vs) {
    const st = d.steps(v), sc = d.scene(v), tag = k + (v ? "/" + v : "");
    ok(st.length >= 5 && st.every(s => s.t && s.x && s.x.length > 60), tag + ": legalább 5 lépés, mindegyiknek címe és érdemi szövege van");
    ok(/ex-tech-sheet/.test(sc) && /ex-tech-grid/.test(sc), tag + ": egységes műszaki rajzlap és segédháló");
    const used = new Set(); [...sc.matchAll(/data-s="([^"]+)"/g)].forEach(m => X.parse(m[1]).set.forEach(i => used.add(i)));
    let all = true; for (let i = 1; i <= st.length; i++) if (!used.has(i)) all = false;
    ok(all, tag + ": minden lépéshez tartozik kiemelt ábraelem");
    ok([...used].every(i => i >= 1 && i <= st.length), tag + ": az ábra nem hivatkozik nem létező lépésre");
    ok(!BAD.test(sc) && !BAD.test(JSON.stringify(st)) && !BAD.test(d.lead + d.note) && !BADJS.test(sc + JSON.stringify(st)), tag + ": nincs „áram” az energia helyén, nincs NaN/undefined");
    const opens = (sc.match(/<g[ >]/g) || []).length, closes = (sc.match(/<\/g>/g) || []).length;
    ok(opens === closes, tag + ": a csoportok kiegyensúlyozottak (" + opens + ")");
    const nums = [...sc.matchAll(/(?:x|y|cx|cy|width|height|r)="(-?[\d.]+)"/g)].map(m => +m[1]);
    ok(nums.every(isFinite), tag + ": a koordináták számok");
  }
}
ok(SC.wind.steps("hajtomuves")[2].t !== SC.wind.steps("direkt")[2].t, "szél: a hajtóműves és a direkt hajtású kivitel 3. lépése eltér");
ok(/bolygóműves hajtómű/.test(SC.wind.scene("hajtomuves")) && !/bolygóműves hajtómű/.test(SC.wind.scene("direkt")) && /közös tengelyen/.test(SC.wind.scene("direkt")), "szél: a direkt hajtású ábrán nincs hajtómű, a generátor közvetlenül kapcsolódik a rotorhoz");
ok(SC.gas.steps("egyszeru")[4].t !== SC.gas.steps("kombinalt")[4].t && SC.gas.scene("kombinalt").length > SC.gas.scene("egyszeru").length, "gáz: a kombinált ciklus több elemet és más 5. lépést tartalmaz");
ok(/MPPT/.test(SC.solar.scene()) && /p–n/.test(SC.solar.scene()) && /VSC/.test(SC.solar.scene()), "nap: félvezető-metszet és inverteres villamos csatlakozás");
ok(/nem ad forgó tömeget/.test(SC.wind.steps("direkt")[4].x) && /nem ad .*forgó tömeget|nem forgó gép/.test(SC.solar.steps()[5].x), "szél/nap: az inverteres termelés forgótömeg-hiánya kimondva");
ok(!/\d+\s*(bar|MPa|°C|fok)\b/i.test(SC.nuclear.steps().map(s => s.x).join(" ")) && /szemléltet/.test(SC.nuclear.note), "atom: nincs kitalált gépadat (nyomás, hőmérséklet), a megjegyzés szemléltetést mond");
ok(Object.values(SC).filter(d => d.note).every(d => /szemléltet/.test(d.note)), "minden ábra megjegyzése kimondja, hogy az arányok/értékek szemléltetők");
console.log(fail ? "\nHIBA: " + fail : "\nminden teszt rendben"); process.exit(fail ? 1 : 0);
