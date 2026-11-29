"""Az adatvezérelt elemzés-oldalak (adatelemzesek/) előállítása. Az oldalak statikus HTML-ek, az ábrák böngészőben rajzolódnak a
history.json és a hist/ tár adatából. A szöveg és a számok az adatból számoltak; kézzel beírt statisztika nincs.
Futtatás: python scripts/build_adatelemzesek.py"""
import os, re, io

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAV = re.search(r"<noscript><nav class=\"nsnav\".*?</nav></noscript>", open(os.path.join(ROOT, "demo-elemzesek", "importfuggoseg.html"), encoding="utf-8").read(), re.S).group(0)

HEAD = """<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>%(title)s – GridFlow Analytics</title>
<link rel="icon" href="data:,">
<meta name="description" content="%(desc)s">
<link rel="stylesheet" href="../assets/gf.css">
<script src="../assets/gf.js"></script>
<script src="../assets/gfquality.js"></script>
<script src="../assets/gfan.js"></script>
<script src="../assets/gfchart.js" defer></script>
%(extra)s</head>
<body data-root="../" data-section="elemzesek" data-page="adatelemzesek/%(file)s">
%(nav)s
<main class="an">
<div id="banners"></div>
<header class="an-hero">
  <p class="eyebrow">Elemzés · %(topic)s</p>
  <h1>%(title)s</h1>
  <p class="an-lead">%(lead)s</p>
  <div class="an-meta" id="meta"></div>
</header>
<div class="an-key" id="keys"></div>
<div id="body"><p class="hint">Az elemzés betöltése…</p></div>
<footer class="an-src" id="src"></footer>
<p><a class="an-back" href="../elemzesek.html">← Összes elemzés</a></p>
</main>
<noscript><p style="padding:16px">Az ábrák JavaScript nélkül nem rajzolódnak ki. Az adatok a <a href="../historikus.html">Historikus adatok</a> oldalon táblázatként elérhetők.</p></noscript>
<script>
"""

COMMON = r"""
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var A = null, demo = new URLSearchParams(location.search).has("demo");
  var esc = function (t) { return GF.esc(t); }, nf = function (v, d) { return GF.nf(v, d); };
  function boot() {
    if (!window.GFAn || !window.GFChart || !window.GFQ) { setTimeout(boot, 20); return; }
    A = window.GFAn;
    A.load(demo, "../").then(function (r) {
      GF.loaded();
      GF.banners($("banners"), { demo: demo || !!(r.H && r.H.demo), generatedUtc: r.H.generated_utc, staleHours: 24 * 45, what: "a havi adatok", demoText: "A kitalált minta csak az oldal működését mutatja." });
      try { run(r.H, r); } catch (e) { A.nodata($("body"), "Az elemzés most nem jeleníthető meg: " + e.message); }
    }, function () {
      GF.loaded();
      A.nodata($("body"), "A havi adatfájl (history.json) most nem érhető el, ezért az elemzés nem készíthető el. Az adat a következő sikeres adatfrissítés után jelenik meg.");
    });
  }
  function fig(id, cap) { return '<figure class="an-fig"><div class="chart" id="' + id + '"></div>' + (cap ? "<figcaption>" + esc(cap) + "</figcaption>" : "") + "</figure>"; }
  function sec(h, inner) { return '<section class="an-sec"><h2>' + esc(h) + "</h2>" + inner + "</section>"; }
  function src(list) { $("src").innerHTML = "<h2>Adatforrások és módszertani korlátok</h2><ul>" + list.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>"; }
  function keys(items) { $("keys").innerHTML = items.map(function (_, i) { return '<div class="an-keyc" id="kc' + i + '"></div>'; }).join(""); items.forEach(function (o, i) { A.key($("kc" + i), o); }); }
  function conc(list) { return '<ul class="an-conc">' + list.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>"; }
  var pctTxt = function (v, d) { return v == null ? "nincs adat" : nf(v, d == null ? 1 : d) + " %"; };
"""

TAIL = "\n  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();\n})();\n</script>\n</body>\n</html>\n"

