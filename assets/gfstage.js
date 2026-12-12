/* GridFlow – „Napi terhelés, termelés és ár”: a főoldali színpad ábrája (SVG, külső könyvtár nélkül).
   Számítások: assets/gfday.js; jelölések és mozgás: assets/gfquality.js.
   Rétegek: halmozott termelés típusonként (mért), fogyasztás (mért / előrejelzett), nettó terhelés (számított / előrejelzett),
   esti rámpa sávja, a day-ahead ár óránkénti átlaga. Hiányzó adat nem nulla: a görbe megszakad, a terület nem rajzolódik. */
(function (root) {
  "use strict";
  var G = root.GFDay, Q = root.GFQ, H = 3600000;
  var TYPES = [   // halmozási sorrend alulról felfelé (fizikai), név, szín-token
    ["nuclear", "Atom", "--s-nuclear"], ["coal", "Szén", "--s-coal"], ["bio", "Biomassza", "--s-bio"], ["hydro", "Víz", "--s-hydro"],
    ["gas", "Gáz", "--s-gas"], ["wind", "Szél", "--s-wind"], ["solar", "Nap", "--s-solar"], ["other", "Egyéb", "--s-other"]
  ];
  var isNum = function (v) { return typeof v === "number" && isFinite(v); };
  var esc = function (s) { return root.GF.esc(s); };
  var nf = function (v, d) { return root.GF.nf(v, d); };
  var pad = function (h) { return (h < 10 ? "0" : "") + h; };
  var QW = { measured: "mért", calculated: "számított", estimated: "becsült", forecast: "előrejelzett", missing: "nincs adat" };

  var STEPS = [
    { t: "Az egész nap", layers: ["grid", "bal", "load", "gen", "nl", "ramp", "price"] },
    { t: "Fogyasztás", layers: ["grid", "load"] },
    { t: "Termelés típusonként", layers: ["grid", "gen", "bal", "load"] },
    { t: "Nettó terhelés", layers: ["grid", "nl", "load"] },
    { t: "Esti rámpa", layers: ["grid", "nl", "ramp"] },
    { t: "Ár", layers: ["grid", "price"] }
  ];

  function dayLabel(day) { var p = day.split("-"); return parseInt(p[1], 10) + ". " + parseInt(p[2], 10) + "."; }

  function mount(host, o) {
    var E = o.E, D = o.D, nowMs = o.nowMs;
    if (!E || !E.hourly_ts || !E.load || !G || !Q) { host.innerHTML = '<p class="nodata">A napi nézet az <code>engineer.json</code> első sikeres frissítése után jelenik meg.</p>'; return null; }
    var dlist = G.days(E.hourly_ts), models = {};
    dlist.forEach(function (d) { models[d.day] = G.build(E, D, d.day); });
    var iso = function (ms) { return new Date(ms).toISOString(); };
    var today = G.localDate(iso(nowMs)), yest = G.localDate(iso(nowMs - 24 * H)), tomo = G.localDate(iso(nowMs + 24 * H));
    var avail = [["Tegnap", yest], ["Ma", today], ["Holnap", tomo]].filter(function (x) {
      var m = models[x[1]]; return m && m.n >= 12 && (m.load.actual.some(isNum) || m.load.forecast.some(isNum));
    });
    if (!avail.length) {   // a mai nap hiányzik: a legutolsó nap, amelynek van adata
      var last = dlist.filter(function (d) { var m = models[d.day]; return m.load.actual.some(isNum) || m.load.forecast.some(isNum); }).pop();
      if (!last) { host.innerHTML = '<p class="nodata">Nincs megjeleníthető nap az adatban.</p>'; return null; }
      avail = [[dayLabel(last.day), last.day]];
    }
    var cur = (avail.filter(function (x) { return x[1] === today; })[0] || avail[avail.length - 1])[1];
    var step = 0, hoverK = -1, svgW = 0;

    host.innerHTML =
      '<div class="sg-top"><div class="chips" role="group" aria-label="Nap kiválasztása" id="sgDays"></div><div class="gqrow" id="sgQ"></div></div>' +
      '<div class="sg-fig" id="sgFig" tabindex="0" role="group" aria-label="Napi terhelés, termelés és ár: óránkénti fogyasztás, termelés, nettó terhelés és ár. A nyílbillentyűkkel óráról órára lépkedhetsz."></div>' +
      '<div class="sg-lgd" id="sgLgd"></div>' +
      '<div class="sg-steps"><div class="chips" role="group" aria-label="Magyarázat lépésenként" id="sgSteps"></div>' +
      '<p class="sg-st" id="sgStTxt" aria-live="polite"></p></div>' +
      '<p class="sg-live" id="sgLive" aria-live="polite"></p>' +
      '<div class="note" role="note"><b>Import- és export-jellegű sáv.</b> A halvány sáv a mért fogyasztás és a jelentett termelés különbsége (számított). Iránya megegyezik a nettó import irányával, de nem azonos a határkeresztező mért áramlással: a veszteség, a szivattyúzás, a jelentetlen termelés és a háztartási méretű kiserőművek miatt eltérhet. A pontos határáramlás a Térképek részben látható.</div>' +
      '<div class="note" role="note"><b>Háztartási méretű kiserőművek (HMKE).</b> Termelésük valószínűleg nem vagy csak részben látszik a rendszerirányítói adatokban, ezért a nettó terhelés a valóságosnál magasabb lehet. A fedés pontos mértéke ellenőrzés alatt van.</div>' +
      '<details class="tview" id="sgTv"><summary>Táblázat az ábra adataival</summary><div class="tbl" id="sgTbl"></div></details>';
    var $ = function (id) { return host.querySelector("#" + id); };
    var fig = $("sgFig"), M = function () { return models[cur]; };

    // ---- nap- és lépésválasztó
    function drawChips() {
      $("sgDays").innerHTML = avail.map(function (x) {
        return '<button type="button" class="chip" data-day="' + x[1] + '" aria-pressed="' + (x[1] === cur) + '">' + esc(x[0]) + ' <span class="t-label">' + dayLabel(x[1]) + "</span></button>";
      }).join("");
      $("sgSteps").innerHTML = STEPS.map(function (s, i) {
        return '<button type="button" class="chip" data-step="' + i + '" aria-pressed="' + (i === step) + '">' + (i ? i + ". " : "") + esc(s.t) + "</button>";
      }).join("");
    }
    host.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("button[data-day],button[data-step]"); if (!b) return;
      if (b.hasAttribute("data-day")) { cur = b.getAttribute("data-day"); hoverK = -1; drawChips(); qchips(); draw(); table(); stepText(); return; }
      step = parseInt(b.getAttribute("data-step"), 10); drawChips(); applyStep(); stepText();
    });

    function qchips() {
      var m = M(), hasFc = m.nl.src.indexOf("forecast") >= 0 || m.load.forecast.some(isNum);
      $("sgQ").innerHTML = Q.chipHTML("measured", "ENTSO-E: fogyasztás, termelés, ár", "") + Q.chipHTML("calculated", "nettó terhelés, esti rámpa", "") + (hasFc ? Q.chipHTML("forecast", "ENTSO-E day-ahead előrejelzés", "") : "");
    }

    function legend() {
      var s = TYPES.map(function (t) { return '<span><i style="background:var(' + t[2] + ')"></i>' + t[1] + "</span>"; }).join("");
      function key(q, w, label) {
        var l = Q.lineStyle(q);
        return '<span><svg width="30" height="10" aria-hidden="true"><line x1="1" y1="5" x2="29" y2="5" style="stroke:var(--ink);stroke-width:' + w + ";stroke-linecap:" + l.cap + (l.dash ? ";stroke-dasharray:" + l.dash : "") + '"/></svg>' + label + "</span>";
      }
      $("sgLgd").innerHTML = s + key("measured", 2, "fogyasztás (mért)") + key("forecast", 1.6, "fogyasztás (előrejelzett)") + key("calculated", 3, "nettó terhelés (számított)") +
        '<span><i class="sg-k-imp"></i>import-jellegű különbség</span><span><i class="sg-k-exp"></i>export-jellegű különbség</span>' +
        '<span><i style="background:var(--borange)"></i>negatív ár ▼</span>';
    }

    // ---- az ábra
    function geom(W) {
      var small = W < 560;
      return { W: W, ml: small ? 42 : 52, mr: small ? 8 : 14, mt: 14, h1: small ? 230 : 290, gap: 16, h2: small ? 70 : 84, mb: 26 };
    }
    function draw() {
      var m = M(), W = Math.max(300, Math.floor(fig.clientWidth || 320)); svgW = W;
      var g = geom(W), n = m.n, pw = g.W - g.ml - g.mr, sw = pw / n, yTop = g.mt, yBot = g.mt + g.h1, pTop = yBot + g.gap, pBot = pTop + g.h2, Ht = pBot + g.mb;
      var xc = function (k) { return g.ml + (k + 0.5) * sw; }, xl = function (k) { return g.ml + k * sw; };
      var ymax = G.maxOf([].concat(m.load.actual, m.load.forecast, m.genTotal, m.nl.values));
      var ticks = G.niceTicks(0, ymax === null ? 1 : ymax * 1.04, small() ? 4 : 5), y0 = ticks[0], y1 = ticks[ticks.length - 1];
      function small() { return W < 560; }
      var y = function (v) { return yBot - (v - y0) / (y1 - y0) * g.h1; };
      var out = '<svg viewBox="0 0 ' + W + " " + Ht + '" width="' + W + '" height="' + Ht + '" role="img" aria-label="' + esc(summary(m)) + '"><defs>' + Q.patternDefs("sg", { x: "var(--ink)" }) + "</defs>";
      // rács és tengelyek
      var grid = "";
      ticks.forEach(function (t) {
        grid += '<line x1="' + g.ml + '" x2="' + (g.W - g.mr) + '" y1="' + y(t) + '" y2="' + y(t) + '" class="sg-grid"/><text x="' + (g.ml - 6) + '" y="' + (y(t) + 4) + '" text-anchor="end" class="sg-ax">' + nf(t, 0) + "</text>";
      });
      for (var k = 0; k < n; k++) {
        if (m.hour[k] % 3 === 0 && (k === 0 || m.hour[k - 1] !== m.hour[k])) grid += '<line x1="' + xl(k) + '" x2="' + xl(k) + '" y1="' + yTop + '" y2="' + pBot + '" class="sg-grid v"/><text x="' + xl(k) + '" y="' + (pBot + 17) + '" text-anchor="middle" class="sg-ax">' + pad(m.hour[k]) + ":00</text>";
      }
      grid += '<text x="' + g.ml + '" y="' + (yTop - 3) + '" class="sg-ax">MW</text>';
      out += '<g data-layer="grid">' + grid + "</g>";
      out += '<g id="sgPlot" style="transform-origin:' + g.ml + 'px 0">';
      // halmozott termelés
      var mask = m.genOk, segs = Q.segments(mask.map(function (ok, i) { return ok ? 1 : null; })), cum = m.ts.map(function () { return 0; }), gen = "";
      TYPES.forEach(function (t) {
        var low = cum.slice(), hi = cum.slice();
        for (var i = 0; i < n; i++) { if (mask[i] && isNum(m.gen[t[0]][i])) hi[i] = low[i] + m.gen[t[0]][i]; }
        segs.forEach(function (sg) {
          var a = sg[0], b = sg[1], top = "", bot = "";
          for (var i = a; i <= b; i++) top += (top ? " L" : "M") + xc(i).toFixed(1) + " " + y(hi[i]).toFixed(1);
          for (var j = b; j >= a; j--) bot += " L" + xc(j).toFixed(1) + " " + y(low[j]).toFixed(1);
          if (a === b) { gen += '<rect x="' + (xc(a) - sw * 0.4) + '" y="' + y(hi[a]) + '" width="' + sw * 0.8 + '" height="' + Math.max(0, y(low[a]) - y(hi[a])) + '" style="fill:var(' + t[2] + ')"/>'; return; }
          gen += '<path d="' + top + bot + ' Z" style="fill:var(' + t[2] + ');stroke:var(--surface);stroke-width:1.5;stroke-linejoin:round"/>';
        });
        cum = hi;
      });
      out += '<g data-layer="gen">' + gen + "</g>";
      // esti rámpa sávja
      var rmp = "";
      if (m.ramp) {
        var rx = xc(m.ramp.from), rw = xc(m.ramp.to) - rx;
        rmp = '<rect x="' + rx + '" y="' + yTop + '" width="' + rw + '" height="' + (yBot - yTop) + '" class="sg-ramp"/><line x1="' + rx + '" x2="' + rx + '" y1="' + yTop + '" y2="' + yBot + '" class="sg-ramp-e"/><line x1="' + (rx + rw) + '" x2="' + (rx + rw) + '" y1="' + yTop + '" y2="' + yBot + '" class="sg-ramp-e"/>' +
          '<text x="' + (rx + rw / 2) + '" y="' + (yTop + 13) + '" text-anchor="middle" class="sg-lbl">' + Q.describe(m.ramp.quality).glyph + " esti rámpa +" + nf(m.ramp.delta, 0) + " MW / 3 óra</text>";
      }
      out += '<g data-layer="ramp">' + rmp + "</g>";
      // import / export sáv: a halmozott termelés teteje és a mért fogyasztás közötti különbség (számított: fogyasztás − jelentett termelés).
      // Halvány, a görbék mögött marad; a keresztezésnél a pontos metszéspontban vált.
      var bal = "", bi = [];
      for (var q = 0; q < n; q++) bi.push(m.genOk[q] && isNum(m.load.actual[q]) && isNum(m.genTotal[q]) ? m.load.actual[q] - m.genTotal[q] : null);
      function balPoly(a, b, cls) { return '<path d="' + a + ' Z" class="' + cls + '"/>'; }
      for (var q2 = 0; q2 < n - 1; q2++) {
        var d0 = bi[q2], d1 = bi[q2 + 1]; if (d0 === null || d1 === null) continue;
        var L0 = m.load.actual[q2], L1 = m.load.actual[q2 + 1], G0 = m.genTotal[q2], G1 = m.genTotal[q2 + 1], xa = xc(q2), xb = xc(q2 + 1);
        var seg = function (ta, tb, up) {     // ta..tb a szakasz törtrésze; up: import (fogyasztás > termelés)
          var xA = xa + (xb - xa) * ta, xB = xa + (xb - xa) * tb, lA = L0 + (L1 - L0) * ta, lB = L0 + (L1 - L0) * tb, gA = G0 + (G1 - G0) * ta, gB = G0 + (G1 - G0) * tb;
          bal += balPoly("M" + xA.toFixed(1) + " " + y(lA).toFixed(1) + " L" + xB.toFixed(1) + " " + y(lB).toFixed(1) + " L" + xB.toFixed(1) + " " + y(gB).toFixed(1) + " L" + xA.toFixed(1) + " " + y(gA).toFixed(1), 0, up ? "sg-imp" : "sg-exp");
        };
        if (d0 >= 0 && d1 >= 0) seg(0, 1, true);
        else if (d0 <= 0 && d1 <= 0) seg(0, 1, false);
        else { var tc = d0 / (d0 - d1); if (d0 > 0) { seg(0, tc, true); seg(tc, 1, false); } else { seg(0, tc, false); seg(tc, 1, true); } }
      }
      out += '<g data-layer="bal">' + bal + "</g>";
      // fogyasztás
      var xs = m.ts.map(function (_, i) { return xc(i); }), mk = function (arr) { return Q.linePath(xs, arr.map(function (v) { return v === null ? null : y(v); })); };
      var lm = Q.lineStyle("measured"), lf = Q.lineStyle("forecast"), lc = Q.lineStyle("calculated");
      var loadHtml = '<path d="' + mk(m.load.forecast) + '" class="sg-line" style="stroke-width:' + lf.width * 0.8 + ";stroke-dasharray:" + lf.dash + ';opacity:.75"/>' +
        '<path d="' + mk(m.load.actual) + '" class="sg-line sg-load" style="stroke-width:' + lm.width + '"/>';
      out += '<g data-layer="load">' + loadHtml + "</g>";
      // nettó terhelés: a mért (számított) és az előrejelzett szakasz külön stílussal, a határon összekötve
      var nlM = m.nl.values.map(function (v, i) { return m.nl.src[i] === "measured" ? v : null; });
      var nlF = m.nl.values.map(function (v, i) {
        if (m.nl.src[i] === "forecast") return v;
        if (m.nl.src[i] === "measured" && m.nl.src[i + 1] === "forecast") return v;      // átkötő pont a határon
        return null;
      });
      out += '<g data-layer="nl"><path d="' + mk(nlF) + '" class="sg-line sg-nl" style="stroke-dasharray:' + lf.dash + '"/><path d="' + mk(nlM) + '" class="sg-line sg-nl" style="stroke-dasharray:' + lc.dash + '"/></g>';
      out += "</g>";
      // ár
      var pv = m.price, pmin = Math.min(0, G.minOf(pv) === null ? 0 : G.minOf(pv)), pmax = Math.max(0, G.maxOf(pv) === null ? 0 : G.maxOf(pv));
      if (pmax === pmin) pmax = pmin + 1;
      var py = function (v) { return pBot - (v - pmin) / (pmax - pmin) * g.h2; }, pz = py(0), bars = "", lab = "";
      pv.forEach(function (v, i) {
        if (v === null) return;
        var neg = v < 0, top = neg ? pz : py(v), hh = Math.max(1, Math.abs(py(v) - pz));
        bars += '<rect x="' + (xl(i) + 1) + '" y="' + top + '" width="' + Math.max(1, sw - 2) + '" height="' + hh + '" class="' + (neg ? "sg-pneg" : "sg-ppos") + '"/>';
      });
      var mi = pv.indexOf(G.minOf(pv));
      if (G.minOf(pv) !== null && G.minOf(pv) < 0) lab = '<text x="' + Math.min(xc(mi), g.W - g.mr - 4) + '" y="' + (py(G.minOf(pv)) + 12) + '" text-anchor="' + (xc(mi) > g.W - 70 ? "end" : "middle") + '" class="sg-lbl neg">▼ ' + nf(G.minOf(pv), 1) + "</text>";
      out += '<g data-layer="price"><line x1="' + g.ml + '" x2="' + (g.W - g.mr) + '" y1="' + pz + '" y2="' + pz + '" class="sg-zero"/>' + bars + lab +
        '<text x="' + (g.ml - 6) + '" y="' + (pTop + 8) + '" text-anchor="end" class="sg-ax">€/MWh</text>' +
        '<text x="' + (g.ml - 6) + '" y="' + (pBot) + '" text-anchor="end" class="sg-ax">' + nf(pmin, 0) + "</text>" +
        (pmax > 0 ? '<text x="' + (g.ml - 6) + '" y="' + (pTop + 20) + '" text-anchor="end" class="sg-ax">' + nf(pmax, 0) + "</text>" : "") + "</g>";
      // hiányzó adat jelzése: ha az ábra egyes részein nincs adat, szóban is
      var nomiss = m.load.actual.some(isNum) || m.load.forecast.some(isNum);
      if (!nomiss) out += '<text x="' + (g.W / 2) + '" y="' + (yTop + g.h1 / 2) + '" text-anchor="middle" class="sg-lbl">⌀ ezen a napon nincs adat</text>';
      // „most” jelölő és az előrejelzés árnyéka
      var nowK = (nowMs - +new Date(m.ts[0])) / H;
      if (nowK >= 0 && nowK <= n) {
        var nx = g.ml + nowK * sw;
        out += '<rect x="' + nx + '" y="' + yTop + '" width="' + (g.W - g.mr - nx) + '" height="' + (pBot - yTop) + '" class="sg-future"/><line x1="' + nx + '" x2="' + nx + '" y1="' + yTop + '" y2="' + pBot + '" class="sg-now"/>' +
          '<text x="' + nx + '" y="' + (yTop - 3) + '" text-anchor="' + (nx > g.W - 60 ? "end" : "start") + '" class="sg-now-t">most</text>';
      }
      out += '<line id="sgCross" y1="' + yTop + '" y2="' + pBot + '" class="sg-cross" style="display:none"/>';
      out += "</svg><div class=\"tip sg-tip\" id=\"sgTip\" role=\"status\" hidden></div>";
      fig.innerHTML = out;
      fig._g = { g: g, sw: sw, xc: xc, n: n };
      applyStep();
      if (hoverK >= 0) showK(hoverK, true);
    }

    function summary(m) {
      var s = "Napi terhelés, termelés és ár, " + dayLabel(m.day) + ": ";
      var l = G.maxOf(m.load.actual), p = G.minOf(m.price);
      s += l !== null ? "a mért fogyasztás legnagyobb óránkénti átlaga " + nf(l, 0) + " MW" : "mért fogyasztás nincs";
      if (m.ramp) s += "; esti rámpa " + nf(m.ramp.delta, 0) + " MW három óra alatt (" + QW[m.ramp.quality] + ")";
      if (p !== null && p < 0) s += "; negatív ár is van, legalacsonyabb " + nf(p, 1) + " €/MWh";
      return s + ".";
    }

    function applyStep() {
      var on = STEPS[step].layers;
      Array.prototype.forEach.call(fig.querySelectorAll("[data-layer]"), function (el) { el.classList.toggle("dim", on.indexOf(el.getAttribute("data-layer")) < 0); });
    }
    function stepText() {
      var m = M(), t = "";
      switch (step) {
        case 0: t = "Az ábra egy helyi napot mutat óránkénti átlagokkal. Válassz egy lépést, és a hozzá tartozó réteg kiemelődik."; break;
        case 1: t = "Fogyasztás: az óránkénti átlag. Folytonos vonal, ahol mért (ENTSO-E), szaggatott, ahol csak a day-ahead előrejelzés áll rendelkezésre."; break;
        case 2: t = "Termelés típusonként: a halmozott területek a jelentett termelést mutatják, tömör kitöltéssel, mert mért. Ahol a nyolc típusból legfeljebb négy jelentett adatot, a terület megszakad, nem rajzolunk részösszeget."; break;
        case 3: t = "Nettó terhelés: a fogyasztás mínusz a szél- és naperőművi termelés. Pont-vonal, mert számított; szaggatott, ahol a mért termelés még hiányzik és az előrejelzésből számoltuk. A háztartási méretű kiserőművek (HMKE) valószínűleg nem látszanak teljesen az adatban, ezért a valóságosnál magasabb lehet."; break;
        case 4:
          t = m.ramp ? "Esti rámpa: a kiemelt sáv a nettó terhelés legnagyobb háromórás emelkedése 14:00 és 22:00 között: " + pad(m.hour[m.ramp.from]) + ":00 és " + pad(m.hour[m.ramp.to]) + ":00 között +" + nf(m.ramp.delta, 0) + " MW, átlagosan " + nf(m.ramp.avg, 0) + " MW/h (" + QW[m.ramp.quality] + "). Óránkénti átlagokból számolva, a 15 perces csúcs ennél nagyobb lehet." : "Esti rámpa: ezen a napon nem számolható, mert a 14:00–22:00 közötti háromórás szakaszok végpontjaiból hiányzik adat. A hiányzó érték nem nulla.";
          break;
        case 5: {
          var neg = m.price.filter(function (v) { return v !== null && v < 0; }).length, have = m.price.filter(function (v) { return v !== null; }).length;
          t = "Ár: a day-ahead ár óránkénti átlaga (a négy negyedórás érték átlaga; ha egy negyedóra hiányzik, az óra is hiányzik). " + (have ? (neg ? neg + " órában negatív az ár, ezek narancssárgák, ▼ jelzéssel. " : "Ezen a napon nincs negatív árú óra. ") : "Ehhez a naphoz nincs ár. ") + "A nulla alatti ár fizikai oka a termelés és a fogyasztás pillanatnyi viszonya, de ez az ábra önmagában nem bizonyít ok-okozati kapcsolatot.";
          break;
        }
      }
      $("sgStTxt").textContent = t;
    }

    // ---- kurzor, szöveges összegzés, billentyűzet
    function rows(m, k) {
      var r = [], hh = pad(m.hour[k]) + ":00–" + pad((m.hour[k] + 1) % 24) + ":00";
      var Lq = isNum(m.load.actual[k]) ? "measured" : isNum(m.load.forecast[k]) ? "forecast" : null, L = isNum(m.load.actual[k]) ? m.load.actual[k] : m.load.forecast[k];
      r.push(["Fogyasztás", isNum(L) ? nf(L, 0) + " MW" : null, Lq, null]);
      TYPES.forEach(function (t) { r.push([t[1], isNum(m.gen[t[0]][k]) ? nf(m.gen[t[0]][k], 0) + " MW" : null, "measured", t[2]]); });
      r.push(["Termelés összesen", m.genTotal[k] !== null ? nf(m.genTotal[k], 0) + " MW" : null, "measured", null]);
      if (m.genOk[k] && isNum(m.load.actual[k]) && isNum(m.genTotal[k])) { var dd = m.load.actual[k] - m.genTotal[k]; r.push([dd >= 0 ? "Import-jellegű különbség" : "Export-jellegű különbség", nf(Math.abs(dd), 0) + " MW", "calculated", null]); }
      r.push(["Nettó terhelés", m.nl.values[k] !== null ? nf(m.nl.values[k], 0) + " MW" : null, m.nl.src[k] === "forecast" ? "forecast" : "calculated", null]);
      r.push(["Day-ahead ár (óra-átlag)", m.price[k] !== null ? nf(m.price[k], 1) + " €/MWh" : null, "measured", null]);
      return { head: hh + " (helyi idő)", rows: r };
    }
    function showK(k, keep) {
      var m = M(), gg = fig._g; if (!gg) return; k = Math.max(0, Math.min(m.n - 1, k)); hoverK = k;
      var cr = fig.querySelector("#sgCross"), x = gg.xc(k); cr.setAttribute("x1", x); cr.setAttribute("x2", x); cr.style.display = "";
      var info = rows(m, k), tip = fig.querySelector("#sgTip");
      var html = '<div class="t">' + esc(info.head) + "</div>";
      info.rows.forEach(function (r) {
        html += '<div class="row"><span>' + (r[3] ? '<i style="background:var(' + r[3] + ')"></i>' : "") + esc(r[0]) + "</span><b>" + (r[1] === null ? '<span class="sg-miss">⌀ nincs adat</span>' : esc(r[1]) + ' <small class="sg-qw">' + QW[r[2]] + "</small>") + "</b></div>";
      });
      tip.innerHTML = html; tip.hidden = false;
      var w = tip.offsetWidth, left = x + 14; if (left + w > fig.clientWidth) left = x - w - 14; tip.style.left = Math.max(0, left) + "px"; tip.style.top = "8px";
      var l = rows(m, k).rows; $("sgLive").textContent = info.head + ": " + l.filter(function (r) { return r[0] === "Fogyasztás" || r[0] === "Nettó terhelés" || r[0].indexOf("ár") >= 0; })
        .map(function (r) { return r[0] + " " + (r[1] === null ? "nincs adat" : r[1] + " (" + QW[r[2]] + ")"); }).join("; ") + ".";
    }
    function hide() { hoverK = -1; var cr = fig.querySelector("#sgCross"), tip = fig.querySelector("#sgTip"); if (cr) cr.style.display = "none"; if (tip) tip.hidden = true; }
    fig.addEventListener("pointermove", function (e) {
      var gg = fig._g; if (!gg) return; var r = fig.getBoundingClientRect(), x = e.clientX - r.left;
      var k = Math.floor((x - gg.g.ml) / gg.sw); if (k < 0 || k >= gg.n) { hide(); return; } showK(k);
    });
    fig.addEventListener("pointerleave", function () { if (document.activeElement !== fig) hide(); });
    fig.addEventListener("keydown", function (e) {
      var m = M(), k = hoverK < 0 ? 0 : hoverK;
      if (e.key === "ArrowRight") k++; else if (e.key === "ArrowLeft") k--; else if (e.key === "Home") k = 0; else if (e.key === "End") k = m.n - 1; else if (e.key === "Escape") { hide(); return; } else return;
      e.preventDefault(); showK(k);
    });
    fig.addEventListener("blur", hide);

    // ---- táblázatnézet
    function table() {
      var m = M(), h = "<table><thead><tr><th scope=\"col\">Óra (helyi)</th><th scope=\"col\" class=\"r\">Fogyasztás (MW)</th><th scope=\"col\" class=\"r\">Előrejelzett fogyasztás (MW)</th><th scope=\"col\" class=\"r\">Termelés összesen (MW)</th><th scope=\"col\" class=\"r\">Nettó terhelés (MW)</th><th scope=\"col\">Nettó terhelés minősége</th><th scope=\"col\" class=\"r\">Day-ahead ár (€/MWh)</th><th scope=\"col\" class=\"r\">Nettó import (MW)</th></tr></thead><tbody>";
      for (var k = 0; k < m.n; k++) {
        var f = function (v, d) { return v === null ? '<span class="nodata">nincs adat</span>' : nf(v, d); };
        h += "<tr><th scope=\"row\">" + pad(m.hour[k]) + ":00</th><td class=\"r\">" + f(m.load.actual[k], 0) + "</td><td class=\"r\">" + f(m.load.forecast[k], 0) + "</td><td class=\"r\">" + f(m.genTotal[k], 0) + "</td><td class=\"r\">" + f(m.nl.values[k], 0) +
          "</td><td>" + (m.nl.src[k] === null ? "–" : m.nl.src[k] === "forecast" ? "előrejelzett" : "számított") + "</td><td class=\"r\">" + f(m.price[k], 1) + "</td><td class=\"r\">" + f(m.netImport[k], 0) + "</td></tr>";
      }
      $("sgTbl").innerHTML = h + "</tbody></table>";
    }

    drawChips(); qchips(); legend(); draw(); table(); stepText();
    var rq = 0, ro = root.ResizeObserver ? new root.ResizeObserver(function () { cancelAnimationFrame(rq); rq = requestAnimationFrame(function () { if (Math.abs((fig.clientWidth || 0) - svgW) > 2) draw(); }); }) : null;
    if (ro) ro.observe(fig);
    // egyszeri kirajzolás-animáció, amikor az ábra láthatóvá válik
    var plot = function () { return fig.querySelector("#sgPlot"); };
    if (!Q.reducedMotion() && root.IntersectionObserver) {
      var first = true;
      var io = new root.IntersectionObserver(function (es) {
        if (es[0].isIntersecting && first) { first = false; var p = plot(); if (p) p.classList.add("reveal"); io.disconnect(); }
      }, { threshold: 0.2 });
      io.observe(fig);
    }
    return { models: models, current: function () { return models[cur]; }, days: avail, today: today, observation: function () { var all = dlist.map(function (d) { return models[d.day]; }); return G.observation(all, dlist.map(function (d) { return d.day; }).indexOf(cur)); } };
  }

  root.GFStage = { mount: mount, TYPES: TYPES, STEPS: STEPS };
})(typeof window !== "undefined" ? window : this);
