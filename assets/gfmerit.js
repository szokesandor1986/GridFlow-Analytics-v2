/* GridFlow – „Hogyan alakul ki az ár?” (GFMerit): a költségsorrend (merit order) játszható szemléltetése.
   Az erőművek határköltség szerint sorakoznak; a fogyasztást a legolcsóbbtól a drágább felé fedezi a rendszer, és az utolsó még szükséges erőmű
   határköltsége adja az egységes árat. A modell SZEMLÉLTETŐ: zárt rendszer + egyetlen import-tömb, hálózati korlátok, kapcsolt hőtermelés kötöttsége,
   tárolás és támogatott átvétel nélkül, ezért az eredmény nem azonos a valós (piacösszekapcsolt) HUPX-árral.
   A határköltség: üzemanyag/η + (CO₂-kibocsátás/η) · CO₂-ár + üzemeltetési költség. Az állandók feltevések (BECSÜLT), a beépített teljesítmény és a kiinduló
   fogyasztás/időjárás az ENTSO-E adatából jön (ha van). A tiszta részek Node-ban tesztelhetők (tests/test_gfmerit.js). */
(function (root) {
  "use strict";
  var M = root.GFMerit = root.GFMerit || {};
  function num(v) { return v != null && isFinite(v); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  var NF0 = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 0 });
  function f0(v) { return NF0.format(Math.round(v)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // Feltevések (BECSÜLT). η: villamos hatásfok; ef: fajlagos CO₂-kibocsátás t/MWh (üzemanyag-hő); om: változó üzemeltetési költség €/MWh.
  M.ASSUME = {
    nuclear: { om: 12 },                                  // üzemanyag + változó üzemeltetés együtt
    coal:    { eta: 0.35, ef: 0.364, fuel: 6, om: 3 },    // lignit: 6 €/MWh hő
    ccgt:    { eta: 0.55, ef: 0.202, om: 3, share: 0.7 }, // földgáz, kombinált ciklus
    peaker:  { eta: 0.38, ef: 0.202, om: 3, share: 0.3 }, // földgáz, kisebb hatásfokú / gyorsindítású
    importMw: 4000                                        // az import-tömb mérete (szemléltető)
  };
  M.DEFAULT_INST = { nuclear: 2000, coal: 700, gas: 2900, solar: 8500, wind: 330 };
  M.LIMITS = { demand: [2500, 8500], pct: [0, 100], gas: [10, 120], co2: [0, 150], imp: [20, 200] };

  // Egy termelő határköltsége és összetevői (€/MWh).
  M.cost = function (a, gasPrice, co2) {
    var fuel = a.fuel != null ? a.fuel / a.eta : (a.eta ? gasPrice / a.eta : 0);
    var c2 = a.ef != null && a.eta ? a.ef / a.eta * co2 : 0;
    return { fuel: fuel, co2: c2, om: a.om || 0, total: fuel + c2 + (a.om || 0) };
  };

  // Tömbök a beállításokból. cfg: {inst, solarPct, windPct, gas, co2, imp}
  M.blocks = function (cfg) {
    var inst = {}; for (var k in M.DEFAULT_INST) inst[k] = cfg.inst && num(cfg.inst[k]) && cfg.inst[k] >= 0 ? cfg.inst[k] : M.DEFAULT_INST[k];
    var A = M.ASSUME, g = cfg.gas, c = cfg.co2, out = [];
    function add(key, name, kind, mw, costObj, vre, short) { out.push({ key: key, name: name, short: short || name, kind: kind, mw: Math.max(0, mw), cost: costObj.total, parts: costObj, vre: !!vre }); }
    add("solar", "Napenergia", "solar", inst.solar * clamp(cfg.solarPct, 0, 100) / 100, { fuel: 0, co2: 0, om: 0, total: 0 }, true, "Nap");
    add("wind", "Szélenergia", "wind", inst.wind * clamp(cfg.windPct, 0, 100) / 100, { fuel: 0, co2: 0, om: 0, total: 0 }, true, "Szél");
    add("nuclear", "Atomenergia", "nuclear", inst.nuclear, M.cost(A.nuclear, g, c), false, "Atom");
    add("coal", "Lignit", "coal", inst.coal, M.cost(A.coal, g, c), false, "Lignit");
    add("ccgt", "Földgáz, kombinált ciklus", "gas", inst.gas * A.ccgt.share, M.cost(A.ccgt, g, c), false, "Gáz (CC)");
    add("peaker", "Földgáz, kisebb hatásfokú", "gas", inst.gas * A.peaker.share, M.cost(A.peaker, g, c), false, "Gáz (csúcs)");
    add("import", "Import (szomszédos piac)", "import", A.importMw, { fuel: 0, co2: 0, om: 0, total: cfg.imp, fixed: true }, false, "Import");
    return out;
  };

  // A fogyasztás fedezése költségsorrendben. Kimenet: sorok (kezdet, használt MW), ár, árbeállító, hiány.
  M.dispatch = function (blocks, demand) {
    var rows = blocks.map(function (b, i) { return { b: b, i: i }; }).sort(function (x, y) { return x.b.cost - y.b.cost || x.i - y.i; });
    var cum = 0, rem = Math.max(0, demand), price = null, marginal = null, out = [];
    rows.forEach(function (r) {
      var use = clamp(rem, 0, r.b.mw);
      out.push({ key: r.b.key, name: r.b.name, short: r.b.short || r.b.name, kind: r.b.kind, mw: r.b.mw, cost: r.b.cost, parts: r.b.parts, vre: r.b.vre, start: cum, use: use, partial: use > 0 && use < r.b.mw });
      if (use > 0 && use >= rem - 1e-9 && marginal === null) { marginal = r.b.key; price = r.b.cost; }
      rem -= use; cum += r.b.mw;
    });
    var shortfall = Math.max(0, rem), total = cum;
    if (demand <= 0) { price = null; marginal = null; }
    else if (shortfall > 1e-9) { price = null; marginal = null; }
    return { rows: out, price: price, marginal: marginal, shortfall: shortfall, supply: total, demand: demand,
      freeMw: out.filter(function (r) { return r.vre; }).reduce(function (s, r) { return s + r.use; }, 0) };
  };

  // Magyarázó mondat az eredményhez.
  M.explain = function (D) {
    if (D.demand <= 0) return "A fogyasztás nulla, nincs mit fedezni.";
    var mg = D.rows.filter(function (r) { return r.key === D.marginal; })[0];
    if (D.shortfall > 0.5) return "A kínálat együtt sem fedezi a fogyasztást: " + f0(D.shortfall) + " MW hiányzik. A valóságban ilyenkor a rendszerirányító és a piac további importot, tartalékot vagy fogyasztáscsökkentést keres; ebben a modellben nincs ár.";
    var share = D.demand > 0 ? D.freeMw / D.demand * 100 : 0;
    var t = "A fogyasztást (" + f0(D.demand) + " MW) a legolcsóbbtól a drágább felé fedezzük: a napelemek és a szélerőművek " + f0(D.freeMw) + " MW-ot (" + f0(share) + "%) adnak nulla határköltséggel. ";
    if (D.marginal && mg) t += "Az árat az utolsó még szükséges termelő határköltsége adja (" + mg.name.replace(/ \(.*\)$/, "").toLowerCase() + "): " + f0(D.price) + " €/MWh. Ezt az árat kapja minden termelő, aki ebben az órában termel, ezért kapnak az olcsóbb erőművek is többet a saját költségüknél.";
    else t += "A napelemek és a szélerőművek önmagukban fedezik a fogyasztást, ezért az ár a modellben 0 €/MWh. A valós piacon ilyenkor az ár akár negatív is lehet.";
    return t;
  };

  // Kiinduló beállítás az élő pillanatképből (GFSystem.model eredménye) vagy alapértékek.
  M.defaults = function (m, inst) {
    var d = { demand: 5500, solarPct: 30, windPct: 30, gas: 35, co2: 70, imp: 100, live: false };
    if (m && num(m.load) && m.load > 0) { d.demand = clamp(Math.round(m.load / 100) * 100, M.LIMITS.demand[0], M.LIMITS.demand[1]); d.live = true; }
    function pct(k) { var g = m && m.gen ? m.gen.filter(function (x) { return x.key === k; })[0] : null; var i = g && num(g.installed) && g.installed > 0 ? g.installed : (inst && num(inst[k]) ? inst[k] : null);
      return g && num(g.mw) && i ? clamp(Math.round(g.mw / i * 100), 0, 100) : null; }
    var s = pct("solar"), w = pct("wind"); if (s != null) d.solarPct = s; if (w != null) d.windPct = w;
    return d;
  };

  M.PRESETS = [
    { id: "wind", label: "Szeles éjszaka", set: { demand: 4300, solarPct: 0, windPct: 85 } },
    { id: "sun", label: "Napos dél", set: { demand: 5600, solarPct: 70, windPct: 20 } },
    { id: "peak", label: "Téli estecsúcs", set: { demand: 7200, solarPct: 0, windPct: 10 } },
    { id: "gas", label: "Drága gáz", set: { demand: 5500, solarPct: 10, windPct: 20, gas: 80 } }
  ];

  // ------------------------------------------------------------------ nézet
  var W = 720, H = 300, PL = 46, PR = 14, PT = 16, PB = 38;
  function niceMax(v, step) { return Math.ceil(v / step) * step; }
  M.html = function () {
    var L = M.LIMITS;
    function sl(id, label, unit, lim, step) { return '<label class="mr-sl"><span class="mr-l">' + label + '</span><input type="range" id="mr_' + id + '" min="' + lim[0] + '" max="' + lim[1] + '" step="' + step + '"><output id="mo_' + id + '" for="mr_' + id + '"></output><span class="mr-u">' + unit + "</span></label>"; }
    return '<div class="mr-top"><div class="mr-pre" role="group" aria-label="Kész példák">' + M.PRESETS.map(function (p) { return '<button type="button" data-p="' + p.id + '">' + esc(p.label) + "</button>"; }).join("") + '</div><p class="mr-src" id="mrSrc"></p></div>' +
      '<div class="mr-ctl">' + '<fieldset><legend>Kereslet és időjárás</legend>' + sl("demand", "Fogyasztás", "MW", L.demand, 100) + sl("solarPct", "Napelemek kihasználtsága", "%", L.pct, 1) + sl("windPct", "Szélerőművek kihasználtsága", "%", L.pct, 1) + "</fieldset>" +
      '<fieldset><legend>Költségek</legend>' + sl("gas", "Földgáz ára", "€/MWh hő", L.gas, 1) + sl("co2", "CO₂-kvótaár", "€/t", L.co2, 1) + sl("imp", "Import ára", "€/MWh", L.imp, 1) + "</fieldset></div>" +
      '<div class="mr-out"><div class="mr-price" aria-live="polite"><span class="mr-pv" id="mrPv">–</span><span class="mr-pu" id="mrPu">€/MWh</span><span class="mr-pm" id="mrPm"></span></div>' +
      '<svg class="mr-svg" id="mrSvg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-labelledby="mrT"><title id="mrT">Költségsorrend: az erőművek határköltség szerint, a fogyasztás és az ebből adódó ár</title></svg></div>' +
      '<p class="mr-ex" id="mrEx" aria-live="polite"></p>' +
      '<details class="mr-tab"><summary>Az ábra értékei táblázatban</summary><div id="mrTab"></div></details>' +
      '<p class="mr-note">Szemléltető modell, nem előrejelzés. Zárt rendszer egyetlen import-tömbbel; a hálózati korlátokat, a kapcsolt hőtermelés kötöttségét, a tárolást és a támogatott átvételt nem tartalmazza, a víz-, biomassza- és egyéb termelők (kb. <span id="mrOther">–</span> MW) nincsenek benne. A tényleges ár a piacösszekapcsolás miatt a szomszédos zónákkal együtt alakul ki, ezért nem azonos a HUPX-árral. A költségállandók feltevések: atom 12 €/MWh; lignit 35% hatásfok, 6 €/MWh hő; gáz 55% (kombinált ciklus) és 38% hatásfok.</p>';
  };

  M.mount = function (host, opts) {
    if (!host || !root.document) return null;
    var doc = root.document, state = M.defaults(opts && opts.m, opts && opts.inst), inst = opts && opts.inst, svg;
    host.innerHTML = M.html();
    svg = host.querySelector("#mrSvg");
    var qs = function (s) { return host.querySelector(s); };
    var ids = ["demand", "solarPct", "windPct", "gas", "co2", "imp"];
    var els = {}; ids.forEach(function (k) { els[k] = qs("#mr_" + k); });
    var nodes = {};
    function svgEl(tag, attrs, par) { var e = doc.createElementNS("http://www.w3.org/2000/svg", tag); for (var k in attrs) e.setAttribute(k, attrs[k]); (par || svg).appendChild(e); return e; }
    var gGrid = svgEl("g", { "class": "mr-grid" }), gBars = svgEl("g", {}), gLine = svgEl("g", {});
    var dLine = svgEl("line", { "class": "mr-dem" }, gLine), dTxt = svgEl("text", { "class": "mr-dt", "text-anchor": "middle" }, gLine);
    var pLine = svgEl("line", { "class": "mr-pl" }, gLine), pTxt = svgEl("text", { "class": "mr-pt" }, gLine);
    var Ssrc = qs("#mrSrc");
    var total = inst ? ["solar", "wind", "nuclear", "coal", "gas"].reduce(function (s, k) { return s + (num(inst[k]) ? inst[k] : 0); }, 0) : null;
    var other = inst ? ["hydro", "bio", "other"].reduce(function (s, k) { return s + (num(inst[k]) ? inst[k] : 0); }, 0) : null;
    qs("#mrOther").textContent = other != null ? f0(other) : "–";
    Ssrc.textContent = state.live ? "Kiinduló érték: a pillanatkép órájának mért fogyasztása és napelem-, szélerőmű-termelése; a költségek feltevések." : "Kiinduló értékek: nincs élő adat, ezért alapértékekkel indul; a költségek feltevések.";

    function read() { ids.forEach(function (k) { state[k] = +els[k].value; }); }
    function write() { ids.forEach(function (k) { els[k].value = state[k]; qs("#mo_" + k).textContent = f0(state[k]); }); }
    function fit() {
      var cw = svg.parentNode ? svg.parentNode.clientWidth : 0;
      if (cw > 200) { W = Math.min(Math.round(cw), 1100); H = W < 520 ? 330 : (W < 800 ? 310 : 330); svg.setAttribute("viewBox", "0 0 " + W + " " + H); }
    }
    function draw() {
      fit();
      var B = M.blocks({ inst: inst, solarPct: state.solarPct, windPct: state.windPct, gas: state.gas, co2: state.co2, imp: state.imp });
      var D = M.dispatch(B, state.demand);
      var xmax = Math.max(niceMax(Math.max(D.supply, D.demand) * 1.04, 2000), 4000), ymax = Math.max(niceMax(Math.max.apply(null, D.rows.map(function (r) { return r.cost; })) * 1.12, 20), 140);
      var px = function (v) { return PL + v / xmax * (W - PL - PR); }, py = function (v) { return PT + (1 - v / ymax) * (H - PT - PB); };
      gGrid.innerHTML = "";
      for (var x = 0; x <= xmax; x += 2000) { svgEl("line", { x1: px(x), x2: px(x), y1: PT, y2: H - PB, "class": "gl" }, gGrid); var t = svgEl("text", { x: px(x), y: H - PB + 15, "text-anchor": x + 2000 > xmax ? "end" : "middle", "class": "ax" }, gGrid); t.textContent = f0(x); }
      var ys = ymax > 300 ? 100 : ymax > 150 ? 50 : 25;
      for (var y = 0; y <= ymax; y += ys) { svgEl("line", { x1: PL, x2: W - PR, y1: py(y), y2: py(y), "class": "gl" }, gGrid); var ty = svgEl("text", { x: PL - 6, y: py(y) + 4, "text-anchor": "end", "class": "ax" }, gGrid); ty.textContent = f0(y); }
      var xt = svgEl("text", { x: (PL + W - PR) / 2, y: H - 4, "text-anchor": "middle", "class": "axt" }, gGrid); xt.textContent = "Kumulált teljesítmény (MW), a legolcsóbbtól";
      var yt = svgEl("text", { x: 12, y: PT + 4, "class": "axt" }, gGrid); yt.textContent = "€/MWh";
      D.rows.forEach(function (r) {
        var n = nodes[r.key];
        if (!n) { n = nodes[r.key] = { g: svgEl("g", { "class": "mr-b mr-k-" + r.kind }, gBars) }; n.full = svgEl("rect", { "class": "mr-full" }, n.g); n.use = svgEl("rect", { "class": "mr-use" }, n.g); n.t = svgEl("title", {}, n.g); n.lab = svgEl("text", { "class": "mr-bl", "text-anchor": "middle" }, n.g); }
        var top = py(Math.max(r.cost, 0.0001)), h = Math.max(5, py(0) - top), x0 = px(r.start), w0 = Math.max(0, px(r.start + r.mw) - px(r.start));
        var set = function (rect, xv, wv) { rect.style.x = xv + "px"; rect.style.y = top + "px"; rect.style.width = Math.max(0, wv) + "px"; rect.style.height = h + "px"; };
        set(n.full, x0, w0); set(n.use, x0, Math.max(0, px(r.start + r.use) - x0));
        n.g.classList.toggle("on", r.use > 0); n.g.classList.toggle("marg", r.key === D.marginal);
        var p = r.parts, ct = r.parts.fixed ? "feltevés (szomszédos piac ára)" : "üzemanyag " + f0(p.fuel) + " + CO₂ " + f0(p.co2) + " + üzemeltetés " + f0(p.om) + " €/MWh";
        n.t.textContent = r.name + ": " + f0(r.mw) + " MW elérhető, " + f0(r.use) + " MW használt; határköltség " + f0(r.cost) + " €/MWh (" + ct + ")";
        n.lab.setAttribute("x", x0 + w0 / 2); n.lab.setAttribute("y", Math.min(py(0) - 6, top + 14)); var sh = r.short || r.name;
        n.lab.textContent = sh; n.lab.style.display = w0 > sh.length * 6.6 + 10 ? "" : "none";
      });
      var dx = px(Math.min(D.demand, xmax));
      dLine.setAttribute("x1", dx); dLine.setAttribute("x2", dx); dLine.setAttribute("y1", PT); dLine.setAttribute("y2", H - PB);
      dTxt.setAttribute("x", clamp(dx, PL + 50, W - PR - 50)); dTxt.setAttribute("y", PT + 11); dTxt.textContent = "Fogyasztás " + f0(D.demand) + " MW";
      if (D.price != null) { var yy = py(D.price); pLine.setAttribute("x1", PL); pLine.setAttribute("x2", dx); pLine.setAttribute("y1", yy); pLine.setAttribute("y2", yy); pLine.style.display = ""; pTxt.setAttribute("x", PL + 6); pTxt.setAttribute("y", yy - 6); pTxt.textContent = "ár " + f0(D.price) + " €/MWh"; pTxt.style.display = ""; }
      else { pLine.style.display = "none"; pTxt.style.display = "none"; }
      qs("#mrPv").textContent = D.price != null ? f0(D.price) : "nincs ár";
      qs("#mrPu").style.display = D.price != null ? "" : "none";
      var mg = D.rows.filter(function (r) { return r.key === D.marginal; })[0];
      qs("#mrPm").textContent = D.shortfall > 0.5 ? "hiány: " + f0(D.shortfall) + " MW" : (mg ? "az árat beállítja: " + mg.name.toLowerCase() : "a napelemek és a szélerőművek fedezik");
      qs("#mrEx").textContent = M.explain(D);
      qs("#mrTab").innerHTML = '<table><thead><tr><th>Termelő</th><th>Elérhető, MW</th><th>Használt, MW</th><th>Határköltség, €/MWh</th></tr></thead><tbody>' + D.rows.map(function (r) { return "<tr><td>" + esc(r.name) + "</td><td>" + f0(r.mw) + "</td><td>" + f0(r.use) + "</td><td>" + f0(r.cost) + "</td></tr>"; }).join("") + "</tbody></table>";
    }
    ids.forEach(function (k) { els[k].addEventListener("input", function () { read(); write(); draw(); }); });
    Array.prototype.forEach.call(host.querySelectorAll(".mr-pre button"), function (b) { b.addEventListener("click", function () {
      var p = M.PRESETS.filter(function (q) { return q.id === b.getAttribute("data-p"); })[0]; if (!p) return;
      var base = M.defaults(null, inst); for (var k in base) if (k !== "live") state[k] = base[k]; for (var s in p.set) state[s] = p.set[s];
      Array.prototype.forEach.call(host.querySelectorAll(".mr-pre button"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      write(); draw(); }); });
    var rt = null;
    if (root.addEventListener) root.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(draw, 150); });
    write(); draw();
    return { state: state, redraw: draw };
  };
  if (typeof module !== "undefined" && module.exports) module.exports = M;
})(typeof window !== "undefined" ? window : globalThis);