# ---------------------------------------------------------------------------------------------------------- C: termelési szerkezet
C = r"""
  function run(H) {
    var through = A.through(H), G = A.GROUPS, L = A.LABEL;
    var ms = A.closed(H).filter(function (m) { return m.y >= 2020; });
    var okm = ms.filter(function (m) { return A.genTotal(m) != null; });
    if (okm.length < 24) { A.nodata($("body"), "A termelési szerkezethez legalább 24 lezárt hónap teljes (mind a nyolc csoportot tartalmazó) adata kell; jelenleg " + okm.length + " van."); return; }
    var yr = A.yearly(H, { from: 2020 }), full = yr.filter(function (r) { return r.complete; });
    var last = yr[yr.length - 1], lastFull = full[full.length - 1], firstFull = full[0];
    var lastMo = last.months.length ? +last.months[last.months.length - 1].slice(5) : 12;
    var upto = last.complete ? 12 : lastMo;
    var same = A.yearly(H, { from: 2020, upto: upto }).filter(function (r) { return r.complete; });
    A.meta($("meta"), { period: okm[0].k.replace("-", ". ") + ". – " + okm[okm.length - 1].k.replace("-", ". ") + ".", through: through, source: "ENTSO-E Transparency Platform (típusonkénti tény termelés), havi összesítés", kinds: ["measured", "calculated"], partialNote: last.complete ? "" : last.y + " még nem teljes év (" + last.n + " hónap)" });
    keys([
      { v: lastFull && lastFull.share.solar != null ? nf(lastFull.share.solar, 1) : null, u: "%", label: "A napenergia részaránya a jelentett termelésben, " + (lastFull ? lastFull.y : ""), note: firstFull && lastFull && firstFull.y !== lastFull.y ? firstFull.y + "-ben " + nf(firstFull.share.solar, 1) + " % volt (teljes évek)." : "" },
      { v: lastFull && firstFull ? nf(lastFull.total, 0) : null, u: "GWh", label: "A jelentett hazai termelés összesen, " + (lastFull ? lastFull.y : ""), note: firstFull && lastFull ? firstFull.y + "-ben " + nf(firstFull.total, 0) + " GWh." : "" }
    ]);
    var sers = G.map(function (g) { return { id: g, label: L[g], color: "var(--f-" + g + ")", values: ms.map(function (m) { return A.genTotal(m) == null ? null : m.gen[g]; }) }; });
    var body = sec("Hogyan alakult a termelés havonta?",
      "<p>Havi termelés GWh-ban, a nyolc jelentett csoport szerint. A nap termelése nyáron kiugrik, a szélé és a vízé alig látszik; az atomenergia gyakorlatilag állandó alap. Ahol egy hónap valamelyik csoportja hiányzik, ott a terület megszakad, nem nulla.</p>" +
      fig("cMain", "Forrás: ENTSO-E, típusonkénti tény termelés, havi összesítés GWh-ban (átlagteljesítmény × a hónap órái). Mért adatból számított érték.")) +
      sec("Hogyan változott a szerkezet?",
      '<p>Az egyes technológiák részaránya a jelentett termelésben. A teljes évek összevetése mellett az azonos időszakot (január–' + esc(A.monthName(upto)) + ") is megmutatjuk, mert egy félévnyi adat az évszakhatás miatt nem hasonlítható a teljes évhez.</p>" +
      '<div class="chips" role="group" aria-label="Összevetés módja" id="cMode"></div>' + fig("cShare", "") +
      '<div class="an-tw" id="cTbl"></div>');
    // fordulópontok
    var pts = [], cs = A.crossYear(full, "solar", "coal"), cg = A.crossYear(full, "solar", "gas");
    if (cs) pts.push("A napenergia éves részaránya " + cs + "-ben haladta meg először a szén és lignit részarányát (teljes évek alapján).");
    if (cg) pts.push("A napenergia " + cg + "-ben előzte meg először a földgázt a jelentett termelésben.");
    var gs = full.slice().sort(function (a, b) { return b.share.gas - a.share.gas; });
    if (gs.length > 1) pts.push("A földgáz részaránya " + gs[0].y + "-ben volt a legnagyobb (" + nf(gs[0].share.gas, 1) + " %), " + gs[gs.length - 1].y + "-ben a legkisebb (" + nf(gs[gs.length - 1].share.gas, 1) + " %).");
    var ns = full.slice().sort(function (a, b) { return b.share.nuclear - a.share.nuclear; });
    if (ns.length > 1) pts.push("Az atomenergia részaránya " + ns[0].y + "-ben volt a legmagasabb (" + nf(ns[0].share.nuclear, 1) + " %), " + ns[ns.length - 1].y + "-ben a legalacsonyabb (" + nf(ns[ns.length - 1].share.nuclear, 1) + " %).");
    if (firstFull && lastFull && firstFull.y !== lastFull.y) pts.push("Az összes jelentett termelés " + firstFull.y + " és " + lastFull.y + " között " + nf(100 * (lastFull.total / firstFull.total - 1), 1) + " %-kal változott (" + nf(firstFull.total, 0) + " GWh → " + nf(lastFull.total, 0) + " GWh).");
    var inst = H.annual && lastFull && H.annual[lastFull.y] && H.annual[lastFull.y].inst, inst0 = H.annual && firstFull && H.annual[firstFull.y] && H.annual[firstFull.y].inst;
    if (inst && inst0 && inst.solar != null && inst0.solar != null) pts.push("Az ENTSO-E szerint a beépített naperőművi kapacitás " + firstFull.y + " és " + lastFull.y + " között " + nf(inst0.solar, 0) + " MW-ról " + nf(inst.solar, 0) + " MW-ra nőtt.");
    body += sec("Fordulópontok", pts.length ? conc(pts) : "<p>A teljes évek száma nem elég a fordulópontok kijelöléséhez.</p>");
    body += sec("Értelmezés",
      "<p>A szerkezet változását két folyamat együtt adja: a naperőművi termelés megnövekedett, a többi csoport pedig részben ezzel szemben, részben más okból (üzemi leállások, a vízállás, a gázárak) mozgott. Az adatból a részarányok változása látszik, az okok nem; azt, hogy egy technológia részaránya miért változott, ez a számítás nem mutatja meg.</p>" +
      '<p class="an-note">A jelentett termelés nem a teljes hazai termelés: a rendszerirányítói jelentésben nem szereplő, háztartási méretű kiserőművek (HMKE) és kisebb, elosztói hálózatra kapcsolt egységek termelése nincs benne, ezért a napenergia valós részaránya nagyobb lehet a kimutatottnál.</p>');
    $("body").innerHTML = body;
    src([
      "ENTSO-E Transparency Platform: tény termelés típusonként (A75), a GridFlow havi összesítésében (history.json). Mért adat; a havi GWh érték számított (átlagteljesítmény × a hónap órái).",
      "Nyolc csoport: atom, földgáz, szén és lignit, napenergia, szél, biomassza, víz, egyéb. A részarány a nyolc csoport összegéhez viszonyít; ha egy hónapból bármelyik csoport hiányzik, a hónap kimarad az összegből (hiányzó érték nem nulla).",
      "A vizsgált időszak 2020-tól indul: a 2019-es adatból a napenergia több hónapra hiányzik.",
      "A " + (last.complete ? "legutóbbi év teljes" : last.y + " nem teljes év: csak a lezárt hónapok szerepelnek, és a teljes évekkel csak az azonos időszak összevetése hasonlítható") + ". Adatok állása: " + A.monthLong(through) + ".",
      "A beépített kapacitás az ENTSO-E éves adata; a kapacitás és a termelés nem azonos: a részarányt a kihasználtság is alakítja."
    ]);
    GFChart.stack($("cMain"), { labels: A.monthLabels(ms), series: sers, unit: "GWh", dec: 0, height: 380, ticks: A.ticksYears(ms), title: "Havi villamosenergia-termelés csoportonként", longLabel: function (i) { return A.monthLong(ms[i].k); } });
    var mode = "full";
    function drawShare() {
      var rows = mode === "full" ? full : same;
      var labels = rows.map(function (r) { return String(r.y) + (mode === "same" ? "" : ""); });
      var s = G.map(function (g) { return { id: g, label: L[g], color: "var(--f-" + g + ")", values: rows.map(function (r) { return r.share[g]; }) }; });
      if (!rows.length) { A.nodata($("cShare"), "Nincs elég teljes év az összevetéshez."); $("cTbl").innerHTML = ""; return; }
      GFChart.bars($("cShare"), { labels: labels, series: s, stacked: true, unit: "%", dec: 1, max: 100, height: 360, title: mode === "full" ? "A termelés szerkezete teljes években" : "A termelés szerkezete január–" + A.monthName(upto) + " (azonos időszak)", resetHidden: false });
      var h = '<table class="an-tbl"><thead><tr><th>Év</th>' + G.map(function (g) { return "<th>" + esc(L[g]) + " (%)</th>"; }).join("") + "<th>Összesen (GWh)</th></tr></thead><tbody>";
      rows.forEach(function (r) { h += "<tr><td>" + r.y + "</td>" + G.map(function (g) { return "<td>" + nf(r.share[g], 1) + "</td>"; }).join("") + "<td>" + nf(r.total, 0) + "</td></tr>"; });
      $("cTbl").innerHTML = h + "</tbody></table>";
    }
    var mb = $("cMode");
    [["full", "Teljes évek"], ["same", "Azonos időszak: január–" + A.monthName(upto)]].forEach(function (x) {
      var b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = x[1]; b.setAttribute("aria-pressed", String(x[0] === mode));
      b.addEventListener("click", function () { mode = x[0]; Array.prototype.forEach.call(mb.children, function (c) { c.setAttribute("aria-pressed", String(c === b)); }); drawShare(); });
      mb.appendChild(b);
    });
    drawShare();
  }
"""

# ---------------------------------------------------------------------------------------------------------- B: importfüggőség
B = r"""
  var NB = { AT: "Ausztria", SK: "Szlovákia", UA: "Ukrajna", RO: "Románia", RS: "Szerbia", HR: "Horvátország", SI: "Szlovénia" };
  function run(H) {
    var through = A.through(H);
    var ms = A.closed(H).filter(function (m) { return m.imp_gwh != null && m.load_gwh != null; });
    if (ms.length < 24) { A.nodata($("body"), "Az importfüggőség megítéléséhez legalább 24 lezárt hónap import- és fogyasztási adata kell; jelenleg " + ms.length + " van."); return; }
    var l12 = A.last12(H), yr = A.yearly(H, { from: 2020 }), sh = ms.map(function (m) { return A.share(m.imp_gwh, m.load_gwh); }), roll = A.rolling(ms);
    A.meta($("meta"), { period: ms[0].k.replace("-", ". ") + ". – " + ms[ms.length - 1].k.replace("-", ". ") + ".", through: through, source: "ENTSO-E Transparency Platform (fizikai határáramlás, tényleges terhelés)", kinds: ["measured", "calculated"] });
    var yComplete = yr.filter(function (r) { return r.impComplete; });
    var hi = yComplete.slice().sort(function (a, b) { return b.impShare - a.impShare; }), lo = hi.slice().reverse();
    keys([{ v: l12 ? nf(l12.share, 1) : null, u: "%", label: "A nettó import a fogyasztás százalékában", note: l12 ? "Az utolsó 12 lezárt hónap: " + A.monthLong(l12.from) + " – " + A.monthLong(l12.to) + "." : "Nincs 12 egymást követő lezárt hónap teljes import- és fogyasztási adattal." }]);
    var body = sec("Mekkora az import szerepe az elmúlt években?",
      "<p>A havi nettó import a fogyasztás százalékában, és a gördülő 12 hónapos érték. Negatív érték: a hónapban az ország nettó exportőr volt. A gördülő érték kiszűri az évszakhatást.</p>" + fig("bMain", "Nettó import = a szomszédos országok felé és felől mért fizikai áramlások különbsége, a hónapra összegezve. Számított érték."));
    body += sec("Hogyan viszonyul a fogyasztáshoz és a hazai termeléshez?",
      "<p>Éves fogyasztás, jelentett hazai termelés és nettó import GWh-ban. A kettő összege nem pontosan a fogyasztás: a jelentett termelés nem teljes (HMKE, kisebb egységek hiányoznak), és a mérések eltérő pontosságúak.</p>" + fig("bYear", "Csak azok az évek szerepelnek, amelyeknél a termelés és az import ugyanazokból a hónapokból áll; a nem teljes év jelölve van.") +
      '<h3>Évszakos minta</h3><p>A havi import-részarány évek és hónapok szerint. A világos (nulla körüli) vagy negatív cellák az exportos hónapok.</p>' + fig("bHeat", ""));
    body += sec("Honnan jön az import?",
      "<p>Az éves nettó áramlás szomszédonként, GWh-ban. A pozitív érték import, a negatív export. Ez a fizikai áramlás: nem azonos a kereskedelmi menetrenddel, és a tranzit is benne van.</p>" + fig("bBord", ""));
    body += sec("Árkülönbségek a szomszédokkal",
      "<p>A magyar és a szomszédos zónák havi átlagos day-ahead árának különbsége (magyar ár mínusz a szomszédé). Pozitív érték: Magyarországon drágább volt a villamos energia.</p>" + fig("bPrice", "Havi átlagár-különbség, €/MWh. Átlagok különbsége, nem volumennel súlyozott.") + '<div class="an-tw" id="bPT"></div>');
    var pts = [];
    if (l12) pts.push("Az utolsó 12 lezárt hónapban a nettó import a fogyasztás " + nf(l12.share, 1) + " %-át tette ki (" + nf(l12.imp, 0) + " GWh a " + nf(l12.load, 0) + " GWh-ból).");
    if (hi.length > 1) pts.push("A teljes évek közül " + hi[0].y + "-ben volt a legnagyobb az import-részarány (" + nf(hi[0].impShare, 1) + " %), " + lo[0].y + "-ben a legkisebb (" + nf(lo[0].impShare, 1) + " %).");
    var exp = ms.filter(function (m, i) { return sh[i] < 0; }).length;
    pts.push(exp ? "A vizsgált " + ms.length + " hónapból " + exp + " hónapban volt nettó export." : "A vizsgált " + ms.length + " hónap egyikében sem volt nettó export.");
    body += sec("Következtetések", conc(pts));
    body += sec("Módszer: mi a nevező?",
      '<p class="an-note"><b>Import-részarány = nettó import (GWh) ÷ fogyasztás (GWh).</b> A nettó import a hét szomszédos határon mért fizikai áramlás (import mínusz export) hónapra összegzett energiája. A fogyasztás az ENTSO-E tényleges terhelése, amely a hálózati veszteséget is tartalmazza. Mivel a havi összegzés kiegyenlíti az oda-vissza áramlást, az érték kisebb, mint az összes behozott energia.</p>');
    $("body").innerHTML = body;
    src(["ENTSO-E Transparency Platform: fizikai határáramlások (A11) és tényleges terhelés (A65), havi összesítés a history.json-ban. Mért adatból számított érték.",
      "A fizikai áramlás nem azonos a kereskedelmi menetrenddel; a tranzit az áramlásban benne van. A havi nettó összegzés az oda-vissza áramlás egy részét kioltja.",
      "A termelési összehasonlításban a jelentett termelés szerepel (nyolc csoport); a háztartási méretű kiserőművek termelése nincs benne.",
      "Az árkülönbség a havi átlagárak különbsége a day-ahead piacon; az ENTSO-E ajánlati zónáinak árára épül. Ahol egy zóna ára egy hónapból hiányzik, ott nincs érték.",
      "Adatok állása: " + A.monthLong(through) + ". A nem teljes évek jelölve vannak."]);
    GFChart.line($("bMain"), { labels: A.monthLabels(ms), series: [{ id: "m", label: "Havi nettó import a fogyasztás %-ában", values: sh }, { id: "r", label: "Gördülő 12 hónap", values: roll }], unit: "%", dec: 1, height: 360, zero: true, ticks: A.ticksYears(ms), title: "Nettó import a fogyasztás százalékában", longLabel: function (i) { return A.monthLong(ms[i].k); } });
    var ry = yr.filter(function (r) { return r.n === r.nImp && r.n > 0; });
    GFChart.bars($("bYear"), { labels: ry.map(function (r) { return r.y + (r.complete ? "" : " (" + r.n + " hó)"); }), series: [
      { id: "l", label: "Fogyasztás", values: ry.map(function (r) { return r.load; }), color: "var(--c1)" },
      { id: "g", label: "Jelentett hazai termelés", values: ry.map(function (r) { return r.total; }), color: "var(--c2)" },
      { id: "i", label: "Nettó import", values: ry.map(function (r) { return r.imp; }), color: "var(--c3)" }], unit: "GWh", dec: 0, height: 340, title: "Éves fogyasztás, termelés és nettó import" });
    var yrs = {}, mos = {}; ms.forEach(function (m, i) { yrs[m.y] = true; mos[m.y + "-" + m.mo] = sh[i]; });
    var ylist = Object.keys(yrs).sort();
    GFChart.heat($("bHeat"), { rowLabels: ylist, colLabels: ["jan", "feb", "már", "ápr", "máj", "jún", "júl", "aug", "szep", "okt", "nov", "dec"], values: ylist.map(function (y) { var r = []; for (var m = 1; m <= 12; m++) r.push(mos[y + "-" + m] != null ? mos[y + "-" + m] : null); return r; }), unit: "%", dec: 1, diverging: true, title: "Havi import-részarány évek és hónapok szerint", rowTitle: "Év" });
    var cs = Object.keys(NB), byb = yr.filter(function (r) { return r.nImp > 0; });
    GFChart.bars($("bBord"), { labels: byb.map(function (r) { return r.y + (r.impComplete ? "" : " (" + r.nImp + " hó)"); }), series: cs.map(function (c, i) { return { id: c, label: NB[c], values: byb.map(function (r) { return r.border[c] != null ? r.border[c] : null; }) }; }), stacked: true, unit: "GWh", dec: 0, height: 360, title: "Éves nettó áramlás szomszédonként" });
    var pm = A.months(H).filter(function (m) { return !m.partial && m.z && m.z.HU && m.z.HU.avg != null; }), pn = ["AT", "SK", "RO", "HR"];
    var diff = function (m, c) { return m.z[c] && m.z[c].avg != null ? m.z.HU.avg - m.z[c].avg : null; };
    if (pm.length >= 12) {
      GFChart.line($("bPrice"), { labels: A.monthLabels(pm), series: pn.map(function (c) { return { id: c, label: "HU − " + NB[c], values: pm.map(function (m) { return diff(m, c); }) }; }), unit: "€/MWh", dec: 1, height: 340, zero: true, ticks: A.ticksYears(pm), title: "Havi átlagár-különbség (magyar ár mínusz a szomszédé)", longLabel: function (i) { return A.monthLong(pm[i].k); } });
      var yy = {}; pm.forEach(function (m) { pn.forEach(function (c) { var d = diff(m, c); if (d != null) { var o = (yy[m.y] = yy[m.y] || {}); (o[c] = o[c] || []).push(d); } }); });
      var th = '<table class="an-tbl"><thead><tr><th>Év</th>' + pn.map(function (c) { return "<th>HU − " + esc(NB[c]) + " (€/MWh)</th>"; }).join("") + "</tr></thead><tbody>";
      Object.keys(yy).sort().forEach(function (y) { th += "<tr><td>" + y + "</td>" + pn.map(function (c) { var a = yy[y][c]; return "<td>" + (a && a.length ? nf(a.reduce(function (p, q) { return p + q; }, 0) / a.length, 1) : "nincs adat") + "</td>"; }).join("") + "</tr>"; });
      $("bPT").innerHTML = th + "</tbody></table>";
    } else { A.nodata($("bPrice"), "A zónaárakból nincs elég lezárt hónap (legalább 12 kell)."); }
  }
"""

# ---------------------------------------------------------------------------------------------------------- A: nap, maradék terhelés, árak
A_ = r"""
  var HR = demo ? "../demo-hist/" : "../hist/";
  function hhmm(k) { return new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(k * 1000)); }
  function run(H) {
    var through = A.through(H), ms = A.closed(H).filter(function (m) { return m.y >= 2020; });
    var have = ms.filter(function (m) { return m.ramp_p99 != null; });
    if (have.length < 24) { A.nodata($("body"), "Az esti rámpa vizsgálatához legalább 24 lezárt hónap kell; jelenleg " + have.length + " van."); return; }
    var jun = A.sameMonth(H, 6, function (m) { return m.ramp_p99; }), junFirst = jun[0], junLast = jun[jun.length - 1];
    var summer = A.summerAvg(H, "ramp_p99"), sFirst = summer[0], sLast = summer[summer.length - 1];
    A.meta($("meta"), { period: ms[0].k.replace("-", ". ") + ". – " + ms[ms.length - 1].k.replace("-", ". ") + ".", through: through, source: "ENTSO-E Transparency Platform; HUPX day-ahead ár az ENTSO-E zónaárából", kinds: ["measured", "calculated"] });
    keys([{ v: sLast ? nf(sLast.v, 0) : null, u: "MW/h", label: "Esti rámpa, " + (sLast ? sLast.y : "") + " nyara (május–augusztus): a havi 99. percentilisek átlaga", note: sFirst && sLast && sFirst.y !== sLast.y ? sFirst.y + " nyarán " + nf(sFirst.v, 0) + " MW/h volt. Kapacitásra vetített érték nincs: a beépített kapacitás a háztartási méretű rendszereket is tartalmazza, a mért termelés nem." : "" }]);
    var P = function (id, title, series, o) { return '<h3>' + esc(title) + "</h3>" + fig(id, ""); };
    var body = sec("Hogyan kapcsolódik a nap, a maradék terhelés és az ár?",
      "<p>Az ábrák azonos időtengelyen futnak, hogy a mutatók egymás mellett olvashatók legyenek. A nyári hónapokban a naperőművi csúcs nő, a déli maradék terhelés (fogyasztás mínusz nap és szél) csökken, a délutáni-esti felfutás pedig meredekebb. Az ár ezzel együtt mozog: délben olcsó, este drága, és több órán negatív is lehet.</p>" +
      '<div class="an-panels">' + P("pSolar", "Naperőművi termelési csúcs (MW)") + P("pRes", "Déli (9–16 óra) maradék terhelés havi minimuma (MW)") + P("pRamp", "Esti rámpa: a pozitív óránkénti emelkedések 99. percentilise 15–21 óra között (MW/h)") + P("pPrice", "Day-ahead ár: déli (10–15 óra) és esti (18–21 óra) átlag (€/MWh)") + P("pNeg", "Negatív árú órák száma havonta") + P("pImp", "Nettó import havonta (GWh, pozitív: import)") + "</div>");
    body += sec("Az esti rámpa ellenőrzése: mit lehet összehasonlítani?",
      '<p class="an-note">A rámpa két különböző mutatóval mérhető, és a két érték nem hasonlítható össze. (1) <b>Havi 99. percentilis</b>: egy hónap összes, 15–21 óra közötti, pozitív óránkénti maradék terhelés-emelkedésének 99. percentilise. A <b>nyári átlag</b> a május–augusztus négy havi 99. percentilisének átlaga, ha mind a négy hónap lezárt és teljes. (2) <b>Napi legnagyobb emelkedés</b>: az adott nap egyetlen legnagyobb egyórás emelkedése ugyanebben az idősávban. Az első a hónap szélsőségét, a második a napokét írja le; a napelemes termelés évről évre nő, ezért két különböző év értéke csak azonos hónapokra hasonlítható. Kapacitásra vetített arányt nem adunk, mert a beépített kapacitás a háztartási méretű rendszereket is tartalmazza, a közölt termelés viszont nem. A 99. percentilis a hónap szélsőséges emelkedését írja le (kb. a hónap két legnagyobb pozitív óraváltása), egy-egy szokatlan nap erősen befolyásolja; nem a tipikus esti rámpa.</p><div class="an-tw" id="rTbl"></div>');
    var pts = [];
    if (sFirst && sLast && sFirst.y !== sLast.y) pts.push("A nyári (május–augusztus) esti rámpa " + sFirst.y + " és " + sLast.y + " között " + nf(sFirst.v, 0) + " MW/h-ról " + nf(sLast.v, 0) + " MW/h-ra nőtt (" + nf(sLast.v / sFirst.v, 1) + "-szeresére)." + " A rámpa és a napelemes kapacitás nyers arányát nem számoljuk: a beépített kapacitás a háztartási méretű rendszereket is tartalmazza, a mért (közölt) termelés nem.");
    var ng = ms.filter(function (m) { return m.price && m.price.neg_h != null; }), nyr = {}; ng.forEach(function (m) { nyr[m.y] = (nyr[m.y] || 0) + m.price.neg_h; });
    var ny = Object.keys(nyr).sort(); if (ny.length > 1) pts.push("A negatív árú órák száma évenként: " + ny.map(function (y) { return y + ": " + nyr[y] + " óra"; }).join(", ") + (ms[ms.length - 1].y === +ny[ny.length - 1] && ms[ms.length - 1].mo < 12 ? " (a legutóbbi év nem teljes)." : "."));
    pts.push("Az ábrák együttmozgást mutatnak, ez nem bizonyít okságot: az árat a szomszédos piacok és a határkeresztező kapacitások is alakítják.");
    body += sec("Következtetések", conc(pts));
    body += sec("Egy nap részletesen",
      "<p>Válassz egy napot: a négy ábra ugyanazt a napot mutatja, óránkénti bontásban, helyi idővel. Alapértelmezés: az elmúlt év legnagyobb esti rámpájú napja.</p>" +
      '<div class="an-day"><label for="dDay">Nap:</label><input type="date" id="dDay"><button type="button" class="chip" id="dMax">Legnagyobb esti rámpájú nap</button></div><p id="dTxt" class="an-note" aria-live="polite"></p>' +
      '<div class="an-panels">' + P("dSolar", "Napenergia (MW)") + P("dRes", "Maradék terhelés (MW)") + P("dPrice", "Day-ahead ár (€/MWh)") + P("dImp", "Nettó import (MW, pozitív: import)") + "</div>");
    $("body").innerHTML = body;
    src(["ENTSO-E Transparency Platform: tényleges terhelés, tény termelés típusonként, fizikai határáramlás és day-ahead zónaár. Az idősorok mért adatok; a maradék terhelés, a rámpa és a havi összesítések számítottak.",
      "Maradék terhelés = fogyasztás − napenergia − szél (óránként). Rámpa: a szomszédos órák különbsége; csak egymást követő óráknál számít. Az időzóna: Europe/Budapest.",
      "A háztartási méretű kiserőművek (HMKE) és az elosztói betáplálás termelése a közölt adatban nincs benne (a MAVIR is így közli), ezért a napenergia és a maradék terhelés a valóságtól eltér: a maradék terhelés a valóságosnál magasabb. A beépített kapacitás ezzel szemben a háztartási méretű rendszereket is tartalmazza, ezért kihasználtságot és kapacitásra vetített mutatót nem számolunk.",
      "Az ár a day-ahead ár óránkénti átlaga (a négy negyedórás érték átlaga); a fizikai áramlás nem azonos a kereskedelmi menetrenddel.",
      "A korreláció nem bizonyít okságot. Adatok állása: " + A.monthLong(through) + "."]);
    var lab = A.monthLabels(ms), tk = A.ticksYears(ms), lg = function (i) { return A.monthLong(ms[i].k); }, v = function (f) { return ms.map(f); };
    var base = { labels: lab, ticks: tk, height: 190, longLabel: lg };
    GFChart.line($("pSolar"), Object.assign({ series: [{ id: "s", label: "Napenergia csúcs", values: v(function (m) { return m.solar_peak; }), color: "var(--f-solar)" }], unit: "MW", dec: 0, title: "Naperőművi termelési csúcs" }, base));
    GFChart.line($("pRes"), Object.assign({ series: [{ id: "r", label: "Déli maradék terhelés minimuma", values: v(function (m) { return m.res_min_mid; }) }], unit: "MW", dec: 0, zero: true, title: "Déli maradék terhelés havi minimuma" }, base));
    GFChart.line($("pRamp"), Object.assign({ series: [{ id: "p", label: "Esti rámpa, 99. percentilis", values: v(function (m) { return m.ramp_p99; }), color: "var(--c3)" }], unit: "MW/h", dec: 0, title: "Esti rámpa" }, base));
    GFChart.line($("pPrice"), Object.assign({ series: [{ id: "mid", label: "Déli átlagár", values: v(function (m) { return m.price ? m.price.mid : null; }), color: "var(--c1)" }, { id: "eve", label: "Esti átlagár", values: v(function (m) { return m.price ? m.price.eve : null; }), color: "var(--c4)" }], unit: "€/MWh", dec: 1, zero: true, title: "Déli és esti átlagár" }, base, { height: 230 }));
    GFChart.bars($("pNeg"), Object.assign({ series: [{ id: "n", label: "Negatív árú órák", values: v(function (m) { return m.price ? m.price.neg_h : null; }), color: "var(--c2)" }], unit: "óra", dec: 0, title: "Negatív árú órák száma" }, base, { ticks: undefined }));
    GFChart.bars($("pImp"), Object.assign({ series: [{ id: "i", label: "Nettó import", values: v(function (m) { return m.imp_gwh; }), color: "var(--c5)" }], unit: "GWh", dec: 0, title: "Nettó import havonta" }, base, { ticks: undefined }));
    ramp(H, ms);
  }
  function ramp(H, ms) {
    // éves táblázat: havi p99 (history.json) + kapacitásra vetített érték; a napi statisztika a hist/ tárból, ha elérhető
    function table(daily) {
      var ys = {}, dm = {}; (daily || []).forEach(function (d) { dm[d.y] = d; });
      ms.forEach(function (m) { if (m.ramp_p99 != null) (ys[m.y] = ys[m.y] || []).push(m); });
      var jun = {}, sm = {}; A.sameMonth(H, 6, function (m) { return m.ramp_p99; }).forEach(function (x) { jun[x.y] = x.v; }); A.summerAvg(H, "ramp_p99").forEach(function (x) { sm[x.y] = x.v; });
      var h = '<table class="an-tbl"><thead><tr><th>Év</th><th>Nyár (máj–aug) átlag (MW/h)</th><th>Június: havi p99 (MW/h)</th><th>Napi legnagyobb emelkedés: medián / p99 / max (MW/h)</th></tr></thead><tbody>';
      Object.keys(ys).sort().forEach(function (y) {
        var j = jun[y], sv = sm[y], d = dm[y];
        h += "<tr><td>" + y + (ys[y].length < 12 ? " (" + ys[y].length + " hó)" : "") + "</td><td>" + (sv != null ? nf(sv, 0) : "nincs adat") + "</td><td>" + (j != null ? nf(j, 0) : "nincs adat") + "</td><td>" + (d ? nf(d.p50, 0) + " / " + nf(d.p99, 0) + " / " + nf(d.max, 0) + " (" + d.n + " nap)" : "nincs adat") + "</td></tr>";
      });
      $("rTbl").innerHTML = h + "</tbody></table>";
    }
    table(null);
    if (!window.GFHist) { var w = setInterval(function () { if (window.GFHist) { clearInterval(w); day(H, table); } }, 30); } else day(H, table);
  }
  function day(H, table) {
    var Hs = window.GFHist, tier = null;
    Hs.init({ root: HR }).then(function (info) {
      if (!info || info.mode !== "hist" || !Hs.avail("HU", "ramp")) { $("dTxt").textContent = "Az óránkénti történeti tár most nem érhető el, ezért a napi nézet nem jeleníthető meg."; ["dSolar", "dRes", "dPrice", "dImp"].forEach(function (id) { A.nodata($(id), "Nincs adat."); }); return; }
      return Hs.tier("HU", "ramp", "d").then(function (t) {
        tier = t; table(A.rampByYear(t));
        var s = t.series.ramp_eve, best = -1, bk = null;
        t.keys.forEach(function (k, i) { var v = s.avg[i]; if (v != null && k >= t.keys[Math.max(0, t.keys.length - 365)] && v > best) { best = v; bk = k; } });
        var inp = $("dDay"); inp.min = t.keys[0]; inp.max = t.keys[t.keys.length - 1];
        function go(d) { inp.value = d; draw(d); }
        inp.addEventListener("change", function () { if (inp.value) draw(inp.value); });
        $("dMax").addEventListener("click", function () { if (bk) go(bk); });
        go(bk || t.keys[t.keys.length - 1]);
      });
    }).catch(function (e) { $("dTxt").textContent = "A napi nézet most nem jeleníthető meg: " + e.message; });
    function draw(d) {
      var q = function (cat, id) { return Hs.avail("HU", cat) ? Hs.query({ zone: "HU", cat: cat, res: "h", from: d, to: d, series: [id], stat: "avg" }).then(function (r) { return r; }, function () { return null; }) : Promise.resolve(null); };
      Promise.all([q("generation", "solar"), q("residual", "residual"), q("price_da", "price"), q("net_import", "net")]).then(function (r) {
        var base = r.filter(Boolean)[0];
        if (!base || !base.keys.length) { $("dTxt").textContent = "Erre a napra nincs óránkénti adat."; ["dSolar", "dRes", "dPrice", "dImp"].forEach(function (id) { A.nodata($(id), "Nincs adat erre a napra."); }); return; }
        var ks = base.keys, labels = ks.map(hhmm), at = function (res, id) { var o = {}; if (res) res.keys.forEach(function (k, i) { o[k] = res.series[id][i]; }); return ks.map(function (k) { return k in o ? o[k] : null; }); };
        var sol = at(r[0], "solar"), res = at(r[1], "residual"), pr = at(r[2], "price"), im = at(r[3], "net");
        var o = { labels: labels, height: 210, ticks: labels.map(function (l, i) { return { i: i, label: l.slice(0, 2) }; }).filter(function (t) { return +t.label % 3 === 0; }) };
        GFChart.line($("dSolar"), Object.assign({ series: [{ id: "s", label: "Napenergia", values: sol, color: "var(--f-solar)" }], unit: "MW", dec: 0, title: "Napenergia, " + d }, o));
        GFChart.line($("dRes"), Object.assign({ series: [{ id: "r", label: "Maradék terhelés", values: res }], unit: "MW", dec: 0, zero: true, title: "Maradék terhelés, " + d }, o));
        GFChart.line($("dPrice"), Object.assign({ series: [{ id: "p", label: "Day-ahead ár", values: pr, color: "var(--c4)" }], unit: "€/MWh", dec: 1, zero: true, title: "Day-ahead ár, " + d }, o));
        GFChart.bars($("dImp"), Object.assign({ series: [{ id: "i", label: "Nettó import", values: im, color: "var(--c5)" }], unit: "MW", dec: 0, title: "Nettó import, " + d }, o));
        var best = null, bi = -1; for (var i = 1; i < res.length; i++) { if (res[i] != null && res[i - 1] != null && +labels[i].slice(0, 2) >= 15 && +labels[i].slice(0, 2) <= 21 && (best == null || res[i] - res[i - 1] > best)) { best = res[i] - res[i - 1]; bi = i; } }
        var mn = null, mi = -1; pr.forEach(function (v, i) { if (v != null && (mn == null || v < mn)) { mn = v; mi = i; } });
        $("dTxt").textContent = d + ": " + (best != null ? "a legnagyobb egyórás esti emelkedés a maradék terhelésben " + nf(best, 0) + " MW (" + labels[bi - 1] + " → " + labels[bi] + ")" : "esti rámpa nem számítható (hiányzó adat)") + "; " + (mn != null ? "a legalacsonyabb óránkénti ár " + nf(mn, 1) + " €/MWh " + labels[mi] + "-kor." : "ár nincs adat.");
      });
    }
  }
"""

# ---------------------------------------------------------------------------------------------------------- D: nap és szél
D = r"""
  var HR = demo ? "../demo-hist/" : "../hist/";
  var ZN = ["HU", "AT", "SK", "RO", "HR", "SI", "CZ", "DE_LU", "RS"];
  var ZNAME = { HU: "Magyarország", AT: "Ausztria", SK: "Szlovákia", RO: "Románia", HR: "Horvátország", SI: "Szlovénia", CZ: "Csehország", DE_LU: "Németország–Luxemburg", RS: "Szerbia" };
  var THR = [30, 50, 70], MON = ["jan", "feb", "már", "ápr", "máj", "jún", "júl", "aug", "szep", "okt", "nov", "dec"];
  var f1 = function (v) { return v == null ? "nincs adat" : nf(v, 1); };
  var rtxt = function (v) { return v == null ? "nincs adat" : nf(v, 2); };
  function when(sec) { return new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(sec * 1000)); }
  function waitHist(f) { if (window.GFHist) f(); else setTimeout(function () { waitHist(f); }, 30); }
  function run(H) {
    var through = A.through(H), yr = A.yearly(H, { from: 2020 }), full = yr.filter(function (r) { return r.complete; });
    if (full.length < 2) { A.nodata($("body"), "Az elemzéshez legalább két teljes év (mind a nyolc termelési csoporttal és fogyasztással) kell; jelenleg " + full.length + " van."); return; }
    var first = full[0], last = full[full.length - 1], inst = function (y, g) { return H.annual && H.annual[y] && H.annual[y].inst ? H.annual[y].inst[g] : null; };
    A.meta($("meta"), { period: yr[0].y + ". – " + through.replace("-", ". ") + ".", through: through, source: "ENTSO-E Transparency Platform (tény termelés, terhelés); a forgó tömeg a GridFlow becslése", kinds: ["measured", "calculated", "estimated"] });
    keys([
      { v: A.shareOfLoad(last, "solar") == null ? null : nf(A.shareOfLoad(last, "solar"), 1), u: "%", label: "A közölt napelemes termelés a fogyasztás százalékában, " + last.y, note: first.y + "-ben " + f1(A.shareOfLoad(first, "solar")) + " % volt. A háztartási méretű rendszerek nélküli érték, a tényleges arány ennél nagyobb." },
      { v: A.shareOfLoad(last, "wind") == null ? null : nf(A.shareOfLoad(last, "wind"), 1), u: "%", label: "A szélerőművi termelés a fogyasztás százalékában, " + last.y, note: first.y + "-ben " + f1(A.shareOfLoad(first, "wind")) + " % volt." + (inst(first.y, "wind") != null && inst(last.y, "wind") != null ? " A beépített szélerőművi kapacitás " + nf(inst(first.y, "wind"), 0) + " MW-ról " + nf(inst(last.y, "wind"), 0) + " MW-ra változott." : "") }
    ]);
    var body = sec("Mekkora a nap és a szél szerepe a fogyasztáshoz képest?",
      "<p>A két technológia éves termelése a fogyasztás százalékában. A nem teljes évnél csak a lezárt hónapok szerepelnek (a nevezőben is). A közölt termelés a háztartási méretű rendszereket nem tartalmazza, ezért a napelemes arány alsó becslés.</p>" +
      fig("dMain", "Termelés (GWh) ÷ fogyasztás (GWh), éves összesítés a lezárt hónapokból. Számított érték a közölt (ENTSO-E) adatból.")) +
      sec("Milyen magas lehet az inverteres arány egy-egy órában?",
      "<p>A napelemes és szélerőművi termelés összege az összes közölt termelés százalékában, óránként, Magyarországon. Ezek az inverteres források: nincs forgó tömegük, ezért a rendszer tehetetlensége szempontjából a magas arányú órák a lényegesek.</p>" +
      '<div id="dST" class="an-tw"></div>' + fig("dMon", "Havi maximum és medián. Óránkénti közölt termelésből számított érték; hiányzó órák kimaradnak."));
    body += sec("Kiegészíti-e egymást a nap és a szél?",
      "<p>A nap nyáron és napközben termel, a szél inkább télen és éjjel-hajnalban erősebb. Két mutatót nézünk: az <b>évszakos</b> kiegészítést (a 12 naptári havi átlag korrelációja) és az <b>időjárási</b> kiegészítést (az évszakot és a lassú trendet kivonva a napi értékek korrelációja). Negatív érték: az egyik akkor termel többet, amikor a másik kevesebbet. A simítási mutató azt mondja meg, mennyivel ingadozik kevésbé a két forrás összege, mint külön-külön.</p>" +
      '<div class="chips" role="group" aria-label="Zóna" id="dZone"></div>' + fig("dSeason", "A naptári havi átlagok a zóna saját éves átlagának százalékában (100 = az éves átlag). Napi átlagokból számított érték.") + '<div id="dCT" class="an-tw"></div>');
    body += sec("Hogyan függ össze az inverteres arány és a forgó tömeg?",
      "<p>A kontinentális-európai szinkronterület óránkénti inverteres aránya szerinti sávokban a becsült forgó tömeg középértéke (medián) és a 10–90 %-os sáv. Azt mutatja, hogyan alakult a mozgási energia az egyes arányoknál az elmúlt években; nem állít határértéket vagy stabilitási küszöböt.</p>" +
      fig("dIn", "Becsült érték: a forgó tömeg a típusonkénti tény termelésből és az ENTSO-E tipikus H és terhelési tényező értékeiből számolt alsó becslés. A kevés órás sávok nem kapnak értéket.") + '<p id="dInTxt" class="an-note"></p>');
    body += '<section class="an-sec" id="dConcSec"></section>';
    body += sec("Módszer és korlátok",
      '<p class="an-note"><b>Penetráció</b> = a technológia éves termelése ÷ a fogyasztás. <b>Inverteres arány</b> = (nap + szél) ÷ az összes közölt termelés, óránként. <b>Kiegészítés</b>: a napi átlagteljesítményből, 2024. január 1-jétől (az óránkénti tár kezdete), a 31 napos mozgóátlag kivonásával. Ha az egyik forrás súlya kicsi (Magyarországon a szél), akkor is mérsékelheti az összeg ingadozását, de az abszolút hatás kicsi, a korreláció pedig zajosabb; a táblázat ezért a szél súlyát is mutatja. A korreláció az időjárási együttmozgást írja le, nem okságot.</p>');
    $("body").innerHTML = body;
    var shared = ["ENTSO-E Transparency Platform: tény termelés típusonként (A75) és tényleges terhelés (A65). Mért adatból számított érték.",
      "A közölt termelés a háztartási méretű kiserőműveket és az elosztói betáplálás egy részét nem tartalmazza; a napelemes arányok ezért alsó becslések. A beépített kapacitásból kihasználtságot nem számolunk, mert a kapacitás a háztartási méretű rendszereket is tartalmazza.",
      "A forgó tömeg a GridFlow becslése (ENTSO-E „Inertia and RoCoF” tipikus értékekkel), alsó becslés; a terhelés forgó tömegét nem tartalmazza. Az érzékenységi sáv paraméteres forgatókönyv, nem konfidencia-intervallum.",
      "Az óránkénti történeti tár 2024-től indul, ezért az inverteres és kiegészítési mutatók csak erre az időszakra készülnek; néhány zónánál a közlés hiányos (a hiányzó érték nem nulla).",
      "Adatok állása: " + A.monthLong(through) + "."];
    src(shared);
    var ys = yr.filter(function (r) { return r.n > 0; });
    GFChart.bars($("dMain"), { labels: ys.map(function (r) { return r.y + (r.complete ? "" : " (" + r.n + " hó)"); }), series: [
      { id: "s", label: "Napenergia", values: ys.map(function (r) { return A.shareOfLoad(r, "solar"); }), color: "var(--f-solar)" },
      { id: "w", label: "Szél", values: ys.map(function (r) { return A.shareOfLoad(r, "wind"); }), color: "var(--f-wind)" }], stacked: true, unit: "%", dec: 1, height: 340, title: "A nap és a szél termelése a fogyasztás százalékában" });
    var cc = { first: first, last: last, inst: inst, pts: [] };
    waitHist(function () { hist(H, cc); });
  }
  function noHist(msg) { ["dMon", "dCT", "dSeason", "dIn"].forEach(function (id) { A.nodata($(id), msg); }); $("dST").innerHTML = ""; }
  function finishConc(c) {
    var pts = c.pts.slice(), a = c.first, b = c.last;
    pts.unshift("A közölt napelemes termelés a fogyasztás " + f1(A.shareOfLoad(a, "solar")) + " %-áról (" + a.y + ") " + f1(A.shareOfLoad(b, "solar")) + " %-ára (" + b.y + ") nőtt; a szél aránya " + f1(A.shareOfLoad(a, "wind")) + " %-ról " + f1(A.shareOfLoad(b, "wind")) + " %-ra változott.");
    $("dConcSec").innerHTML = "<h2>Következtetések</h2>" + conc(pts);
  }
  function hist(H, c) {
    var Hs = window.GFHist;
    Hs.init({ root: HR }).then(function (info) {
      if (!info || info.mode !== "hist") { noHist("Az óránkénti történeti tár most nem érhető el, ezért ez a rész nem jeleníthető meg."); finishConc(c); return; }
      var jobs = [shareHU(Hs, c), complement(Hs, c), inertiaCE(Hs, c)];
      Promise.all(jobs.map(function (p) { return p.catch(function (e) { return { err: e.message }; }); })).then(function () { finishConc(c); });
    }, function () { noHist("Az óránkénti történeti tár most nem érhető el, ezért ez a rész nem jeleníthető meg."); finishConc(c); });
  }
  function hourly(Hs, zone, cat, ids) {
    var a = Hs.avail(zone, cat);
    if (!a || a.first == null) return Promise.resolve(null);
    return Hs.query({ zone: zone, cat: cat, res: "h", from: Hs.day(a.first), to: Hs.day(a.last), series: ids, stat: "avg" });
  }
  function shareHU(Hs, c) {
    return hourly(Hs, "HU", "inv_gen", ["inv", "gen"]).then(function (r) {
      if (!r || !r.keys.length) { A.nodata($("dMon"), "A magyar inverteres arányhoz nincs óránkénti adat."); $("dST").innerHTML = ""; return; }
      var sh = A.invShare(r.series.inv, r.series.gen), by = A.shareByYear(r.keys, sh, THR), bm = A.shareByMonth(r.keys, sh);
      var h = '<table class="an-tbl"><thead><tr><th>Év</th><th>Érvényes órák</th><th>Legmagasabb arány (%)</th><th>Mikor (helyi idő)</th><th>Medián (%)</th><th>95. percentilis (%)</th>' + THR.map(function (t) { return "<th>Órák ≥ " + t + " %</th>"; }).join("") + "</tr></thead><tbody>";
      by.forEach(function (x) { h += "<tr><td>" + x.y + "</td><td>" + nf(x.n, 0) + "</td><td>" + f1(x.max) + "</td><td>" + esc(when(x.maxAt)) + "</td><td>" + f1(x.p50) + "</td><td>" + f1(x.p95) + "</td>" + THR.map(function (t) { return "<td>" + nf(x.over[t], 0) + "</td>"; }).join("") + "</tr>"; });
      $("dST").innerHTML = h + "</tbody></table>";
      GFChart.line($("dMon"), { labels: bm.map(function (m) { return m.k.slice(0, 4) + "." + m.k.slice(5); }), series: [{ id: "mx", label: "Legmagasabb óra", values: bm.map(function (m) { return m.max; }), color: "var(--c3)" }, { id: "md", label: "Medián", values: bm.map(function (m) { return m.p50; }), color: "var(--c1)" }], unit: "%", dec: 1, zero: true, yMax: 100, height: 320, ticks: bm.map(function (m, i) { return m.k.slice(5) === "01" ? { i: i, label: m.k.slice(0, 4) } : null; }).filter(Boolean), title: "Az inverteres arány havi legmagasabb és medián értéke, Magyarország", longLabel: function (i) { return A.monthLong(bm[i].k); } });
      var lastY = by[by.length - 1], fullY = by.filter(function (x) { return x.n >= 8000; }), ref = fullY[fullY.length - 1] || lastY;
      c.pts.push("Magyarországon a nap és a szél együtt a közölt termelés legfeljebb " + f1(ref.max) + " %-át adta egy órában " + ref.y + "-ben (" + when(ref.maxAt) + "), és " + nf(ref.over[50], 0) + " órában érte el vagy haladta meg az 50 %-ot.");
      return r;
    });
  }
  function complement(Hs, c) {
    return Promise.all(ZN.map(function (z) {
      if (!Hs.avail(z, "generation")) return Promise.resolve({ z: z, miss: true });
      return Hs.tier(z, "generation", "d").then(function (t) {
        var keys = [], sol = [], wnd = []; if (!t.series.solar || !t.series.wind) return { z: z, miss: true };
        t.keys.forEach(function (k, i) { if (k >= "2024-01-01") { keys.push(k); sol.push(t.series.solar.avg[i]); wnd.push(t.series.wind.avg[i]); } });
        return { z: z, keys: keys, c: A.complement(keys, sol, wnd) };
      }, function () { return { z: z, miss: true }; });
    })).then(function (rs) {
      var ok = rs.filter(function (r) { return r.c && r.c.ok; });
      if (!ok.length) { A.nodata($("dCT"), "A nap és a szél napi adatából nincs elég hosszú időszak (legalább 90 nap kell)."); A.nodata($("dSeason"), "Nincs elég adat."); return; }
      var h = '<table class="an-tbl"><thead><tr><th>Zóna</th><th>Nap átlag (MW)</th><th>Szél átlag (MW)</th><th>Szél az összegben (%)</th><th>Évszakos korreláció</th><th>Napi (időjárási) korreláció</th><th>Simítás</th><th>Napok</th></tr></thead><tbody>';
      rs.forEach(function (r) { var q = r.c; h += "<tr><td>" + esc(ZNAME[r.z]) + "</td>" + (q && q.ok ? "<td>" + nf(q.avgS, 0) + "</td><td>" + nf(q.avgW, 0) + "</td><td>" + (q.avgS + q.avgW > 0 ? nf(100 * q.avgW / (q.avgS + q.avgW), 0) : "nincs adat") + "</td><td>" + rtxt(q.rSeason) + "</td><td>" + rtxt(q.rDaily) + "</td><td>" + rtxt(q.smooth) + "</td><td>" + nf(q.n, 0) + "</td>" : '<td colspan="7">nincs elég adat</td>') + "</tr>"; });
      $("dCT").innerHTML = h + "</tbody></table>";
      var sel = ok.some(function (r) { return r.z === "DE_LU"; }) ? "DE_LU" : ok[0].z, zb = $("dZone");
      function draw() {
        var q = ok.filter(function (r) { return r.z === sel; })[0].c, ms = A.mean(q.mS), mw = A.mean(q.mW);
        GFChart.line($("dSeason"), { labels: MON, series: [{ id: "s", label: "Napenergia", values: q.mS.map(function (v) { return v == null || !ms ? null : 100 * v / ms; }), color: "var(--f-solar)" }, { id: "w", label: "Szél", values: q.mW.map(function (v) { return v == null || !mw ? null : 100 * v / mw; }), color: "var(--f-wind)" }], unit: "%", dec: 0, zero: true, height: 300, title: "Havi átlagok a saját éves átlag százalékában – " + ZNAME[sel] });
      }
      ok.forEach(function (r) {
        var b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = ZNAME[r.z]; b.setAttribute("aria-pressed", String(r.z === sel));
        b.addEventListener("click", function () { sel = r.z; Array.prototype.forEach.call(zb.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); draw(); });
        zb.appendChild(b);
      });
      draw();
      var by = ok.filter(function (r) { return r.c.rSeason != null; }).sort(function (a, b) { return a.c.rSeason - b.c.rSeason; }), hu = ok.filter(function (r) { return r.z === "HU"; })[0];
      if (by.length) c.pts.push("Az évszakos kiegészítés (a havi átlagok korrelációja) a vizsgált zónák közül a legerősebb: " + ZNAME[by[0].z] + " (r = " + rtxt(by[0].c.rSeason) + "), a leggyengébb: " + ZNAME[by[by.length - 1].z] + " (r = " + rtxt(by[by.length - 1].c.rSeason) + ").");
      if (hu && hu.c.avgS && hu.c.avgW != null) c.pts.push("Magyarországon a szél átlagteljesítménye (" + nf(hu.c.avgW, 0) + " MW) a nap " + nf(100 * hu.c.avgW / hu.c.avgS, 0) + " %-a (" + nf(hu.c.avgS, 0) + " MW)." + (hu.c.sdS != null && hu.c.sdSum != null ? " A megtisztított napi értékek szórása: nap " + nf(hu.c.sdS, 0) + " MW, szél " + nf(hu.c.sdW, 0) + " MW, a kettő összege " + nf(hu.c.sdSum, 0) + " MW, vagyis a szél a nap önmagában vett ingadozását " + nf(hu.c.sdS - hu.c.sdSum, 0) + " MW-tal (" + nf(100 * (hu.c.sdS - hu.c.sdSum) / hu.c.sdS, 0) + " %-kal) csökkenti." : ""));
    });
  }
  function inertiaCE(Hs, c) {
    return Promise.all([hourly(Hs, "CE", "inv_gen", ["inv", "gen"]), hourly(Hs, "CE", "inertia", ["total"])]).then(function (r) {
      if (!r[0] || !r[1]) { A.nodata($("dIn"), "A kontinentális-európai összegből nincs óránkénti adat."); return; }
      var im = {}; r[1].keys.forEach(function (k, i) { im[k] = r[1].series.total[i]; });
      var sh = A.invShare(r[0].series.inv, r[0].series.gen), iner = r[0].keys.map(function (k) { return k in im ? im[k] : null; });
      var bins = A.binBy(sh, iner, 5, 48).filter(function (b) { return b.n > 0; }), pop = bins.filter(function (b) { return b.p50 != null; });
      if (pop.length < 3) { A.nodata($("dIn"), "Nincs elég óra a sávokhoz."); return; }
      GFChart.line($("dIn"), { labels: pop.map(function (b) { return b.lo + "–" + b.hi + " %"; }), series: [{ id: "m", label: "Medián", values: pop.map(function (b) { return b.p50; }) }], ranges: [{ of: "m", lo: pop.map(function (b) { return b.p10; }), hi: pop.map(function (b) { return b.p90; }), label: "10–90 %-os sáv" }], unit: "GWs", dec: 0, zero: true, height: 320, title: "Becsült forgó tömeg az inverteres arány szerint – kontinentális-európai terület" });
      var lo = pop[0], hi = pop[pop.length - 1];
      $("dInTxt").textContent = "A sávok: " + lo.lo + "–" + lo.hi + " % inverteres aránynál " + nf(lo.n, 0) + " óra volt, a becsült forgó tömeg mediánja " + nf(lo.p50, 0) + " GWs; " + hi.lo + "–" + hi.hi + " %-nál " + nf(hi.n, 0) + " óra, mediánja " + nf(hi.p50, 0) + " GWs. A két sáv az időszak más-más szakaszait is tükrözi (évszak, terhelés), ezért a különbség nem tisztán az inverteres arány hatása. Részben definíciószerű is: a magasabb inverteres arányhoz kevesebb szinkron termelő tartozik.";
      c.pts.push("A kontinentális-európai területen az inverteres arány " + lo.lo + "–" + lo.hi + " % és " + hi.lo + "–" + hi.hi + " % között mozgott; a becsült forgó tömeg mediánja a legalsó sávban " + nf(lo.p50, 0) + " GWs, a legfelsőben " + nf(hi.p50, 0) + " GWs. Az összefüggést az évszak és a terhelés is alakítja, ezért ez nem ok-okozati kapcsolat.");
    });
  }
"""

PAGES = [
    dict(file="napenergia-es-arak.html", topic="Napenergia és árak", title="Mit tesz a napenergia a délutáni maradék terheléssel és az árakkal?",
         lead="Hogyan nő a naperőművi termelés, mi történik a maradék terheléssel és az esti felfutással, és hogyan követi mindezt a HUPX day-ahead ár, a negatív árú órák és a határkeresztező import.",
         desc="A napenergia, a maradék terhelés, az esti rámpa és a day-ahead ár kapcsolata a magyar villamosenergia-rendszerben, valódi ENTSO-E adatból.",
         extra='<script src="../assets/gfhist.js" defer></script>\n', js=A_),
    dict(file="importfuggoseg-2020-2026.html", topic="Import", title="Mekkora részben függ Magyarország az importtól?",
         lead="A nettó import a fogyasztáshoz viszonyítva, az évszakos mintázat, az import származása és az árkülönbségek a szomszédos piacokkal.",
         desc="Magyarország villamosenergia-importfüggősége a fogyasztás és a hazai termelés tükrében, az ENTSO-E fizikai áramlásaiból.",
         extra="", js=B),
    dict(file="termelesi-mix-2020-2026.html", topic="Termelési mix", title="Hogyan változott a magyar villamosenergia-termelés összetétele 2020 és 2026 között?",
         lead="Az atom-, nap-, szél-, gáz-, szén- és egyéb termelés havi GWh-ban és részarányban, a fordulópontokkal. A 2026-os év csak a lezárt hónapokat tartalmazza.",
         desc="A magyar villamosenergia-termelés szerkezetének változása 2020 és 2026 között technológiánként, ENTSO-E adatból.",
         extra="", js=C),
    dict(file="nap-es-szel.html", topic="Nap és szél", title="Mekkora a nap és a szél szerepe a rendszerben, és kiegészítik-e egymást?",
         lead="A napelemes és szélerőművi termelés aránya a fogyasztáshoz képest, a legmagasabb inverteres arány egy-egy órában, a két forrás évszakos és időjárási kiegészítése, és a kapcsolat a becsült forgó tömeggel.",
         desc="A nap- és szélenergia penetrációja, komplementaritása és kapcsolata a forgó tömeggel Magyarországon és a környező zónákban, valódi ENTSO-E adatból.",
         extra='<script src="../assets/gfhist.js" defer></script>\n', js=D),
]

def main():
    out = os.path.join(ROOT, "adatelemzesek"); os.makedirs(out, exist_ok=True)
    for p in PAGES:
        html = HEAD % dict(p, nav=NAV, extra=p["extra"]) + COMMON + p["js"] + TAIL
        with io.open(os.path.join(out, p["file"]), "w", encoding="utf-8", newline="\n") as f:
            f.write(html)
        print("írva:", p["file"], len(html), "bájt")

if __name__ == "__main__":
    main()
